import {createAmbientClock} from './ui/ambient-clock.js'
import {frameScheduler} from './ui/frames.js'

const hero = document.querySelector('.hero')
const glow = hero.querySelector('.light')
const button = document.getElementById('motion')
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const clock = createAmbientClock()
const frames = frameScheduler.client('vivia-lp-light')
let paused = false
let inView = false
let lastDraw = -Infinity

// Only the light changes. Neither the photo nor the logo moves.
function paint(now) {
  if (hero.dataset.playing !== 'true') return
  const seconds = clock.tick(now)
  if (seconds - lastDraw >= 0.1) {
    lastDraw = seconds
    glow.style.opacity = String(0.42 + 0.26*Math.sin(seconds/3) + 0.12*Math.sin(seconds/1.3))
  }
  frames.request(paint)
}

function sync() {
  frames.cancelAll()
  clock.pause()
  const running = inView && !paused && !document.hidden && !motion.matches
  hero.dataset.playing = String(running)
  button.hidden = motion.matches
  button.dataset.paused = String(paused)
  button.querySelector('span').textContent = paused ? '光の動きを再開する' : '光の動きを止める'
  if (motion.matches) glow.style.removeProperty('opacity')
  if (running) frames.request(paint)
}

button.addEventListener('click',()=>{ paused = !paused; sync() })
document.addEventListener('visibilitychange',sync)
motion.addEventListener('change',sync)
new IntersectionObserver(([entry])=>{ inView = entry.isIntersecting; sync() }).observe(hero)
sync()
