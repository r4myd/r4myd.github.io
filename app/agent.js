// The agent page: Ram, with a headset on, holds the chat and follows the conversation.
import * as T from './vendor/three.js';
import { light, loadPack, loadLines, SunShadow } from './gl.js';
import { paint, plaster } from './city.js';
import { Holder } from './holder.js';

const $ = q => document.querySelector(q), clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const board = $('.board'), canvas = $('.holder'), log = $('.chat-log');

// a strip or a tube along a line of points: a and b are its half sizes, `out` the direction of a
function sweep(points, out, a, b, ring = 10) {
  const n = points.length, pos = [], index = [], side = new T.Vector3(), dir = new T.Vector3(), p = new T.Vector3();
  points.forEach((q, i) => {
    dir.copy(points[Math.min(i + 1, n - 1)]).sub(points[Math.max(i - 1, 0)]).normalize();
    side.crossVectors(dir, out[i]).normalize();
    for (let j = 0; j < ring; j++) {
      const w = j / ring * Math.PI * 2, c = Math.cos(w), s = Math.sin(w), end = i === 0 || i === n - 1 ? .4 : 1;
      p.copy(q).addScaledVector(out[i], Math.sign(c) * Math.abs(c) ** .6 * a * end).addScaledVector(side, Math.sign(s) * Math.abs(s) ** .6 * b * end);
      pos.push(p.x, p.y, p.z);
      if (i) { const k = (j + 1) % ring, r = i * ring; index.push(r - ring + j, r + j, r + k, r - ring + j, r + k, r - ring + k); }
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function headset() {
  const set = new T.Group(), mat = plaster({ defines: { TOY: 1 }, side: T.DoubleSide }), add = (g, hex) => { const m = new T.Mesh(paint(g, hex), mat); m.frustumCulled = false; set.add(m); return m; };
  const arc = Array.from({ length: 41 }, (_, i) => { const a = (-8 + i * 4.9) * Math.PI / 180; return [new T.Vector3(1.13 * Math.cos(a), 1.43 * Math.sin(a) + .02, -.14), new T.Vector3(Math.cos(a), Math.sin(a), 0)]; });
  add(sweep(arc.map(a => a[0]), arc.map(a => a[1]), .062, .13), '#14777a');
  add(sweep(arc.slice(9, 32).map(a => a[0].clone().addScaledVector(a[1], .05)), arc.slice(9, 32).map(a => a[1]), .040, .085), '#f2a01e');
  for (const s of [-1, 1]) {
    const cup = new T.LatheGeometry([[0, .15], [.17, .145], [.245, .11], [.265, .05], [.265, -.02], [.23, -.05], [.21, -.05]].map(p => new T.Vector2(...p)), 32).rotateZ(-s * Math.PI / 2).scale(1, 1.22, 1).translate(s * 1.10, -.10, -.12);
    const pad = new T.LatheGeometry([[.13, -.12], [.215, -.11], [.25, -.06], [.225, -.02]].map(p => new T.Vector2(...p)), 32).rotateZ(-s * Math.PI / 2).scale(1, 1.22, 1).translate(s * 1.10, -.10, -.12);
    add(cup, '#14777a');
    add(new T.LatheGeometry([[0, .172], [.10, .168], [.118, .15], [.118, .13]].map(p => new T.Vector2(...p)), 28).rotateZ(-s * Math.PI / 2).scale(1, 1.22, 1).translate(s * 1.10, -.10, -.12), '#f2a01e');
    add(pad, '#33222c');
  }
  // the little microphone
  const arm = new T.CatmullRomCurve3([[1.17, -.24, -.06], [1.16, -.52, .26], [.98, -.72, .66], [.66, -.76, .98]].map(p => new T.Vector3(...p))).getPoints(24);
  add(sweep(arm, arm.map(() => new T.Vector3(0, 1, 0)), .020, .020, 8), '#fff1dc');
  add(new T.SphereGeometry(.082, 20, 14).scale(1.25, .92, .92).translate(.61, -.755, 1.02), '#f2a01e');
  return set;
}

async function start() {
  const renderer = new T.WebGLRenderer({ canvas: document.createElement('canvas'), alpha: true, antialias: true, stencil: false, failIfMajorPerformanceCaveat: true });
  renderer.autoClear = false;
  const [pack, lines] = await Promise.all([loadPack('/assets/ram.bin'), loadLines('/assets/ram-hair.bin')]);
  const sun = new SunShadow(1024), holder = new Holder(pack, lines, canvas, 'day'), { actor } = holder;
  holder.ram.head.add(headset());

  let dpr = Math.min(devicePixelRatio || 1, 2), wide = 0;
  const fit = () => {
    if (board.clientWidth === wide) return;
    wide = board.clientWidth;
    const u = clamp(wide / 6.2, 50, 92), h = u * 3.45;
    holder.fit(wide, h, u * .62, u, dpr);
    renderer.setSize(holder.w, holder.h, false);
    canvas.style.setProperty('--edge', `${u * .62}px`);
    board.style.setProperty('--edge', `${u * .62}px`);
  };
  fit();
  new ResizeObserver(fit).observe(board);

  // what he looks at: a point of the page
  let now = 0, last = 0, seen = true, busy = null, target = null;
  const toward = (x, y) => { const b = board.getBoundingClientRect(); return [(x - b.left - b.width / 2) / holder.u * .55, (b.top - holder.u * 1.1 - y) / holder.u * .5]; };
  addEventListener('pointermove', e => { if (!busy && now > (target?.until || 0)) holder.look(...toward(e.clientX, e.clientY), now); }, { passive: true });
  const read = e => {
    const r = e.target.getBoundingClientRect(), long = e.target.value?.length || 0;
    target = { x: r.left + 24 + Math.min(long * 8, r.width - 60), y: r.top + 14, until: now + 2.2 };
    actor.steady = 'read';
  };
  for (const f of document.querySelectorAll('.chat-form, .fit-form')) {
    f.addEventListener('focusin', read);
    f.addEventListener('input', read);
    f.addEventListener('focusout', () => { if (!busy) actor.steady = null; });
  }
  const think = on => {
    busy = on;
    actor.steady = on ? 'think' : null;
    actor.fixed = on ? { x: .75, y: .95 } : null;
  };
  new MutationObserver(list => {
    for (const m of list) for (const n of m.addedNodes) {
      if (!n.classList) continue;
      if (n.classList.contains('typing')) think(true);
      else if (n.classList.contains('booked')) { think(false); actor.mood('laugh', 2.6); holder.tap = 1; }
      else if (n.classList.contains('agent')) { think(false); actor.mood('happy', 2.2); const r = n.getBoundingClientRect(); target = { x: r.left + r.width / 2, y: r.top, until: now + 2.4 }; }
      else actor.mood('happy', .7);
    }
    if (busy && !log.querySelector('.typing')) think(false);
  }).observe(log, { childList: true });
  const check = $('.fit-form button'), out = $('.fit-out');
  new MutationObserver(() => { if (check.disabled !== !!busy) { think(check.disabled); if (check.disabled) { actor.steady = 'read'; actor.fixed = null; } } }).observe(check, { attributes: true, attributeFilter: ['disabled'] });
  new MutationObserver(() => { if (!out.hidden) { actor.mood('wow', .9); setTimeout(() => actor.mood('happy', 2), 900); } }).observe(out, { attributes: true, attributeFilter: ['hidden'] });
  document.querySelectorAll('.ask-tabs button').forEach(b => b.addEventListener('click', () => { holder.tap = .8; actor.mood('happy', 1); }));
  canvas.closest('.board').addEventListener('pointerdown', e => { if (e.target === canvas) actor.mood('laugh', 1.4); });

  new IntersectionObserver(es => { seen = es[0].isIntersecting; }).observe(board);
  await Promise.all([renderer.compileAsync(holder.behind, holder.cam), renderer.compileAsync(holder.front, holder.cam), sun.prepare(renderer, holder.behind)].map(p => p.catch(() => {})));
  const frame = ms => {
    requestAnimationFrame(frame);
    const dt = clamp(ms / 1000 - last, .001, .05);
    last = ms / 1000;
    if (!seen) return;
    now += dt;
    light.uTime.value = now;
    holder.show(now > .15);
    if (target && now < target.until && !busy) holder.look(...toward(target.x, target.y), now);
    holder.update(dt, now);
    holder.draw(renderer, sun);
  };
  requestAnimationFrame(ms => { last = ms / 1000; frame(ms); });
  board.classList.add('held');
}
start().catch(() => {});
