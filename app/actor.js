// How the big Ram behaves: he watches the pointer, blinks, laughs when poked, and stretches like jelly when pulled.
import * as T from './vendor/three.js';
import { face } from './ram.js';

const clamp = (x, a, b) => Math.min(Math.max(x, a), b);

export class Spring {
  constructor(x = 0, k = 120, c = 14) { this.x = x; this.v = 0; this.k = k; this.c = c; this.goal = x; }
  step(dt) {
    const n = Math.max(1, Math.ceil(dt / .006)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (this.k * (this.goal - this.x) - this.c * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  to(goal, dt) { this.goal = goal; return this.step(dt); }
  set(x) { this.x = this.goal = x; this.v = 0; return this; }
}

// a mood is a handful of changes to the resting face
const MOODS = {
  calm: {},
  happy: { smile: 1, wide: .13, low: .10, up: .02, under: .52, browOutL: .02, browOutR: .02, browInL: .02, browInR: .02 },
  laugh: { smile: 1.08, wide: .17, low: .20, up: .03, under: .86, lidL: .46, lidR: .46, browInL: .045, browInR: .045, browOutL: .03, browOutR: .03, puff: .12 },
  wow: { lidL: 1.24, lidR: 1.24, browInL: .085, browInR: .085, browOutL: .075, browOutR: .075, wide: -.14, smile: .15, low: .17, up: .035, under: .0, pupil: .86 },
  tickle: { lidL: .22, lidR: .22, under: .8, browInL: -.045, browInR: -.045, wide: .06, smile: .9, low: .05, puff: .30 },
  winkL: { lidL: .02, under: .55, browInL: -.02, browOutL: -.02, browInR: .05, browOutR: .06, smile: 1, wide: .10, low: .05 },
  winkR: { lidR: .02, under: .55, browInR: -.02, browOutR: -.02, browInL: .05, browOutL: .06, smile: 1, wide: .10, low: .05 },
  sleepy: { lidL: .20, lidR: .20, under: .1, smile: .25, wide: .0, low: .0, up: .0, browOutL: -.02, browOutR: -.02 },
  shut: { lidL: .0, lidR: .0, under: .1, smile: .3, wide: .0, low: .0, up: .0 },
  think: { browInL: .02, browOutL: .07, browInR: -.02, browOutR: .0, smile: .35, wide: -.06, low: .0, up: .0, under: .3 },
  read: { smile: .5, wide: .02, low: .012, up: .004, under: .22, lidL: .86, lidR: .86 },
};
const KEYS = Object.keys(face()).filter(k => k !== 'gazeX' && k !== 'gazeY');

export class Actor {
  constructor(ram, hands = []) {
    this.ram = ram;
    this.hands = hands;
    const base = this.base = face();
    this.parts = Object.fromEntries(KEYS.map(k => [k, new Spring(base[k], k.startsWith('lid') ? 260 : 130, k.startsWith('lid') ? 26 : 15)]));
    this.yaw = new Spring(0, 34, 8.6); this.pitch = new Spring(0, 34, 8.6); this.roll = new Spring(0, 26, 7);
    this.eyeX = new Spring(0, 620, 44); this.eyeY = new Spring(0, 620, 44);
    this.pull = [0, 1, 2].map(() => new Spring(0, 210, 10.5));
    this.swing = [0, 1, 2].map(() => new Spring(0, 95, 7));
    this.hair = [0, 1, 2].map(() => new Spring(0, 60, 6));
    this.lift = new Spring(0, 60, 10);                       // up and down behind the wall
    this.mood_ = 'calm'; this.until = 0;
    this.aim = { x: 0, y: 0 }; this.idle = { x: 0, y: 0, next: 0 }; this.seen = -9;
    this.blink = 2; this.blinkT = 1; this.eyeAt = { x: 0, y: 0, next: 0 };
    this.held = false; this.now = 0;
    this.tilt = 0; this.rest = { yaw: 0, pitch: 0, roll: 0 };
    this.inv = new T.Matrix4(); this.o = new T.Vector3(); this.d = new T.Vector3(); this.hit = new T.Vector3();
    this.lastYaw = 0; this.lastPitch = 0;
  }

  mood(name, seconds = 1.6) { this.mood_ = name; this.until = this.now + seconds; }

  // where the pointer is, measured from his face in half-heights of the window
  watch(x, y) { this.aim.x = x; this.aim.y = y; this.seen = this.now; }

  // where a ray meets his head, in the head's own space; the head is close enough to an egg
  touch(ray) {
    this.inv.copy(this.ram.head.matrixWorld).invert();
    const o = this.o.copy(ray.origin).applyMatrix4(this.inv), d = this.d.copy(ray.direction).transformDirection(this.inv);
    const S = [.98, 1.26, 1.06], c = [0, .02, -.04];
    let A = 0, B = 0, C = -1;
    [['x', 0], ['y', 1], ['z', 2]].forEach(([k, i]) => { const p = (o[k] - c[i]) / S[i], q = d[k] / S[i]; A += q * q; B += p * q; C += p * p; });
    const D = B * B - A * C;
    if (D < 0) return null;
    return this.hit.copy(o).addScaledVector(d, (-B - Math.sqrt(D)) / A).clone();
  }

  poke(p) {
    const s = this.ram.shared;
    s.uGrabAt.value.copy(p);
    const inward = [-p.x * .5, -(p.y - .05) * .4, -1.4];
    this.pull.forEach((q, i) => { q.goal = 0; q.v += inward[i] * 3.4; });
    this.swing[0].v += p.x * 1.0; this.swing[2].v -= .5;
    const eye = Math.abs(Math.abs(p.x) - .33) < .22 && Math.abs(p.y) < .2;
    if (eye) this.mood(p.x > 0 ? 'winkR' : 'winkL', 1.1);
    else if (Math.abs(p.x) < .17 && p.y < 0 && p.y > -.45) this.mood('tickle', 1.2);
    else if (p.y > .55) { this.hair.forEach((h, i) => { h.v += [p.x * 2 + .8, 1.4, 1][i]; }); this.mood('happy', 1.6); }
    else this.mood((this.pokes = (this.pokes || 0) + 1) % 3 ? 'happy' : 'laugh', 1.7);
  }

  grab(p) { this.held = true; this.from = p.clone(); this.ram.shared.uGrabAt.value.copy(p); }

  // dx, dy: how far the pointer has moved, in head units
  drag(dx, dy) {
    const l = Math.hypot(dx, dy), k = l > .001 ? .95 * Math.tanh(l / 1.15) / l : 0;
    this.pull[0].goal = dx * k; this.pull[1].goal = dy * k; this.pull[2].goal = l * k * .22;
    if (l > .35) this.mood('wow', .4);
  }

  release() {
    if (!this.held) return;
    this.held = false;
    const l = Math.hypot(this.pull[0].x, this.pull[1].x);
    this.pull.forEach(q => { q.goal = 0; });
    if (l > .25) this.mood('laugh', 1.8);
  }

  update(dt, now) {
    this.now = now;
    const f = this.ram.face, s = this.ram.shared;
    const mood = MOODS[now < this.until ? this.mood_ : this.steady || 'calm'];

    // look at the pointer; when it rests, look around
    let ax = this.aim.x, ay = this.aim.y;
    if (now - this.seen > 3.5) {
      if (now > this.idle.next) {
        const calm = Math.random() < .45;
        this.idle = { x: calm ? 0 : (Math.random() - .5) * 1.5, y: calm ? .05 : (Math.random() - .42) * .7, next: now + 1.4 + Math.random() * 2.6 };
      }
      ax = this.idle.x; ay = this.idle.y;
    }
    if (this.fixed) { ax = this.fixed.x; ay = this.fixed.y; }
    const wantYaw = clamp(ax * .52, -.62, .62), wantPitch = clamp(-ay * .40, -.34, .30);
    this.yaw.to(this.rest.yaw + wantYaw * .82, dt);
    this.pitch.to(this.rest.pitch + wantPitch * .80 + Math.sin(now * 1.1) * .008, dt);
    this.roll.to(this.rest.roll - .045 - wantYaw * .10 + Math.sin(now * .63) * .014 + this.tilt, dt);

    // eyes jump first, the head follows
    if (now > this.eyeAt.next || Math.hypot(ax - this.eyeAt.x, ay - this.eyeAt.y) > .22) this.eyeAt = { x: ax + (Math.random() - .5) * .03, y: ay + (Math.random() - .5) * .03, next: now + .12 + Math.random() * .5 };
    f.gazeX = this.eyeX.to(clamp(this.eyeAt.x * .62 - this.yaw.x * .92, -.50, .50), dt);
    f.gazeY = this.eyeY.to(clamp(this.eyeAt.y * .46 + this.pitch.x * .80, -.32, .28), dt);

    for (const k of KEYS) f[k] = this.parts[k].to(mood[k] ?? this.base[k], dt);

    // blinking, sometimes twice
    this.blink -= dt;
    if (this.blink < 0) { this.blinkT = 0; this.blink = Math.random() < .16 ? .24 : 2 + Math.random() * 3.6; }
    this.blinkT += dt;
    const shut = this.blinkT < .075 ? this.blinkT / .075 : clamp(1 - (this.blinkT - .10) / .13, 0, 1), open = 1 - shut * shut * (3 - 2 * shut);
    f.lidL *= open * (1 + clamp(f.gazeY, -.25, .2) * .55); f.lidR *= open * (1 + clamp(f.gazeY, -.25, .2) * .55);

    const n = this.ram.neck, up = this.lift.step(dt);
    n.rotation.set(this.pitch.x, this.yaw.x, this.roll.x, 'YXZ');
    n.position.y = -1.05 + Math.sin(now * 1.7) * .010 + (this.nod || 0);
    this.ram.body.rotation.set(this.pitch.x * .10, this.yaw.x * .20, this.roll.x * .25);
    this.ram.body.scale.set(1 + Math.sin(now * 1.7) * .003, 1 + Math.sin(now * 1.7) * .004, 1 + Math.sin(now * 1.7) * .006);
    if (this.home) this.ram.root.position.y = this.home + up;

    // soft things lag behind when the head turns
    const wy = (this.yaw.x - this.lastYaw) / Math.max(dt, .001), wp = (this.pitch.x - this.lastPitch) / Math.max(dt, .001);
    this.lastYaw = this.yaw.x; this.lastPitch = this.pitch.x;
    s.uSwing.value.set(this.swing[0].to(clamp(-wy * .022, -.09, .09), dt), this.swing[1].to(clamp(-this.lift.v * .020, -.10, .10), dt), this.swing[2].to(clamp(-wp * .020, -.08, .08), dt));
    s.uGrab.value.set(...this.pull.map(q => q.step(dt)));
    const wind = Math.sin(now * .9) * .5 + Math.sin(now * 2.3 + 1) * .3 + Math.sin(now * 5.1) * .12;
    this.ram.sway.value.set(this.hair[0].to(.030 * wind + .018 - clamp(wy * .05, -.16, .16), dt), this.hair[1].to(.014 * wind - this.lift.v * .02, dt), this.hair[2].to(-clamp(wp * .05, -.12, .12) + .012 * wind, dt), 0);
    this.ram.apply();
  }
}
