import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const root = new URL('../', import.meta.url)
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as { scripts: Record<string, string> }
const npmrc = readFileSync(new URL('.npmrc', root), 'utf8')

test('the production build provisions fonts explicitly', () => {
  // .npmrc sets ignore-scripts=true, so npm does not run a "prebuild" hook.
  assert.match(npmrc, /^ignore-scripts=true$/m)
  assert.match(pkg.scripts.build, /\bnpm run fonts:prepare\b/)
})

test('the container build runs the raster smoke check', () => {
  const dockerfile = readFileSync(new URL('Dockerfile', root), 'utf8')
  assert.match(dockerfile, /npm run build && npm run smoke:render/)
})
