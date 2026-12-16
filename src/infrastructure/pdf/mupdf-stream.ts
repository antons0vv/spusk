import * as mupdf from 'mupdf'
import type { DocumentSource } from '../../application/ports.js'

export type StreamHandle = ConstructorParameters<typeof mupdf.Stream>[0]

/** Synchronously reads a slice of a `Blob`. Replaced in tests outside Web Workers. */
export type BlobSliceReader = (slice: Blob) => Uint8Array

/**
 * Coalescing window for `Blob` reads. MuPDF pulls in small chunks (typically 8 KiB);
 * reading a megabyte at a time keeps sequential export fast while capping memory at 1 MiB.
 */
export const BLOB_CACHE_BYTES = 1024 * 1024

const createSyncBlobReader = (): BlobSliceReader => {
  if (typeof FileReaderSync === 'undefined') {
    throw new Error('streaming a Blob requires a Web Worker with FileReaderSync')
  }
  const reader = new FileReaderSync()
  return (slice) => new Uint8Array(reader.readAsArrayBuffer(slice))
}

const bytesHandle = (bytes: Uint8Array): StreamHandle => ({
  fileSize: () => bytes.byteLength,
  read(memory, offset, length, position) {
    if (position < 0 || position >= bytes.byteLength || length <= 0) return 0
    const count = Math.min(length, bytes.byteLength - position)
    memory.set(bytes.subarray(position, position + count), offset)
    return count
  },
  close() {},
})

const blobHandle = (blob: Blob, readSlice: BlobSliceReader, cacheBytes: number): StreamHandle => {
  let cache: Uint8Array | null = null
  let cacheStart = 0

  // A JS exception unwinding out of MuPDF's stream callback bypasses fz_try/fz_catch and leaks
  // frames on MuPDF's internal exception stack. Returning -1 reports the I/O failure cleanly in C.
  const tryReadSlice = (start: number, end: number): Uint8Array | null => {
    try {
      return readSlice(blob.slice(start, end))
    } catch {
      return null
    }
  }

  return {
    fileSize: () => blob.size,
    read(memory, offset, length, position) {
      if (position < 0 || position >= blob.size || length <= 0) return 0
      const want = Math.min(length, blob.size - position)

      // Oversized reads bypass the sliding window so they do not hold a large cache afterwards.
      if (want > cacheBytes) {
        const direct = tryReadSlice(position, position + want)
        if (direct === null) return -1
        const count = Math.min(want, direct.byteLength)
        memory.set(direct.subarray(0, count), offset)
        return count
      }

      if (
        cache !== null &&
        position >= cacheStart &&
        position + want <= cacheStart + cache.byteLength
      ) {
        const rel = position - cacheStart
        memory.set(cache.subarray(rel, rel + want), offset)
        return want
      }

      const end = Math.min(blob.size, position + cacheBytes)
      const next = tryReadSlice(position, end)
      if (next === null) return -1
      cache = next
      cacheStart = position
      const count = Math.min(want, cache.byteLength)
      memory.set(cache.subarray(0, count), offset)
      return count
    },
    close() {
      cache = null
    },
  }
}

/**
 * Builds a MuPDF stream handle over a `Uint8Array` or `Blob`. Opening through a stream keeps
 * the source bytes out of the 32-bit wasm heap.
 */
export const streamHandleFor = (
  source: DocumentSource,
  readSlice?: BlobSliceReader,
  cacheBytes = BLOB_CACHE_BYTES,
): StreamHandle => {
  if (source instanceof Uint8Array) return bytesHandle(source)
  return blobHandle(source, readSlice ?? createSyncBlobReader(), cacheBytes)
}

/** Opens a PDF document over an existing stream handle and releases the JS wrapper right away. */
export const openStream = (handle: StreamHandle): mupdf.Document => {
  const stream = new mupdf.Stream(handle)
  try {
    return mupdf.Document.openDocument(stream, 'application/pdf')
  } finally {
    // openDocument retains the underlying fz_stream when it succeeds; dropping our handle
    // here guarantees the stream table entry is released as soon as the document closes (or
    // immediately if openDocument threw).
    stream.destroy()
  }
}
