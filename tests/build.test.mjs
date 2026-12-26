import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {build, verifyRelease} from '../tools/build.mjs'

const digest = body => createHash('sha256').update(body).digest('hex')
const selected = ['ambient-clock.js','controls.css','frames.js','interface.css']

// Synthetic releases let the entire suite run without credentials, network or a UI checkout.
function fixture(alter = () => {}) {
  const files = {'controls-demo.html':Buffer.from('demo')}
  const version = '1.2.3'
  function asset(name) {
    const body = files[name] = Buffer.from('fixture/' + name)
    return {bytes:body.length,sha256:digest(body)}
  }
  function manifest(name, data) {
    const info = {schema:1,name:'vivia-ui',version,...data}
    alter(name, info)
    files[name] = Buffer.from(JSON.stringify(info))
  }
  const entries = names => Object.fromEntries(names.map(name => [name,asset(name)]))
  manifest('manifest.json', {file:'interface.css',...asset('interface.css')})
  manifest('runtime.json', {assets:entries(['ambient-clock.js','frames.js','fullscreen.js'])})
  manifest('controls.json', {assets:entries(['control.js','control.css','controls.css'])})
  const sha256 = Object.fromEntries(Object.entries(files).map(([k,v]) => [k,digest(v)]))
  files.SHA256SUMS = Buffer.from(Object.entries(sha256).map(([name,hash]) => hash+'  '+name+'\n').join(''))
  sha256.SHA256SUMS = digest(files.SHA256SUMS)
  return {pin:{version,commit:'a'.repeat(40),sha256},files,get:url=>files[url.split('/').at(-1)]}
}

test('the offline build copies static files and only the four used UI assets', async t => {
  const root = mkdtempSync(join(tmpdir(),'vivia-lp-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const {pin,files} = fixture()
  const src = join(root,'src'), dist = join(root,'dist')
  const mirror = join(root,'mirror'), release = join(mirror,'v'+pin.version)
  mkdirSync(join(src,'images'),{recursive:true})
  mkdirSync(release,{recursive:true})
  writeFileSync(join(root,'ui.lock.json'),JSON.stringify(pin))
  writeFileSync(join(src,'index.html'),'first')
  writeFileSync(join(src,'images','icon.svg'),'<svg/>')
  for (const [name,body] of Object.entries(files)) writeFileSync(join(release,name),body)
  const result = await build(root,mirror)
  assert.equal(result.verified,12)
  assert.deepEqual(readdirSync(dist).sort(),['images','index.html','ui'])
  assert.deepEqual(readdirSync(join(dist,'ui')).sort(),selected)
  assert.equal(readFileSync(join(dist,'images','icon.svg'),'utf8'),'<svg/>')
  for (const name of selected) assert.deepEqual(readFileSync(join(dist,'ui',name)), files[name])

  writeFileSync(join(src,'index.html'),'second')
  for (const [name,original] of Object.entries(files)) {
    writeFileSync(join(release,name),'tampered')
    await assert.rejects(build(root,mirror),/integrity/)
    assert.equal(readFileSync(join(dist,'index.html'),'utf8'),'first')
    writeFileSync(join(release,name),original)
  }
  mkdirSync(join(src,'ui'))
  await assert.rejects(build(root,mirror),/reserved/)
  assert.equal(readFileSync(join(dist,'index.html'),'utf8'),'first')
  rmSync(join(src,'ui'),{recursive:true})
  rmSync(join(src,'images'),{recursive:true})
  await build(root,mirror)
  assert.equal(readFileSync(join(dist,'index.html'),'utf8'),'second')
  assert.deepEqual(readdirSync(dist).sort(),['index.html','ui'])
})

test('a release is checked against all three descriptors at the exact commit', async () => {
  const {pin,get} = fixture()
  const seen = []
  const result = await verifyRelease(pin,null,url=>{seen.push(url);return get(url)})
  assert.deepEqual(Object.keys(result).sort(),selected)
  const raw = 'https://raw.githubusercontent.com/yamaguchiyoshito/vivia-ui/'+pin.commit+'/'
  for (const file of ['packages/tokens/manifest.json','runtime.json','controls.json']) {
    assert.ok(seen.includes(raw+file))
    await assert.rejects(verifyRelease(pin,null,url=>url===raw+file ? Buffer.from('other') : get(url)), /commit mismatch/)
  }
  for (const file of Object.keys(pin.sha256)) {
    assert.ok(seen.includes('https://github.com/yamaguchiyoshito/vivia-ui/releases/download/v1.2.3/'+file))
  }
})

test('aliases and extra paths cannot trigger requests', async () => {
  const {pin} = fixture()
  let requests = 0
  for (const change of [{version:'latest'},{version:'^0.3.0'},{commit:'main'},
    {sha256:{...pin.sha256,'../other.js':'0'.repeat(64)}}]) {
    await assert.rejects(verifyRelease({...pin,...change},null,()=>{requests++}),assert.AssertionError)
  }
  assert.equal(requests,0)
})

test('matching hashes do not excuse inconsistent metadata or checksums', async () => {
  for (const alter of [
    info=>{info.version='9.9.9'},
    info=>{info.assets['frames.js'].bytes++},
    info=>{info.assets['frames.js'].sha256='0'.repeat(64)},
    info=>{info.assets['another.js']={}}
  ]) {
    const {pin,get} = fixture((name,info)=>{if (name==='runtime.json') alter(info)})
    await assert.rejects(verifyRelease(pin,null,get),/manifest/)
  }
  const {pin,files,get} = fixture()
  files.SHA256SUMS = Buffer.from('invalid')
  pin.sha256.SHA256SUMS = digest(files.SHA256SUMS)
  await assert.rejects(verifyRelease(pin,null,get),/invalid SHA256SUMS/)
})
