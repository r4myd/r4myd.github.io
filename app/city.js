// Plaster, sky and hills: everything that is not the character.
import * as T from './vendor/three.js';
import { material } from './gl.js';
import { sky } from './day.js';

const PLASTER_VERT = /* glsl */`
in vec4 data;
in vec4 more;
#ifdef INST
in vec4 tint;
#endif
out vec3 vWorld, vN;
out vec4 vData;
out vec2 vMore;
void main() {
  mat4 m = modelMatrix;
#ifdef USE_INSTANCING
  m = m * instanceMatrix;
#endif
  vec4 w = m * vec4(position, 1.);
  vWorld = w.xyz;
  vN = normalize(mat3(m) * normal);
  vData = data; vMore = more.xy;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const PLASTER_FRAG = /* glsl */`
in vec3 vWorld, vN;
in vec4 vData;
in vec2 vMore;
uniform float uLamp;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld), w = vWorld;
  vec3 base = pow(vData.rgb, vec3(2.2));
  float ao = vData.a, glass = vMore.x;
  // hand-laid lime plaster: soft patches, a little sun-bleached above, a little worn below
  float a = noise(w * 1.7), b = noise(w * 6.3 + 4.), c = noise(w * 23.);
  base *= 1. + ((a - .5) * .16 + (b - .5) * .10 + (c - .5) * .06) * (1. - glass);
  N = normalize(N + (vec3(b, c, a) - .5) * .05 * (1. - glass));
  float nl = max(dot(N, uSunDir), 0.), sh = nl > 0. ? sunlit(w, N) : 0.;
  vec3 deep = pow(vec3(ao), vec3(.85, 1.05, 1.12));
  vec3 col = base * (uSunCol * nl * sh + skyAt(N) * deep);
  // sunlight that bounces between the pink walls
  col += base * base * uSunCol * (1. - ao) * ao * .85 * max(uSunDir.y, .15);
  if (glass > .5) {
    vec2 id = floor(vec2(w.x + w.z, w.y) * 1.25);
    float on = step(hash(id), .74), warm = hash(id + 9.);
    vec3 lampCol = mix(vec3(1., .46, .13), vec3(1., .62, .26), warm) * 1.9;
    vec3 day = vec3(.10, .045, .05) * (uSunCol * nl * sh * .6 + skyAt(N) * ao) + skyAt(reflect(-V, N)) * .05;
    col = mix(day, lampCol, uLamp * on * (.75 + .25 * sin(uTime * 1.7 + warm * 40.)));
  }
  outColor = vec4(finish(haze(col, distance(cameraPosition, w))), 1.);
}`;

export const plaster = (opts = {}) => material({ vertex: PLASTER_VERT, fragment: PLASTER_FRAG, uniforms: { uLamp: sky.uLamp }, ...opts });

// ---- sky -------------------------------------------------------------------------------------------------------
export function makeSky() {
  const m = new T.Mesh(new T.PlaneGeometry(2, 2), material({
    depthTest: false, depthWrite: false, uniforms: sky,
    vertex: 'out vec2 vUv2;\nout vec3 vRay;\nvoid main() { vUv2 = position.xy; vec4 p = inverse(projectionMatrix) * vec4(position.xy, 1., 1.); vRay = transpose(mat3(viewMatrix)) * (p.xyz / p.w); gl_Position = vec4(position.xy, 1., 1.); }',
    fragment: /* glsl */`
in vec2 vUv2;
in vec3 vRay;
uniform vec3 uTop, uMid, uLow, uDisc, uDiscCol;
uniform float uDiscSize, uGlow, uStars;
void main() {
  vec3 d = normalize(vRay);
  float h = max(d.y, -.05);
  vec3 col = mix(uLow, uMid, smoothstep(-.02, .22, h));
  col = mix(col, uTop, smoothstep(.12, .72, h));
  float c = dot(d, normalize(uDisc)), ang = acos(clamp(c, -1., 1.));
  col += uDiscCol * uGlow * (exp(-ang * 3.2) * .30 + exp(-ang * 11.) * .32);
  // long thin clouds that catch the sun from below
  vec2 q = d.xz / (h + .16);
  float f = noise(vec3(q.x * 1.1, q.y * 3.2, uTime * .010)) * .6 + noise(vec3(q.x * 3.1 + 7., q.y * 9., uTime * .016)) * .4;
  float cl = smoothstep(.52, .86, f) * smoothstep(.02, .14, h) * smoothstep(.9, .30, h);
  col = mix(col, mix(uLow * 1.12, vec3(1.), .18) + uDiscCol * exp(-ang * 2.4) * .22, cl * .55 * (1. - uStars * .8));
  float disc = 1. - smoothstep(uDiscSize * .985, uDiscSize * 1.015, ang);
  col = mix(col, uDiscCol, disc * step(.01, uGlow));
  if (uStars > .01) {
    vec2 g = vec2(atan(d.x, -d.z) * 60., asin(d.y) * 60.), id = floor(g), p = fract(g) - .5 - (vec2(hash(id), hash(id + 5.)) - .5) * .6;
    float s = hash(id + 11.);
    col += vec3(1., .95, .85) * smoothstep(.09 * s, .0, length(p)) * step(.72, s) * (.6 + .4 * sin(uTime * 2. * s + s * 90.)) * uStars * smoothstep(.02, .3, h);
  }
  outColor = vec4(finish(col), 1.);
}`,
  }));
  m.frustumCulled = false;
  m.renderOrder = -10;
  m.castsShadow = false;
  return m;
}

// ---- far hills: soft paper-like layers --------------------------------------------------------------------------------
export function makeHills(layers) {
  const g = new T.Group();
  for (const [z, base, high, seed, deep, fort] of layers) {
    const n = 220, w = Math.abs(z) * 3.2, pos = [], fade = [], idx = [];
    const ridge = x => { const u = x / Math.abs(z) * 2.4 + seed; return base + high * (Math.sin(u) * .42 + Math.sin(u * 2.3 + 1.7) * .26 + Math.sin(u * 5.1 + seed) * .09 + Math.sin(u * 11.3) * .035 + .5); };
    for (let i = 0; i <= n; i++) {
      const x = (i / n - .5) * w;
      let y = ridge(x);
      if (fort) { const k = Math.exp(-(((x - fort) / (w * .075)) ** 2)); y += k > .35 ? high * .10 + (i % 4 < 2 ? high * .035 : 0) + (i % 20 < 3 ? high * .07 : 0) : 0; }
      pos.push(x, -6, z, x, y, z); fade.push(0, 1);
      if (i) { const a = i * 2 - 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('up', new T.BufferAttribute(new Float32Array(fade), 1));
    geo.setIndex(idx);
    const m = new T.Mesh(geo, material({
      uniforms: { uDeep: { value: deep }, uLow: sky.uLow, uMid: sky.uMid }, side: T.DoubleSide,
      vertex: 'in float up;\nout float vUp;\nout vec3 vP;\nvoid main() { vUp = position.y; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragment: `in float vUp;\nin vec3 vP;\nuniform float uDeep;\nuniform vec3 uLow, uMid;\nvoid main() { vec3 far = mix(uFogCol, uMid, .35), near = uGroundCol * .55 + uSkyCol * .28; vec3 c = mix(far, near, uDeep); c = mix(uFogCol, c, smoothstep(-1.5, ${(base + high).toFixed(1)}, vUp) * .8 + .1); outColor = vec4(finish(c * (1. + (noise(vP * .35) - .5) * .06)), 1.); }`,
    }));
    m.castsShadow = false;
    m.frustumCulled = false;
    g.add(m);
  }
  return g;
}
