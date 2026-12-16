import type * as mupdf from 'mupdf'
import type {
  DocumentHandle,
  ImposedWriterPort,
  Progress,
  WriteError,
} from '../../application/ports.js'
import type { Plan } from '../../domain/plan.js'
import { err, ok, type Result } from '../../domain/result.js'
import { markOps, placementOps } from './content-stream.js'
import type { MupdfReader } from './mupdf-reader.js'

const concat = (parts: readonly Uint8Array[]): Uint8Array => {
  const total = parts.reduce((acc, p) => acc + p.length + 1, 0)
  const out = new Uint8Array(total)
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
    out[at] = 0x0a
    at += 1
  }
  return out
}

/**
 * The buffer's view points straight into the engine's heap and is invalidated by the
 * very next allocation, and otherwise nobody would free the buffer itself. So copy
 * immediately.
 */
const copyOf = (buffer: mupdf.Buffer): Uint8Array => {
  const copy = new Uint8Array(buffer.asUint8Array())
  buffer.destroy()
  return copy
}

const contentsOf = (pageObject: mupdf.PDFObject): Uint8Array => {
  const contents = pageObject.get('Contents')
  if (contents.isStream()) return copyOf(contents.readStream())
  if (!contents.isArray()) {
    // A page without a content stream is common: backs of title pages, dividers, inserts
    // from word processors. It is a blank page, not a reason to cancel the export.
    return new Uint8Array(0)
  }
  const parts: Uint8Array[] = []
  contents.forEach((stream) => {
    if (stream.isStream()) parts.push(copyOf(stream.readStream()))
  })
  return concat(parts)
}

const composeRaw = (a: mupdf.Matrix, b: mupdf.Matrix): mupdf.Matrix => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
]

type FormGeometry = { readonly bbox: mupdf.Rect; readonly matrix: mupdf.Matrix }

/** The default sheet: the engine substitutes it when the page boxes are empty. */
const LETTER: mupdf.Rect = [0, 0, 612, 792]

const boxRect = (box: mupdf.PDFObject): mupdf.Rect | null => {
  if (!box.isArray() || box.length !== 4) return null
  const x0 = box.get(0).asNumber()
  const y0 = box.get(1).asNumber()
  const x1 = box.get(2).asNumber()
  const y1 = box.get(3).asNumber()
  if (![x0, y0, x1, y1].every((v) => Number.isFinite(v))) return null
  return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]
}

const isEmptyBox = (box: mupdf.Rect): boolean => box[2] <= box[0] || box[3] <= box[1]

/**
 * The same box the engine itself builds the page transform from: the CropBox
 * intersected with the MediaBox. The reader gives the domain coordinates measured from
 * it, so the writer must measure from it too. If no CropBox is declared, the standard
 * makes it equal to the MediaBox; if the intersection is empty, the engine substitutes Letter.
 */
const pageBox = (object: mupdf.PDFObject): mupdf.Rect => {
  const media = boxRect(object.getInheritable('MediaBox')) ?? LETTER
  const crop = boxRect(object.getInheritable('CropBox'))
  if (crop === null) return isEmptyBox(media) ? LETTER : media
  const clipped: mupdf.Rect = [
    Math.max(media[0], crop[0]),
    Math.max(media[1], crop[1]),
    Math.min(media[2], crop[2]),
    Math.min(media[3], crop[3]),
  ]
  return isEmptyBox(clipped) ? LETTER : clipped
}

/**
 * Brings the form into the coordinate system the domain thinks in.
 * The read adapter returns page sizes already normalized: origin at zero, rotation
 * applied. The content, though, lives in the raw page space. The form BBox is given
 * in raw space, and the form Matrix carries it into normalized space.
 * The BBox also clips content hidden by the CropBox: it must not reach the
 * finished sheet.
 */
const formGeometry = (page: mupdf.PDFPage): FormGeometry => {
  const bounds = pageBox(page.getObject())
  const w = bounds[2] - bounds[0]
  const h = bounds[3] - bounds[1]
  const shift: mupdf.Matrix = [1, 0, 0, 1, -bounds[0], -bounds[1]]
  const spun = page.getObject().getInheritable('Rotate')
  const rotate = spun.isNumber() ? ((spun.asNumber() % 360) + 360) % 360 : 0
  if (rotate === 90) return { bbox: bounds, matrix: composeRaw(shift, [0, -1, 1, 0, 0, w]) }
  if (rotate === 180) return { bbox: bounds, matrix: composeRaw(shift, [-1, 0, 0, -1, w, h]) }
  if (rotate === 270) return { bbox: bounds, matrix: composeRaw(shift, [0, 1, -1, 0, h, 0]) }
  return { bbox: bounds, matrix: shift }
}

const describe = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause)

const CATALOG_KEYS: ReadonlySet<string> = new Set(['Type', 'Pages'])
const ROOT_PAGES_KEYS: ReadonlySet<string> = new Set(['Type', 'Count', 'Kids'])
const CHILD_PAGES_KEYS: ReadonlySet<string> = new Set(['Type', 'Parent', 'Count', 'Kids'])

const keepOnlyKeys = (dict: mupdf.PDFObject, allowed: ReadonlySet<string>): void => {
  if (!dict.isDictionary()) return
  const stale: string[] = []
  dict.forEach((_, key) => {
    if (typeof key === 'string' && !allowed.has(key)) stale.push(key)
  })
  for (const key of stale) dict.delete(key)
}

/**
 * Strips inheritable page attributes (Rotate, CropBox, MediaBox, Resources) from the page tree
 * so nothing from the source document bleeds onto the imposed sheets. Preserves `/Parent` on
 * intermediate `/Pages` nodes so the tree remains valid before `rearrangePages`.
 */
const cleanPagesTree = (node: mupdf.PDFObject, isRoot = true): void => {
  if (!node.isDictionary()) return
  keepOnlyKeys(node, isRoot ? ROOT_PAGES_KEYS : CHILD_PAGES_KEYS)
  const kids = node.get('Kids')
  if (!kids.isArray()) return
  kids.forEach((kid) => {
    const resolved = kid.resolve()
    const type = resolved.get('Type')
    if (type.isName() && type.asName() === 'Pages') cleanPagesTree(resolved, false)
  })
}

/**
 * Drops source-document structures (outlines, form fields, layers, accessibility tree, metadata)
 * so garbage=2 collects every original object not referenced by the imposed sheets.
 */
const stripSourceDocumentState = (doc: mupdf.PDFDocument): void => {
  const trailer = doc.getTrailer()
  if (trailer.isDictionary()) trailer.delete('Info')
  const root = trailer.get('Root')
  keepOnlyKeys(root, CATALOG_KEYS)
  cleanPagesTree(root.get('Pages'))
}

/**
 * Computes the catalog `/Version` override to restore after `rearrangePages` (which strips
 * catalog entries): preserves any explicit source `/Version` and upgrades pre-1.3 sources so
 * the `TrimBox` written onto imposed sheets is valid in the declared PDF version.
 */
const catalogVersionFor = (doc: mupdf.PDFDocument): string | null => {
  const explicit = doc.getTrailer().get('Root').get('Version')
  if (explicit.isName()) return explicit.asName()
  return doc.getVersion() < 13 ? '1.4' : null
}

/**
 * Executes the plan: wraps source pages as form XObjects and places them onto new sheets.
 *
 * Works in place on a separate stream-backed copy of the source document. Grafting into a blank
 * PDFDocument materializes every image and font stream inside the 32-bit wasm heap before save,
 * which runs out of memory on large print PDFs. Keeping the form XObjects in the same document
 * lets them reference Resources and Group directly until saveToBuffer reads the streams out.
 */
export class MupdfWriter implements ImposedWriterPort {
  constructor(private readonly reader: MupdfReader) {}

  write(handle: DocumentHandle, plan: Plan, onProgress?: Progress): Result<Uint8Array, WriteError> {
    let work: mupdf.PDFDocument | undefined
    try {
      work = this.reader.openWritableCopy(handle)
    } catch (cause) {
      return err({ kind: 'Failed', message: describe(cause) })
    }
    if (work === undefined) {
      return err({ kind: 'Failed', message: 'document is closed or was opened by another reader' })
    }

    const doc = work
    try {
      const forms = new Map<number, mupdf.PDFObject>()

      const formFor = (pageIndex: number): mupdf.PDFObject => {
        const cached = forms.get(pageIndex)
        if (cached !== undefined) return cached
        const page = doc.loadPage(pageIndex)
        try {
          const object = page.getObject()
          const geometry = formGeometry(page)
          const dict = doc.newDictionary()
          dict.put('Type', doc.newName('XObject'))
          dict.put('Subtype', doc.newName('Form'))
          const bbox = doc.newArray()
          for (const value of geometry.bbox) bbox.push(value)
          dict.put('BBox', bbox)
          const matrix = doc.newArray()
          for (const value of geometry.matrix) matrix.push(value)
          dict.put('Matrix', matrix)
          const resources = object.getInheritable('Resources')
          if (!resources.isNull()) dict.put('Resources', resources)
          // The transparency group is carried over along with the resources: without it
          // blending and soft masks are computed against a different backdrop, and color
          // shifts silently — the file builds, the defect shows only in print.
          const group = object.get('Group')
          if (!group.isNull()) dict.put('Group', group)
          const form = doc.addStream(contentsOf(object), dict)
          forms.set(pageIndex, form)
          return form
        } finally {
          page.destroy()
        }
      }

      const mediabox: mupdf.Rect = [0, 0, plan.sheetSize.w, plan.sheetSize.h]
      const encoder = new TextEncoder()
      const sheetResources = new Map<string, mupdf.PDFObject>()
      const sheetContents = new Map<string, mupdf.PDFObject>()
      const sheetIndices: number[] = []
      for (const sheet of plan.sheets) {
        const usedPages: number[] = []
        const seenPages = new Set<number>()
        const ops: string[] = []
        for (const placement of sheet.placements) {
          if (placement.source.kind === 'blank') continue
          const pageIndex = placement.source.index
          const name = `P${pageIndex}`
          if (!seenPages.has(pageIndex)) {
            seenPages.add(pageIndex)
            usedPages.push(pageIndex)
          }
          ops.push(placementOps(name, placement))
        }
        const resKey = usedPages.join(',')
        let resources = sheetResources.get(resKey)
        if (resources === undefined) {
          const xobjects = doc.newDictionary()
          for (const pageIndex of usedPages) xobjects.put(`P${pageIndex}`, formFor(pageIndex))
          const dict = doc.newDictionary()
          dict.put('XObject', xobjects)
          resources = doc.addObject(dict)
          sheetResources.set(resKey, resources)
        }
        const content = [ops.join('\n'), markOps(sheet.marks)].filter((s) => s !== '').join('\n')
        const pageObj = doc.addPage(mediabox, 0, doc.newDictionary(), '')
        pageObj.put('Resources', resources)
        if (content !== '') {
          let contentStream = sheetContents.get(content)
          if (contentStream === undefined) {
            contentStream = doc.addStream(encoder.encode(content), doc.newDictionary())
            sheetContents.set(content, contentStream)
          }
          pageObj.put('Contents', contentStream)
        }
        doc.insertPage(-1, pageObj)
        sheetIndices.push(doc.countPages() - 1)
        onProgress?.(sheetIndices.length, plan.sheets.length)
      }

      // Strip catalog and inherited /Pages attributes before rearrangePages:
      // rearrangePages materializes inherited entries (such as CropBox) onto kept pages
      // and clears catalog entries such as /Version, so capture the version first.
      const catalogVersion = catalogVersionFor(doc)
      stripSourceDocumentState(doc)
      doc.rearrangePages(sheetIndices)
      if (catalogVersion !== null) {
        const root = doc.getTrailer().get('Root')
        if (root.isDictionary()) root.put('Version', doc.newName(catalogVersion))
      }

      // Sheet boxes: the trim size and the usable area match the sheet size,
      // otherwise RIPs and viewers take them from defaults, each in its own way.
      for (let i = 0; i < doc.countPages(); i += 1) {
        const sheetPage = doc.loadPage(i)
        try {
          sheetPage.setPageBox('CropBox', mediabox)
          sheetPage.setPageBox('TrimBox', mediabox)
        } finally {
          sheetPage.destroy()
        }
      }

      // encrypt=none drops encryption carried from password-protected sources;
      // garbage=2 drops unreachable objects (the replaced source pages) and compacts the xref
      // table. Higher levels (garbage=3/4) deduplicate objects, which in MuPDF 1.28 can drop
      // the stream body of newly added Form XObjects that reference deduplicated indirect
      // Resources or Group objects; sheet resources and contents are deduplicated above instead.
      return ok(copyOf(doc.saveToBuffer('encrypt=none,compress,garbage=2')))
    } catch (cause) {
      return err({ kind: 'Failed', message: describe(cause) })
    } finally {
      // Free it on failure too: otherwise the working document lingers until GC.
      doc.destroy()
    }
  }
}
