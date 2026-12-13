import { describe, expect, it } from 'vitest'
import worker from '../worker.js'

const assets = {
  fetch: async (request: Request) => new Response(`asset:${new URL(request.url).pathname}`),
}

describe('worker host redirect', () => {
  it('301-redirects tools.volnenko.com to spusk.volnenko.com keeping path and query', async () => {
    const response = await worker.fetch(new Request('https://tools.volnenko.com/guide?ref=hn'), {
      ASSETS: assets,
    })
    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://spusk.volnenko.com/guide?ref=hn')
  })

  it('redirects root of tools.volnenko.com to https://spusk.volnenko.com/', async () => {
    const response = await worker.fetch(new Request('http://tools.volnenko.com/'), {
      ASSETS: assets,
    })
    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://spusk.volnenko.com/')
  })

  it('strips trailing slash on non-root legacy redirect to avoid a second hop', async () => {
    const response = await worker.fetch(new Request('https://tools.volnenko.com/booklet/'), {
      ASSETS: assets,
    })
    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://spusk.volnenko.com/booklet')
  })

  it('serves static assets on spusk.volnenko.com', async () => {
    const response = await worker.fetch(new Request('https://spusk.volnenko.com/robots.txt'), {
      ASSETS: assets,
    })
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('asset:/robots.txt')
  })
})
