import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {serve} from './server.mjs'

const reader = 'https://yamaguchiyoshito.github.io/vivia-reader/'
const modes = ['shidoku','rain']
const failures = []
const browser = await chromium.launch({args:['--disable-gpu','--disable-partial-raster']})
const {base,close} = await serve()

async function open(width,javaScriptEnabled=true) {
  const page = await browser.newPage({
    viewport:{width,height:width===390 ? 844 : 900}, deviceScaleFactor:1,
    isMobile:width<1000, hasTouch:width<1000, javaScriptEnabled,
    locale:'ja-JP', reducedMotion:'reduce', serviceWorkers:'block'
  })
  page.setDefaultTimeout(6500)
  page.on('pageerror', error => failures.push(error.message))
  page.on('response', r => { if (r.status() >= 400) failures.push(r.url()) })
  // Never fetch Reader or product data. The browser itself resolves the hash.
  await page.context().route('**/*',route => {
    const req = route.request()
    if (req.url().startsWith(base)) return route.continue()
    if (req.isNavigationRequest() && req.url().split('#')[0] === reader) {
      return route.fulfill({contentType:'text/html',body:'<link rel="icon" href="data:,"><title>Reader stub</title>'})
    }
    failures.push(req.url())
    return route.abort()
  })
  await page.goto(base)
  return page
}

async function layout(page,width) {
  const [viewport,content] = await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth])
  assert.equal(viewport,width)
  assert.ok(content <= width,'horizontal overflow '+content+' > '+width+' at '+page.url())
}

async function activate(page,link,touch) {
  if (touch) return link.tap()
  // Reach the control with the keyboard, including after history restoration.
  for (let n=0;n<30;n++) {
    if (await link.evaluate(el=>el===document.activeElement && el.matches(':focus-visible'))) {
      assert.ok(await link.evaluate(el=>getComputedStyle(el).outlineStyle!=='none' ||
        getComputedStyle(el).boxShadow!=='none'),'keyboard focus needs a visible indicator')
      return page.keyboard.press('Enter')
    }
    await page.keyboard.press('Tab')
  }
  assert.fail('unreachable by Tab: '+await link.innerText())
}

const cta = (page,mode) => page.locator('.hero a[href="'+reader+'#'+mode+'"]').first()

async function check(width) {
  const page = await open(width)
  const touch = width<1000
  const motion = page.locator('#motion')
  const playing = value => page.locator('.hero[data-playing="'+value+'"]').waitFor({state:'attached'})
  assert.equal(await motion.count(),1)
  assert.ok(await motion.isHidden())
  assert.match(await page.locator('h1').innerText(),/五感/)
  const controls = await page.locator('a:not(.vv-skip),summary').all()
  for (const el of controls) {
    const box = await el.boundingBox()
    assert.ok(box.width>=44 && box.height>=44, 'target under 44px: '+await el.innerText())
  }
  const images = await page.locator('img').all()
  assert.ok(images.length)
  for (const image of images) {
    if (await image.isHidden()) continue
    await image.scrollIntoViewIfNeeded()
    await image.evaluate(img=>img.decode())
    assert.ok(await image.evaluate(img=>img.naturalWidth>0),await image.getAttribute('src'))
  }
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
  await layout(page,width)
  await page.screenshot({path:'evidence/lp-'+width+'.png',fullPage:true,animations:'disabled'})

  for (const id of ['concept','reader','capture']) {
    await activate(page,page.locator('header a[href="#'+id+'"]').first(),touch)
    await page.waitForURL(base+'#'+id)
    await page.waitForFunction(id=>{
      const rect = document.getElementById(id).getBoundingClientRect()
      return rect.top < innerHeight && rect.bottom > 0
    },id)
    await layout(page,width)
  }
  const summary = page.locator('#install > summary')
  await activate(page,summary,touch)
  await page.locator('#install[open]').waitFor()
  assert.match(await page.locator('#install').innerText(),/Chrome/)
  await layout(page,width)

  // Demonstrate that both exact published hashes work on tap and on Enter.
  for (const tap of touch ? [true,false] : [false]) {
    for (const mode of modes) {
      await activate(page,cta(page,mode),tap)
      await page.waitForURL(reader+'#'+mode)
      await page.goBack()
      assert.equal(page.url(),base+'#capture')
      await page.locator('.hero').waitFor({state:'attached'})
    }
  }

  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.goto(base)
  await motion.waitFor()
  await playing(true)
  const level = () => page.locator('.light').evaluate(el=>el.style.opacity)
  await page.waitForFunction(()=>document.querySelector('.light').style.opacity !== '')
  await page.waitForFunction(initial=>document.querySelector('.light').style.opacity !== initial,await level())
  await activate(page,motion,touch)
  await playing(false)
  const stopped = await level()
  await page.waitForTimeout(320)
  assert.equal(await level(),stopped)
  await activate(page,motion,touch)
  await playing(true)
  await page.evaluate(()=>window.scrollTo({top:document.body.scrollHeight,behavior:'instant'}))
  await playing(false)
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
  await playing(true)
  await page.emulateMedia({reducedMotion:'reduce'})
  await playing(false)
  await motion.waitFor({state:'hidden'})
  await page.close()
  console.log('PASS',width,'px: layout, artwork, links, back, keyboard, motion'+(touch?', touch':''))
}

try {
  mkdirSync('evidence',{recursive:true})
  for (const width of [390,768,1440]) await check(width)
  const page = await open(390,false)
  assert.ok(await page.locator('#motion').isHidden())
  for (const mode of modes) assert.ok(await cta(page,mode).isVisible())
  await page.locator('#install > summary').tap()
  await page.locator('#install[open]').waitFor()
  await layout(page,390)
  await page.close()
  assert.deepEqual(failures,[])
  console.log('PASS no-JS fallback, no unexpected runtime requests')
} finally {
  await browser.close()
  close()
}
