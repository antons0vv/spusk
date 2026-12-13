import type { SchemeKind } from '../application/settings.js'

export const SITE_ORIGIN = 'https://spusk.volnenko.com'

export type RouteInfo = {
  readonly path: '/' | '/booklet' | '/n-up' | '/step-and-repeat' | '/cut-and-stack'
  readonly file: string
  readonly canonical: string
  readonly scheme: SchemeKind
  readonly navLabel?: string
  readonly title: string
  readonly description: string
  readonly h1: string
  readonly body: readonly string[]
  readonly noscript: string
  readonly sample: { readonly path: string; readonly name: string }
}

const HOME_ROUTE: RouteInfo = {
  path: '/',
  file: 'index.html',
  canonical: `${SITE_ORIGIN}/`,
  scheme: 'booklet',
  title: 'spusk — free pdf imposition online, in your browser',
  description:
    'free pdf imposition in the browser: booklets with creep, n-up, step and repeat, cut and stack, bleed and crop marks. open source, zero uploads.',
  h1: 'pdf imposition in the browser',
  body: [
    'arrange pdf pages onto press sheets for print: saddle-stitch booklets, n-up grids, step and repeat layouts, and cut and stack piles. set sheet format, margins, gaps, bleed from the bleedbox, and crop, fold or registration marks with a live preview of every side.',
    'everything runs locally on your computer using mupdf in webassembly. files are never uploaded anywhere, there are no page limits, and the source code is free and open source under agpl-3.0.',
  ],
  noscript:
    'spusk: free pdf imposition in the browser (booklets, n-up, step and repeat, cut and stack). enable javascript to run it locally.',
  sample: { path: '/samples/booklet.pdf', name: 'sample-booklet.pdf' },
}

export const ROUTES: readonly RouteInfo[] = [
  HOME_ROUTE,
  {
    path: '/booklet',
    file: 'booklet.html',
    canonical: `${SITE_ORIGIN}/booklet`,
    scheme: 'booklet',
    navLabel: 'booklet',
    title: 'booklet maker for pdf — saddle-stitch imposition · spusk',
    description:
      'turn a pdf into a printable saddle-stitch booklet: pages reordered into spreads, signatures, creep, fold and crop marks. free, in the browser, no upload.',
    h1: 'booklet maker: saddle-stitch imposition',
    body: [
      'turn any pdf into a printable saddle-stitch booklet or zine. pages are paired from outside in so double-sided sheets fold straight into reading order, with automatic blank padding when the page count is not a multiple of four.',
      'split thicker books into signatures of 4, 8, 16 or 32 pages, pick left, right or top binding, and add creep compensation per sheet so inner pages stay aligned after trimming. configure bleed, automatic sheet size, and crop, fold or registration marks locally with no upload.',
    ],
    noscript:
      'spusk booklet maker: saddle-stitch pdf imposition with signatures, creep, fold and crop marks in the browser. enable javascript to run it.',
    sample: { path: '/samples/booklet.pdf', name: 'sample-booklet.pdf' },
  },
  {
    path: '/n-up',
    file: 'n-up.html',
    canonical: `${SITE_ORIGIN}/n-up`,
    scheme: 'nup',
    navLabel: 'n-up',
    title: 'n-up pdf — multiple pages per sheet · spusk',
    description:
      'put 2, 4, 8 or any rows × columns of pdf pages on one sheet, with gaps, bleed and crop marks. free, in the browser, no upload.',
    h1: 'n-up: several pages on one sheet',
    body: [
      'place 2, 4, 8 or any rows × columns of sequential pdf pages onto a single sheet for handouts, postcards, proofs, or mini prints. fill cells across rows or down columns and optionally align mixed page sizes.',
      'choose a4, sra4, a3, sra3, custom millimeters, or let auto pick the tightest sheet. set margins, cell gaps, per-edge bleed clipping, and crop or registration marks with a live preview of every sheet — all processed privately in your browser.',
    ],
    noscript:
      'spusk n-up pdf: arrange multiple pdf pages per sheet with gaps, bleed and crop marks in the browser. enable javascript to run it.',
    sample: { path: '/samples/n-up.pdf', name: 'sample-n-up.pdf' },
  },
  {
    path: '/step-and-repeat',
    file: 'step-and-repeat.html',
    canonical: `${SITE_ORIGIN}/step-and-repeat`,
    scheme: 'stepRepeat',
    navLabel: 'step & repeat',
    title: 'step and repeat pdf — business cards, labels, stickers · spusk',
    description:
      'repeat one design across a sheet for business cards, labels and stickers, with bleed, crop marks and automatic sheet size. free, in the browser, no upload.',
    h1: 'step and repeat: cards, labels, stickers',
    body: [
      'tile a single design across a press sheet for business cards on a3 or sra3, stickers, tags, labels, and postcards. set the rows × columns grid and number of copies, or drop a multi-page file to repeat each design in sequence.',
      'each source page is reused once as a pdf form xobject so exported files stay fast and compact. bleed is clipped cleanly at half the gap between neighboring cards, with crop and registration marks computed directly from cell edges — free and local with no upload.',
    ],
    noscript:
      'spusk step and repeat pdf: tile business cards, labels and stickers across a press sheet with bleed and crop marks. enable javascript to run it.',
    sample: { path: '/samples/step-and-repeat.pdf', name: 'sample-step-and-repeat.pdf' },
  },
  {
    path: '/cut-and-stack',
    file: 'cut-and-stack.html',
    canonical: `${SITE_ORIGIN}/cut-and-stack`,
    scheme: 'cutStack',
    navLabel: 'cut & stack',
    title: 'cut and stack imposition — numbered tickets · spusk',
    description:
      'impose numbered tickets, vouchers and cards so the stacks come out in order after one guillotine cut. free, in the browser, no upload.',
    h1: 'cut and stack: numbered tickets in order',
    body: [
      'impose numbered tickets, raffle stubs, vouchers, certificates, and sequential cards for guillotine cutting. instead of ordering pages across one sheet, pages run vertically down through the stack.',
      'slice the printed pile once along your rows × columns grid and stack the cut piles on top of one another to keep every item in exact numeric order without hand sorting. control margins, gaps, bleed, and crop marks locally in your browser with zero uploads.',
    ],
    noscript:
      'spusk cut and stack pdf imposition: arrange numbered tickets and vouchers so cut stacks stay in order. enable javascript to run it.',
    sample: { path: '/samples/cut-and-stack.pdf', name: 'sample-cut-and-stack.pdf' },
  },
]

export const SCHEME_ROUTES: readonly RouteInfo[] = ROUTES.filter((r) => r.navLabel !== undefined)

const normalizePath = (pathname: string): string => {
  const clean = pathname.replace(/\/+$/, '')
  return clean === '' ? '/' : clean
}

export const routeForPath = (pathname: string): RouteInfo => {
  const normalized = normalizePath(pathname)
  return ROUTES.find((r) => r.path === normalized) ?? HOME_ROUTE
}

export const routeForScheme = (scheme: SchemeKind): RouteInfo =>
  SCHEME_ROUTES.find((r) => r.scheme === scheme) ?? HOME_ROUTE
