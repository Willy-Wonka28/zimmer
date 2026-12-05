import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderGif, encodeGif } from '../src/server/export/gif.mjs'
import { renderMp4, isGif, isMp4 } from '../src/server/export/mp4.mjs'

const STUB = { values: [10, 14, 9, 22, 18, 31, 27] }

test('GIF export is non-empty and correctly typed', () => {
  const gif = renderGif(STUB)
  assert.ok(Buffer.isBuffer(gif))
  assert.ok(gif.length > 100)
  assert.equal(isGif(gif), true)
  assert.equal(gif.toString('ascii', 0, 6), 'GIF89a')
  // trailer
  assert.equal(gif[gif.length - 1], 0x3b)
})

test('GIF is deterministic for the same stub data', () => {
  assert.deepEqual(renderGif(STUB), renderGif(STUB))
})

test('GIF encoder handles the default (empty) stub', () => {
  const gif = renderGif({})
  assert.equal(isGif(gif), true)
  assert.ok(gif.length > 100)
})

test('MP4 export is non-empty and correctly typed', () => {
  const mp4 = renderMp4(STUB)
  assert.ok(Buffer.isBuffer(mp4))
  assert.ok(mp4.length > 20)
  assert.equal(isMp4(mp4), true)
  assert.equal(mp4.toString('ascii', 4, 8), 'ftyp')
  // box length header matches the total buffer.
  assert.equal(mp4.readUInt32BE(0), 32)
})

test('MP4 rejects non-MP4 buffers', () => {
  assert.equal(isMp4(Buffer.from('not an mp4')), false)
  assert.equal(isGif(Buffer.from('not a gif')), false)
})

test('encodeGif rejects nothing but always returns a typed buffer', () => {
  const g = encodeGif([new Uint8Array(320 * 180)], 4, 0)
  assert.equal(isGif(g), true)
})
