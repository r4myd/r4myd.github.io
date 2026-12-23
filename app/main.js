// The page itself: scrolling moves the clock, the clock moves the camera, and the text comes in at its stop.
import * as T from './vendor/three.js';
import Lenis from './vendor/lenis.js';
import { World } from './world.js';
import { Path } from './shots.js';
import { Thread } from './city.js';
import { Holder } from './holder.js';
import { Spring } from './actor.js';

const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
const root = document.documentElement, clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b), smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const touch = matchMedia('(pointer: coarse)').matches;

// ---- scrolling: [section, share of its height, moment on the clock] ---------------------------------------------------
const nest = [6, 7, 8, 9, 10, 11].flatMap((t, i) => [['p-nest', .03 + i * .163, t - (i ? .12 : 0)], ['p-nest', .115 + i * .163, t]]);
const tools = [13, 14, 15, 16, 17, 18].flatMap((t, i) => [['tools', .150 + i * .1415, t], ['tools', .225 + i * .1415, t]]);
const TRACK = [
  ['top', 0, 0], ['top', .16, 0], ['top', 1, 1.05],
  ['line', .30, 1.72], ['line', .78, 2.1], ['line', 1, 2.58],
  ['p-visit', .06, 2.92], ['p-visit', .26, 3], ['p-visit', .42, 3.94], ['p-visit', .52, 4], ['p-visit', .72, 4.9], ['p-visit', .92, 5], ['p-visit', 1, 5.35],
  ...nest, ['p-nest', 1, 11.3],
  ['tools', .025, 11.95], ['tools', .075, 12], ...tools, ['tools', 1, 18.35],
  ['build', .16, 18.95], ['build', .84, 19], ['build', 1, 19.45],
  ['about', .14, 19.95], ['about', .84, 20], ['about', 1, 20.4],
  ['path', .10, 20.92], ['path', .80, 21], ['path', 1, 21.34],
  // the last part is ordinary page. Here the numbers are window heights: from its top, or back from the end of the page
  ['contact', .70, 22], ['contact', -.74, 22], ['contact', -.03, 23],
];

const marks = Object.fromEntries([...new Set(TRACK.map(k => k[0]))].map(id => [id, document.getElementById(id)]));
let track = [], W = 0, H = 0, askTop = 0;

function measure() {
  const y0 = scrollY, end = root.scrollHeight - innerHeight;
  askTop = $('.ask-text').getBoundingClientRect().top + y0;
  track = TRACK.map(([id, share, t]) => {
    const r = marks[id].getBoundingClientRect(), top = r.top + y0;
    if (id !== 'contact') return [top + share * r.height, t];
    return [share > 0 ? top + share * innerHeight : Math.max(end + share * innerHeight, top + .75 * innerHeight), t];
  });
}

function moment(y) {
  let i = 0;
  while (i < track.length - 2 && y > track[i + 1][0]) i++;
  const [a, b] = [track[i], track[i + 1]];
  return a[1] + (b[1] - a[1]) * clamp((y - a[0]) / Math.max(b[0] - a[0], 1));
}

// the other way round: where on the page a moment is
function place(t) {
  let i = 0;
  while (i < track.length - 2 && t > track[i + 1][1]) i++;
  const [a, b] = [track[i], track[i + 1]];
  return a[0] + (b[0] - a[0]) * clamp((t - a[1]) / (b[1] - a[1] || 1));
}

// ---- text: panels come in and go out with the clock -------------------------------------------------------------------------
const panels = $$('[data-from]').map(el => ({ el, from: +el.dataset.from, to: +el.dataset.to, on: null }));
const stops = $$('[data-stop]').map(el => ({ el, t: +el.dataset.stop, on: null, done: null }));
const dial = { sun: $('.dial-sun'), done: $('.dial-done'), time: $('.dial-time'), was: '' };

function show(t) {
  for (const p of panels) {
    const on = t >= p.from && t < p.to;
    if (on !== p.on) { p.el.classList.toggle('on', p.on = on); p.el.classList.toggle('gone', t >= p.to); }
  }
  for (const s of stops) {
    const on = Math.abs(t - s.t) <= .5, done = t > s.t + .5;
    if (on !== s.on) s.el.classList.toggle('on', s.on = on);
    if (done !== s.done) s.el.classList.toggle('done', s.done = done);
  }
  root.classList.toggle('night', t > 21.36);
  root.classList.toggle('busy', t > 12.5 && t < 18.55 || t > 1.2 && t < 2.5);
  root.classList.toggle('late', t > 22.15 || t > 21.6 && scrollY > askTop - 64);           // the header makes room for the last heading
}

function clockFace(hour, share) {
  const a = Math.PI * (1 - share), x = 60 + Math.cos(a) * 50, y = 30 - Math.sin(a) * 24;
  dial.sun.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
  dial.done.style.strokeDashoffset = 1 - share;
  const m = Math.round(hour * 60 / 5) * 5, h = Math.floor(m / 60), text = `${(h + 11) % 12 + 1}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
  if (text !== dial.was) dial.time.textContent = dial.was = text;
}

// each word of a heading is its own piece, so headings can rise word by word
for (const h of $$('[data-words]')) {
  const words = h.textContent.trim().split(/\s+/);
  h.setAttribute('aria-label', h.textContent.trim());
  h.replaceChildren(...words.flatMap((w, i) => {
    const o = document.createElement('span'), s = document.createElement('span');
    o.className = 'w'; o.ariaHidden = 'true'; s.textContent = w; s.style.setProperty('--i', i); o.append(s);
    return i ? [' ', o] : [o];
  }));
}

// ---- the world -------------------------------------------------------------------------------------------------------------------
const canvas = $('#world');
let renderer, paused = false, still = false, wired = false, started = false, lenis = null;
// no 3D here, or only in slow motion? Then the page shows its still pictures instead, and stays with them
function flat() {
  if (still) return;
  still = paused = true;
  // what is being read right now stays on the screen
  const here = started && (clock.x > 21.5 ? marks.contact : $$('main .panel[data-from]').findLast(p => +p.dataset.from <= clock.x + .3));
  lenis?.destroy();                                // it would hold on to the wheel and never move again
  lenis = null;
  root.className = 'flat';
  if (!wired) import('./flat.js');
  if (here) scrollTo({ top: here.getBoundingClientRect().top + scrollY - Math.max(0, (innerHeight - here.offsetHeight) / 2), behavior: 'instant' });
}
addEventListener('still', e => { e.preventDefault(); flat(); });      // index.html sends this when a file hangs
try {
  if (root.classList.contains('flat')) throw new Error('this script came too late, the still pictures are up');
  renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', stencil: false, failIfMajorPerformanceCaveat: true });
} catch (e) { flat(); throw e; }
renderer.autoClear = false;
renderer.outputColorSpace = 'srgb-linear';       // the shaders write finished colours themselves, so one program serves the screen and the textures
const camera = new T.PerspectiveCamera(30, 1, .1, 400), path = new Path(camera), world = new World(renderer);
const ray = new T.Raycaster(), at = new T.Vector3(), face = { x: 0, y: 0, u: 1 }, sway = { x: new Spring(0, 30, 9), y: new Spring(0, 30, 9) };
const clock = new Spring(0, 70, 16.7), pointer = { x: 0, y: 0, px: -1, py: -1, moved: 0 };
let quality = 1, most = 1, holder = null, now = 0, slow = 0, crawl = 0, warm = [];

function resize() {
  if (still) return;
  const t = started ? moment(scrollY) : 99, was = [W, H];
  W = canvas.clientWidth; H = canvas.clientHeight;
  most = Math.min(devicePixelRatio || 1, touch ? 1.75 : 1.5);
  renderer.setPixelRatio(most * quality);
  renderer.setSize(W, H, false);
  Thread.px.value = 2 / H;
  world.setNarrow(W / H < .86);
  path.fit(W, H);
  measure();
  fitHolder();
  // turn the phone or pull the window: you stay at the same moment of the day
  if (t < 21.9 && (W !== was[0] || !touch && H !== was[1])) { const y = place(t); lenis ? lenis.scrollTo(y, { immediate: true }) : scrollTo(0, y); clock.set(t); }
}

const board = $('.board'), hold = $('.holder');
function fitHolder() {
  if (!holder) return;
  const w = board.clientWidth, u = clamp(w / 6.2, 50, 92);
  holder.fit(w, u * 3.35, u * .62, u, most * quality);
  hold.style.setProperty('--edge', `${u * .62}px`);
}

// ---- big Ram: watches, laughs, stretches ---------------------------------------------------------------------------------------------
function findFace() {
  world.big.head.getWorldPosition(at);
  const d = at.distanceTo(camera.position), s = world.big.root.scale.x;
  at.project(camera);
  face.x = (at.x * .5 + .5) * W; face.y = (-at.y * .5 + .5) * H;
  face.u = H / (2 * d * Math.tan(camera.fov * Math.PI / 360)) * s;                 // pixels for one head unit
}

function hitFace(x, y) {
  if (!started || clock.x > .45 || paused || !world.actor) return null;
  ray.setFromCamera({ x: x / W * 2 - 1, y: 1 - y / H * 2 }, camera);
  return world.actor.touch(ray.ray);
}

let press = null;
addEventListener('pointermove', e => {
  pointer.px = e.clientX; pointer.py = e.clientY; pointer.moved = now;
  pointer.x = e.clientX / innerWidth * 2 - 1; pointer.y = 1 - e.clientY / innerHeight * 2;
  if (press) world.actor.drag((e.clientX - press.x) / face.u, (press.y - e.clientY) / face.u);
  else if (e.pointerType === 'mouse' && clock.x < .5) canvas.parentElement.classList.toggle('can-grab', e.target.closest('a,button,dialog') ? false : !!hitFace(e.clientX, e.clientY));
}, { passive: true });

addEventListener('pointerdown', e => {
  if (e.button || e.target.closest('a,button,input,textarea,label,dialog')) return;
  const p = hitFace(e.clientX, e.clientY);
  if (p) {
    press = { x: e.clientX, y: e.clientY, p, t: now };
    world.actor.grab(p);
    root.classList.add('grabbing');
    bubble(2);
  } else if (started && clock.x < .5) world.pigeons.scare();
});
const letGo = e => {
  if (!press) return;
  if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 7) { world.actor.held = false; world.actor.poke(press.p); } else world.actor.release();
  press = null;
  root.classList.remove('grabbing');
};
addEventListener('pointerup', letGo);
addEventListener('pointercancel', letGo);
// a finger on his face pulls the face, not the page. Only a quick swipe upwards goes to the page: that is how people scroll on
let finger = null;
addEventListener('touchstart', e => {
  const f = e.touches[0];
  finger = !e.target.closest('a,button,dialog') && hitFace(f.clientX, f.clientY) ? { x: f.clientX, y: f.clientY, t: e.timeStamp, pulls: null } : null;
}, { passive: true });
addEventListener('touchmove', e => {
  if (!finger) return;
  if (finger.pulls === null) {
    const f = e.touches[0], up = finger.y - f.clientY;
    finger.pulls = !(up > Math.abs(f.clientX - finger.x) * 1.3 && e.timeStamp - finger.t < 180);
  }
  if (finger.pulls && e.cancelable) e.preventDefault();
}, { passive: false });

const says = $('.says'), lines = $$('.says [data-line]');
function bubble(n) {
  if (says.dataset.n === String(n)) return;
  says.dataset.n = n;
  lines.forEach((l, i) => { l.hidden = i !== n; });
  says.classList.remove('pop');
  if (n >= 0) { void says.offsetWidth; says.classList.add('pop'); }
}

// ---- opening: before sunrise the city rises, then he does ------------------------------------------------------------------------------------
const act = { t: -1, i: 0, steps: [] };
function opening(short) {
  const { letters, grips, actor, waving } = world;
  actor.lift.set(-6.6);
  if (short) {
    root.classList.remove('early');
    letters.forEach(l => l.rise.set(0)); world.grow.value = 1; world.sunDown = 0; world.hourOverride = undefined;
    act.steps = [
      [.15, () => { grips[0].up.goal = 0; }], [.28, () => { grips[1].up.goal = 0; }],
      [.45, () => { actor.lift.goal = 0; actor.mood('happy', 1.8); bubble(0); }], [1.5, () => { root.classList.add('awake'); }], [6, () => bubble(1)],
    ];
  } else {
    world.grow.value = 0; world.sunDown = -.30; world.hourOverride = 5.45;
    act.steps = [
      [.10, () => { act.grow = 1; }], [1.15, () => { root.classList.remove('early'); }],
      [.55, () => { letters[1].rise.goal = 0; }], [.72, () => { letters[0].rise.goal = 0; }], [.88, () => { letters[2].rise.goal = 0; }],
      // two eyes look out through the gate
      [1.45, () => { actor.lift.k = 90; actor.lift.c = 17; actor.lift.goal = world.narrow ? -5.2 : -3.83; actor.fixed = { x: -.5, y: 0 }; actor.mood('wow', 1.5); }],
      [1.95, () => { actor.fixed = { x: .6, y: 0 }; }], [2.30, () => { actor.lift.goal = -5.6; }],
      [2.55, () => { grips[0].up.goal = 0; letters[0].squash.v = 1.3; }], [2.72, () => { grips[1].up.goal = 0; letters[2].squash.v = 1.3; }],
      [2.95, () => { actor.lift.k = 70; actor.lift.c = 9.5; actor.lift.goal = 0; actor.fixed = null; actor.mood('happy', 2.4); letters[1].squash.v = 1.6; world.pigeons.scare(); }],
      [3.35, () => { bubble(0); waving.on = true; root.classList.add('awake'); }], [5.4, () => { waving.on = false; }], [7.6, () => bubble(1)],
    ];
  }
  act.t = 0; act.i = 0; act.short = short;
}

function playOpening(dt) {
  if (act.t < 0) return;
  act.t += dt;
  while (act.i < act.steps.length && act.t >= act.steps[act.i][0]) act.steps[act.i++][1]();
  if (!act.short) {
    if (act.grow) world.grow.value = Math.min(1, world.grow.value + dt / 1.5);
    const k = smooth(.2, 3.3, act.t);
    world.sunDown = -.30 * (1 - k) ** 1.5;
    world.hourOverride = act.t < 3.3 ? 5.45 + .90 * k : undefined;
  }
  // whoever scrolls right away does not have to wait
  if (clock.x > .06 && act.i < act.steps.length) {
    while (act.i < act.steps.length) act.steps[act.i++][1]();
    world.waving.on = false; world.actor.fixed = null; world.sunDown = 0; world.hourOverride = undefined; world.grow.value = 1; bubble(-1);
    root.classList.remove('early');
    root.classList.add('awake');
  }
  if (act.i >= act.steps.length && act.t > 8) act.t = -1;
}

// ---- names on the kites ---------------------------------------------------------------------------------------------------------------------------
const tags = $$('.kite-tag'), jobs = $$('.jobs li'), wind = { last: -9 }, tagWide = [];
world.gustAt = -1;
function pickKite(i) {
  world.gustAt = i;
  jobs.forEach((el, k) => el.classList.toggle('open', k === i));
  tags.forEach((el, k) => el.classList.toggle('open', k === i));
}
[tags, jobs].forEach(list => list.forEach((el, i) => {
  el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { pickKite(i); wind.last = now; } });
  el.addEventListener('focusin', () => { pickKite(i); wind.last = now + 20; });
  el.addEventListener('click', () => { pickKite(i); wind.last = now + 8; });
}));
function placeTags(t) {
  const on = t > 18.7 && t < 19.35 && world.ready;
  if (on !== placeTags.on) root.classList.toggle('kites-up', placeTags.on = on);
  if (!on) return;
  world.fleet.forEach((f, i) => {
    at.copy(f.k.position); at.y -= f.k.scale.y * .66;
    at.project(camera);
    const half = (tagWide[i] ||= tags[i].offsetWidth) / 2 + 12;
    tags[i].style.transform = `translate3d(${clamp((at.x * .5 + .5) * W, half, W - half).toFixed(1)}px, ${((-at.y * .5 + .5) * H).toFixed(1)}px, 0) translate(-50%, 0)`;
  });
  // left alone, the wind goes from kite to kite
  if (now - wind.last > 3.2) { wind.last = now; pickKite((world.gustAt + 1) % tags.length); }
}

// ---- contact: he holds the form and reads along ----------------------------------------------------------------------------------------------------------
const form = $('.contact-form');
function makeHolder() {
  if (holder) return;
  holder = new Holder(world.pack, world.lines, hold);
  fitHolder();
  watchForm();
}
function watchForm() {
  const read = e => {
    const r = e.target.getBoundingClientRect(), b = board.getBoundingClientRect(), long = e.target.value?.length || 0;
    holder.reading = { x: (r.left - b.left - b.width / 2 + Math.min(long * 8, r.width - 12)) / holder.u, y: -(r.top + r.height / 2 - b.top) / holder.u - 1.2, until: now + 2.5 };
    holder.actor.steady = 'read';
  };
  form.addEventListener('focusin', read);
  form.addEventListener('input', read);
  form.addEventListener('focusout', () => { holder.actor.steady = null; });
  // the page keeps its height when the long form turns into a short thank-you, so nothing jumps
  form.addEventListener('submit', () => { board.style.minHeight = `${board.offsetHeight}px`; holder.tall = form.offsetHeight; holder.actor.steady = 'think'; });
  form.addEventListener('change', e => { if (e.target.name === 'kind') { holder.actor.mood(e.target.value === 'hire' ? 'wow' : 'happy', 1.1); holder.tap = .8; } });
  new MutationObserver(() => {
    const done = $('.sent', board);
    if (still || !done || holder.sent) return;
    holder.sent = true;
    done.animate([{ height: `${holder.tall}px`, easing: 'cubic-bezier(.5, 0, .2, 1)' }, { height: `${done.offsetHeight}px` }], 900);
    holder.actor.steady = 'happy';
    holder.actor.mood('laugh', 2.6);
    // his face belongs in the picture now
    const r = done.getBoundingClientRect(), y = r.top + scrollY - H * .46;
    if (Math.abs(y - scrollY) > 60) lenis ? lenis.scrollTo(y, { duration: 1.2 }) : scrollTo({ top: y, behavior: 'smooth' });
    ray.setFromCamera({ x: (r.left + r.width / 2) / W * 2 - 1, y: .1 }, camera);
    world.send(ray.ray.at(7, new T.Vector3()));
  }).observe(board, { childList: true });
}

// ---- one frame -------------------------------------------------------------------------------------------------------------------------------------------------
let last = 0, tick = 0, used = 0, skip = false;
for (const e of ['scroll', 'pointermove', 'pointerdown', 'keydown', 'touchmove']) addEventListener(e, () => { used = performance.now(); }, { passive: true });
function frame(ms) {
  if (still) return;
  requestAnimationFrame(frame);
  // nobody touched anything for half a minute: every second frame is enough, and the fan stays quiet
  const resting = ms - used > 30000 && act.t < 0;
  if (resting && (skip = !skip)) return;
  const gap = ms / 1000 - last;
  last = ms / 1000;
  if (paused) return;
  const dt = clamp(gap, .001, 1 / 20);
  now += dt;
  lenis?.raf(ms);
  const t = clock.to(moment(scrollY), dt);
  if (Math.abs(clock.goal - t) < .0004 && Math.abs(clock.v) < .002) clock.set(clock.goal);

  const live = now - pointer.moved < 6 && !touch;
  sway.x.to(live ? pointer.x : Math.sin(now * .23) * .25, dt);
  sway.y.to(live ? pointer.y : Math.sin(now * .31) * .2, dt);
  path.at(t, { x: sway.x.x, y: sway.y.x });
  world.big.pixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / (H * renderer.getPixelRatio());
  // one step of getting the later scenes ready. It borrows the light and the shadow map, so it comes before this frame sets both
  const ahead = warm.length > 0 && (act.t < 0 || act.t > 4 || t > .06);
  if (ahead) warm.shift()();

  if (started) {
    playOpening(dt);
    if (t < 1) {
      findFace();
      if (pointer.moved && now - pointer.moved < 3.5) world.actor.watch((pointer.px - face.x) / (H / 2) * 1.15, (face.y - pointer.py) / (H / 2) * 1.15);
      if (says.classList.contains('pop')) {
        // next to his mouth; on a narrow screen above his hair, where there is room
        const x = world.narrow ? Math.min(face.x + face.u * .25, W - says.offsetWidth - 14) : face.x + face.u * 1.12, y = world.narrow ? face.y - face.u * 1.62 - says.offsetHeight : face.y - face.u * .35;
        says.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      }
      if (t > .1 && !playOpening.flew) { playOpening.flew = true; world.pigeons.scare(); }
      if (t < .03) playOpening.flew = false;
    }
    show(t);
    clockFace(world.hour, clamp(t / 23));
  }
  world.eyes.x = sway.x.x; world.eyes.y = sway.y.x;
  world.update(t, dt, now, camera);
  placeTags(t);
  world.scene.updateMatrixWorld();

  // his copy above the form; whoever jumps straight down here gets him first
  if (!holder && t > 20.5 && started) makeHolder();
  if (holder) {
    const b = board.getBoundingClientRect(), near = b.top < H * .86 && b.bottom > 60 && t > 21.5;
    holder.show(near);
    holder.update(dt, now);
    if (!holder.asleep) {
      const r = holder.reading;
      if (r && now < r.until) holder.look(r.x, r.y, now);
      else if (pointer.moved && now - pointer.moved < 3) holder.look((pointer.px - b.left - b.width / 2) / holder.u * .5, (b.top - holder.u * 1.1 - pointer.py) / holder.u * .5, now);
      holder.draw(renderer, world.sun);
    }
  }

  const s = world.shade(t, camera, path);
  if (s && (ahead || quality > .72 || tick++ % 2 === 0)) world.sun.render(renderer, world.scene, ...s);
  renderer.setViewport(0, 0, W, H);
  renderer.setClearColor(0, 1);
  renderer.clear();
  renderer.render(world.scene, camera);
  solid();
  if (started && !resting) judge(gap);
}

// the canvas can be see-through (his copy above the form needs that); the finished picture must not be
function solid() {
  const gl = renderer.getContext();
  gl.colorMask(false, false, false, true);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.colorMask(true, true, true, true);
}

// too slow for this machine? then fewer pixels, before anyone notices
let limit = 1 / 45, late = 0, lates = 0, judged = 0, before = 0;
function sharpness(q) {
  quality = q;
  slow = late = lates = judged = 0;
  renderer.setPixelRatio(most * quality);
  renderer.setSize(W, H, false);
  fitHolder();
}
function judge(gap) {
  if (gap > .25) return;
  crawl = quality < .56 && gap > 1 / 14 ? crawl + gap : Math.max(0, crawl - gap * 2);
  if (crawl > 5) return flat();
  if (warm.length) { slow = late = lates = judged = 0; return; }     // still busy with the later scenes: that says nothing
  const over = gap > limit;
  slow = slow * .94 + over * .06;
  judged++;
  if (over) { late += gap; lates++; }
  if (slow > .55 && quality > .55) { before ||= late / lates; sharpness(Math.max(.55, quality * .85)); }
  // a third of the pixels and not a bit faster? Then it was never the pixels: a battery saver holds the browser at 30 pictures a second
  else if (judged > 60 && slow > .7 && late / lates > before * .9 && late / lates < 1 / 19) { limit = before * 1.3; before = 0; sharpness(1); }
}

// draw something once in a single pixel, so its first real appearance does not stutter
const warmUp = fn => () => {
  renderer.setScissorTest(true);
  renderer.setScissor(0, 0, 1, 1);
  fn();
  renderer.setScissorTest(false);
};

// a scene goes to the graphics chip in small portions: that is a few milliseconds each instead of one long wait
function portions(z) {
  const all = [];
  let part = null, n = 1e9;
  z.g.traverse(o => {
    if (!o.isMesh) return;
    if (n > 14000) { all.push(part = new Set()); n = 0; }
    part.add(o);
    n += o.geometry.attributes.position.count;
  });
  return all;
}
function sendAhead(z, part) {
  const zones = world.zones.map(o => o.g.visible), was = [];
  world.zones.forEach(o => { o.g.visible = o === z; });
  world.scene.traverse(o => { if (o.isMesh && !part.has(o)) { was.push([o, 'mask', o.layers.mask]); o.layers.mask = 0; } });
  z.g.traverse(o => {
    if (o !== z.g && !o.visible) { was.push([o, 'visible', false]); o.visible = true; }
    if (!part.has(o)) return;
    if (o.isInstancedMesh && o.count > 1) { was.push([o, 'count', o.count]); o.count = 1; }
    if (!o.frustumCulled) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    was.push([o, 'frustumCulled', true]);
    o.frustumCulled = false;
  });
  renderer.render(world.scene, camera);
  const s = world.shade((z.from + Math.min(z.to, 23)) / 2, camera, path);
  if (s) world.sun.render(renderer, world.scene, ...s);
  for (const [o, k, v] of was) if (k === 'mask') o.layers.mask = v; else o[k] = v;
  world.zones.forEach((o, i) => { o.g.visible = zones[i]; });
}

// ---- detail pages, pictures in full size --------------------------------------------------------------------------------------------------------------------------
const longer = el => el.scrollHeight > el.clientHeight + 1;
const fitTouch = page => { page.style.touchAction = longer(page) ? '' : 'pinch-zoom'; };   // a page that fits must not drag the street behind it
addEventListener('resize', () => { const page = $('dialog.sheet[open] > article'); if (page) fitTouch(page); });   // the phone was turned
function dialogs() {
  wired = true;
  const box = $('.lightbox'), hush = on => { paused = on || still; on ? lenis?.stop() : lenis?.start(); root.classList.toggle('reading', on); };
  document.addEventListener('click', e => {
    const open = e.target.closest('[data-open]'), zoom = e.target.closest('.zoom');
    if (open) {
      const d = $('#' + open.dataset.open), page = $('article', d);
      d.showModal(); hush(true);
      page.scrollTop = 0; page.focus({ preventScroll: true });
      fitTouch(page);
    }
    if (zoom) { const i = $('img', zoom), o = $('img', box); o.src = i.currentSrc || i.src; o.alt = i.alt; box.showModal(); }
    if (e.target.closest('.lb-close') || e.target === box || e.target.closest('.lightbox img')) box.close();
    if (e.target.matches('dialog.sheet') || e.target.closest('.sheet-close')) (e.target.closest('dialog')).close();
    const go = e.target.closest('dialog a[href^="#"]');
    if (go) go.closest('dialog').close();
  });
  $$('dialog.sheet').forEach(d => d.addEventListener('close', () => { hush(!!$('dialog.sheet[open]')); }));
}

// links to places on this page fly there
function travel() {
  const to = id => {
    const el = document.getElementById(id);
    if (!el) return false;
    const r = (id === 'contact' ? $('.ask') : el).getBoundingClientRect();
    const y = id === 'top' ? 0 : r.top + scrollY + (id === 'contact' ? Math.max(0, Math.min(r.height - innerHeight, 40)) : el.classList.contains('mark') ? 0 : r.height * +(el.dataset.land || .1));
    const far = Math.abs(y - scrollY) / innerHeight;
    if (lenis) lenis.scrollTo(y, { duration: clamp(.9 + far * .16, 1, 3.4), easing: u => (u < .5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2) });
    else scrollTo({ top: y, behavior: 'smooth' });
    return true;
  };
  document.addEventListener('click', e => {
    const a = !still && e.target.closest('a[href^="#"]');
    if (a && to(a.getAttribute('href').slice(1) || 'top')) { e.preventDefault(); history.replaceState(null, '', a.getAttribute('href')); }
  });
  // keyboard users: what gets the focus also gets on screen
  document.addEventListener('focusin', e => {
    const p = !still && e.target.closest('.panel:not(.on)');
    if (p && e.target.matches(':focus-visible')) to(e.target.closest('[data-at]')?.dataset.at || p.closest('section').id);
  });
  return to;
}

// ---- start ---------------------------------------------------------------------------------------------------------------------------------------------------------
async function start() {
  const bar = $('.dawn');
  resize();
  await world.first(k => bar?.style.setProperty('--k', k));
  if (still) return;
  resize();
  dialogs();
  const to = travel();
  // an open detail page scrolls by itself: while the street stands still, the smooth scroll must let go of it
  if (!touch) lenis = new Lenis({ lerp: .11, wheelMultiplier: .95, autoRaf: false, prevent: el => el.matches('.sheet > article') && longer(el) });
  new ResizeObserver(() => { if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize(); else measure(); }).observe(document.body);
  addEventListener('resize', resize);

  world.scene.updateMatrixWorld(true);
  await Promise.all([renderer.compileAsync(world.scene, camera).catch(() => {}), world.sun.prepare(renderer, world.scene)]);
  if (still) return;
  const seen = sessionStorage.getItem('opened'), deep = location.hash && location.hash !== '#top';
  if (deep) to(location.hash.slice(1));
  opening(!!seen || scrollY > 40 || deep);
  try { sessionStorage.setItem('opened', '1'); } catch {}
  clock.set(moment(scrollY));
  requestAnimationFrame(ms => { last = ms / 1000; frame(ms); requestAnimationFrame(() => { if (still) return; started = true; root.classList.add('ready'); }); });

  await world.rest();
  if (still) return;
  resize();
  await Promise.all([renderer.compileAsync(world.scene, camera).catch(() => {}), world.sun.prepare(renderer, world.scene)]);
  // everything further down gets ready while you look at the first screen
  warm.push(() => world.snapshots());
  for (const z of world.zones) for (const part of portions(z)) warm.push(warmUp(() => sendAhead(z, part)));
  warm.push(makeHolder, () => { if (holder.asleep) holder.rehearse(renderer, world.sun, now); });
  for (const p of world.pictures) warm.push(() => { if (p.image?.width > 1) renderer.initTexture(p); });
}

// where to scroll to for a moment on the clock, and what the clock says now (used by the check scripts)
window.__now = () => clock.x;
window.__at = place;

canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); flat(); });
start().catch(e => { console.error(e); flat(); });
