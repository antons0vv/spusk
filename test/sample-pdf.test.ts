import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileBleed } from '../src/domain/bleed.js'
import { toMm } from '../src/domain/units.js'
import { MupdfReader } from '../src/infrastructure/pdf/mupdf-reader.js'

const SAMPLES = [
  { path: 'public/samples/booklet.pdf', pages: 16, w: 148, h: 210, bleed: 3 },
  { path: 'public/samples/n-up.pdf', pages: 8, w: 105, h: 148, bleed: 3 },
  { path: 'public/samples/step-and-repeat.pdf', pages: 1, w: 85, h: 55, bleed: 3 },
  { path: 'public/samples/cut-and-stack.pdf', pages: 40, w: 90, h: 50, bleed: 0 },
] as const

describe('static sample PDFs', () => {
  for (const sample of SAMPLES) {
    it(`${sample.path} opens with ${sample.pages} pages (${sample.w}×${sample.h} mm, ${sample.bleed} mm bleed)`, () => {
      const bytes = new Uint8Array(readFileSync(sample.path))
      const reader = new MupdfReader()
      const opened = reader.open(bytes)
      expect(opened.ok).toBe(true)
      if (!opened.ok) return
      const { info, handle } = opened.value
      expect(info.pages).toHaveLength(sample.pages)
      const first = info.pages[0]
      expect(first).toBeDefined()
      if (first !== undefined) {
        expect(toMm(first.trim.w)).toBeCloseTo(sample.w, 0)
        expect(toMm(first.trim.h)).toBeCloseTo(sample.h, 0)
      }
      expect(toMm(fileBleed(info))).toBeCloseTo(sample.bleed, 1)
      reader.close(handle)
    })
  }
})
