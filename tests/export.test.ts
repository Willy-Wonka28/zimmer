import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderGif, encodeGif } from '../server/export/gif.ts'
import { renderMp4, isGif, isMp4 } from '../server/export/mp4.ts'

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

test('MP4 export is a real H.264 video', async () => {
  const mp4 = await renderMp4(STUB)
  assert.ok(Buffer.isBuffer(mp4))
  assert.ok(mp4.length > 2000)
  assert.equal(isMp4(mp4), true)
  assert.equal(mp4.toString('ascii', 4, 8), 'ftyp')
  // H.264 stsd entry and an actual compressed media payload are present.
  assert.ok(mp4.includes(Buffer.from('avc1')), 'has an avc1 sample entry')
  assert.ok(mp4.includes(Buffer.from('moov')), 'has a moov box')
  assert.ok(mp4.includes(Buffer.from('mdat')), 'has a media data box')
  assert.equal(mp4.includes(Buffer.from('codec=stub')), false)
})

test('MP4 rejects non-MP4 buffers', () => {
  assert.equal(isMp4(Buffer.from('not an mp4')), false)
  assert.equal(isGif(Buffer.from('not a gif')), false)
})

test('encodeGif rejects nothing but always returns a typed buffer', () => {
  const g = encodeGif([new Uint8Array(320 * 180)], 4, 0)
  assert.equal(isGif(g), true)
})
