import { readFileSync, writeFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { EmptyApp, NotFoundPage } from '../src/presentation/app.js'
import { ROUTES, type RouteInfo, SITE_ORIGIN } from '../src/presentation/routes.js'

const template = readFileSync('dist/index.html', 'utf8')

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

const APP_ID = `${SITE_ORIGIN}/#app`

const AUTHOR = {
  '@type': 'Person',
  name: 'Anton Volnenko',
  url: 'https://github.com/antons0vv',
} as const

const WEB_APP_NODE = {
  '@type': 'WebApplication',
  '@id': APP_ID,
  name: 'spusk',
  url: `${SITE_ORIGIN}/`,
  description:
    'Free browser-based PDF imposition tool: saddle-stitch booklets with signatures and creep, n-up, step and repeat, cut and stack, bleed, and crop, fold and registration marks. Files are processed locally via MuPDF WebAssembly and never uploaded.',
  applicationCategory: 'DesignApplication',
  operatingSystem: 'Any',
  browserRequirements: 'Requires a modern browser with WebAssembly',
  inLanguage: 'en',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  license: 'https://www.gnu.org/licenses/agpl-3.0.html',
  screenshot: `${SITE_ORIGIN}/og.png`,
  featureList: [
    'Saddle-stitch booklet imposition with signatures (4, 8, 16, 32 or all), left/right/top binding, and creep compensation',
    'N-up imposition with custom rows × columns grid and across/down fill order',
    'Step and repeat imposition with copy count and shared PDF form XObjects',
    'Cut and stack imposition for numbered tickets and sequential cards',
    'Automatic sheet selection (A4, SRA4, A3, SRA3) or custom millimeter dimensions',
    'Per-edge bleed clipping from BleedBox and automatic crop, fold and registration marks',
    '100% client-side processing in WebAssembly with zero file uploads',
  ],
  author: AUTHOR,
} as const

const SOURCE_NODE = {
  '@type': 'SoftwareSourceCode',
  name: 'spusk',
  codeRepository: 'https://github.com/antons0vv/spusk',
  programmingLanguage: 'TypeScript',
  license: 'https://www.gnu.org/licenses/agpl-3.0.html',
  targetProduct: { '@id': APP_ID },
  author: AUTHOR,
} as const

const jsonLdFor = (route: RouteInfo): string => {
  const graph: readonly Record<string, unknown>[] =
    route.path === '/'
      ? [WEB_APP_NODE, SOURCE_NODE]
      : [
          {
            '@type': 'WebPage',
            url: route.canonical,
            name: route.title,
            description: route.description,
            inLanguage: 'en',
            mainEntity: { '@id': APP_ID },
          },
          WEB_APP_NODE,
          SOURCE_NODE,
        ]
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll(
    '<',
    '\\u003c',
  )
}

const replaceRequired = (
  html: string,
  pattern: RegExp,
  replacement: string,
  label: string,
): string => {
  if (!pattern.test(html)) throw new Error(`prerender: could not find ${label} in dist/index.html`)
  return html.replace(pattern, () => replacement)
}

const renderRoute = (route: RouteInfo): string => {
  const title = escapeHtml(route.title)
  const description = escapeHtml(route.description)
  const canonical = escapeHtml(route.canonical)
  const bodyHtml = renderToString(createElement(EmptyApp, { route }))
  const ld = jsonLdFor(route)

  let html = template
  html = replaceRequired(html, /<title>[\s\S]*?<\/title>/, `<title>${title}</title>`, '<title>')
  html = replaceRequired(
    html,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
    `<meta name="description" content="${description}" />`,
    'meta description',
  )
  html = replaceRequired(
    html,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/,
    `<link rel="canonical" href="${canonical}" />`,
    'canonical link',
  )
  html = replaceRequired(
    html,
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/,
    `<meta property="og:url" content="${canonical}" />`,
    'og:url',
  )
  html = replaceRequired(
    html,
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/,
    `<meta property="og:title" content="${title}" />`,
    'og:title',
  )
  html = replaceRequired(
    html,
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
    `<meta property="og:description" content="${description}" />`,
    'og:description',
  )
  html = replaceRequired(
    html,
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    `<script type="application/ld+json">${ld}</script>`,
    'JSON-LD',
  )
  html = replaceRequired(
    html,
    /<div id="root">[\s\S]*?<\/div>/,
    `<div id="root">${bodyHtml}</div>`,
    '#root',
  )
  html = replaceRequired(
    html,
    /<noscript>[\s\S]*?<\/noscript>/,
    `<noscript>${escapeHtml(route.noscript)}</noscript>`,
    '<noscript>',
  )
  return html
}

const renderNotFound = (): string => {
  const styles = template.match(/<link rel="stylesheet"[^>]*>/g) ?? []
  const bodyHtml = renderToString(createElement(NotFoundPage))
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>nothing at this address · spusk</title>
    <meta name="robots" content="noindex" />
    <meta name="theme-color" content="#ffffff" />
    <link rel="icon" href="/favicon.ico" sizes="32x32" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    ${styles.join('\n    ')}
  </head>
  <body>
    <div id="root">${bodyHtml}</div>
  </body>
</html>
`
}

for (const route of ROUTES) {
  const outPath = `dist/${route.file}`
  writeFileSync(outPath, renderRoute(route))
  console.log(`prerendered ${outPath} (${route.canonical})`)
}

writeFileSync('dist/404.html', renderNotFound())
console.log('prerendered dist/404.html')
