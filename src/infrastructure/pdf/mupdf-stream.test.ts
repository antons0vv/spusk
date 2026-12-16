import { describe, expect, it } from 'vitest'
import { makeNumberedPdf } from '../../../test/fixtures/make-pdf.js'
import { type BlobSliceReader, openStream, streamHandleFor } from './mupdf-stream.js'

/** Test-only Blob subclass that exposes sliced byte ranges synchronously outside Web Workers. */
class SyncBlob extends Blob {
  constructor(private readonly backing: Uint8Array<ArrayBuffer>) {
    super([backing])
  }

  override slice(start = 0, end = this.backing.byteLength, contentType?: string): Blob {
    const lo = Math.max(0, Math.min(this.backing.byteLength, start))
    const hi = Math.max(lo, Math.min(this.backing.byteLength, end))
    void contentType
    return new SyncBlob(this.backing.subarray(lo, hi))
  }

  rawBytes(): Uint8Array<ArrayBuffer> {
    return this.backing
  }
}

const sliceReaderOver = (
  data: Uint8Array<ArrayBuffer>,
): { read: BlobSliceReader; calls: number[] } => {
  const calls: number[] = []
  const read: BlobSliceReader = (slice) => {
    calls.push(slice.size)
    if (slice instanceof SyncBlob) return slice.rawBytes()
    return data.subarray(0, slice.size)
  }
  return { read, calls }
}

describe('mupdf stream handle', () => {
  it('reads byte ranges from a Uint8Array and clamps at EOF', () => {
    const src = Uint8Array.from([10, 20, 30, 40, 50])
    const handle = streamHandleFor(src)
    expect(handle.fileSize()).toBe(5)

    const dst = new Uint8Array(8)
    expect(handle.read(dst, 2, 3, 1)).toBe(3)
    expect([...dst]).toEqual([0, 0, 20, 30, 40, 0, 0, 0])

    expect(handle.read(dst, 0, 10, 3)).toBe(2)
    expect([...dst.subarray(0, 2)]).toEqual([40, 50])

    expect(handle.read(dst, 0, 4, 5)).toBe(0)
    expect(handle.read(dst, 0, 4, -1)).toBe(0)
    expect(handle.read(dst, 0, 0, 0)).toBe(0)
    handle.close()
  })

  it('coalesces sequential Blob reads into cache-sized chunks', () => {
    const src = Uint8Array.from({ length: 32 }, (_, i) => i)
    const blob = new SyncBlob(src)
    const { read, calls } = sliceReaderOver(src)
    const handle = streamHandleFor(blob, read, 16)

    const dst = new Uint8Array(32)
    // Four 4-byte sequential reads fit inside one 16-byte cache window.
    expect(handle.read(dst, 0, 4, 0)).toBe(4)
    expect(handle.read(dst, 4, 4, 4)).toBe(4)
    expect(handle.read(dst, 8, 4, 8)).toBe(4)
    expect(handle.read(dst, 12, 4, 12)).toBe(4)
    expect(calls).toEqual([16])
    expect([...dst.subarray(0, 16)]).toEqual([...src.subarray(0, 16)])

    // Stepping past the window loads the next 16-byte chunk.
    expect(handle.read(dst, 16, 4, 16)).toBe(4)
    expect(calls).toEqual([16, 16])

    // Seeking backwards refills at the new position.
    expect(handle.read(dst, 0, 4, 2)).toBe(4)
    expect([...dst.subarray(0, 4)]).toEqual([2, 3, 4, 5])
    expect(calls).toEqual([16, 16, 16])

    handle.close()
  })

  it('bypasses the sliding cache for reads larger than the cache window', () => {
    const src = Uint8Array.from({ length: 40 }, (_, i) => i)
    const blob = new SyncBlob(src)
    const { read, calls } = sliceReaderOver(src)
    const handle = streamHandleFor(blob, read, 8)

    const dst = new Uint8Array(24)
    expect(handle.read(dst, 0, 20, 5)).toBe(20)
    expect([...dst.subarray(0, 20)]).toEqual([...src.subarray(5, 25)])
    expect(calls).toEqual([20])

    // A later small read still fetches a cache-sized window, not the oversized buffer.
    expect(handle.read(dst, 0, 4, 5)).toBe(4)
    expect(calls).toEqual([20, 8])
    handle.close()
  })

  it('opens a PDF through a Blob-backed stream without copying it into wasm', () => {
    const pdfBytes = new Uint8Array(makeNumberedPdf({ pageCount: 3, width: 300, height: 400 }))
    const blob = new SyncBlob(pdfBytes)
    const { read, calls } = sliceReaderOver(pdfBytes)
    const doc = openStream(streamHandleFor(blob, read, 4096)).asPDF()
    if (doc === null) throw new Error('expected PDFDocument')
    expect(doc.countPages()).toBe(3)
    expect(calls.length).toBeGreaterThan(0)
    doc.destroy()
  })

  it('converts Blob read errors to -1 without corrupting MuPDF exception state', () => {
    const blob = new SyncBlob(new Uint8Array(64))
    const failingRead: BlobSliceReader = () => {
      throw new Error('NotReadableError')
    }
    const handle = streamHandleFor(blob, failingRead, 16)
    const dst = new Uint8Array(32)
    // Both cached and oversized direct-read paths report -1 instead of throwing.
    expect(handle.read(dst, 0, 4, 0)).toBe(-1)
    expect(handle.read(dst, 0, 32, 0)).toBe(-1)
    handle.close()

    // Repeated read failures through MuPDF must not leak C fz_try frames (stack depth is 256).
    for (let i = 0; i < 300; i += 1) {
      expect(() => openStream(streamHandleFor(blob, failingRead, 16))).toThrow()
    }

    const validPdf = new Uint8Array(makeNumberedPdf({ pageCount: 2, width: 300, height: 400 }))
    const doc = openStream(streamHandleFor(validPdf)).asPDF()
    if (doc === null) throw new Error('expected PDFDocument')
    expect(doc.countPages()).toBe(2)
    doc.destroy()
  })
})
