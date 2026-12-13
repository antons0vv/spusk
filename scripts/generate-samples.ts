import { mkdirSync, writeFileSync } from 'node:fs'

/**
 * Generates four minimal static sample PDFs in public/samples/ so each imposition scheme has
 * a clear, unmistakable example without bundling fixture code into the browser app:
 * - booklet.pdf:         16-page A5 pages (1–16) with 3 mm bleed
 * - n-up.pdf:            8-page A6 pages (1–8) with 3 mm bleed
 * - step-and-repeat.pdf: 1-page 85×55 mm card with 3 mm bleed
 * - cut-and-stack.pdf:   40-page 90×50 mm numbered tickets (001–040)
 */

const PT_PER_MM = 72 / 25.4
const encoder = new TextEncoder()

const mm = (v: number): number => v * PT_PER_MM
const n = (v: number): string => v.toFixed(2)
const esc = (s: string): string =>
  s.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)')

const rect = (x: number, y: number, w: number, h: number, fill: string): string =>
  `q ${fill} rg ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f Q`

const strokeRect = (
  x: number,
  y: number,
  w: number,
  h: number,
  stroke: string,
  width = 0.5,
): string => `q ${stroke} RG ${n(width)} w ${n(x)} ${n(y)} ${n(w)} ${n(h)} re S Q`

/**
 * Centered single-line text using approximate advance widths for Times-Roman / Helvetica digits
 * and lowercase ASCII so numbers land optically centered on each page.
 */
const centeredText = (
  font: 'F1' | 'F2',
  size: number,
  cx: number,
  cy: number,
  value: string,
  color = '0 0 0',
): string => {
  const factor = font === 'F1' ? 0.5 : 0.54
  const width = value.length * size * factor
  const x = cx - width / 2
  const y = cy - size * 0.34
  return `BT /${font} ${n(size)} Tf ${color} rg 1 0 0 1 ${n(x)} ${n(y)} Tm (${esc(value)}) Tj ET`
}

type PdfSpec = {
  readonly trimW: number
  readonly trimH: number
  readonly bleed: number
  readonly pages: readonly string[]
}

const buildPdf = ({ trimW, trimH, bleed, pages }: PdfSpec): Uint8Array => {
  const mediaW = trimW + bleed * 2
  const mediaH = trimH + bleed * 2
  const chunks: Uint8Array[] = []
  const offsets = new Map<number, number>()
  let length = 0

  const push = (value: string): void => {
    const bytes = encoder.encode(value)
    chunks.push(bytes)
    length += bytes.length
  }

  const emit = (num: number, body: string): void => {
    offsets.set(num, length)
    push(`${num} 0 obj\n${body}\nendobj\n`)
  }

  const streamNums: number[] = []
  const pageNums: number[] = []
  let nextNum = 5
  for (let i = 0; i < pages.length; i += 1) {
    streamNums.push(nextNum)
    pageNums.push(nextNum + 1)
    nextNum += 2
  }

  push('%PDF-1.7\n')
  emit(1, '<< /Type /Catalog /Pages 2 0 R >>')
  emit(
    2,
    `<< /Type /Pages /Count ${pages.length} /Kids [${pageNums.map((num) => `${num} 0 R`).join(' ')}] >>`,
  )
  emit(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>')
  emit(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')

  const mediaBox = `[0 0 ${n(mediaW)} ${n(mediaH)}]`
  const extraBoxes =
    bleed > 0
      ? ` /BleedBox ${mediaBox} /TrimBox [${n(bleed)} ${n(bleed)} ${n(bleed + trimW)} ${n(bleed + trimH)}]`
      : ''

  for (let i = 0; i < pages.length; i += 1) {
    const content = pages[i] ?? ''
    const streamNum = streamNums[i] ?? 0
    const pageNum = pageNums[i] ?? 0
    emit(
      streamNum,
      `<< /Length ${encoder.encode(content).length} >>\nstream\n${content}\nendstream`,
    )
    emit(
      pageNum,
      `<< /Type /Page /Parent 2 0 R /MediaBox ${mediaBox}${extraBoxes} ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamNum} 0 R >>`,
    )
  }

  const maxNum = nextNum - 1
  const startxref = length
  const rows = ['0000000000 65535 f ']
  for (let num = 1; num <= maxNum; num += 1) {
    rows.push(`${String(offsets.get(num) ?? 0).padStart(10, '0')} 00000 n `)
  }
  push(`xref\n0 ${maxNum + 1}\n${rows.join('\n')}\n`)
  push(`trailer\n<< /Size ${maxNum + 1} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`)

  const out = new Uint8Array(length)
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}

const numberedPages = (
  count: number,
  trimW: number,
  trimH: number,
  bleed: number,
  fontSize: number,
  pad = 0,
): readonly string[] => {
  const mediaW = trimW + bleed * 2
  const mediaH = trimH + bleed * 2
  const cx = bleed + trimW / 2
  const cy = bleed + trimH / 2
  return Array.from({ length: count }, (_, idx) => {
    const label = pad > 0 ? String(idx + 1).padStart(pad, '0') : String(idx + 1)
    return [
      // Clean light paper tone (#f3f3f3) extending cleanly into the bleed.
      rect(0, 0, mediaW, mediaH, '0.953 0.953 0.953'),
      centeredText('F1', fontSize, cx, cy, label, '0.08 0.08 0.08'),
    ].join('\n')
  })
}

// 1. Booklet sample: 16 A5 pages (1–16) with 3 mm bleed.
const makeBookletSample = (): Uint8Array => {
  const trimW = mm(148)
  const trimH = mm(210)
  const bleed = mm(3)
  return buildPdf({ trimW, trimH, bleed, pages: numberedPages(16, trimW, trimH, bleed, 120) })
}

// 2. N-up sample: 8 A6 pages (1–8) with 3 mm bleed.
const makeNupSample = (): Uint8Array => {
  const trimW = mm(105)
  const trimH = mm(148)
  const bleed = mm(3)
  return buildPdf({ trimW, trimH, bleed, pages: numberedPages(8, trimW, trimH, bleed, 88) })
}

// 3. Step & repeat sample: 1 minimal 85×55 mm card with 3 mm bleed.
const makeStepRepeatSample = (): Uint8Array => {
  const trimW = mm(85)
  const trimH = mm(55)
  const bleed = mm(3)
  const mediaW = trimW + bleed * 2
  const mediaH = trimH + bleed * 2
  const cx = bleed + trimW / 2
  const cy = bleed + trimH / 2
  const page = [
    rect(0, 0, mediaW, mediaH, '0.953 0.953 0.953'),
    centeredText('F1', 26, cx, cy + 8, 'spusk', '0.08 0.08 0.08'),
    centeredText('F1', 10, cx, cy - 16, '85 x 55 mm', '0.45 0.45 0.45'),
  ].join('\n')
  return buildPdf({ trimW, trimH, bleed, pages: [page] })
}

// 4. Cut & stack sample: 40 minimal 90×50 mm numbered tickets (001–040).
const makeCutStackSample = (): Uint8Array => {
  const trimW = mm(90)
  const trimH = mm(50)
  const bleed = 0
  const cx = trimW / 2
  const cy = trimH / 2
  const pages = Array.from({ length: 40 }, (_, idx) => {
    const label = String(idx + 1).padStart(3, '0')
    return [
      rect(0, 0, trimW, trimH, '0.953 0.953 0.953'),
      strokeRect(6, 6, trimW - 12, trimH - 12, '0.78 0.78 0.78', 0.5),
      centeredText('F1', 42, cx, cy, label, '0.08 0.08 0.08'),
    ].join('\n')
  })
  return buildPdf({ trimW, trimH, bleed, pages })
}

mkdirSync('public/samples', { recursive: true })
const outputs: readonly (readonly [string, Uint8Array])[] = [
  ['public/samples/booklet.pdf', makeBookletSample()],
  ['public/samples/n-up.pdf', makeNupSample()],
  ['public/samples/step-and-repeat.pdf', makeStepRepeatSample()],
  ['public/samples/cut-and-stack.pdf', makeCutStackSample()],
]

for (const [path, bytes] of outputs) {
  writeFileSync(path, bytes)
  console.log(`${path}: ${bytes.length} bytes`)
}
