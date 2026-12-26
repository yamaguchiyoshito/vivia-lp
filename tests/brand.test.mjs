import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

// vivia-design-system v0.26.0 · assets/registry.json
test('brand originals have the approved colors and geometry', () => {
  const files = {
    'concept-symbol-ivory.svg':'17a4d035297bdad97bbfb516e6c2e552c0548aa3838b98c1d035dcd5f6044a07',
    'favicon.svg':'69212aead3ac9a3ba98c2510c9223fceb6991684cda2ec987d3cd2d7abc7acd0'
  }
  for (const [name,sha] of Object.entries(files)) {
    const bytes = readFileSync('src/'+name)
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha,name)
  }
})
