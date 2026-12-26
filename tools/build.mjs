import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const project = fileURLToPath(new URL('../', import.meta.url))
const repo = 'yamaguchiyoshito/vivia-ui'
const manifests = {
  'manifest.json': ['interface.css'],
  'runtime.json': ['ambient-clock.js', 'frames.js', 'fullscreen.js'],
  'controls.json': ['control.js', 'control.css', 'controls.css']
}
const descriptors = Object.keys(manifests)
const payload = [...descriptors, ...Object.values(manifests).flat(), 'controls-demo.html']
const published = ['interface.css', 'controls.css', 'ambient-clock.js', 'frames.js']

async function download(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(30000)})
  if (!response.ok) throw Error('HTTP ' + response.status + ' for ' + url)
  return Buffer.from(await response.arrayBuffer())
}

// Fetch only known filenames. The release cannot supply arbitrary download paths.
export async function verifyRelease({version, commit, sha256}, from, get = download) {
  assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
  assert.match(commit, /^[a-f0-9]{40}$/)
  const expected = [...payload, 'SHA256SUMS']
  assert.deepEqual(Object.keys(sha256).sort(), expected.sort(), 'unexpected release files')
  const tag = 'v' + version
  const files = {}
  await Promise.all(expected.map(async name => {
    const body = from ? readFileSync(join(from, tag, name))
      : await get('https://github.com/' + repo + '/releases/download/' + tag + '/' + name)
    const digest = createHash('sha256').update(body).digest('hex')
    assert.equal(digest, sha256[name], tag + ' integrity: ' + name)
    files[name] = body
  }))
  const sums = payload.map(name => sha256[name] + '  ' + name)
  assert.deepEqual(files.SHA256SUMS.toString().trimEnd().split('\n').sort(), sums.sort(), 'invalid SHA256SUMS')

  for (const name of descriptors) {
    if (!from) {
      const path = name === 'manifest.json' ? 'packages/tokens/manifest.json' : name
      const source = await get('https://raw.githubusercontent.com/' + repo + '/' + commit + '/' + path)
      assert.deepEqual(source, files[name], 'commit mismatch: ' + name)
    }
    const info = JSON.parse(files[name])
    assert.equal(info.name, 'vivia-ui')
    assert.equal(info.schema, 1)
    assert.equal(info.version, version, 'manifest version: ' + name)
    const entries = name === 'manifest.json' ? {[info.file]:info} : info.assets
    assert.deepEqual(Object.keys(entries).sort(), [...manifests[name]].sort(), 'manifest files: ' + name)
    for (const file of manifests[name]) {
      assert.equal(entries[file].bytes, files[file].length, 'manifest size: ' + file)
      assert.equal(entries[file].sha256, sha256[file], 'manifest digest: ' + file)
    }
  }
  return Object.fromEntries(published.map(name => [name,files[name]]))
}

export async function build(root, from) {
  const pin = JSON.parse(readFileSync(join(root, 'ui.lock.json')))
  const files = await verifyRelease(pin, from)
  const temp = mkdtempSync(join(root, '.build-'))
  const next = join(temp, 'next'), previous = join(temp, 'previous')
  const dist = join(root, 'dist'), src = join(root, 'src')
  try {
    // A local override under src/ui, or a link to another checkout, cannot be published.
    cpSync(src, next, {recursive:true, filter(path) {
      const item = lstatSync(path)
      assert.ok(item.isFile() || item.isDirectory(), 'unsupported source entry: ' + path)
      assert.notEqual(path, join(src, 'ui'), 'src/ui is reserved for the pinned release')
      return true
    }})
    assert.ok(lstatSync(join(next, 'index.html')).isFile(), 'missing index.html')
    mkdirSync(join(next, 'ui'))
    for (const [name, bytes] of Object.entries(files)) writeFileSync(join(next, 'ui', name), bytes)
    if (existsSync(dist)) renameSync(dist, previous)
    try {
      renameSync(next, dist)
    } catch (error) {
      if (existsSync(previous)) renameSync(previous, dist)
      throw error
    }
  } finally {
    rmSync(temp, {recursive:true, force:true})
  }
  return {version: pin.version, verified:Object.keys(pin.sha256).length, published}
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  assert.ok(!args.length || (args.length === 2 && args[0] === '--from' && args[1]),
    'Usage: node tools/build.mjs [--from <mirror>]')
  console.log('VERIFIED_UI', await build(project, args[1]))
}
