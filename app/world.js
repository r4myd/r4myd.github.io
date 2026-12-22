// A small Jaipur, from sunrise to night. Every place is a group that is shown only while the camera is near it.
// t is the page's own clock: whole numbers are the stops of the page (see shots.js), and the page scrolls between them.
import * as T from './vendor/three.js';
import { loadPack, loadLines, light, SunShadow } from './gl.js';
import { plaster, makeSky, makeHills, makeGround, makeWater, picture, screen, kite, Thread, Pigeons, Petals, tick, bunting, paint, lantern } from './city.js';
import { setHour, sky } from './day.js';
import { Ram } from './ram.js';
import { Actor, Spring } from './actor.js';
import { Figure } from './figure.js';
import { Z } from './shots.js';

const D = Math.PI / 180, V = (x, y, z) => new T.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b), smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); }, mix = (a, b, u) => a + (b - a) * u;

// stop, hour of the day
// stop, where the haze starts, how thick it is
const HAZE = [[0, 16.2, .085], [.5, 14, .05], [1, 12, .030], [5, 15, .017], [6, 17, .015], [12, 19, .013], [18, 19, .012], [19, 26, .010], [21, 17, .017], [22, 24, .012]];
const HOURS = [[0, 6.35], [1, 7.1], [3, 8.8], [5, 10.4], [6, 11.2], [11, 13.2], [12, 14.8], [18, 16.3], [19, 16.9], [20, 17.65], [21, 18.2], [22, 20.2], [23, 20.5]];
// stop, where the sun (later the moon) stands, its size, its glow, its colour and strength
const DISC = [
  [0, .148, .098, .088, 1, '#ffc27a', 1.45], [.9, .06, .36, .11, .8, '#fff0d0', 1.5], [2, -.3, 1.2, .06, .5, '#fff4e0', 1.5], [12, .5, 1.2, .06, .4, '#fff4e0', 1.5], [19, .9, .42, .09, .8, '#ffd28e', 1.5],
  [20, .30, .150, .105, 1, '#ff9f4c', 1.4], [21, .17, .085, .118, 1, '#ff7a3a', 1.35], [21.45, .17, -.24, .118, .5, '#ff6a40', 1.2], [21.5, -.42, .10, .046, .2, '#e8edff', 1.1], [22, .045, .475, .046, .30, '#e8edff', 1.15], [23, -.30, .60, .046, .35, '#e8edff', 1.2],
].map(k => { k[5] = new T.Color(k[5]); return k; });
// on a tall window the moon hangs beside his head, clear of the words
const DISC_TALL = DISC.map(k => (k[0] < 22 ? k : [k[0], ...(k[0] === 22 ? [-.13, .20] : [-.075, .80]), ...k.slice(3)]));

function along(keys, t) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1];
  return [a, b, clamp((t - a[0]) / (b[0] - a[0]))];
}

// many copies of one shape: [x, z, turn in degrees, size, y]
function crowd(geo, mat, list) {
  const m = new T.InstancedMesh(geo, mat, list.length), o = new T.Object3D();
  list.forEach(([x, z, turn = 0, s = 1, y = 0], i) => { o.position.set(x, y, z); o.rotation.y = turn * D; o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.frustumCulled = false;
  return m;
}

function phoneShape(w, h, r, d) {
  const s = new T.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new T.ExtrudeGeometry(s, { depth: d - .03, bevelSize: .015, bevelThickness: .015, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -(d - .03) / 2);
  return g;
}

// a phone taller than a house, with real screens of the app
class Phone {
  constructor(pics, mat, h = 2.5) {
    const sh = h * .94, sw = sh * 540 / 1137;
    this.group = new T.Group();
    this.body = new T.Mesh(paint(phoneShape(sw + h * .045, h, h * .062, h * .055), '#23262e'), mat);
    this.pics = pics;
    this.screen = screen(sw, sh, { radius: h * .045, a: this.pics[0] });
    this.screen.position.z = h * .0275 + .004;
    this.group.add(this.body, this.screen);
    this.on = 0; this.next = 0; this.k = 1;
  }

  update(want, dt) {
    const u = this.screen.material.uniforms;
    if (this.k >= 1 && want !== this.on) { this.next = want; this.k = 0; u.uA.value = this.pics[this.on]; u.uB.value = this.pics[want]; }
    if (this.k < 1) {
      this.k = Math.min(1, this.k + dt * 2.1);
      u.uMix.value = this.k;
      if (this.k === 1) { this.on = this.next; u.uA.value = this.pics[this.on]; u.uMix.value = 0; }
    }
  }
}

const OPEN = [[-3.05, 1.52], [0, 1.52], [3.05, 1.52], [3.05, 3.02], [0, 3.02], [-3.05, 3.02]];       // the six windows, in the order of the page
const TOOLS = [['entry-queue', 1.6], ['agents-flow', 1.614], ['dlc-lookup', 1.743], ['ext-popup', .851], ['an-alerts', 2.409], ['auctions', 1.332]];
const KITES = [['#c2255c', '#f8c537', 4], ['#1c6fa8', '#fdf0df', 0], ['#e8590c', '#fdf0df', 1], ['#2b8a3e', '#f8c537', 3], ['#f2a01e', '#7a1f3d', 2], ['#5f3dc4', '#ffd8a8', 0], ['#0b7285', '#ff8787', 1]];

export class World {
  constructor(renderer, base = '') {
    this.r = renderer;
    this.base = base;
    this.scene = new T.Scene();
    this.zones = [];
    this.pictures = [];
    this.now = 0;
    this.eyes = { x: 0, y: 0 };                 // where the pointer is, for everyone who looks at it
    this.sky = makeSky();
    this.hills = makeHills([[-150, 1, 21, 1.2, .22, 46], [-104, 0, 13, 4.1, .5, 0], [-72, -1, 7, 7.7, .8, 0]]);
    this.ground = makeGround();
    this.scene.add(this.sky, this.hills, this.ground);
    this.sun = new SunShadow(2048);
    this.grow = { value: 0 };
    this.focus = V(0, 3, 0);
    this.mat = plaster();
    this.toy = plaster({ defines: { TOY: 1 } });
    this.petals = new Petals();
    this.scene.add(this.petals.mesh);
  }

  // shown while the clock is between from and to; dz moves the whole place along the road
  zone(from, to, dz = 0) {
    const g = new T.Group();
    g.visible = false;
    g.position.z = dz;
    this.zones.push({ g, from, to });
    this.scene.add(g);
    return g;
  }

  // tall windows: he is bigger above the letters, and the things of a scene stand closer together
  setNarrow(on) {
    this.narrow = on;
    if (this.big) {
      const s = on ? 2.15 : 1.16;
      this.big.root.scale.setScalar(s);
      this.big.root.position.set(on ? .16 : .10, 0, on ? -2.1 : -1.15);
      this.actor.home = on ? 5.75 : 4.66;
      this.pigeons.clear = { x: on ? .16 : .10, z: on ? -2.1 : -1.15, r: s * 1.24, low: this.actor.home - s * 1.2, high: this.actor.home + s * 1.5 };
      this.grips.forEach((g, i) => { g.size = on ? 2.0 : 1.22; g.m.scale.set(g.size * g.s, g.size, g.size); g.m.position.x = on ? [-2.85, 3.0][i] : g.x; });
    }
    if (this.phone) { this.phone.group.position.x = this.stand.position.x = this.stand2.position.x = this.phoneX = on ? -.55 : 1.35; }
  }

  pic(name) { const p = picture(`${this.base}img/${name}.webp`); this.pictures.push(p); return p; }

  asset(name) { return `${this.base}assets/${name}`; }

  // ---- first screen: letters, Ram, the first streets -------------------------------------------------------------
  async first(progress = () => {}) {
    let done = 0;
    const step = p => p.then(x => { progress(++done / 6); return x; });
    const [letters, ram, lines, houses, props, small] = await Promise.all([
      step(loadPack(this.asset('letters.bin'))), step(loadPack(this.asset('ram.bin'))), step(loadLines(this.asset('ram-hair.bin'))),
      step(loadPack(this.asset('houses.bin'))), step(loadPack(this.asset('props.bin'))), step(Promise.all([loadPack(this.asset('figure.bin')), loadPack(this.asset('mini-head.bin'))])),
    ]);
    Object.assign(this, { houses, props, small, lines });
    this.hero(letters, ram, lines);
    this.street();
  }

  hero(letters, pack, lines) {
    const z = this.heroZone = this.zone(-1, 1.12), { mat } = this;
    this.letters = [['r', -3.341], ['a', 0], ['m', 3.784]].map(([n, x]) => {
      const m = new T.Mesh(letters[n], mat);
      m.position.set(x, 0, 0);
      z.add(m);
      return { m, rise: new Spring(-3.9, 70, 9.5), squash: new Spring(0, 190, 10) };
    });
    this.wall = new T.Mesh(letters.w, mat);
    z.add(this.wall);
    const steps = new T.Mesh(paint(new T.BoxGeometry(12.4, .10, 3.1), '#e2c1a4'), mat);
    steps.position.set(.44, .012, .1);
    z.add(steps);

    this.pack = pack;
    const big = this.big = new Ram(pack, lines);
    big.root.position.set(.10, 4.66, -1.15);
    big.root.scale.setScalar(1.16);
    big.shared.uCut.value = 1.74;
    big.shared.uFill.value.setRGB(.66, .60, .59);        // a soft light from the front, so his face is never in the dark
    z.add(big.root);
    this.grips = [[-2.72, 1], [2.22, -1]].map(([x, s], i) => {
      const m = new T.Mesh(pack.grip, big.handMaterial);
      m.position.set(x, 3.02, .53);
      m.scale.set(1.22 * s, 1.22, 1.22);
      z.add(m);
      return { m, x, s, size: 1.22, up: new Spring(-1.6, 120, 13), i };
    });
    this.wave = new T.Mesh(pack.wave, big.handMaterial);
    this.wave.visible = false;
    z.add(this.wave);
    this.waving = { k: new Spring(0, 80, 12), on: false };
    this.actor = new Actor(big);
    this.actor.home = 4.66;
    this.actor.lift.set(-4.4);

    // birds rest on the letters until something startles them
    const top = [[-4.0, 3.27, .10, -1.2], [-3.3, 3.27, -.16, -2.2], [-3.05, 3.27, .2, -1.4], [-2.6, 3.06, .1, -1.9], [.10, 3.02, .1, -1.5], [2.75, 3.27, .05, -1.0], [5.15, 3.1, .42, -2.0], [-5.9, .06, 2.0, .3], [-5.5, .06, 2.5, 1.2], [-5.2, .06, 1.9, 2.0], [6.4, .06, 2.3, 2.6], [6.9, .06, 1.8, 3.4], [6.0, .06, 2.9, 4.0], [-7.0, .06, 1.6, 5.0], [7.6, .06, 2.7, .4], [2.05, 3.02, .1, -1.7]];
    this.pigeons = new Pigeons(top);
    z.add(this.pigeons.mesh);
  }

  street() {
    const z = this.streetZone = this.zone(-1, 4.4), h = this.houses, p = this.props;
    const rows = { shops: [], haveli: [], tea: [], tower: [] };
    const put = (n, ...a) => rows[n].push(a);
    // beside and behind the letters
    for (const [n, x, zz, s] of [['tower', -10.3, -2.6, 1.15], ['shops', -8.2, -2.3, 1.12], ['haveli', -6.1, -2.5, 1.15], ['tea', -3.95, -2.3, 1], ['shops', 3.6, -2.4, 1.05], ['haveli', 6.6, -2.5, 1.15], ['tea', 8.6, -2.2, 1.1], ['tower', 10.6, -2.6, 1.2]]) put(n, x, zz, 0, s);
    for (const [n, x, zz, s] of [['haveli', -9.4, -6.0, 1.6], ['tower', -6.9, -5.6, 1.6], ['haveli', -4.4, -6.2, 1.7], ['tower', 4.6, -5.8, 1.6], ['shops', 7.6, -5.6, 1.7], ['tower', 10.4, -5.9, 1.6]]) put(n, x, zz, 0, s);
    // the bazaar: both sides face the road
    let at = -2.35;
    for (const [n, w] of [['shops', 2.1], ['haveli', 1.72], ['tea', 1.86], ['tower', 1.36], ['shops', 2.1]]) { put(n, -1.24, at - w / 2, 90); at -= w; }
    at = -2.35;
    for (const [n, w] of [['tower', 1.36], ['tea', 1.86], ['shops', 2.1], ['haveli', 1.72], ['tea', 1.86]]) { put(n, 1.24, at - w / 2, -90); at -= w; }
    const grow = this.growing = plaster({ defines: { GROW: 1 }, uniforms: { uGrow: this.grow } });
    for (const n in rows) z.add(crowd(h[n], grow, rows[n]));

    z.add(crowd(p.ashoka, grow, [[-5.35, 1.0, 0, 1.15], [6.35, 1.0, 40, 1.15], [-7.6, .6, 80, 1.3], [8.6, .5, 120, 1.3]]));
    z.add(crowd(p.neem, grow, [[-9.6, 1.4, 0, 1.5], [10.8, 1.2, 60, 1.6], [-12.2, -1, 20, 1.7], [13, -1.4, 90, 1.7]]));
    z.add(crowd(p.lamp, this.mat, [[-.98, -3.3, 90], [.98, -5.6, 90], [-.98, -8.0, 90], [.98, -10.4, 90]]));
    z.add(crowd(p.cow, this.mat, [[7.3, 2.0, 200, 1.35], [-.62, -9.2, 60, 1]]));
    z.add(crowd(p.cart, this.mat, [[-6.7, 2.1, 12, 1.25], [.66, -7.2, 90, .8]]));
    z.add(crowd(p.rickshaw, this.mat, [[-.62, -5.5, 92, 1.0]]));
    this.flags = bunting([[[-1.2, 1.92, -3.1], [1.2, 1.75, -3.5], .22, 13], [[-1.2, 1.85, -5.3], [1.2, 1.95, -5.0], .24, 13], [[-1.2, 1.7, -7.4], [1.2, 1.9, -7.8], .2, 13], [[-1.2, 1.9, -9.6], [1.2, 1.8, -9.3], .24, 13], [[-1.2, 1.8, -11.2], [1.2, 1.9, -11.5], .22, 13]]);
    z.add(this.flags);

    // the rider: he leads the way from the gate to the first site
    const bike = this.bike = new T.Group(), body = this.bikeBody = new T.Group();
    this.scooter = new T.Mesh(p.scooter, this.toy);
    this.scooter.rotation.y = -90 * D;
    this.scooter.scale.setScalar(.92);
    body.add(this.scooter);
    const rider = this.rider = new Figure(...this.small, { helmet: true });
    rider.root.scale.setScalar(.115);
    rider.root.position.set(0, .345, -.10);
    rider.torso.rotation.x = .10;
    [0, 1].forEach(i => { const s = i ? -1 : 1; rider.hand(i, s * 1.20, .86, 1.95, s * .8, -1, -.4); rider.foot(i, s * .52, -1.42, 1.18); });
    body.add(rider.root);
    // his own phone, for the photos
    this.pocket = new T.Mesh(paint(new T.BoxGeometry(.42, .74, .06), '#22252c'), this.toy);
    this.pocket.visible = false;
    rider.torso.add(this.pocket);
    bike.add(body);
    this.scene.add(bike);
    this.route = new T.CatmullRomCurve3([V(.12, 0, -2.9), V(.22, 0, -5.4), V(-.06, 0, -8.6), V(.05, 0, -13), V(-.05, 0, -18), V(-.6, 0, -21.4), V(-1.4, 0, -23), V(-1.95, 0, -23.9)]);
    this.lean = new Spring(0, 60, 9);
    this.bob = new Spring(0, 240, 9);
    this.head = new Spring(0, 40, 9);
    this.shoot = new Spring(0, 90, 13);
  }

  // ---- everything after the first screen ----------------------------------------------------------------------------
  async rest() {
    const [home, mahal, jal] = await Promise.all(['home.bin', 'mahal.bin', 'jal.bin'].map(n => loadPack(this.asset(n))));
    this.square();
    this.house(home);
    this.palace(mahal);
    this.kites();
    this.roof(jal);
    this.lake(jal);
    this.ready = true;
  }

  square() {
    const z = this.squareZone = this.zone(1.1, 6.05, Z.square + 18), h = this.houses, p = this.props, c = -18;
    const rows = { shops: [], haveli: [], tea: [], tower: [] };
    for (const [n, a, R, s] of [['haveli', 60, 7.4, 1.1], ['tea', 84, 7.2, 1.1], ['tower', 104, 7.3, 1.1], ['shops', 124, 7.4, 1.1], ['haveli', 143, 9.2, 1.25], ['tower', 217, 9.4, 1.25], ['shops', 233, 8.8, 1.2], ['tea', 256, 7.4, 1.1], ['haveli', 280, 7.4, 1.1], ['shops', 304, 7.4, 1.1]]) rows[n].push([Math.sin(a * D) * R, c + Math.cos(a * D) * R, a + 180, s]);
    rows.haveli.push([-2.75, -20.2, 24, 1.12]);        // the house he has come to see
    rows.tower.push([4.15, -21.0, -28, 1.05]);         // the office
    for (const n in rows) z.add(crowd(h[n], this.mat, rows[n]));
    z.add(crowd(p.neem, this.mat, [[-5.0, -16.6, 0, 1.15], [5.4, -17.6, 90, 1.2], [-4.6, -21.6, 40, 1.1], [1.2, -23.6, 10, 1.3]]));
    z.add(crowd(p.lamp, this.mat, [[-4.0, -18.4, 40], [3.0, -15.4, 0], [2.4, -22.6, 0]]));
    this.taxi = new T.Mesh(p.rickshaw, this.mat);
    this.taxi.scale.setScalar(1.12);
    z.add(this.taxi);
    z.add(crowd(p.cow, this.mat, [[3.5, -16.4, 150, 1.05]]));
    z.add(crowd(p.cart, this.mat, [[-3.8, -15.6, 60, 1]]));

    const phone = this.phone = new Phone(['visit-pin', 'visit-camera', 'visit-send'].map(n => this.pic(n)), this.toy, 2.55);
    const stand = new T.Mesh(paint(new T.CylinderGeometry(.62, .72, .16, 32), '#fdf0df'), this.mat), stand2 = new T.Mesh(paint(new T.CylinderGeometry(.80, .86, .07, 32), '#e3a08c'), this.mat);
    stand.position.set(1.35, .11, -17.6); stand2.position.set(1.35, .035, -17.6);
    this.stand = stand; this.stand2 = stand2; this.phoneX = 1.35;
    phone.group.position.set(1.35, 1.50, -17.6);
    phone.group.rotation.set(-.05, -.16, 0);
    this.phoneUp = new Spring(0, 70, 10);
    z.add(phone.group, stand, stand2);

    // the pin and the ripple where it lands
    const pin = this.pin = new T.Group(), prof = [];
    for (let i = 0; i <= 22; i++) { const a = -Math.PI / 2 + Math.PI * i / 22; prof.push(new T.Vector2(Math.cos(a) * .26, .72 + Math.sin(a) * .26)); }
    const drop = [new T.Vector2(.002, 0), new T.Vector2(.045, .10), new T.Vector2(.11, .27), new T.Vector2(.185, .47), new T.Vector2(.236, .60), ...prof.filter(q => q.y > .63), new T.Vector2(.001, .98)];
    pin.add(new T.Mesh(paint(new T.LatheGeometry(drop, 28), '#d63b34'), this.toy));
    const dot = new T.Mesh(paint(new T.SphereGeometry(.105, 20, 14), '#fff6ea'), this.toy);
    dot.position.set(0, .74, .19);
    pin.add(dot);
    pin.position.set(-2.32, 0, -18.95);
    this.pinY = new Spring(5, 95, 9);
    this.ripple = [0, 1].map(() => { const m = this.ring(); m.position.set(-2.32, .02, -18.95); z.add(m); return m; });
    z.add(pin);

    // three photos of the house, taken inside this little world
    this.photos = [0, 1, 2].map(i => {
      const s = screen(.92, .69, { radius: .03, edge: .045, a: null });
      s.visible = false;
      z.add(s);
      return { s, k: new Spring(0, 60, 10), flash: 0 };
    });
    this.arc = new Thread(40, '#f2a01e', 5, 16);
    z.add(this.arc.mesh);
    this.letter = new T.Mesh(this.envelope(), this.toy);
    z.add(this.letter);
    this.officeTick = tick('#2f8f4e', .74);
    this.officeTick.position.set(4.0, 2.05, -19.6);
    this.officeS = new Spring(0, 130, 11);
    this.pinTick = tick('#2f8f4e', .5);
    this.pinTick.position.set(-1.9, 1.20, -18.75);
    this.pinS = new Spring(0, 130, 11);
    z.add(this.officeTick, this.pinTick);
  }

  ring() {
    const m = new T.Mesh(new T.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), new T.ShaderMaterial({
      glslVersion: T.GLSL3, transparent: true, depthWrite: false, uniforms: { k: { value: 0 } },
      vertexShader: 'out vec2 p;\nvoid main() { p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'in vec2 p;\nout vec4 c;\nuniform float k;\nvoid main() { float r = length(p), w = .05; c = vec4(.86, .22, .18, smoothstep(w, 0., abs(r - k * .92)) * (1. - k)); }',
    }));
    m.castsShadow = false;
    return m;
  }

  envelope() {
    const g = new T.BufferGeometry(), a = .20, b = .14, d = .012;
    // front and back sheet with a raised flap line
    const p = [-a, -b, d, a, -b, d, a, b, d, -a, b, d, 0, -.02, d + .018, -a, -b, -d, a, -b, -d, a, b, -d, -a, b, -d];
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3));
    g.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 6, 5, 7, 7, 5, 8]);
    const h = g.toNonIndexed();
    h.computeVertexNormals();
    return paint(h, '#fff3e2');
  }

  // take the pictures for the photo step: same house, three standpoints
  snapshots() {
    const cam = new T.PerspectiveCamera(34, 4 / 3, .1, 60), was = this.zones.map(z => z.g.visible), bike = this.bike.visible;
    const hide = [this.phone.group, this.pin, this.letter, this.arc.mesh, this.officeTick, this.pinTick, ...this.ripple, ...this.photos.map(p => p.s)], seen = hide.map(o => o.visible);
    this.zones.forEach(z => { z.g.visible = z.g === this.squareZone; });
    hide.forEach(o => { o.visible = false; });
    this.bike.visible = false;
    setHour(9.4);
    this.scene.updateMatrixWorld(true);
    this.sun.render(this.r, this.scene, V(-2.4, 1, Z.square - 1.4), 4);
    [[[-.9, 1.3, -14.6], [-2.7, 1.25, -20.2]], [[-1.75, .62, -17.5], [-2.42, .60, -19.6]], [[-.5, 2.2, -17.3], [-2.75, 1.7, -20.4]]].forEach(([eye, look], i) => {
      const rt = new T.WebGLRenderTarget(512, 384, { samples: 4, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
      for (const p of [eye, look]) p[2] += Z.square + 18;
      cam.position.set(...eye); cam.lookAt(...look); cam.updateMatrixWorld();
      this.r.setRenderTarget(rt);
      this.r.clear();
      this.r.render(this.scene, cam);
      const u = this.photos[i].s.material.uniforms;
      u.uA.value = u.uB.value = rt.texture;
    });
    this.r.setRenderTarget(null);
    this.zones.forEach((z, i) => { z.g.visible = was[i]; });
    hide.forEach((o, i) => { o.visible = seen[i]; });
    this.bike.visible = bike;
  }

  house(m) {
    const z = this.homeZone = this.zone(4.4, 11.78, Z.home + 34), p = this.props, h = this.houses, at = this.at = new T.Group();
    at.position.set(0, 0, -34);
    z.add(at);
    const add = (n, x = 0, y = 0, zz = 0, parent = at) => { const o = new T.Mesh(m[n], this.mat); o.position.set(x, y, zz); parent.add(o); return o; };
    add('plot'); add('shell');
    this.leafL = add('frontl', -1.77, 0, 1.05); this.leafR = add('frontr', 1.77, 0, 1.05);
    this.onRoof = add('roof', 0, 2.26, 0);
    this.family = add('people', -.08, .02, 1.56);
    this.clip = add('papers', 2.05, .72, 1.75);
    this.medal = add('badge', 0, 4.1, .2);
    this.s = { open: new Spring(0, 30, 8), people: new Spring(0, 130, 10), roof: new Spring(0, 80, 9), papers: new Spring(0, 70, 10), badge: new Spring(0, 60, 8), turn: new Spring(0, 12, 5) };
    // green ticks appear on the things that were checked: stop, place
    this.ticks = [
      [6, .62, .66, 1.72], [6, -2.1, 1.46, .7], [6, 2.1, .56, .3], [6, 1.95, 2.0, 1.0],
      [7, -.05, .86, 1.70],
      [8, 1.11, .66, -.62], [8, -.86, .98, .15], [8, 1.54, .76, -.40], [8, .62, 2.12, -.42], [8, -.36, 2.12, -.72], [8, .90, 1.0, .05], [8, -.80, 2.12, .10],
      [9, -.55, 2.86, .1], [9, 1.18, 2.98, -.3], [9, .98, 2.62, .8],
    ].map(([s, x, y, zz], i) => { const k = tick('#2f8f4e', s === 8 ? .21 : .27); k.position.set(x, y, zz); at.add(k); return { k, s, late: (i % 7) * .055, on: new Spring(0, 190, 13) }; });

    const phone = this.phone2 = new Phone(['nest-plan', 'nest-camera', 'nest-list'].map(n => this.pic(n)), this.toy, 1.9);
    phone.group.position.set(2.95, 1.5, .9);
    at.add(phone.group);
    this.phone2S = new Spring(0, 60, 10);

    z.add(crowd(p.neem, this.mat, [[-5.6, -36.5, 0, 1.6], [5.8, -37.2, 60, 1.7], [-7.4, -33, 20, 1.5], [7.8, -34.4, 80, 1.6], [-3.6, -40, 130, 1.8], [3.4, -40.2, 200, 1.7], [0, -42, 0, 1.6], [-8.6, -39.5, 10, 2], [9, -40.5, 100, 2]]));
    z.add(crowd(p.ashoka, this.mat, [[-4.3, -37.6, 0, 1.3], [4.5, -38.2, 50, 1.3], [6.8, -31.6, 90, 1.2]]));
    const rows = { shops: [[-6.4, -43.2, 12, 1.3]], haveli: [[6.4, -43.6, -10, 1.3], [-10.6, -38.2, 60, 1.2]], tea: [[1.2, -44.4, 0, 1.3], [10.8, -37.4, -64, 1.2]], tower: [[-2.4, -44.2, 0, 1.3]] };
    this.backRow = [];
    for (const n in rows) { const c = crowd(h[n], this.mat, rows[n]); this.backRow.push(c); z.add(c); }
  }

  palace(m) {
    const z = this.mahalZone = this.zone(11.1, 19.6, Z.mahal + 66), p = this.props, g = new T.Group();
    g.position.set(0, .10, -66);
    z.add(g);
    g.add(new T.Mesh(m.wall, this.mat));
    const bays = [];
    for (const [y, xs, s] of [[1.46, [-4.18, -1.93, -1.12, 1.12, 1.93, 4.18], 1], [2.96, [-4.18, -1.93, -1.12, 1.12, 1.93, 4.18], 1], [4.36, [-2.6, -1.86, -1.12, -.37, .37, 1.12, 1.86, 2.6], .8], [5.26, [-1.32, -.66, 0, .66, 1.32], .78]]) for (const x of xs) bays.push([x, .02, 0, s, y]);
    g.add(crowd(m.bay, this.mat, bays));
    this.windows = OPEN.map(([x, y], i) => {
      const leaf = [-1, 1].map(s => { const l = new T.Mesh(m.shutter, this.mat); l.position.set(x + s * .585, y + .03, .075); if (s > 0) l.rotation.y = Math.PI; g.add(l); return l; });
      const [name, ratio] = TOOLS[i], w = Math.min(2.75, 1.95 * ratio), hh = w / ratio;
      const pic = screen(w + .09, hh + .09, { radius: .05, edge: .045, a: this.pic(name) });
      g.add(pic);
      return { x, y, leaf, pic, w, h: hh, open: new Spring(0, 42, 9), out: new Spring(0, 34, 9.5) };
    });
    z.add(crowd(p.ashoka, this.mat, [[-6.2, -63.4, 0, 1.4], [6.2, -63.4, 40, 1.4], [-7.6, -65, 90, 1.6], [7.6, -65, 130, 1.6]]));
    z.add(crowd(p.lamp, this.mat, [[-3.4, -62.6, 0, 1.1], [3.4, -62.6, 0, 1.1]]));
    z.add(crowd(p.cow, this.mat, [[-4.6, -61.4, -30, 1.2], [5.2, -60.6, 190, 1.1]]));
    this.taxi2 = new T.Mesh(p.rickshaw, this.mat);
    this.taxi2.scale.setScalar(1.2);
    z.add(this.taxi2);
    z.add(crowd(p.cart, this.mat, [[-2.3, -61.7, 8, 1.1]]));
    const h = this.houses;
    z.add(crowd(h.haveli, this.mat, [[-7.0, -67.4, 6, 1.35], [7.2, -67.6, -6, 1.35], [12.2, -68.4, -10, 1.4]]), crowd(h.shops, this.mat, [[-9.8, -67.6, 8, 1.35], [9.8, -67.8, -8, 1.35]]), crowd(h.tower, this.mat, [[-12.3, -68, 10, 1.4]]));
  }

  kites() {
    const z = this.kiteZone = this.zone(17.6, 21.45);
    this.fleet = KITES.map(([a, b, style], i) => {
      const k = kite(a, b, style, i * .37), th = new Thread(26, '#fff1de', 1.1);
      k.scale.setScalar(1.75);
      z.add(k, th.mesh);
      return { k, th, i, p: V(...[[-3.9, 15.1, 0], [.5, 15.8, -1], [4.5, 14.9, 0], [-1.5, 12.9, 1], [2.3, 12.4, 1.5], [5.3, 11.6, 0], [-4.3, 10.9, 0]][i]).add(V(0, 0, Z.kites)), n: V(...[[-2.2, 16.3, 0], [2.1, 16.5, 0], [-2.7, 14.1, 0], [1.3, 14.3, 0], [-1.3, 12.0, 0], [2.8, 12.2, 0], [.6, 10.2, 0]][i]).add(V(0, 0, Z.kites)), gust: new Spring(0, 50, 6), roll: 0 };
    });
    this.flock = Array.from({ length: 11 }, (_, i) => {
      const [a, b, s] = KITES[(i * 3 + 1) % 7], k = kite(a, b, s, i * .77);
      k.scale.setScalar(.8 + (i % 3) * .25);
      z.add(k);
      return { k, p: V((i * 7.3) % 34 - 17, 11 + (i * 3.7) % 11, Z.kites - 16 - (i * 5.1) % 24), i };
    });
  }

  roof(m) {
    const z = this.roofZone = this.zone(18.6, 21.9), h = this.houses, g = new T.Group(), Y = 2.2;
    g.position.set(0, Y, Z.roof);
    z.add(g);
    g.add(new T.Mesh(m.terrace, this.mat));
    const rows = { shops: [[-6.6, -96.5, 0, 1.2], [5.9, -100.6, 0, 1.3], [-1.6, -102.2, 0, 1.3], [11.4, -99.6, -14, 1.3]], haveli: [[6.4, -95.6, -10, 1.0], [-9.6, -99.4, 10, 1.2], [2.3, -103.4, 0, 1.2], [-12.6, -95.4, 20, 1.2]], tea: [[-5.4, -101, 0, 1.4], [9.2, -95.8, -8, 1.3]], tower: [[-8.0, -103, 0, 1.2], [8.6, -103.4, 0, 1.15]] };
    const town = new T.Group();
    for (const n in rows) town.add(crowd(h[n], this.mat, rows[n]));
    z.add(town);
    town.position.z = Z.roof + 94;
    const f = this.flyer = new Figure(...this.small);
    f.root.scale.setScalar(.225);
    f.root.position.set(.55, 1.84 * .225, .55);
    g.add(f.root);
    [0, 1].forEach(i => { const s = i ? -1 : 1; f.foot(i, s * .30, -1.70, i ? -.22 : .22); });
    this.reel = new T.Mesh(m.reel, this.mat);
    this.reel.scale.setScalar(1.3);
    this.reel.position.set(.05, .14, .85);
    this.reel.rotation.y = .5;
    g.add(this.reel);
    this.hero2 = kite('#d6336c', '#ffd43b', 4, .2);
    this.hero2.scale.setScalar(1.25);
    this.line = new Thread(48, '#fff6e6', 1.5);
    this.slack = new Thread(18, '#fff6e6', 1.3);
    z.add(this.hero2, this.line.mesh, this.slack.mesh);
    this.tug = new Spring(0, 55, 6);
    this.kiteAt = V(4, 7, Z.roof - 6);
    this.handAt = V(0, 0, 0);
  }

  lake(m) {
    const z = this.lakeZone = this.zone(21.05, 99);
    this.water = makeWater();
    z.add(this.water);
    const put = (geo, x, y, zz, s, turn = 0) => {
      const a = new T.Mesh(geo, this.mat), b = new T.Mesh(geo, this.mirror ||= plaster({ defines: { MIRROR: 1 }, side: T.DoubleSide }));
      for (const o of [a, b]) { o.position.set(x, y, zz); o.scale.setScalar(s); o.rotation.y = turn; z.add(o); }
      b.castsShadow = false;
      return [a, b];
    };
    put(m.palace, 0, 0, Z.lake - 19.5, 1.62);
    this.boats = [put(m.boat, -4.6, .02, Z.lake - 9, 1.5, .4), put(m.boat, 5.4, .02, Z.lake - 11.5, 1.5, 2.7)];
    // paper lanterns drift up all evening; small clay lamps float near the steps
    const paper = lantern();
    this.lamps = new T.InstancedMesh(paper, this.mat, 34);
    this.lampData = Array.from({ length: 34 }, (_, i) => ({ x: ((i * 7.9) % 30) - 15, z: Z.lake - 6.5 - (i * 4.7) % 22, y: (i * 2.3) % 15, v: .22 + (i % 5) * .035, s: .8 + (i % 4) * .18, p: i * 1.3 }));
    this.lamps.frustumCulled = false;
    this.lamps.castsShadow = false;
    z.add(this.lamps);
    const diya = paint(new T.SphereGeometry(.05, 10, 8).scale(1, .9, 1), '#ffb347', .6);
    this.diyas = new T.InstancedMesh(diya, this.mat, 26);
    this.diyas.frustumCulled = false;
    this.diyas.castsShadow = false;
    z.add(this.diyas);
    this.wish = { m: new T.Mesh(paper, this.mat), t: -1 };          // the lantern that carries your message
    this.wish.m.visible = false;
    this.wish.m.castsShadow = false;
    z.add(this.wish.m);
    this.o = new T.Object3D();
    // the last picture of the day: he leaves with a lantern
    const f = this.floater = new Figure(...this.small);
    f.root.scale.setScalar(.20);
    // lit by the lantern above him, not by the moon
    const warm = { uSunDir: V(.22, .74, .62).normalize(), uSunCol: new T.Color('#ffc07a').multiplyScalar(1.65), uSkyCol: new T.Color('#ffb478').multiplyScalar(.85), uGroundCol: new T.Color('#6a74cc').multiplyScalar(.60) };
    f.root.traverse(o => { if (o.isMesh) for (const k in warm) o.material.uniforms[k] = { value: warm[k] }; });
    f.ram.shared?.uFill.value.setRGB(.34, .24, .16);
    this.balloon = new T.Mesh(lantern(36), this.mat);
    this.balloon.castsShadow = false;
    this.strings = [0, 1].map(() => new Thread(14, '#ffe2b0', 1.4));
    this.bye = new Spring(0, 60, 9);
    z.add(f.root, this.balloon, ...this.strings.map(s => s.mesh));
  }

  // ---- one frame --------------------------------------------------------------------------------------------------------------
  update(t, dt, now, cam) {
    this.now = now;
    light.uTime.value = now % 1000;
    const [ha, hb, hk] = along(HOURS, t);
    setHour(this.hour = this.hourOverride ?? mix(ha[1], hb[1], hk));
    const [a, b, k] = along(this.narrow ? DISC_TALL : DISC, t);
    sky.uDisc.value.set(mix(a[1], b[1], k), mix(a[2], b[2], k) + (this.sunDown || 0), -1).normalize();
    sky.uDiscSize.value = mix(a[3], b[3], k);
    sky.uGlow.value = mix(a[4], b[4], k);
    sky.uDiscCol.value.copy(a[5]).lerp(b[5], k).multiplyScalar(mix(a[6], b[6], k));
    const [fa, fb, fk] = along(HAZE, t);
    light.uFog.value.set(mix(fa[1], fb[1], fk) + Math.max(0, cam.position.z - 15.4), mix(fa[2], fb[2], fk));
    this.hills.position.set(cam.position.x * .92, 0, cam.position.z);
    for (const z of this.zones) z.g.visible = t > z.from && t < z.to;
    this.petals.update(dt);

    if (this.heroZone?.visible) this.playHero(t, dt, now);
    if (this.bike) this.playBike(t, dt, now);
    if (!this.ready) return;
    if (this.squareZone.visible) this.playVisit(t, dt, now);
    if (this.homeZone.visible) this.playHome(t, dt, now);
    if (this.mahalZone.visible) this.playMahal(t, dt, now);
    if (this.kiteZone.visible) this.playKites(t, dt, now);
    if (this.roofZone.visible) this.playRoof(t, dt, now);
    if (this.lakeZone.visible) { this.playLake(t, dt, now); this.playGoodbye(t, dt, now, cam); }
  }

  playHero(t, dt, now) {
    this.letters.forEach(({ m, rise, squash }) => {
      m.position.y = .06 + rise.step(dt);
      const s = squash.to(0, dt) - clamp(rise.v * .006, -.06, .06);
      m.scale.set(1 + s * .5, 1 - s, 1 + s * .5);
    });
    this.wall.position.y = .06 + Math.min(this.letters[1].rise.x, 0);
    const w = this.waving, wk = w.k.to(w.on ? 1 : 0, dt), away = smooth(.15, .6, t);
    this.grips.forEach(g => {
      const up = g.up.step(dt), lift = g.i === 1 ? smooth(.0, .35, wk) : 0;
      g.m.position.y = 3.02 + .28 * g.size + up - lift * 1.0 - away * .9;
      g.m.position.z = -.12 + .53 * g.size - lift * .5;
      g.m.rotation.z = Math.sin(now * 1.3 + g.i * 2) * .012;
      g.m.visible = g.m.position.y > 2.2;
    });
    this.wave.visible = wk > .02;
    if (this.wave.visible) {
      this.wave.position.set(2.72, 2.35 + wk * .98, -.55);
      this.wave.scale.setScalar(1.22);
      this.wave.rotation.set(0, -.25, -.22 + Math.sin(now * 9.5) * .24 * smooth(.6, 1, wk));
    }
    this.actor.update(dt, now);
    this.pigeons.update(dt, now);
  }

  playBike(t, dt, now) {
    const { bike, route, rider } = this;
    bike.visible = t < 6.0;
    if (!bike.visible) return;
    const u = clamp((t - .42) / 2.42), k = u * u * (3 - 2 * u) * .55 + u * .45, p = route.getPointAt(k), d = route.getTangentAt(Math.min(k + .001, 1));
    const moved = bike.position.distanceTo(p) / Math.max(dt, .001);
    bike.position.copy(p);
    const want = Math.atan2(d.x, d.z), turn = Math.atan2(Math.sin(want - bike.rotation.y), Math.cos(want - bike.rotation.y));
    bike.rotation.y = want;
    this.lean.to(clamp(-turn / Math.max(dt, .001) * .10, -.28, .28), dt);
    this.bikeBody.rotation.z = this.lean.x;
    this.bikeBody.position.y = Math.abs(Math.sin(now * 23)) * .0035 + Math.sin(k * 90) * .006 * clamp(moved, 0, 1);
    // on the way he looks ahead; at the site he turns to the house, then lifts his phone
    const site = smooth(2.6, 3.0, t), shoot = this.shoot.to(t > 3.42 && t < 4.6 ? 1 : 0, dt), r = rider.ram;
    this.head.to(site * (t < 4.6 ? .55 : -.9) + (1 - site) * Math.sin(now * .8) * .22, dt);
    r.neck.rotation.set(-.02 + shoot * .03, this.head.x, Math.sin(now * 1.1) * .03, 'YXZ');
    r.face.lidL = r.face.lidR = Math.sin(now * 1.7) > .985 ? .1 : 1;
    r.apply();
    const s = [1.20, .86, 1.95], h = [.55, 2.05, 1.65];
    rider.hand(0, ...s.map((x, i) => mix(x, h[i], shoot)), .8, -1, -.4);
    rider.hand(1, -s[0], s[1], s[2], -.8, -1, -.4);
    this.pocket.visible = shoot > .1;
    this.pocket.position.set(.52, 2.35, 1.72);
    this.pocket.rotation.set(-.1, .25, 0);
    this.pocket.scale.setScalar(clamp(shoot * 1.4));
  }

  playVisit(t, dt, now) {
    // round the square, slowly
    const ta = now * .16 + 2.2;
    this.taxi.position.set(Math.cos(ta) * 5.75, Math.abs(Math.sin(now * 19)) * .006, -18 + Math.sin(ta) * 5.75);
    this.taxi.rotation.set(0, -ta - Math.PI / 2, Math.sin(now * 7) * .006);
    const { pin, phone } = this, up = this.phoneUp.to(t > 2.15 ? 1 : 0, dt);
    phone.group.position.y = 1.50 - (1 - up) * 3.2 + Math.sin(now * 1.2) * .012;
    phone.group.rotation.y = -.16 + (1 - up) * 2.2 + Math.sin(now * .7) * .03;
    phone.group.visible = up > .02;
    phone.update(t < 3.5 ? 0 : t < 4.5 ? 1 : 2, dt);

    const down = t > 2.72, y = this.pinY.to(down ? 0 : 5, dt);
    pin.position.y = Math.max(y, 0) + .04;
    pin.visible = down || y < 4.8;
    const hit = y < 0 ? y : 0;
    pin.scale.set(1 - hit * .35, 1 + hit * .6, 1 - hit * .35);
    pin.rotation.y = now * .6;
    this.ripple.forEach((m, i) => { m.material.uniforms.k.value = down ? (now * .55 + i * .5) % 1 : 1; });
    this.pinTick.material.uniforms.uS.value = Math.max(0, this.pinS.to(t > 3.3 ? 1 : 0, dt));

    // photos: out of the house with a flash, then into the phone
    this.photos.forEach((p, i) => {
      const out = t > 3.62 + i * .16, back = smooth(4.22 + i * .06, 4.52 + i * .06, t), k = p.k.to(out ? 1 : 0, dt);
      if (out && !p.was) p.flash = 1;
      p.was = out;
      p.flash = Math.max(0, p.flash - dt * 2.4);
      p.s.visible = k > .03 && back < .985;
      if (!p.s.visible) return;
      const x = [-2.9, -1.75, -.62][i], y0 = 2.75 + [0, .22, .02][i];
      p.s.position.set(mix(mix(-2.4, x, k), this.phoneX, back), mix(mix(1.0, y0, k), 1.6, back) + Math.sin(now * 1.4 + i) * .03 + Math.sin(back * Math.PI) * .5, mix(mix(-19.4, -17.6 + i * .12, k), -17.45, back));
      p.s.rotation.set(-.05, .30 - back * .3, [.10, -.05, .07][i] * k * (1 - back));
      p.s.scale.setScalar(Math.max(.01, k * (1 - back * .8)));
      p.s.material.uniforms.uFlash.value = p.flash * p.flash;
    });

    // the file travels to the office, and is ticked off there
    const go = smooth(4.55, 4.95, t), from = [this.phoneX, 2.75, -17.6], to = [4.0, 1.75, -19.9];
    const at = (s, o) => o.set(mix(from[0], to[0], s), mix(from[1], to[1], s) + Math.sin(s * Math.PI) * 1.25, mix(from[2], to[2], s));
    this.arc.mesh.visible = go > .01;
    if (this.arc.mesh.visible) { this.arc.set(at); this.arc.uniforms.uUpTo.value = go; }
    this.letter.visible = go > .01 && go < .995;
    at(go, this.letter.position);
    this.letter.rotation.set(.2, Math.sin(now * 2) * .3, Math.sin(now * 3) * .12);
    this.letter.scale.setScalar(1.5 * smooth(0, .12, go) * (1 - smooth(.9, 1, go) * .7));
    this.officeTick.material.uniforms.uS.value = Math.max(0, this.officeS.to(go > .96 ? 1 : 0, dt));
  }

  playHome(t, dt, now) {
    const { s } = this, on = (a, b = 99) => (t > a && t < b ? 1 : 0);
    const open = s.open.to(on(7.55, 10.75), dt), roof = s.roof.to(on(8.62), dt), people = s.people.to(on(6.58), dt), papers = s.papers.to(on(9.62, 10.72), dt), badge = s.badge.to(on(10.72), dt);
    this.leafL.rotation.y = -open * 122 * D;
    this.leafR.rotation.y = open * 122 * D;
    this.family.scale.set(1, Math.max(.001, people), 1);
    this.family.visible = people > .02;
    this.family.position.y = .02 + Math.abs(Math.sin(now * 3.4)) * .035 * on(6.6, 7.5);
    this.onRoof.visible = roof > .01;
    this.onRoof.scale.set(1, Math.max(.001, roof), 1);
    this.clip.visible = papers > .02;
    this.clip.scale.setScalar(Math.max(.001, papers * 1.15));
    this.clip.position.set(1.75, .70 - (1 - papers) * .8, 1.95);
    this.clip.rotation.y = -.25 + Math.sin(now * .9) * .05;
    this.medal.visible = badge > .02;
    this.medal.scale.setScalar(Math.max(.001, badge * 1.05));
    this.medal.position.y = 3.62 + (1 - badge) * 1.4 + Math.sin(now * 1.3) * .03;
    this.medal.rotation.y = (1 - badge) * 5 + Math.sin(now * .8) * .16;
    if (badge > .8 && !this.thrown) { this.petals.burst(this.medal.getWorldPosition(V(0, 0, 0)), 1.5, 0); this.thrown = true; }
    if (t < 10.4) this.thrown = false;
    for (const k of this.ticks) k.k.material.uniforms.uS.value = Math.max(0, k.on.to(t > k.s - .32 + k.late && t < k.s + (k.s === 8 ? .62 : .72) || t > 10.8 && k.s !== 8 && k.s !== 7 ? 1 : 0, dt));
    const ph = this.phone2S.to(on(5.55, 11.7), dt), g = this.phone2.group;
    g.visible = ph > .02 && !this.narrow;
    g.position.set(2.95, 1.35 - (1 - ph) * 3.6 + Math.sin(now * 1.1) * .03, .9);
    g.rotation.y = -.34 + (1 - ph) * 2 + Math.sin(now * .6) * .05;
    this.phone2.update(t < 6.5 ? 0 : t < 9.5 ? 1 : 2, dt);
  }

  playMahal(t, dt, now) {
    const tx = 15 - (now * 1.15) % 30;
    this.taxi2.position.set(tx, Math.abs(Math.sin(now * 19)) * .006, -61.0);
    this.taxi2.rotation.set(0, Math.PI, Math.sin(now * 7) * .006);
    this.windows.forEach((w, i) => {
      const n = 13 + i, open = w.open.to(t > n - .62 ? 1 : 0, dt), out = w.out.to(t > n - .42 && t < n + .48 ? 1 : 0, dt), side = i % 2 ? -1 : 1;
      w.leaf[0].rotation.y = -open * 128 * D;
      w.leaf[1].rotation.y = Math.PI + open * 128 * D;
      const small = Math.min(1.02 / w.w, .70 / w.h), s = mix(small, 1, out);
      w.pic.visible = open > .04;
      w.pic.position.set(w.x + side * .10 * out, w.y + mix(.44, .60, out) + Math.sin(now * 1.1 + i) * .015 * out, mix(-.42, 1.45, out));
      w.pic.rotation.y = side * .14 * out + Math.sin(now * .7 + i) * .02 * out;
      w.pic.scale.setScalar(s);
      w.pic.material.uniforms.uShade.value = mix(.72, 1, clamp(out * 1.3));
    });
  }

  fly(k, p, now, i, amp = 1) {
    const a = now * .5 + i * 1.7, x = Math.sin(a) * .5 * amp + Math.sin(a * 2.3) * .18 * amp, y = Math.sin(a * 1.4 + 1) * .28 * amp;
    k.position.set(p.x + x, p.y + y, p.z);
    k.rotation.set(-.42 + Math.sin(a * 1.7) * .08, Math.sin(a * .8) * .22, -Math.cos(a) * .24 * amp - Math.cos(a * 2.3) * .10 * amp);
  }

  playKites(t, dt, now) {
    const show = smooth(17.9, 19, t);
    this.fleet.forEach(f => {
      const g = f.gust.to(this.gustAt === f.i ? 1 : 0, dt), p = this.tmp ||= V(0, 0, 0);
      const rise = smooth(18.0 + f.i * .08, 18.8 + f.i * .06, t);
      p.copy(this.narrow ? f.n : f.p);
      p.y -= (1 - rise) * 9;
      this.fly(f.k, p, now, f.i, (this.narrow ? .45 : .85) + g * .9);
      f.k.rotation.z += g * Math.sin(now * 7) * .4;
      f.k.scale.setScalar((this.narrow ? 1.2 : 1.75) * (1 + g * .22));
      f.k.material.uniforms.uGust.value = g;
      f.k.visible = f.th.mesh.visible = t < 20.3;
      const e = f.k.position, tail = V(e.x * .55 - 1.5, -4, e.z + 13);
      f.th.set((s, o) => o.set(mix(e.x, tail.x, s), mix(e.y - .1, tail.y, s) - Math.sin(s * Math.PI) * 1.1, mix(e.z, tail.z, s)));
    });
    this.flock.forEach(f => this.fly(f.k, f.p, now * .8, f.i + 3, 1.4));
    this.flock.forEach(f => { f.k.visible = show > .3; });
  }

  playRoof(t, dt, now) {
    const f = this.flyer, cyc = now * .9, pull = Math.sin(cyc * 2.2), k = this.kiteAt;
    // the kite climbs when he pulls and slides when he lets go
    this.tug.to(Math.max(0, pull) * .8, dt);
    const n = this.narrow, up = smooth(20.3, 21, t);
    k.set((n ? .9 + up * .6 : 3.6) + Math.sin(cyc * .5) * (n ? .5 : 1.5) + Math.sin(cyc * 1.1) * (n ? .2 : .4), (n ? 4.35 : 5.45) + Math.sin(cyc * .7) * .4 + this.tug.x * .6 + up * (n ? 2 : 2.45), Z.roof - 5.5);
    this.hero2.position.copy(k);
    this.hero2.rotation.set(-.35, -.25 + Math.sin(cyc * .8) * .2, -Math.cos(cyc * .5) * .32 - Math.cos(cyc * 1.1) * .18);
    this.hero2.material.uniforms.uGust.value = this.tug.x * .6;
    f.root.rotation.y = 2.55 - .12 * Math.sin(cyc * .5);
    f.torso.rotation.set(-.10 - this.tug.x * .06, 0, Math.sin(cyc * .5) * .03);
    // hands: one high on the string, one low, swapping with each pull
    const h = .5 + .5 * pull;
    f.hand(1, -.35, 2.15 + h * .55, 1.15 - h * .25, -1, -.6, -.2);
    f.hand(0, .42, 1.25 - h * .35, .95 + h * .15, 1, -1, -.3);
    const glance = smooth(.55, .8, Math.sin(now * .42)), r = f.ram;
    r.neck.rotation.set(mix(-.52, .02, glance), mix(-.10, -1.05, glance), mix(.04, .10, glance), 'YXZ');
    r.face.gazeX = mix(0, -.32, glance);
    r.face.lidL = r.face.lidR = Math.sin(now * 1.9) > .985 ? .1 : 1;
    r.apply();
    f.root.updateMatrixWorld(true);
    const hand = this.handAt.set(0, -.80, .06).applyMatrix4(f.arms[1].low.matrixWorld), low = V(0, -.80, .06).applyMatrix4(f.arms[0].low.matrixWorld);
    this.line.set((s, o) => o.set(mix(hand.x, k.x, s), mix(hand.y, k.y - .06, s) - Math.sin(s * Math.PI) * .55, mix(hand.z, k.z, s)));
    const reel = this.reel.getWorldPosition(V(0, 0, 0));
    this.slack.set((s, o) => o.set(mix(low.x, reel.x, s) + Math.sin(s * 9 + now) * .015, mix(low.y, reel.y, s) - Math.sin(s * Math.PI) * .22, mix(low.z, reel.z, s)));
    this.reel.rotation.x += this.tug.v * dt * 3;
  }

  playLake(t, dt, now) {
    const { o } = this;
    this.boats.forEach((b, i) => b.forEach(m => { m.position.x += Math.sin(now * .13 + i * 3) * dt * .10; m.rotation.z = Math.sin(now * .9 + i) * .025; m.position.y = .02 + Math.sin(now * 1.1 + i) * .012; }));
    this.lampData.forEach((l, i) => {
      l.y += l.v * dt;
      if (l.y > 17) l.y = -1;
      o.position.set(l.x + Math.sin(now * .22 + l.p) * .8, l.y + .3, l.z);
      o.rotation.set(Math.sin(now * .5 + l.p) * .06, l.p, Math.sin(now * .4 + l.p) * .06);
      o.scale.setScalar(l.s * smooth(-1, .6, l.y) * smooth(17, 15.5, l.y));
      o.updateMatrix();
      this.lamps.setMatrixAt(i, o.matrix);
    });
    this.lamps.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 26; i++) {
      o.position.set(((i * 5.3) % 13 - 6.5) + Math.sin(now * .2 + i) * .15, .05 + Math.sin(now * 1.3 + i * 2) * .008, Z.lake - 3.7 - (i * 1.9) % 6.4);
      o.rotation.set(0, i, 0);
      o.scale.setScalar(.9 + .25 * Math.sin(now * 6 + i * 4));
      o.updateMatrix();
      this.diyas.setMatrixAt(i, o.matrix);
    }
    this.diyas.instanceMatrix.needsUpdate = true;
    const w = this.wish, u = this.water.material.uniforms.uRing.value;
    if (w.t >= 0) {
      w.t += dt;
      const k = w.t;
      w.m.visible = k < 14;
      w.m.position.set(w.from.x + Math.sin(k * .8) * .3, w.from.y + k * .42 + k * k * .045, w.from.z - k * .85);
      w.m.rotation.set(Math.sin(k) * .07, k * .3, Math.cos(k * .9) * .07);
      w.m.scale.setScalar(1.5 * smooth(0, .8, k));
    }
    if (u.z >= 0) { u.z += dt; if (u.z > 5) u.z = -99; }
  }

  playGoodbye(t, dt, now, cam) {
    const k = smooth(22.18, 22.98, t), f = this.floater, b = this.balloon, n = this.narrow;
    f.root.visible = b.visible = k > 0;
    this.strings.forEach(s => { s.mesh.visible = k > 0; });
    if (!k) return;
    // he hangs in a fixed spot of the picture, so he is never behind the form
    const p = (this.spot ||= V(0, 0, 0)).set(n ? .02 : -.30, mix(-2.3, n ? -.16 : -.10, k) + Math.sin(now * .55) * .035, .5).unproject(cam).sub(cam.position).normalize().multiplyScalar(n ? 6.6 : 7.4).add(cam.position);
    const lean = Math.sin(now * .8) * .10, u = .20;
    f.root.position.copy(p);
    f.root.rotation.set(-.10, .22 + Math.sin(now * .4) * .30, lean, 'YXZ');
    f.root.updateMatrixWorld(true);
    b.position.set(0, 5.0, 0).applyMatrix4(f.root.matrixWorld);
    b.position.x += Math.sin(now * .8 + .9) * .05;
    b.rotation.set(0, now * .1, -lean * .6);
    b.scale.setScalar(1.75 + Math.sin(now * 5) * .012);
    // now and then one hand lets go and waves
    const wave = this.bye.to(k > .8 && now % 7 < 2.2 ? 1 : 0, dt), w = Math.sin(now * 10) * .30 * wave;
    f.hand(1, -1.02, 2.62, .30, -1, -.4, -.5);
    f.hand(0, mix(1.02, 1.30 + w, wave), mix(2.62, 2.30, wave), mix(.30, .62, wave), 1, -.4, -.5);
    f.torso.rotation.set(.02, 0, -lean * .5);
    [0, 1].forEach(i => { const s = i ? -1 : 1, a = Math.sin(now * 2.3 + i * 2.6); f.foot(i, s * (.30 + .06 * a), -1.52 + .10 * Math.abs(a), .28 * a + .05); });
    const r = f.ram;
    r.neck.rotation.set(-.12 - this.eyes.y * .25, this.eyes.x * .55 - f.root.rotation.y * .6, -lean * .8, 'YXZ');
    r.face.gazeX = this.eyes.x * .25;
    r.face.smile = 1; r.face.low = .5 * wave + .15;
    r.face.lidL = r.face.lidR = Math.sin(now * 1.6) > .985 ? .1 : 1;
    r.apply();
    f.root.updateMatrixWorld(true);
    this.strings.forEach((s, i) => {
      const free = i ? 0 : wave, side = i ? -1 : 1, hand = V(0, -.80, .06).applyMatrix4(f.arms[i].low.matrixWorld), rest = V(side * .95, 2.2, .3).applyMatrix4(f.root.matrixWorld), rim = V(side * .10, .02, 0).applyMatrix4(b.matrixWorld.compose(b.position, b.quaternion, b.scale));
      hand.lerp(rest, free);
      s.set((q, o) => o.set(mix(hand.x, rim.x, q) + free * Math.sin(now * 3 + q * 5) * .02 * (1 - q), mix(hand.y, rim.y, q), mix(hand.z, rim.z, q)));
    });
  }

  // the message leaves as a lantern
  send(from) { this.wish.from = from.clone(); this.wish.t = 0; this.water.material.uniforms.uRing.value.set(from.x, Z.lake - 5.5, 0, 0); }

  // where shadows are needed at this moment: [centre, radius], or nothing
  shade(t, cam, path) {
    const f = this.focus;
    if (t < .5) return [f.set(.4, 2.6, -.4), 7.4];
    if (t < 2.35) return [f.set(0, .8, cam.position.z - 4.6), 6.2];
    if (t < 5.35) return [f.set(.2, 1.2, Z.square - .8), 6.6];
    if (t < 11.6) return [f.set(.2, 1.4, Z.home), 5.0];
    if (t < 12.4) return [f.set(0, 3, Z.mahal + 1), 8.2];
    if (t < 18.45) return [f.copy(path.look).setZ(Z.mahal + 1), 4.4];
    if (t < 19.3) return null;
    if (t < 21.6) return [f.set(0, 2.8, Z.roof - .4), 6.2];
    return null;
  }
}
