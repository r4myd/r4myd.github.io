// Ram holding a card from behind: his head above the top edge, his fingers over it. Used for the contact form and the agent page.
// He is drawn in a corner of a WebGL canvas and copied into a small canvas that belongs to the card, so both always move together.
import * as T from './vendor/three.js';
import { light } from './gl.js';
import { Ram } from './ram.js';
import { Actor, Spring } from './actor.js';

const RIGS = {
  // lantern light from the side, moonlight from behind
  night: { uSunDir: new T.Vector3(-.55, .30, .78).normalize(), uSunCol: new T.Color('#ffbd80').multiplyScalar(2.05), uSkyCol: new T.Color('#7d86cf').multiplyScalar(.80), uGroundCol: new T.Color('#e08a5c').multiplyScalar(.55) },
  day: { uSunDir: new T.Vector3(-.50, .52, .70).normalize(), uSunCol: new T.Color('#ffe2be').multiplyScalar(2.2), uSkyCol: new T.Color('#b4c4ee').multiplyScalar(.95), uGroundCol: new T.Color('#e0ac97').multiplyScalar(.62) },
};
const NO_HAZE = new T.Vector2(999, 0);

export class Holder {
  constructor(pack, lines, canvas, rig = 'night') {
    this.canvas = canvas;
    this.paper = canvas.getContext('2d');
    this.rig = RIGS[rig];
    this.behind = new T.Scene();
    this.front = new T.Scene();
    const ram = this.ram = new Ram(pack, lines);
    ram.shared.uFill.value.setRGB(.30, .25, .24);
    ram.root.position.set(0, 1.10, -1.35);
    this.behind.add(ram.root);
    this.hands = [-1, 1].map((s, i) => {
      const m = new T.Mesh(pack.grip, ram.handMaterial);
      m.scale.set(-s * 1.0, 1.0, 1.0);
      this.front.add(m);
      return { m, s, up: new Spring(-1.4, 130, 13), i };
    });
    this.actor = new Actor(ram);
    this.actor.home = 1.10;
    this.actor.lift.set(-3.4);
    this.cam = new T.PerspectiveCamera(16, 1, 1, 60);
    this.shown = false;
    this.zero = new T.Vector3(0, .6, -1);
  }

  // u: how many pixels one head unit gets; edge: how far the top edge of the card is from the bottom of this canvas
  fit(width, height, edge, u, dpr) {
    this.w = Math.round(width * dpr); this.h = Math.round(height * dpr); this.edge = Math.round(edge * dpr); this.u = u;
    this.canvas.width = this.w; this.canvas.height = this.h;
    this.canvas.style.height = `${height}px`;
    this.reach = Math.min(width / u / 2 - .55, 2.35);
    const c = this.cam, tall = height / u, half = Math.tan(c.fov * Math.PI / 360), d = tall / 2 / half, mid = tall / 2 - edge / u;
    c.aspect = width / height;
    c.position.set(0, mid, d);
    c.updateProjectionMatrix();
    this.ram.pixel.value = 2 * half / this.h;
  }

  show(on) {
    if (this.shown === on) return;
    this.shown = on;
    this.t = 0;
  }

  // x, y: a point of the page, measured from the middle of his face in half head units
  look(x, y, now) { this.actor.watch(x, y); this.actor.seen = now; }

  update(dt, now) {
    this.t = (this.t || 0) + dt;
    const on = this.shown;
    this.hands.forEach((h, i) => {
      if (on ? this.t > .10 + i * .16 : this.t > .25) h.up.goal = on ? 0 : -1.4;
      const y = h.up.step(dt);
      h.m.position.set(h.s * this.reach, .26 + y, -.06 - Math.max(0, -y) * .4);
      h.m.rotation.z = Math.sin(now * 1.2 + i * 2) * .012 + (this.tap && i === 1 ? Math.sin(now * 22) * .05 * this.tap : 0);
    });
    this.tap = Math.max(0, (this.tap || 0) - dt * .8);
    if (!on || this.t > .42) this.actor.lift.goal = on ? 0 : -3.4;
    this.actor.update(dt, now);
  }

  // drawn once out of sight, so his first real entrance is nothing new for the graphics chip
  rehearse(renderer, sun, now) {
    const { lift } = this.actor, low = lift.x;
    this.shown = true; lift.set(0); this.actor.update(.016, now);
    this.draw(renderer, sun);
    this.shown = false; lift.set(low); this.actor.update(.016, now);
    // wiped two frames later: wiped at once, the browser would skip the drawing
    requestAnimationFrame(() => requestAnimationFrame(() => { if (this.asleep) this.paper.clearRect(0, 0, this.w, this.h); }));
  }

  get asleep() { return !this.shown && this.actor.lift.x < -3.3; }

  draw(renderer, sun) {
    const keep = {}, gl = renderer.domElement, { paper, w, h, edge } = this;
    paper.clearRect(0, 0, w, h);
    if (this.asleep) return;
    for (const k in this.rig) { keep[k] = light[k].value.clone(); light[k].value.copy(this.rig[k]); }
    const fog = light.uFog.value.clone(), pr = renderer.getPixelRatio();
    light.uFog.value.copy(NO_HAZE);
    this.behind.updateMatrixWorld(true);
    this.front.updateMatrixWorld(true);
    sun.render(renderer, this.behind, this.zero, 2.6);
    renderer.setViewport(0, 0, w / pr, h / pr);
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, w / pr, h / pr);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.setScissor(0, edge / pr, w / pr, (h - edge) / pr);          // everything below the edge is behind the card
    renderer.render(this.behind, this.cam);
    renderer.setScissor(0, 0, w / pr, h / pr);
    renderer.clearDepth();
    renderer.render(this.front, this.cam);
    renderer.setScissorTest(false);
    paper.drawImage(gl, 0, gl.height - h, w, h, 0, 0, w, h);
    for (const k in keep) light[k].value.copy(keep[k]);
    light.uFog.value.copy(fog);
  }
}
