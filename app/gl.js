// Shared graphics helpers: packed meshes, one light model for the whole page, and the sun's shadow map.
import * as T from './vendor/three.js';

async function open(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const bytes = new Uint8Array(buf);
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n)));
  let at = 4 + n;

  // each column was stored as differences, low and high bytes apart
  const read = (rows, cols) => {
    const len = rows * cols, out = new Uint16Array(len);
    for (let c = 0, i = at; c < cols; c++) {
      for (let r = 0, prev = 0; r < rows; r++, i++) {
        const z = bytes[i] | (bytes[i + len] << 8);
        prev = (prev + ((z >>> 1) ^ -(z & 1))) & 0xffff;
        out[r * cols + c] = prev;
      }
    }
    at += len * 2;
    return out;
  };
  // corners of triangles: how far each one is from the newest corner so far
  const corners = count => {
    const out = new Uint16Array(count);
    for (let i = 0, top = 0; i < count; i++) {
      const c = bytes[at + i] | (bytes[at + i + count] << 8);
      out[i] = top - c;
      if (!c) top++;
    }
    at += count * 2;
    return out;
  };
  return { head, read, corners };
}

export async function loadPack(url) {
  const { head, read, corners } = await open(url), out = {};
  for (const m of head) {
    const step = (1 << m.pb) - 1, turn = (1 << (m.nb - 1)) - 1;
    const q = read(m.nv, 3), o = new Int16Array(read(m.nv, 2).buffer), d = read(m.nv, 4), more = m.more && read(m.nv, 4), index = corners(m.nt * 3);
    const pos = new Float32Array(m.nv * 3), nor = new Float32Array(m.nv * 3), data = new Uint8Array(m.nv * 4);
    for (let i = 0; i < m.nv; i++) {
      for (let k = 0; k < 3; k++) pos[i * 3 + k] = m.lo[k] + (q[i * 3 + k] / step) * m.size[k];
      let x = o[i * 2] / turn, y = o[i * 2 + 1] / turn;
      const z = 1 - Math.abs(x) - Math.abs(y);
      if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
      const l = Math.hypot(x, y, z);
      nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l;
      for (let k = 0; k < 4; k++) data[i * 4 + k] = d[i * 4 + k];
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.BufferAttribute(nor, 3));
    g.setAttribute('data', new T.BufferAttribute(data, 4, true));
    if (more) g.setAttribute('more', new T.BufferAttribute(Uint8Array.from(more), 4, true));
    g.setIndex(new T.BufferAttribute(index, 1));
    g.computeBoundingSphere();
    out[m.name] = g;
  }
  return out;
}

// single hairs become ribbons: two corners at every step of the line
export async function loadLines(url) {
  const { head, read } = await open(url), out = {};
  for (const h of head) {
    const rows = h.n * h.m, q = read(rows, 3), shade = read(rows, 1);
    const pos = new Float32Array(rows * 6), dir = new Float32Array(rows * 6), line = new Float32Array(rows * 8), index = new Uint32Array(h.n * (h.m - 1) * 6);
    const step = (1 << h.pb) - 1, P = (r, k) => h.lo[k] + (q[r * 3 + k] / step) * h.size[k];
    for (let i = 0, t = 0; i < h.n; i++) {
      const rnd = (i * .6180339) % 1;
      for (let j = 0; j < h.m; j++) {
        const r = i * h.m + j, a = j ? r - 1 : r, b = j < h.m - 1 ? r + 1 : r;
        const d = [0, 1, 2].map(k => P(b, k) - P(a, k)), l = Math.hypot(...d) || 1;
        for (let s = 0; s < 2; s++) {
          const v = r * 2 + s;
          for (let k = 0; k < 3; k++) { pos[v * 3 + k] = P(r, k); dir[v * 3 + k] = d[k] / l; }
          line.set([s * 2 - 1, j / (h.m - 1), shade[r] / 255, rnd], v * 4);
        }
        if (j) { const v = (r - 1) * 2; index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], t); t += 6; }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('dir', new T.BufferAttribute(dir, 3));
    g.setAttribute('line', new T.BufferAttribute(line, 4));
    g.setIndex(new T.BufferAttribute(index, 1));
    out[h.name] = g;
  }
  return out;
}

const col = hex => new T.Color(hex);

// random values in a small cube of 64 x 64 x 64; the graphics chip blends between them, which is far cheaper than computing noise
function grain(n = 64) {
  const d = new Uint8Array(n * n * n);
  for (let i = 0, s = 1234567; i < d.length; i++) { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; d[i] = (s ^ (s >>> 13)) >>> 11; }
  const t = new T.Data3DTexture(d, n, n, n);
  t.format = T.RedFormat;
  t.minFilter = t.magFilter = T.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

// one set of light values, shared by every material on the page
export const light = {
  uSunDir: { value: new T.Vector3(-.5, .6, .62).normalize() },
  uSunCol: { value: col('#ffe9d0').multiplyScalar(2.25) },
  uSkyCol: { value: col('#b9cdf0').multiplyScalar(.95) },
  uGroundCol: { value: col('#d9b0a2').multiplyScalar(.55) },
  uFogCol: { value: col('#f3b9a4') },
  uFog: { value: new T.Vector2(0, 0) },
  uShadow: { value: null },
  uShadowMat: { value: new T.Matrix4() },
  uShadowSoft: { value: 1.6 / 2048 },
  uTime: { value: 0 },
  uGrain: { value: grain() },
};

export const LIGHT = /* glsl */`
uniform vec3 uSunDir, uSunCol, uSkyCol, uGroundCol, uFogCol;
uniform vec2 uFog;
uniform highp sampler2DShadow uShadow;
uniform mat4 uShadowMat;
uniform float uShadowSoft, uTime;
uniform highp sampler3D uGrain;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec3 p) { vec3 i = floor(p), f = p - i; return textureLod(uGrain, (i + f * f * (3. - 2. * f) + .5) / 64., 0.).r; }

// soft sun shadow: eight taps on a turned disc, each already smoothed by the hardware
float sunlit(vec3 wp, vec3 n) {
  vec4 s = uShadowMat * vec4(wp + n * .02, 1.);
  vec3 c = s.xyz / s.w;
  if (any(lessThan(c.xy, vec2(0.))) || any(greaterThan(c.xy, vec2(1.))) || c.z > 1.) return 1.;
  float a = hash(gl_FragCoord.xy) * 6.2831, sum = 0.;
  mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a)) * uShadowSoft;
  const vec2 D[8] = vec2[8](vec2(.35,.1),vec2(-.2,.45),vec2(-.6,-.1),vec2(.1,-.65),vec2(.75,-.35),vec2(.55,.7),vec2(-.55,.8),vec2(-.7,-.7));
  for (int i = 0; i < 8; i++) sum += textureLod(uShadow, vec3(c.xy + r * D[i] * 1.6, c.z - .0012), 0.);
  return sum * .125;
}

vec3 skyAt(vec3 d) { return mix(uGroundCol, uSkyCol, smoothstep(-.6, .7, d.y)); }
float ggx(float nh, float r) { float a = r * r, d = nh * nh * (a * a - 1.) + 1.; return a * a / (3.1416 * d * d); }
vec3 haze(vec3 c, float dist) { return mix(c, uFogCol, 1. - exp(-pow(max(dist - uFog.x, 0.) * uFog.y, 1.4))); }

// film-like curve that keeps colours clean in the highlights
vec3 finish(vec3 c) {
  c = max(c, 0.);
  c = c * (c * 2.1 + .06) / (c * (c * 1.95 + .62) + .16);
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
  return c + (hash(gl_FragCoord.xy + 7.) - .5) / 255.;
}
`;

const DEPTH_FRAG = 'void main() {}';

// a material and its shadow twin, made from the same vertex code
export function material({ vertex, fragment, shadowFragment, uniforms = {}, ...opts }) {
  const u = { ...light, ...uniforms };
  vertex = `uniform float uTime;\n${vertex}`;
  const m = new T.ShaderMaterial({ glslVersion: T.GLSL3, uniforms: u, vertexShader: vertex, fragmentShader: `out vec4 outColor;\n${LIGHT}\n${fragment}`, ...opts });
  m.userData.shadow = new T.ShaderMaterial({ glslVersion: T.GLSL3, uniforms: u, vertexShader: vertex, fragmentShader: shadowFragment ? `${LIGHT}\n${shadowFragment}` : DEPTH_FRAG, side: T.DoubleSide, colorWrite: false, defines: { ...opts.defines, SHADOW: 1 } });
  return m;
}

export class SunShadow {
  constructor(size = 2048) {
    const depth = new T.DepthTexture(size, size, T.UnsignedIntType);
    depth.compareFunction = T.LessEqualCompare;
    depth.minFilter = depth.magFilter = T.LinearFilter;
    this.target = new T.WebGLRenderTarget(size, size, { depthTexture: depth, generateMipmaps: false });
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, .1, 60);
    light.uShadow.value = depth;
    light.uShadowSoft.value = 1.6 / size;
    this.bias = new T.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  }

  // have the shadow programs built in the background, so the first real frame does not wait for them
  prepare(renderer, scene) {
    const was = [];
    scene.traverse(o => { const twin = o.isMesh && o.material.userData.shadow; if (twin) { was.push([o, o.material]); o.material = twin; } });
    renderer.setRenderTarget(this.target);
    const done = renderer.compileAsync(scene, this.cam).catch(() => {});
    renderer.setRenderTarget(null);
    for (const [o, m] of was) o.material = m;
    return done;
  }

  // centre and radius: the part of the world that needs shadows right now
  render(renderer, scene, centre, radius) {
    const { cam } = this;
    cam.position.copy(centre).addScaledVector(light.uSunDir.value, radius * 2);
    cam.up.set(0, 1, .001);
    cam.lookAt(centre);
    cam.left = cam.bottom = -radius; cam.right = cam.top = radius; cam.near = .1; cam.far = radius * 4;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    light.uShadowMat.value.copy(this.bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const swapped = [];
    scene.traverseVisible(o => {
      if (!o.isMesh) return;
      const twin = o.castsShadow !== false && o.material.userData.shadow;
      swapped.push([o, o.material, o.visible]);
      if (twin) o.material = twin; else o.visible = false;
    });
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    for (const [o, m, v] of swapped) { o.material = m; o.visible = v; }
  }
}
