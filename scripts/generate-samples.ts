import { mkdirSync, writeFileSync } from 'node:fs'

/**
 * Generates four small static sample PDFs in public/samples/ so each imposition scheme has
 * a tailored example without bundling fixture code into the browser app:
 * - booklet.pdf:         16-page A5 zine with 3 mm bleed (TrimBox + BleedBox)
 * - n-up.pdf:            8-page A6 cards with 3 mm bleed
 * - step-and-repeat.pdf: 1-page 85x55 mm business card with 3 mm bleed
 * - cut-and-stack.pdf:   40-page 90x50 mm numbered tickets (001-040)
 */

const PT_PER_MM = 72 / 25.4
const encoder = new TextEncoder()

const mm = (v: number): number => v * PT_PER_MM
const n = (v: number): string => v.toFixed(2)
const esc = (s: string): string =>
  s.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)')

const text = (
  font: 'F1' | 'F2',
  size: number,
  x: number,
  y: number,
  value: string,
  color = '0 0 0',
): string =>
  `BT /${font} ${n(size)} Tf ${color} rg 1 0 0 1 ${n(x)} ${n(y)} Tm (${esc(value)}) Tj ET`

const rect = (x: number, y: number, w: number, h: number, fill: string): string =>
  `q ${fill} rg ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f Q`

const strokeRect = (
  x: number,
  y: number,
  w: number,
  h: number,
  stroke: string,
  width = 0.6,
): string => `q ${stroke} RG ${n(width)} w ${n(x)} ${n(y)} ${n(w)} ${n(h)} re S Q`

const line = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke = '0 0 0',
  width = 0.6,
): string => `q ${stroke} RG ${n(width)} w ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S Q`

const dashedLine = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke = '0.5 0.5 0.5',
  width = 0.6,
): string => `q [3 3] 0 d ${stroke} RG ${n(width)} w ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S Q`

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

// 1. Booklet sample: 16-page A5 zine with 3 mm bleed.
const makeBookletSample = (): Uint8Array => {
  const trimW = mm(148)
  const trimH = mm(210)
  const bleed = mm(3)
  const mediaW = trimW + bleed * 2
  const mediaH = trimH + bleed * 2
  const ox = bleed
  const oy = bleed

  const coverFront = (): string => {
    const m = 34
    return [
      rect(0, 0, mediaW, mediaH, '0.955 0.945 0.925'),
      rect(
        ox + trimW * 0.52,
        oy + trimH * 0.56,
        trimW * 0.48 + bleed,
        trimH * 0.44 + bleed,
        '0.12 0.12 0.12',
      ),
      line(
        ox + trimW - m - 26,
        oy + trimH - m,
        ox + trimW - m,
        oy + trimH - m,
        '0.955 0.945 0.925',
        1.2,
      ),
      line(
        ox + trimW - m,
        oy + trimH - m - 26,
        ox + trimW - m,
        oy + trimH - m,
        '0.955 0.945 0.925',
        1.2,
      ),
      line(ox + m, oy + trimH * 0.46, ox + trimW - m, oy + trimH * 0.46, '0.12 0.12 0.12', 0.75),
      text('F1', 56, ox + m, oy + trimH * 0.35, 'spusk', '0.08 0.08 0.08'),
      text('F1', 16, ox + m, oy + trimH * 0.29, 'sample zine for imposition', '0.35 0.35 0.35'),
      text('F2', 10, ox + m, oy + m + 16, '16 PAGES  /  A5 (148 x 210 MM)', '0.4 0.4 0.4'),
      text('F2', 10, ox + m, oy + m, '3 MM BLEED  /  SADDLE-STITCH', '0.4 0.4 0.4'),
      text('F2', 10, ox + trimW - m - 16, oy + m, '01', '0.08 0.08 0.08'),
    ].join('\n')
  }

  const coverBack = (): string => {
    const m = 34
    return [
      rect(0, 0, mediaW, mediaH, '0.955 0.945 0.925'),
      rect(0, oy + trimH * 0.56, ox + m + 14, trimH * 0.44 + bleed, '0.12 0.12 0.12'),
      line(ox + m, oy + trimH * 0.46, ox + trimW - m, oy + trimH * 0.46, '0.12 0.12 0.12', 0.75),
      text('F1', 15, ox + m, oy + m + 38, 'spusk.volnenko.com', '0.08 0.08 0.08'),
      text(
        'F1',
        12,
        ox + m,
        oy + m + 18,
        'imposition for print, right in the browser',
        '0.4 0.4 0.4',
      ),
      text('F2', 10, ox + m, oy + m, 'BACK COVER', '0.45 0.45 0.45'),
      text('F2', 10, ox + trimW - m - 16, oy + m, '16', '0.08 0.08 0.08'),
    ].join('\n')
  }

  const sections: readonly {
    readonly num: string
    readonly heading: string
    readonly note: string
    readonly accent?: 'outer' | 'top' | 'band'
  }[] = [
    { num: '02', heading: 'colophon', note: '16 pages, a5 trim, 3 mm bleed on every edge.' },
    {
      num: '03',
      heading: 'booklet',
      note: 'pages pair from outside in: 16 next to 1, 2 next to 15.',
      accent: 'outer',
    },
    {
      num: '04',
      heading: 'signatures',
      note: 'split thick books into folded sections of 4, 8, 16 or 32 pages.',
    },
    {
      num: '05',
      heading: 'creep',
      note: 'inner sheets push outward when folded; creep shifts them back in.',
      accent: 'band',
    },
    {
      num: '06',
      heading: 'bleed',
      note: 'clipped per edge: half the gap between neighbors, full margin outside.',
      accent: 'outer',
    },
    {
      num: '07',
      heading: 'crop marks',
      note: 'sit outside the trim line and never overlap bleed.',
    },
    {
      num: '08',
      heading: 'center spread',
      note: 'pages 8 and 9 print side by side on the innermost sheet.',
      accent: 'top',
    },
    {
      num: '09',
      heading: 'center spread',
      note: 'turn on fold and registration marks in the sidebar.',
      accent: 'top',
    },
    { num: '10', heading: 'n-up', note: 'arrange sequential pages in any rows by columns grid.' },
    {
      num: '11',
      heading: 'step & repeat',
      note: 'tile cards, labels or stickers across the press sheet.',
      accent: 'outer',
    },
    {
      num: '12',
      heading: 'cut & stack',
      note: 'slice the stack once and every pile stays in page order.',
      accent: 'band',
    },
    {
      num: '13',
      heading: 'sheet formats',
      note: 'auto picks the tightest standard sheet, or set custom millimeters.',
    },
    {
      num: '14',
      heading: 'local engine',
      note: 'processed with mupdf in webassembly; files never leave the browser.',
      accent: 'outer',
    },
    {
      num: '15',
      heading: 'open source',
      note: 'agpl-3.0, zero uploads, one layout plan for preview and export.',
    },
  ]

  const interior = (pageNum: number, s: (typeof sections)[number]): string => {
    const isRight = pageNum % 2 === 1
    const left = ox + (isRight ? 38 : 30)
    const right = ox + trimW - (isRight ? 30 : 38)
    const colW = right - left
    const ops: string[] = [rect(0, 0, mediaW, mediaH, '0.99 0.99 0.985')]
    if (s.accent === 'outer') {
      ops.push(rect(isRight ? ox + trimW - 14 : 0, 0, 14 + bleed, mediaH, '0.89 0.875 0.845'))
    } else if (s.accent === 'top') {
      ops.push(rect(0, oy + trimH - 96, mediaW, 96 + bleed, '0.93 0.92 0.90'))
    } else if (s.accent === 'band') {
      ops.push(rect(0, oy + 148, mediaW, 74, '0.93 0.92 0.90'))
    }
    ops.push(
      text('F2', 8.5, left, oy + trimH - 34, 'SPUSK / SAMPLE ZINE', '0.48 0.48 0.48'),
      text('F2', 8.5, right - 14, oy + trimH - 34, s.num, '0.08 0.08 0.08'),
      line(left, oy + trimH - 44, right, oy + trimH - 44, '0.78 0.78 0.78', 0.5),
      text('F1', 72, left, oy + trimH - 165, s.num, '0.12 0.12 0.12'),
      text('F1', 24, left, oy + trimH - 210, s.heading, '0.12 0.12 0.12'),
      line(left, oy + trimH - 226, left + 72, oy + trimH - 226, '0.12 0.12 0.12', 0.9),
      text('F1', 12, left, oy + trimH - 252, s.note, '0.32 0.32 0.32'),
    )
    for (let row = 0; row < 8; row += 1) {
      const y = oy + 260 - row * 15
      const factor = row === 7 ? 0.58 : row % 3 === 2 ? 0.88 : 1
      ops.push(line(left, y, left + colW * factor, y, '0.84 0.83 0.81', 1.5))
    }
    ops.push(
      strokeRect(left, oy + 62, colW, 56, '0.82 0.82 0.80', 0.5),
      text(
        'F2',
        8,
        left + 10,
        oy + 86,
        `PAGE ${s.num} OF 16  -  ${isRight ? 'RECTO' : 'VERSO'}`,
        '0.5 0.5 0.5',
      ),
    )
    return ops.join('\n')
  }

  return buildPdf({
    trimW,
    trimH,
    bleed,
    pages: [coverFront(), ...sections.map((s, idx) => interior(idx + 2, s)), coverBack()],
  })
}

// 2. N-up sample: 8-page A6 postcards with 3 mm bleed.
const makeNupSample = (): Uint8Array => {
  const trimW = mm(105)
  const trimH = mm(148)
  const bleed = mm(3)
  const mediaW = trimW + bleed * 2
  const mediaH = trimH + bleed * 2
  const ox = bleed
  const oy = bleed

  const titles = [
    'sheet one',
    'across rows',
    'down columns',
    'cell gaps',
    'bleed edges',
    'crop marks',
    'auto sheet',
    'ready to cut',
  ]

  const pages = titles.map((title, idx) => {
    const num = String(idx + 1).padStart(2, '0')
    const m = 24
    const shade = idx % 2 === 0 ? '0.96 0.955 0.94' : '0.925 0.92 0.90'
    return [
      rect(0, 0, mediaW, mediaH, shade),
      rect(0, oy + trimH - 42, mediaW, 42 + bleed, '0.14 0.14 0.14'),
      text('F2', 8.5, ox + m, oy + trimH - 26, `SPUSK N-UP  /  A6`, '0.92 0.92 0.90'),
      text('F2', 8.5, ox + trimW - m - 14, oy + trimH - 26, num, '0.92 0.92 0.90'),
      text('F1', 64, ox + m, oy + trimH - 148, num, '0.1 0.1 0.1'),
      line(ox + m, oy + trimH - 166, ox + trimW - m, oy + trimH - 166, '0.12 0.12 0.12', 0.7),
      text('F1', 18, ox + m, oy + trimH - 196, title, '0.15 0.15 0.15'),
      text('F2', 8.5, ox + m, oy + m, `CARD ${num} OF 08  /  3 MM BLEED`, '0.45 0.45 0.45'),
    ].join('\n')
  })

  return buildPdf({ trimW, trimH, bleed, pages })
}

// 3. Step & repeat sample: 1-page 85x55 mm business card with 3 mm bleed.
const makeStepRepeatSample = (): Uint8Array => {
  const trimW = mm(85)
  const trimH = mm(55)
  const bleed = mm(3)
  const mediaW = trimW + bleed * 2
  const mediaH = trimH + bleed * 2
  const ox = bleed
  const oy = bleed
  const m = 16

  const page = [
    rect(0, 0, mediaW, mediaH, '0.96 0.952 0.935'),
    // Dark left edge bleeding cleanly off the trim line.
    rect(0, 0, ox + 10, mediaH, '0.12 0.12 0.12'),
    // Subtle corner mark top-right.
    line(
      ox + trimW - m - 12,
      oy + trimH - m,
      ox + trimW - m,
      oy + trimH - m,
      '0.12 0.12 0.12',
      0.9,
    ),
    line(
      ox + trimW - m,
      oy + trimH - m - 12,
      ox + trimW - m,
      oy + trimH - m,
      '0.12 0.12 0.12',
      0.9,
    ),
    text('F1', 24, ox + 24, oy + trimH - 42, 'spusk', '0.08 0.08 0.08'),
    text(
      'F1',
      9.5,
      ox + 24,
      oy + trimH - 58,
      'imposition for print, right in the browser',
      '0.35 0.35 0.35',
    ),
    line(ox + 24, oy + 46, ox + trimW - m, oy + 46, '0.78 0.77 0.74', 0.5),
    text('F2', 7.5, ox + 24, oy + 28, 'spusk.volnenko.com', '0.12 0.12 0.12'),
    text('F2', 7, ox + 24, oy + 16, '85 x 55 MM  /  3 MM BLEED', '0.48 0.48 0.48'),
  ].join('\n')

  return buildPdf({ trimW, trimH, bleed, pages: [page] })
}

// 4. Cut & stack sample: 40 numbered 90x50 mm tickets (001-040).
const makeCutStackSample = (): Uint8Array => {
  const trimW = mm(90)
  const trimH = mm(50)
  const bleed = 0
  const m = 14
  const stubX = trimW - 68

  const pages = Array.from({ length: 40 }, (_, idx) => {
    const num = String(idx + 1).padStart(3, '0')
    return [
      rect(0, 0, trimW, trimH, '0.975 0.97 0.955'),
      strokeRect(4, 4, trimW - 8, trimH - 8, '0.2 0.2 0.2', 0.6),
      dashedLine(stubX, 8, stubX, trimH - 8, '0.55 0.55 0.55', 0.6),
      text('F2', 7.5, m, trimH - 22, 'SPUSK / CUT & STACK TICKET', '0.42 0.42 0.42'),
      text('F1', 30, m, trimH - 64, `No. ${num}`, '0.08 0.08 0.08'),
      text('F2', 7.5, m, 20, 'ADMIT ONE  /  90 x 50 MM', '0.45 0.45 0.45'),
      text('F2', 7, stubX + 10, trimH - 24, 'STUB', '0.48 0.48 0.48'),
      text('F1', 16, stubX + 10, trimH - 54, num, '0.08 0.08 0.08'),
      text('F2', 7, stubX + 10, 20, 'OF 040', '0.48 0.48 0.48'),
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
