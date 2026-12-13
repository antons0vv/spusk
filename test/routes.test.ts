import { existsSync, readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { EnginePort } from '../src/application/ports.js'
import { App, EmptyApp } from '../src/presentation/app.js'
import { ROUTES, routeForPath, routeForScheme, SCHEME_ROUTES } from '../src/presentation/routes.js'
import { createAppStore } from '../src/presentation/store.js'

const stubEngine: EnginePort = {
  open: async () => ({ ok: false, error: { kind: 'Aborted' } }),
  authenticate: async () => ({ ok: false, error: { kind: 'Aborted' } }),
  close: async () => {},
  render: async () => ({ ok: false, error: { kind: 'Aborted' } }),
  write: async () => ({ ok: false, error: { kind: 'Aborted' } }),
  reset: () => {},
}

describe('routes and sitemap', () => {
  it('defines five unique routes with no trailing slashes on scheme paths', () => {
    expect(ROUTES).toHaveLength(5)
    expect(SCHEME_ROUTES).toHaveLength(4)
    expect(new Set(ROUTES.map((r) => r.path)).size).toBe(5)
    expect(new Set(ROUTES.map((r) => r.title)).size).toBe(5)
    expect(new Set(ROUTES.map((r) => r.description)).size).toBe(5)
    expect(new Set(ROUTES.map((r) => r.h1)).size).toBe(5)
    for (const route of ROUTES) {
      expect(route.description.length).toBeLessThanOrEqual(160)
    }
    for (const route of SCHEME_ROUTES) {
      expect(route.path.endsWith('/')).toBe(false)
      expect(route.canonical.endsWith('/')).toBe(false)
    }
  })

  it('keeps pre-rendered EmptyApp byte-for-byte identical to initial App render', () => {
    for (const route of ROUTES) {
      const app = createAppStore(stubEngine, { scheme: route.scheme })
      const prerendered = renderToString(createElement(EmptyApp, { route }))
      const hydrated = renderToString(createElement(App, { app, route }))
      expect(prerendered).toBe(hydrated)
    }
  })

  it('resolves scheme paths with or without trailing slash and maps every scheme', () => {
    expect(routeForPath('/').path).toBe('/')
    expect(routeForPath('/booklet').scheme).toBe('booklet')
    expect(routeForPath('/booklet/').path).toBe('/booklet')
    expect(routeForPath('/n-up').scheme).toBe('nup')
    expect(routeForPath('/step-and-repeat').scheme).toBe('stepRepeat')
    expect(routeForPath('/cut-and-stack').scheme).toBe('cutStack')
    expect(routeForPath('/unknown').path).toBe('/')

    expect(routeForScheme('booklet').path).toBe('/booklet')
    expect(routeForScheme('nup').path).toBe('/n-up')
    expect(routeForScheme('stepRepeat').path).toBe('/step-and-repeat')
    expect(routeForScheme('cutStack').path).toBe('/cut-and-stack')
  })

  it('ships every referenced static sample PDF in public/', () => {
    for (const route of ROUTES) {
      expect(existsSync(`public${route.sample.path}`)).toBe(true)
    }
  })

  it('lists all five canonical URLs in public/sitemap.xml', () => {
    const sitemap = readFileSync('public/sitemap.xml', 'utf8')
    const locs = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1])
    expect(locs).toEqual(ROUTES.map((r) => r.canonical))
  })
})
