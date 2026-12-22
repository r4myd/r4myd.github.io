// Everything in the world that is not Ram: plaster, sky, ground, water, kites, birds, petals and paper.
import * as T from './vendor/three.js';
import { material, light } from './gl.js';
import { sky } from './day.js';
import { Z } from './shots.js';

const val = value => ({ value });
const lin = hex => new T.Color(hex);

// give a plain three.js shape the colour data the plaster material expects
export function paint(geo, hex, glow = 0) {
  const n = geo.attributes.position.count, c = new T.Color(hex).convertLinearToSRGB();
  const rgb = [c.r * 255, c.g * 255, c.b * 255, 255];
  geo.setAttribute('data', new T.BufferAttribute(Uint8Array.from({ length: n * 4 }, (_, i) => rgb[i % 4]), 4, true));
  geo.setAttribute('more', new T.BufferAttribute(Uint8Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : glow * 255)), 4, true));
  return geo;
}

// a paper lantern: white near the flame, orange towards the top, with the folds of the paper showing
export function lantern(segs = 24) {
  const g = new T.LatheGeometry([[0, .035], [.138, .012], [.150, 0], [.183, .075], [.209, .16], [.227, .26], [.231, .345], [.221, .43], [.194, .505], [.140, .555], [.06, .578], [0, .582]].map(p => new T.Vector2(...p)), segs);
  paint(g, '#ffffff', .6);
  const d = g.attributes.data, p = g.attributes.position, c = new T.Color(), low = new T.Color('#fff3b8'), mid = new T.Color('#ffc552'), top = new T.Color('#ee8a34');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / .58, fold = Math.floor(i / 12) % 3 ? 1 : .86;
    c.copy(low).lerp(mid, Math.min(1, y * 2.1)).lerp(top, Math.max(0, y * 1.9 - .95)).multiplyScalar(i % 12 < 2 ? 1 : fold).convertLinearToSRGB();
    d.setXYZ(i, c.r, c.g, c.b);
  }
  return g;
}

// ---- plaster, wood, cloth: one material for all built things ------------------------------------------------
const PLASTER_VERT = /* glsl */`
in vec4 data;
in vec4 more;
uniform float uGrow;
out vec3 vWorld, vN;
out vec4 vData;
out float vGlow, vSeed;
out vec3 vPane;
float pop(float x) { x = clamp(x, 0., 1.); return 1. + 2.2 * pow(x - 1., 3.) + 1.2 * pow(x - 1., 2.); }
void main() {
  mat4 m = modelMatrix;
  vec3 p = position;
#ifdef USE_INSTANCING
  m = m * instanceMatrix;
#endif
#ifdef GROW
  // houses rise out of the ground, the near ones first
  float late = fract(sin(dot(m[3].xz, vec2(12.99, 78.23))) * 43758.5) * .35 + abs(m[3].x) * .03;
  float g = pop(uGrow * 1.6 - late);
  p.y *= max(g, .001);
  p.xz *= mix(.6, 1., clamp(g, 0., 1.));
#endif
  vec4 w = m * vec4(p, 1.);
#ifdef MIRROR
  w.y = -w.y;
  w.x += (sin(w.y * 7. + uTime * 1.6) * .035 + sin(w.y * 17. - uTime * 2.3) * .018) * smoothstep(0., -1.2, w.y);
#endif
  vWorld = w.xyz;
  vN = normalize(mat3(m) * normal);
  vData = data; vGlow = more.x; vPane = more.yzw; vSeed = fract(dot(m[3].xz, vec2(.37, .73)));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const PLASTER_FRAG = /* glsl */`
in vec3 vWorld, vN;
in vec4 vData;
in float vGlow, vSeed;
in vec3 vPane;
uniform float uLamp, uWarm;
uniform vec3 uTint;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld), w = vWorld;
  vec3 base = pow(vData.rgb, vec3(2.2)) * uTint;
  float ao = vData.a, glass = step(.8, vGlow), lamp = step(.5, vGlow) * (1. - glass), room = step(.2, vGlow) * (1. - lamp) * (1. - glass);
#ifndef TOY
  // hand-laid lime plaster: soft patches, small grains
  float a = noise(w * 1.7), b = noise(w * 6.3 + 4.), c = noise(w * 23.);
  base *= 1. + ((a - .5) * .16 + (b - .5) * .10 + (c - .5) * .06) * (1. - glass);
  N = normalize(N + (vec3(b, c, a) - .5) * .05 * (1. - glass));
#endif
  float nl = max(dot(N, uSunDir), 0.), sh = nl > 0. ? sunlit(w, N) : 0.;
  vec3 deep = pow(vec3(ao), vec3(.85, 1.05, 1.12));
  vec3 col = base * (uSunCol * nl * sh + skyAt(N) * deep);
  // sunlight that bounces between the pink walls
  col += base * base * uSunCol * (1. - ao) * ao * .85 * max(uSunDir.y, .15);
#ifdef TOY
  float nv = max(dot(N, V), 0.);
  col += skyAt(N) * pow(1. - nv, 3.) * .16 * ao + uSunCol * sh * ggx(max(dot(N, normalize(uSunDir + V)), 0.), .42) * .018;
#endif
  // evening: lamp light collects under eaves and in corners
  col += base * vec3(1., .50, .20) * uLamp * uWarm * (.10 + .55 * (1. - ao) * ao) * smoothstep(3.4, .0, w.y);
  if (glass > .5) {
    // a room behind every window: one after the other lights up, some behind curtains, all behind a wooden cross
    vec2 q = vPane.xy;
    float id = fract(vPane.z * 7.13 + vSeed * 3.7), on = smoothstep(-.03, .03, uLamp * .82 - id), warm = fract(id * 17.3);
    float glow_ = exp(-dot((q - vec2(.5, .42)) * vec2(1.5, 1.25), (q - vec2(.5, .42)) * vec2(1.5, 1.25)) * 2.2);
    vec3 lampCol = mix(vec3(.62, .13, .016), mix(vec3(1.25, .50, .10), vec3(1.30, .66, .20), warm), glow_);
    float px = max(fwidth(q.x), 1e-4), py = max(fwidth(q.y), 1e-4);
    float cross_ = max(1. - smoothstep(.022, .022 + px * 1.5, abs(q.x - .5)), 1. - smoothstep(.018, .018 + py * 1.5, abs(q.y - .56))) * step(max(px, py), .2);
    float drape = step(.55, warm) * smoothstep(.02, -.02, abs(q.x - .5) * -1. + .30 + .07 * sin(q.y * 5.));
    lampCol *= (1. - drape * .55 * (.8 + .2 * sin(q.x * 60.))) * (1. - cross_ * .82);
    vec3 day = vec3(.085, .042, .045) * (1. - cross_ * .5) * (uSunCol * nl * sh * .6 + skyAt(N) * ao) + skyAt(reflect(-V, N)) * .055 * (1. - cross_);
    col = mix(day, lampCol * (.94 + .06 * sin(uTime * 1.7 + warm * 40.)), on);
  }
  col = mix(col, base * .3, lamp * uLamp);
  col += lamp * uLamp * mix(vec3(1., .27, .035), vec3(1., .50, .13), clamp(N.y * -.5 + .5, 0., 1.)) * (1.15 + .20 * sin(uTime * 3.1 + w.x * 5.) * sin(uTime * 2.3));
  col += room * base * vec3(1., .62, .34) * (.25 + uLamp * 1.6);
  outColor = vec4(finish(haze(col, distance(cameraPosition, w))), 1.);
}`;

export const plaster = ({ uniforms = {}, ...opts } = {}) => material({
  vertex: PLASTER_VERT, fragment: PLASTER_FRAG,
  uniforms: { uLamp: sky.uLamp, uWarm: val(1), uGrow: val(1), uTint: val(new T.Color(1, 1, 1)), ...uniforms }, ...opts,
});

// ---- sky -------------------------------------------------------------------------------------------------------
export function makeSky() {
  const m = new T.Mesh(new T.PlaneGeometry(2, 2), material({
    depthWrite: false, uniforms: sky,
    vertex: 'out vec3 vRay;\nvoid main() { vec4 p = inverse(projectionMatrix) * vec4(position.xy, 1., 1.); vRay = transpose(mat3(viewMatrix)) * (p.xyz / p.w); gl_Position = vec4(position.xy, 1., 1.); }',
    fragment: /* glsl */`
in vec3 vRay;
uniform vec3 uTop, uMid, uLow, uDisc, uDiscCol;
uniform float uDiscSize, uGlow, uStars;
void main() {
  vec3 d = normalize(vRay);
  float h = max(d.y, -.05);
  vec3 col = mix(uLow, uMid, smoothstep(-.02, .24, h));
  col = mix(col, uTop, smoothstep(.10, .72, h));
  float c = dot(d, normalize(uDisc)), ang = acos(clamp(c, -1., 1.));
  col += uDiscCol * uGlow * (exp(-ang * 3.0) * .26 + exp(-ang * 9.) * .26);
  // long thin clouds that catch the sun from below
  vec2 q = d.xz / (h + .16);
  float f = noise(vec3(q.x * 1.1, q.y * 3.2, uTime * .010)) * .6 + noise(vec3(q.x * 3.1 + 7., q.y * 9., uTime * .016)) * .4;
  float cl = smoothstep(.50, .86, f) * smoothstep(.02, .14, h) * smoothstep(.95, .30, h);
  col = mix(col, mix(uLow * 1.10, vec3(1.), .20) + uDiscCol * exp(-ang * 2.4) * .22 * uGlow, cl * .55 * (1. - uStars * .85));
  // the sun or the moon: warmer towards the bottom
  float disc = 1. - smoothstep(uDiscSize * .985, uDiscSize * 1.012, ang);
  vec3 face = uDiscCol * mix(vec3(1., .78, .62), vec3(1.05), smoothstep(-uDiscSize, uDiscSize, d.y - normalize(uDisc).y));
  col = mix(col, mix(face, face * (.80 + .35 * noise(d * 26.)), uStars), disc * step(.01, uGlow));
  if (uStars > .01) {
    vec2 g = vec2(atan(d.x, -d.z), asin(d.y)) * 62., id = floor(g), p = fract(g) - .5 - (vec2(hash(id), hash(id + 5.)) - .5) * .6;
    float s = hash(id + 11.);
    col += vec3(1., .95, .85) * smoothstep(.10 * s, .0, length(p)) * step(.66, s) * (.6 + .4 * sin(uTime * 2. * s + s * 90.)) * uStars * smoothstep(.02, .3, h) * (1. - disc);
  }
  outColor = vec4(finish(col), 1.);
}`,
  }));
  m.frustumCulled = false;
  m.renderOrder = 9;             // last of the solid things: only the pixels that nothing covers
  m.castsShadow = false;
  return m;
}

// ---- far hills: soft paper layers that travel with the camera -----------------------------------------------------
export function makeHills(layers) {
  const g = new T.Group();
  for (const [z, base, high, seed, deep, fort] of layers) {
    const n = 260, w = Math.abs(z) * 4.2, pos = [], idx = [];
    const ridge = x => { const u = x / Math.abs(z) * 2.4 + seed; return base + high * (Math.sin(u) * .42 + Math.sin(u * 2.3 + 1.7) * .26 + Math.sin(u * 5.1 + seed) * .09 + Math.sin(u * 11.3) * .035 + .5); };
    for (let i = 0; i <= n; i++) {
      const x = (i / n - .5) * w;
      let y = ridge(x);
      // a fort wall runs along one of the ridges
      if (fort) { const k = Math.exp(-(((x - fort) / (w * .06)) ** 2)); if (k > .35) y += high * (.10 + (i % 4 < 2 ? .030 : 0) + (i % 18 < 3 ? .075 : 0)); }
      pos.push(x, -8, z, x, y, z);
      if (i) { const a = i * 2 - 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
    geo.setIndex(idx);
    const m = new T.Mesh(geo, material({
      uniforms: { uDeep: val(deep), uLow: sky.uLow, uMid: sky.uMid, uHigh: val(base + high) }, side: T.DoubleSide,
      vertex: 'out vec3 vP;\nvoid main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragment: /* glsl */`
in vec3 vP;
uniform float uDeep, uHigh;
uniform vec3 uLow, uMid;
void main() {
  vec3 far = mix(uFogCol, uMid, .45), near = (uGroundCol * .34 + uSkyCol * .30) * vec3(.82, .98, .86), c = mix(far, near, uDeep);
  c = mix(uFogCol, c, smoothstep(-1.5, uHigh, vP.y) * .8 + .1);
  outColor = vec4(finish(c * (1. + (noise(vP * .35) - .5) * .06)), 1.);
}`,
    }));
    m.castsShadow = false;
    m.frustumCulled = false;
    m.renderOrder = 4 + g.children.length;
    g.add(m);
  }
  return g;
}

// ---- ground: dust, a paved road and squares, a garden ----------------------------------------------------------------
export function makeGround() {
  const m = new T.Mesh(new T.PlaneGeometry(160, 230, 1, 1).rotateX(-Math.PI / 2), material({
    vertex: 'out vec3 vWorld;\nvoid main() { vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    defines: { SQ: Z.square.toFixed(1), HOME: Z.home.toFixed(1), MAHAL: Z.mahal.toFixed(1), SHORE: (Z.lake + .3).toFixed(1) },
    fragment: /* glsl */`
in vec3 vWorld;
float inside(vec2 p, vec2 c, vec2 b) { vec2 d = abs(p - c) - b; float e = max(d.x, d.y), s = max(fwidth(e), .004); return 1. - smoothstep(-s, s, e); }
float band(float x, float a, float w) { float s = max(fwidth(x), .003); return smoothstep(w + s, w - s, abs(x - a)); }
void main() {
  if (vWorld.z < SHORE) discard;
  vec2 p = vWorld.xz;
  float dist = distance(cameraPosition, vWorld), fine = 1. - smoothstep(9., 26., dist);
  float n1 = noise(vec3(p * .55, 1.)), n2 = noise(vec3(p * 3.1, 5.)), n3 = noise(vec3(p * 17., 9.));
  vec3 base = mix(vec3(.46, .285, .17), vec3(.55, .365, .225), n1) * (.93 + .10 * n2 + .06 * n3 * fine);
  float r = length(p - vec2(0., SQ)), rs = max(fwidth(r), .004);
  float road = inside(p, vec2(0., SQ * .5), vec2(1.02, -SQ * .5 - 3.)), sq = 1. - smoothstep(5.6 - rs, 5.6 + rs, r), plaza = inside(p, vec2(0., MAHAL + 4.4), vec2(8.4, 5.2));
  float steps_ = inside(p, vec2(0., SHORE + 1.8), vec2(30., 1.9));
  float paved = max(max(road, sq), max(plaza, steps_));
  if (paved > .01) {
    vec2 q = p * 2.3; q.x += step(1., mod(q.y, 2.)) * .5;
    vec2 id = floor(q), f = abs(fract(q) - .5);
    float joint = smoothstep(.465, .495, max(f.x, f.y)) * fine;
    vec3 slab = mix(vec3(.40, .245, .195), vec3(.52, .345, .28), hash(id)) * (.94 + .12 * n2);
    slab *= 1. - joint * .38;
    // cream inlay: kerbs of the road, rings of the round square
    float inlay = band(abs(p.x), .95, .022) * road + (band(r, 5.42, .035) + band(r, 3.4, .02) + band(r, 1.5, .02)) * sq;
    // two rows of petals, like a rangoli drawn with chalk
    float a = atan(p.y - SQ, p.x), petal = 0.;
    for (float i = 0.; i < 2.; i++) {
      float b = a * 8. + i * 1.5708, c = abs(cos(b)), rad = 1.62 + 1.42 * sqrt(c) + i * .30, steep = .71 * 8. * abs(sin(b)) / sqrt(c + .02) / r;
      petal = max(petal, band((r - rad) / sqrt(1. + steep * steep), 0., .018) * step(1.62, r));
    }
    slab = mix(slab, vec3(.86, .74, .62), clamp(inlay + petal * sq, 0., 1.) * .8);
    base = mix(base, slab, paved);
  }
  float green = 1. - smoothstep(6.4, 8.4, length((p - vec2(0., HOME)) * vec2(.72, 1.)) + n1 * 1.8 + n2 * .5);
  base = mix(base, mix(vec3(.115, .215, .040), vec3(.21, .315, .062), n2 * .6 + n3 * .4), green);
  vec3 N = normalize(vec3((n2 - .5) * .10, 1., (n3 - .5) * .10));
  float nl = max(dot(N, uSunDir), 0.), sh = sunlit(vWorld, vec3(0., 1., 0.));
  vec3 col = base * (uSunCol * nl * sh + skyAt(N) * .92);
  outColor = vec4(finish(haze(col, dist)), 1.);
}`,
  }));
  m.position.z = -60;
  m.castsShadow = false;
  m.frustumCulled = false;
  m.renderOrder = 2;
  return m;
}

// ---- the lake: sky above, the palace upside down below, small waves ------------------------------------------------------
export function makeWater() {
  const m = new T.Mesh(new T.PlaneGeometry(240, 130).rotateX(-Math.PI / 2), material({
    transparent: true, uniforms: { uLow: sky.uLow, uMid: sky.uMid, uTop: sky.uTop, uDisc: sky.uDisc, uDiscCol: sky.uDiscCol, uLamp: sky.uLamp, uRing: val(new T.Vector4(0, 0, -99, 0)) },
    vertex: 'out vec3 vWorld;\nvoid main() { vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragment: /* glsl */`
in vec3 vWorld;
uniform vec3 uLow, uMid, uTop, uDisc, uDiscCol;
uniform vec4 uRing;
uniform float uLamp;
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  float dist = distance(cameraPosition, vWorld), k = 1. / (1. + dist * .05);
  vec2 p = vWorld.xz;
  float a = noise(vec3(p.x * .9 + uTime * .10, p.y * 2.6, uTime * .32)), b = noise(vec3(p.x * 2.6, p.y * 7. - uTime * .22, uTime * .5));
  vec2 slope = (vec2(a, b) - .5) * vec2(.16, .22) * k;
  // a ring where something touched the water
  float rr = length(p - uRing.xy), wave = sin(rr * 9. - uRing.z * 7.) * exp(-abs(rr - uRing.z * .8) * 2.2) * exp(-uRing.z * .9) * step(0., uRing.z);
  slope += normalize(p - uRing.xy + 1e-4) * wave * .18;
  vec3 N = normalize(vec3(slope.x, 1., slope.y)), R = reflect(-V, N);
  float h = clamp(R.y, 0., 1.);
  vec3 sky_ = mix(mix(uLow, uMid, smoothstep(0., .24, h)), uTop, smoothstep(.10, .72, h)) * .82;
  float g = pow(max(dot(R, normalize(uDisc)), 0.), 260.);
  float f = .10 + .90 * pow(1. - max(dot(N, V), 0.), 4.);
  vec3 deep = mix(vec3(.02, .09, .12), vec3(.012, .022, .075), uLamp);
  vec3 col = mix(deep, sky_, f) + uDiscCol * g * .9;
  col += vec3(1., .55, .22) * smoothstep(.72, .92, b) * uLamp * .05 * k;
  outColor = vec4(finish(haze(col, dist * .6)), mix(.92, .60, smoothstep(.55, .05, V.y)));
}`,
  }));
  m.position.set(0, 0, Z.lake - 63);
  m.castsShadow = false;
  m.renderOrder = 1;
  return m;
}

// ---- pictures and phone screens -------------------------------------------------------------------------------------------
const blank = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
const DECODE = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
// some older Safari versions do not turn the picture over when asked to; one look at two pixels tells
const turns = (async () => {
  const two = await createImageBitmap(new ImageData(new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]), 1, 2), DECODE), c = blank(1, 2).getContext('2d');
  c.drawImage(two, 0, 0);
  return c.getImageData(0, 0, 1, 1).data[2] > 128;
})().catch(() => false);

export function picture(url) {
  const t = new T.CanvasTexture(blank(1, 1));
  t.colorSpace = T.NoColorSpace;
  t.anisotropy = 8;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.flipY = false;
  // decoded away from the main thread, so scrolling never waits for a picture
  turns.then(async ok => {
    let i;
    if (ok) i = await createImageBitmap(await (await fetch(url)).blob(), DECODE);
    else { i = new Image(); i.src = url; await i.decode(); t.flipY = true; }
    t.dispose(); t.image = i; t.needsUpdate = true;
  }).catch(() => {});
  return t;
}

// a flat picture with rounded corners; two images can slide into each other
export function screen(w, h, { radius = .05, edge = 0, edgeCol = '#fdf0df', a = null, b = null } = {}) {
  const m = new T.Mesh(new T.PlaneGeometry(w, h), material({
    alphaToCoverage: true,
    uniforms: { uA: val(a), uB: val(b || a), uMix: val(0), uSize: val(new T.Vector2(w, h)), uRadius: val(radius), uEdge: val(edge), uEdgeCol: val(lin(edgeCol)), uShade: val(1), uFlash: val(0) },
    vertex: 'out vec2 vUv2;\nout vec3 vWorld;\nvoid main() { vUv2 = uv; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragment: /* glsl */`
in vec2 vUv2;
in vec3 vWorld;
uniform sampler2D uA, uB;
uniform float uMix, uRadius, uEdge, uShade, uFlash;
uniform vec2 uSize;
uniform vec3 uEdgeCol;
void main() {
  vec2 p = (vUv2 - .5) * uSize, b = uSize * .5 - uRadius, d = abs(p) - b;
  float s = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - uRadius, px = max(fwidth(s), 1e-4);
  float alpha = 1. - smoothstep(-px * .5, px * .5, s);
  if (alpha < .02) discard;
  vec2 q = (vUv2 - .5) * uSize / (uSize - 2. * uEdge) + .5;
  float m = smoothstep(0., 1., uMix), cut = step(q.x, 1. - m);
  vec3 old = texture(uA, clamp(q + vec2(m * .28, 0.), 0., 1.)).rgb * (1. - m * .35), new_ = texture(uB, clamp(q - vec2(1. - m, 0.), 0., 1.)).rgb;
  vec3 col = mix(new_, old, cut);
  col *= 1. - .35 * smoothstep(.10, .0, abs(q.x - (1. - m))) * step(.001, m) * step(m, .999) * cut;
  float inner = smoothstep(-px, px, s + uEdge);
  if (uEdge > 0.) col = mix(col, pow(uEdgeCol, vec3(1. / 2.2)), inner);
  col = mix(col * uShade, vec3(1.), uFlash);
  outColor = vec4(col, alpha);
}`,
  }));
  m.castsShadow = true;
  return m;
}

// ---- kites -----------------------------------------------------------------------------------------------------------------------
export function kiteShape(n = 10) {
  // a diamond made of a fine grid, so the wind can bend it; uv runs over the square before it is turned
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    const u = i / n, v = j / n;
    pos.push((u - v) * .5, (u + v - 1) * .5, 0);
    uv.push(u, v);
    if (i && j) { const a = i * (n + 1) + j; idx.push(a, a - 1, a - n - 2, a, a - n - 2, a - n - 1); }
  }
  // the small tail fin
  const k = pos.length / 3;
  pos.push(0, -.46, 0, -.10, -.60, 0, .10, -.60, 0);
  uv.push(2, 2, 2, 2, 2, 2);
  idx.push(k, k + 1, k + 2);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}

const kiteGeo = kiteShape();
export function kite(a, b, style = 0, seed = 0) {
  const m = new T.Mesh(kiteGeo, material({
    side: T.DoubleSide, uniforms: { uColA: val(lin(a)), uColB: val(lin(b)), uStyle: val(style), uSeed: val(seed), uGust: val(0) },
    vertex: /* glsl */`
uniform float uSeed, uGust;
out vec2 vUv2;
out vec3 vWorld, vN;
vec3 bend(vec3 p) {
  float t = uTime * 5. + uSeed * 9.;
  p.z -= p.x * p.x * .55 - (sin(p.x * 9. + t) * .012 + sin(p.y * 11. - t * 1.3) * .010) * (1. + uGust * 3.);
  return p;
}
void main() {
  vUv2 = uv;
  vec3 q = bend(position), a = bend(position + vec3(.02, 0., 0.)) - q, b = bend(position + vec3(0., .02, 0.)) - q;
  vN = normalize(mat3(modelMatrix) * cross(a, b));
  vec4 w = modelMatrix * vec4(q, 1.); vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragment: /* glsl */`
in vec2 vUv2;
in vec3 vWorld, vN;
uniform vec3 uColA, uColB;
uniform float uStyle;
float line_(float x, float w) { float s = fwidth(x); return 1. - smoothstep(w, w + s, abs(x)); }
void main() {
  vec2 u = vUv2, c = vec2(u.x - u.y, u.x + u.y - 1.);
  float k = 0.;
  if (u.x > 1.5) k = 1.;
  else if (uStyle < .5) k = step(0., c.x);
  else if (uStyle < 1.5) k = 1. - smoothstep(.27, .28, length(c * vec2(1., 1.)));
  else if (uStyle < 2.5) k = step(.5, fract(max(abs(u.x - .5), abs(u.y - .5)) * 4.));
  else if (uStyle < 3.5) k = step(0., c.y);
  else k = step(0., (u.x - .5) * (u.y - .5));
  vec3 base = mix(uColA, uColB, k);
  vec3 N = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
  float nl = dot(N, uSunDir);
  // paper: light comes through it
  vec3 col = base * (uSunCol * (max(nl, 0.) * .85 + max(-nl, 0.) * .60) + skyAt(N) * .9);
  if (u.x < 1.5) col = mix(col, vec3(.10, .05, .03), max(line_(c.x, .006), line_(c.y + .10 - (1. - c.x * c.x * 3.) * .30, .006)) * .75);
  outColor = vec4(finish(haze(col, distance(cameraPosition, vWorld))), 1.);
}`,
  }));
  m.castsShadow = false;
  return m;
}

// ---- thread: a thin line of constant width between moving points --------------------------------------------------------------------
export class Thread {
  constructor(n = 32, hex = '#fdf0df', width = 1.4, dotted = 0) {
    this.n = n;
    const pos = this.pos = new Float32Array(n * 6), dir = this.dir = new Float32Array(n * 6), side = new Float32Array(n * 4), idx = [];
    for (let i = 0; i < n; i++) {
      side.set([-1, i / (n - 1), 1, i / (n - 1)], i * 4);
      if (i) { const a = i * 2 - 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('dir', new T.BufferAttribute(dir, 3));
    g.setAttribute('side', new T.BufferAttribute(side, 2));
    g.setIndex(idx);
    this.uniforms = { uWide: val(width), uCol: val(lin(hex)), uUpTo: val(1), uDots: val(dotted), uPx: Thread.px };
    this.mesh = new T.Mesh(g, material({
      transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: this.uniforms,
      vertex: /* glsl */`
in vec3 dir;
in vec2 side;
out vec2 vS;
out vec3 vWorld;
uniform float uWide, uPx;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vec4 c = projectionMatrix * viewMatrix * w;
  vec3 V = normalize(cameraPosition - w.xyz), s = cross(normalize(mat3(modelMatrix) * dir + 1e-6), V);
  w.xyz += normalize(s + 1e-6) * side.x * c.w * uPx * uWide * .5;
  vS = vec2(side.x, side.y); vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragment: /* glsl */`
in vec2 vS;
in vec3 vWorld;
uniform vec3 uCol;
uniform float uUpTo, uDots;
void main() {
  if (vS.y > uUpTo) discard;
  float a = smoothstep(1., .45, abs(vS.x));
  if (uDots > 0.) { float d = fract(vS.y * uDots - uTime * .9); a *= smoothstep(.0, .12, d) * smoothstep(.62, .50, d); }
  outColor = vec4(finish(haze(uCol * (uSunCol * .35 + uSkyCol), distance(cameraPosition, vWorld))), a);
}`,
    }));
    this.mesh.castsShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  // at(s, out): where the thread is at s = 0..1
  set(at) {
    const { n, pos, dir } = this, p = Thread.a, q = Thread.b;
    for (let i = 0; i < n; i++) {
      const s = i / (n - 1);
      at(s, p);
      at(Math.min(s + .01, 1.01), q).sub(p);
      for (const j of [0, 1]) { p.toArray(pos, (i * 2 + j) * 3); q.toArray(dir, (i * 2 + j) * 3); }
    }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.dir.needsUpdate = true;
  }
}
Thread.px = val(.001);
Thread.a = new T.Vector3();
Thread.b = new T.Vector3();

// ---- pigeons ----------------------------------------------------------------------------------------------------------------------------
export class Pigeons {
  constructor(homes) {
    // body, tail and two wings with a joint; x is forward
    const pos = [], bend = [], shade = [], idx = [];
    const ring = (list, s) => { const a = pos.length / 3; for (const [x, y, z, w = 0] of list) { pos.push(x, y, z); bend.push(w); shade.push(s); } return a; };
    const rows = [[-.16, .0, .008, .008], [-.10, .006, .034, .030], [-.02, .008, .050, .044], [.06, .020, .042, .040], [.10, .046, .026, .028], [.135, .060, .026, .026], [.165, .056, .010, .010], [.185, .050, .002, .002]];
    rows.forEach(([x, y, w, h], i) => {
      const a = ring(Array.from({ length: 7 }, (_, j) => { const t = j / 7 * 6.283; return [x, y + Math.sin(t) * h, Math.cos(t) * w]; }), i > 6 ? 2 : i > 3 ? 1 : 0);
      if (i) for (let j = 0; j < 7; j++) idx.push(a - 7 + j, a + j, a - 7 + (j + 1) % 7, a - 7 + (j + 1) % 7, a + j, a + (j + 1) % 7);
    });
    let a = ring([[-.13, .004, 0], [-.25, -.002, -.045], [-.26, -.002, 0], [-.25, -.002, .045]], 1);
    idx.push(a, a + 1, a + 2, a, a + 2, a + 3);
    for (const s of [-1, 1]) {
      a = ring([[.065, .03, s * .03, 0], [-.075, .024, s * .03, 0], [.075, .03, s * .15, .5], [-.07, .024, s * .15, .5], [.02, .026, s * .27, 1], [-.055, .024, s * .25, 1]], s > 0 ? 0 : 0);
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3, a + 2, a + 3, a + 4, a + 4, a + 3, a + 5);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('bend', new T.BufferAttribute(new Float32Array(bend), 1));
    g.setAttribute('shade', new T.BufferAttribute(new Float32Array(shade), 1));
    g.setIndex(idx);
    this.birds = homes.map((h, i) => ({ home: new T.Vector3(...h), turn: h[3] ?? (i * 2.4) % 6.28, p: new T.Vector3(...h), v: new T.Vector3(), up: 0, flap: 0, wait: (i * .137) % .7, r: (i * .618) % 1, face: h[3] ?? (i * 2.4) % 6.28, hop: 0 }));
    this.flap = new T.InstancedBufferAttribute(new Float32Array(homes.length * 2), 2);
    g.setAttribute('state', this.flap);
    this.mesh = new T.InstancedMesh(g, material({
      side: T.DoubleSide,
      vertex: /* glsl */`
in float bend, shade;
in vec2 state;             // how far the wings are open, wing beat
out vec3 vWorld, vN;
out float vShade;
void main() {
  vec3 p = position;
  float s = sign(p.z), open = state.x;
  if (bend > 0. || (abs(p.z) > .029 && shade < .5 && bend == 0. && p.y > .02)) {
    float beat = sin(state.y) * .95 + .10, ang = beat * open, half_ = min(bend * 2., 1.) * .12, tip = max(bend - .5, 0.) * 2. * .12;
    float a2 = ang * 1.0 + cos(state.y) * .45 * open;
    vec3 q = vec3(p.x, .03 + sin(ang) * half_ + sin(a2) * tip, s * (.03 + cos(ang) * half_ + cos(a2) * tip));
    // folded: wings lie along the body
    vec3 f = vec3(p.x - bend * .10, .036 - bend * .010, s * (.036 + bend * .008));
    p = mix(f, q, open);
  }
  vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.);
  vWorld = w.xyz; vShade = shade;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragment: /* glsl */`
in vec3 vWorld;
in float vShade;
void main() {
  vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(N, cameraPosition - vWorld) < 0.) N = -N;
  vec3 base = mix(vec3(.50, .52, .60), vec3(.20, .24, .34), clamp(vShade, 0., 1.));
  base = mix(base, vec3(.75, .32, .15), clamp(vShade - 1., 0., 1.));
  outColor = vec4(finish(haze(base * (uSunCol * max(dot(N, uSunDir), 0.) + skyAt(N)), distance(cameraPosition, vWorld))), 1.);
}`,
    }), homes.length);
    this.mesh.frustumCulled = false;
    this.away = false;
    this.clear = null;         // a place in front of which nobody flies: { x, z, r, low, high }
    this.m = new T.Matrix4();
    this.q = new T.Quaternion();
    this.e = new T.Euler();
    this.s = new T.Vector3(1, 1, 1);
    this.k = new T.Vector3();
  }

  scare() { this.away = true; this.since = 0; }

  update(dt, now) {
    if (this.away && (this.since += dt) > 7) this.away = false;
    this.birds.forEach((b, i) => {
      if (this.away && this.since > b.wait) {
        // off they go: a steep climb, then a wide circle over the city, behind him
        const a = now * (.55 + b.r * .25) + b.r * 6.28 + i, R = 5.5 + b.r * 5, back = this.clear ? this.clear.z - .3 - R * .55 : -4;
        this.k.set(Math.cos(a) * R, 6.2 + b.r * 3.4 + Math.sin(now * .9 + i) * .4, Math.sin(a) * R * .55 + back).sub(b.p);
        b.v.addScaledVector(this.k, dt * 1.9).multiplyScalar(Math.exp(-dt * 1.15));
        b.up += (1 - b.up) * Math.min(dt * 9, 1);
      } else if (b.p.distanceToSquared(b.home) > .0004) {
        this.k.copy(b.home).sub(b.p);
        const d = this.k.length();
        b.v.addScaledVector(this.k, dt * 2.6).multiplyScalar(Math.exp(-dt * (d < 1.2 ? 4.2 : 1.5)));
        if (d < .06) { b.p.lerp(b.home, Math.min(dt * 8, 1)); b.v.multiplyScalar(.8); }
        b.up += ((d < .25 ? 0 : 1) - b.up) * Math.min(dt * 5, 1);
      } else { b.up += (0 - b.up) * Math.min(dt * 6, 1); b.v.set(0, 0, 0); }
      // in front of his face they swerve to the side they are on: small birds across it look like marks on the skin
      const c = this.clear;
      if (c && b.up > .02 && b.p.y > c.low && b.p.y < c.high && b.p.z > c.z) {
        const dx = b.p.x - c.x, near = 1 - Math.abs(dx) / c.r;
        if (near > 0) b.v.x += (Math.abs(dx) > .25 ? Math.sign(dx) : i % 2 ? 1 : -1) * (.85 + near) * 34 * dt;
      }
      b.p.addScaledVector(b.v, dt);
      b.flap += dt * (15 + b.r * 5 + Math.max(b.v.y, 0) * 3) * (b.up > .05 ? 1 : 0);
      const flat = Math.hypot(b.v.x, b.v.z);
      if (flat > .25) { let d = Math.atan2(-b.v.z, b.v.x) - b.face; d = Math.atan2(Math.sin(d), Math.cos(d)); b.face += d * Math.min(dt * 5, 1); }
      else if (b.up < .1 && Math.sin(now * .7 + i * 5) > .985) b.face += dt * 6;
      const peck = b.up < .1 ? Math.max(0, Math.sin(now * 5 + i * 3)) * Math.max(0, Math.sin(now * .35 + i * 1.7) - .55) * 1.4 : 0;
      this.e.set(0, b.face, b.up * Math.max(-.5, Math.min(.8, b.v.y * .22)) - peck, 'YXZ');
      this.m.compose(b.p, this.q.setFromEuler(this.e), this.s.setScalar(1.15));
      this.mesh.setMatrixAt(i, this.m);
      this.flap.setXY(i, b.up, b.flap);
    });
    this.mesh.instanceMatrix.needsUpdate = this.flap.needsUpdate = true;
  }
}

// ---- marigold petals: thrown once, then the wind takes them --------------------------------------------------------------------------------
export class Petals {
  constructor(n = 300) {
    const g = new T.InstancedBufferGeometry(), base = new T.PlaneGeometry(.10, .066, 2, 1);
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    const r = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) r[i] = Math.random();
    g.setAttribute('rnd', new T.InstancedBufferAttribute(r, 4));
    g.instanceCount = n;
    this.u = { uFrom: val(new T.Vector3()), uAge: val(99), uPower: val(1), uFloor: val(0) };
    this.mesh = new T.Mesh(g, material({
      side: T.DoubleSide, uniforms: this.u,
      vertex: /* glsl */`
in vec4 rnd;
uniform vec3 uFrom;
uniform float uAge, uPower, uFloor;
out float vC;
out vec3 vWorld, vN;
void main() {
  float a = rnd.x * 6.283, t = max(uAge - rnd.w * .12, 0.), k = 1. - exp(-t * 2.6);
  vec3 v = vec3(cos(a) * (.4 + rnd.y), 1.5 + rnd.z * 1.6, sin(a) * (.4 + rnd.y)) * uPower;
  vec3 c = uFrom + v * k * .8 + vec3(sin(t * 2.4 + rnd.y * 9.) * .16, -.30 * t * (.7 + rnd.w * .6) - .04 * t * t, cos(t * 2.1 + rnd.z * 9.) * .16);
  c.y = max(c.y, uFloor + .012 + rnd.x * .01);
  float s = t * (3. + rnd.z * 4.) * step(uFloor + .03, c.y) + rnd.y * 6.;
  vec3 p = position; p.z += p.x * p.x * 9. * (.5 - abs(p.y) * 5.);
  mat3 rx = mat3(1., 0., 0., 0., cos(s), -sin(s), 0., sin(s), cos(s)), ry = mat3(cos(a), 0., sin(a), 0., 1., 0., -sin(a), 0., cos(a));
  if (c.y < uFloor + .03) rx = mat3(1., 0., 0., 0., 0., -1., 0., 1., 0.);
  p = ry * rx * p * smoothstep(0., .1, t) * smoothstep(9., 7., uAge);
  vN = ry * rx * vec3(0., 0., 1.); vC = rnd.w; vWorld = c + p;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}`,
      fragment: /* glsl */`
in float vC;
in vec3 vWorld, vN;
void main() {
  vec3 base = vC < .55 ? vec3(.95, .38, .02) : vC < .8 ? vec3(.98, .58, .05) : vec3(.62, .05, .05);
  float nl = abs(dot(normalize(vN), uSunDir));
  outColor = vec4(finish(haze(base * (uSunCol * (.35 + .55 * nl) + uSkyCol * .9), distance(cameraPosition, vWorld))), 1.);
}`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.castsShadow = false;
    this.mesh.visible = false;
  }

  burst(at, power = 1, floor = 0) {
    this.u.uFrom.value.copy(at);
    this.u.uPower.value = power;
    this.u.uFloor.value = floor;
    this.u.uAge.value = 0;
    this.mesh.visible = true;
  }

  update(dt) {
    if (!this.mesh.visible) return;
    this.u.uAge.value += dt;
    if (this.u.uAge.value > 9) this.mesh.visible = false;
  }
}

// ---- small round signs that always face you: a tick, or a dot --------------------------------------------------------------------------------
const signGeo = new T.PlaneGeometry(1, 1);
export function tick(hex = '#2f8f4e', size = .3) {
  const m = new T.Mesh(signGeo, material({
    transparent: true, depthWrite: false, uniforms: { uCol: val(lin(hex)), uS: val(0), uSizeW: val(size) },
    vertex: /* glsl */`
uniform float uS, uSizeW;
out vec2 vP;
void main() {
  vP = position.xy * 2.;
  vec4 v = viewMatrix * modelMatrix * vec4(0., 0., 0., 1.);
  v.xy += position.xy * uSizeW * uS; v.z += .12;
  gl_Position = projectionMatrix * v;
}`,
    fragment: /* glsl */`
in vec2 vP;
uniform vec3 uCol;
uniform float uS;
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); }
void main() {
  float r = length(vP), px = fwidth(r), disc = 1. - smoothstep(.90 - px, .90, r), rim = smoothstep(.74 - px, .74 + px, r);
  float t = min(seg(vP, vec2(-.32, .0), vec2(-.08, -.26)), seg(vP, vec2(-.08, -.26), vec2(.36, .26))), k = 1. - smoothstep(.085 - px, .085 + px, t);
  vec3 c = mix(uCol, vec3(1.), max(rim, k));
  outColor = vec4(finish(c), max(disc, .28 * (1. - smoothstep(.86, 1., r))));
}`,
  }));
  m.castsShadow = false;
  m.renderOrder = 6;
  return m;
}

// strings of small flags across the street
export function bunting(spans, colours = ['#f2a01e', '#fdf0df', '#2a7f86', '#c23b35']) {
  const pos = [], col = [], swing = [], c = new T.Color();
  spans.forEach(([a, b, sag, n], s) => {
    const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, w = l / n * .40;
    for (let i = 0; i < n; i++) {
      const [x, y, z] = at((i + .5) / n);
      c.set(colours[(i + s) % colours.length]);
      pos.push(x - ux * w, y, z - uz * w, x + ux * w, y, z + uz * w, x, y - w * 2.3, z);
      for (let k = 0; k < 3; k++) { col.push(c.r, c.g, c.b); swing.push(k === 2 ? 1 : 0); }
    }
    for (let i = 0; i < 12; i++) {
      const p = at(i / 12), q = at((i + 1) / 12);
      c.set('#fdf0df');
      pos.push(p[0], p[1], p[2], q[0], q[1], q[2], q[0], q[1] - .008, q[2], p[0], p[1], p[2], q[0], q[1] - .008, q[2], p[0], p[1] - .008, p[2]);
      for (let k = 0; k < 6; k++) { col.push(c.r, c.g, c.b); swing.push(0); }
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('tint', new T.BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('swing', new T.BufferAttribute(new Float32Array(swing), 1));
  const m = new T.Mesh(g, material({
    side: T.DoubleSide,
    vertex: 'in vec3 tint;\nin float swing;\nout vec3 vC, vWorld;\nvoid main() { vC = tint; vec4 w = modelMatrix * vec4(position, 1.); w.z += swing * (sin(uTime * 2.6 + w.x * 3.1 + w.z) * .045 + .03); w.y += swing * abs(sin(uTime * 2.6 + w.x * 3.1)) * .012; vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragment: 'in vec3 vC, vWorld;\nvoid main() { vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld))); outColor = vec4(finish(haze(vC * (uSunCol * (.30 + .55 * abs(dot(N, uSunDir))) + uSkyCol * .8), distance(cameraPosition, vWorld))), 1.); }',
  }));
  m.frustumCulled = false;
  return m;
}
