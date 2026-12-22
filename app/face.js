// The look of the character: skin with real stubble, eyes, hair in single strands, cloth.
// Everything here is GLSL. The numbers match 3D Source/ram_model.py, where the head is sculpted.

export const EYE = [.328, 0, .438], R_EYE = .262;

// ---- how the face moves ----------------------------------------------------------------------------------
export const MOVE = /* glsl */`
uniform vec4 uMouth;      // wide, smile, up, low
uniform vec4 uBrow;       // right inner, right outer, left inner, left outer
uniform float uPuff;
uniform vec3 uGrabAt, uGrab, uSwing;
const float MW = .295, MY = -.594;

float bell(float x) { return sqrt(max(1. - x * x, 0.)); }
float mouthLine(float x) { float k = x / MW; return MY + .020 * min(k * k, 1.6); }
float lift(float x) { return smoothstep(.02, .38, abs(x)) * .080; }

vec3 mimic(vec3 p) {
  float front = smoothstep(.05, .40, p.z), ax = abs(p.x), s = p.x < 0. ? -1. : 1.;
  // brows slide over the forehead
  vec2 b = p.x > 0. ? uBrow.xy : uBrow.zw;
  float u = clamp((ax - .15) / .415, 0., 1.), brow = mix(b.x, b.y, u);
  float reg = exp(-pow((p.y - .17) / (brow > 0. ? .17 : .12), 2.)) * smoothstep(.0, .14, ax) * smoothstep(.76, .55, ax) * front;
  p.y += brow * reg;
  p.z -= brow * reg * .22;
  p.x += s * min(b.x, 0.) * reg * (1. - u) * .55;

  float d = p.y - mouthLine(p.x), in_ = p.x / MW;
  float near = exp(-d * d * 12.) * front * smoothstep(.72, .24, ax);
  float dx = p.x * uMouth.x * near;                                                        // corners in or out
  float dy = uMouth.y * lift(p.x) * exp(-d * d * 18.) * smoothstep(.72, .32, ax) * front;     // corners up or down
  float cheek = exp(-(pow(ax - .40, 2.) * 24. + pow(p.y + .34, 2.) * 28.)) * front;
  float chin = smoothstep(-1.65, -1.03, p.y);
  float open = d > 0. ? uMouth.z * bell(in_) * exp(-d * d * 30.)
                      : -uMouth.w * mix(bell(in_), smoothstep(.86, .28, ax), smoothstep(.0, .24, -d)) * chin;
  p.x += dx + s * cheek * uPuff * .05;
  p.z += -ax * abs(dx) * sign(uMouth.x) * 1.2 + min(open, 0.) * .32 * front + cheek * (max(uMouth.y, 0.) * .030 + uPuff * .09);
  p.y += dy + cheek * max(uMouth.y, 0.) * .026 + open * mix(1., front, .35);
  return p;
}

vec3 jelly(vec3 p) {
  vec3 q = p - uGrabAt;
  float far = dot(q, q), h = clamp((p.y + 1.35) * .45, 0., 1.4);
  p += uGrab * (exp(-far * 3.2) * .78 + exp(-far * .55) * .22 * h);
  return p + uSwing * h * h;
}
`;

// a vertex shader around one line that says where a point goes; the new normal is measured from its neighbours
export const vertex = (move, extra = '', first = '') => /* glsl */`
in vec4 data;
out vec3 vWorld, vN, vHead, vRest;
out vec4 vData;
uniform vec4 uMove;
${MOVE}
${extra}
vec3 shape(vec3 p) { ${move} }
void main() {
  vec3 p = position, n = normal;
  vec3 a = normalize(abs(n.y) < .9 ? cross(vec3(0., 1., 0.), n) : cross(vec3(1., 0., 0.), n)), b = cross(n, a);
  const float e = .012;
  vec3 q = shape(p), m = cross(shape(p + a * e) - q, shape(p + b * e) - q);
  vHead = q; vRest = p; vData = data;
  vN = normalize(mat3(modelMatrix) * m);
  vec4 w = modelMatrix * vec4(q, 1.);
  vWorld = w.xyz;
  ${first}
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const IN = 'in vec3 vWorld, vN, vHead, vRest;\nin vec4 vData;\n';

// ---- lids: how far the eye is open at each angle, positive inside the opening ---------------------------------
const LID = /* glsl */`
const float LA = .94;     // half the length of the eye, as an angle
float corner(float a, vec4 l) { return -.075 + .050 * a * l.z; }
float lidTop(float a, vec4 l) { float k = (a + .10 * l.z * (1. - a * a)) / LA; return corner(a, l) + (min(l.x, 1.) * .455 + max(l.x - 1., 0.) * .60 - .06 * l.y * min(l.x, 1.) - .20 * (1. - min(l.x, 1.))) * pow(max(1. - k * k, 0.), .78); }
float lidLow(float a, vec4 l) { float k = a / LA; return corner(a, l) - (.300 - .16 * l.y - .06 * (1. - min(l.x, 1.))) * pow(max(1. - k * k, 0.), .92); }
vec2 onEye(vec2 p) { return asin(clamp(p / .274, -1., 1.)); }
float gap(vec2 ae, vec4 l) {
  float a = ae.x, e = ae.y;
  if (abs(a) > LA) return -length(vec2(abs(a) - LA, e - corner(a, l))) - .001;
  return min(lidTop(a, l) - e, e - lidLow(a, l));
}`;

// ---- skin ---------------------------------------------------------------------------------------------------------
const SKIN = /* glsl */`
uniform vec3 uSkin, uBlush, uLip, uFill;
vec3 skin(vec3 N, vec3 V, vec3 base, float ao, float glow, float rough, float shine) {
  float nl = dot(N, uSunDir), nv = max(dot(N, V), .001), sh = sunlit(vWorld, N);
  // light sinks in and comes out red at the edge of the shadow
  vec3 wrap = vec3(.29, .21, .17);
  vec3 dif = pow(clamp((nl + wrap) / (1. + wrap), 0., 1.), vec3(1.30)) * pow(vec3(sh), vec3(.72, 1., 1.08));
  vec3 deep = pow(vec3(ao), vec3(.85, 1.12, 1.22));
  vec3 lit = uSunCol * dif * mix(vec3(1.), deep, .5) + skyAt(N) * deep + uFill * (.35 + .65 * nv) * deep;
  lit += uSunCol * vec3(1., .26, .13) * glow * (pow(max(dot(-N, uSunDir), 0.), 1.2) * .16 + pow(max(dot(V, -uSunDir), 0.), 3.) * .45);
  vec3 H = normalize(uSunDir + V);
  float nh = max(dot(N, H), 0.), f = .028 + .972 * pow(1. - max(dot(V, H), 0.), 5.);
  float spec = (ggx(nh, rough) * .8 + ggx(nh, rough * .55) * .2) * f * max(nl, 0.) * sh * .24 * shine;
  vec3 rim = skyAt(reflect(-V, N)) * (.008 + .20 * pow(1. - nv, 4.)) * ao;
  return base * lit + uSunCol * spec + rim;
}
`;

export const skinFrag = /* glsl */`
${IN}
in vec3 vFace;
in float vBrow;
uniform vec4 uMouth, uLidR, uLidL;
${SKIN}
${LID}
float bell(float x) { return sqrt(max(1. - x * x, 0.)); }
void main() {
  vec3 p = vFace, V = normalize(cameraPosition - vWorld), N = normalize(vN);
  float front = smoothstep(.2, .4, p.z);

  // the mouth opening is cut here, so its edge stays sharp at any size
  float w = .295 * (1. + uMouth.x), in_ = p.x / w, x0 = p.x / (1. + uMouth.x), k0 = x0 / .295;
  float line = -.594 + .020 * min(k0 * k0, 1.6) + uMouth.y * smoothstep(.02, .38, abs(x0)) * .080;
  float hole = min(line + uMouth.z * bell(in_) - p.y, p.y - line + uMouth.w * bell(in_));
  if (p.z < .2 || abs(in_) > 1.) hole = -1.;
  float edge = max(fwidth(p.y), .0015), a = 1. - smoothstep(-edge, edge, hole - .003);

  // the same for the eyelids, measured as angles around each eye
  vec4 lid = p.x > 0. ? uLidR : uLidL;
  vec3 e = p - vec3((p.x > 0. ? 1. : -1.) * .328, 0., .438);
  float el = length(e), lash = 0., fold = 0., wet = 0., lidArea = 0.;
  if (el < .262 * 1.40 && e.z > .0) {
    vec2 ae = onEye(e.xy);
    float g = gap(ae, lid), w2 = max(fwidth(g), .004), an = ae.x, ev = ae.y;
    float on = smoothstep(.262 * 1.40, .262 * 1.22, el), out_ = an * lid.z;
    a = min(a, 1. - smoothstep(-w2, w2, g));
    float upper = step(corner(an, lid), ev - (lidTop(an, lid) + lidLow(an, lid)) * .5 + corner(an, lid));
    float near = -g;
    lash = (smoothstep(.080 + .034 * out_, .026, near) * upper * smoothstep(-1.10, -.80, out_) + smoothstep(.030, .0, near) * (1. - upper) * .30) * on;
    // small lashes at the outer half of the upper lid
    float comb = abs(fract((an + ev * .45 * lid.z) * 9.) - .5);
    lash = max(lash, upper * on * smoothstep(.16, .06, comb) * smoothstep(.115, .03, near) * smoothstep(-.35, .5, out_) * step(abs(an), 1.05) * .75);
    float crease = corner(an, lid) + .56 * pow(max(1. - pow(an / 1.16, 2.), 0.), .50);
    fold = smoothstep(.060, .0, abs(ev - crease)) * smoothstep(.3, .9, lid.x) * step(abs(an), 1.14) * on;
    wet = smoothstep(.030, .012, near) * (1. - upper) * on;
    lidArea = on * smoothstep(.62, .2, abs(ev - .1));
  }
  if (a < .02) discard;

  float ao = vData.x, glow = vData.z, lip = vData.w * front;
  vec3 r = vRest, base = uSkin;
  // no face is one colour: warmer nose and cheeks, cooler around mouth and eyes, a few soft patches
  float cheek = exp(-(pow(abs(r.x) - .42, 2.) * 16. + pow(r.y + .29, 2.) * 26.)) * front, nose = exp(-(r.x * r.x * 42. + pow(r.y + .31, 2.) * 44.)) * front;
  base = mix(base, uBlush, cheek * .30 + nose * .24 + glow * .16);
  base *= 1. + (noise(r * 7.) - .5) * .07 + (noise(r * 31.) - .5) * .05;
  base = mix(base, base * vec3(.86, .80, .80), lidArea * .55);
  base = mix(base, uLip * (.90 + .20 * noise(vec3(r.x * 60., r.y * 12., 1.))), lip * .74);

  float tone = vData.y * (.85 + .3 * noise(r * 24.)) * (1. - lip);
  base = mix(base, base * vec3(.27, .26, .28), min(tone * 1.05, .84));                         // the shade under the skin
  base = mix(base, base * vec3(.30, .27, .27), smoothstep(.05, .95, vBrow) * .74);

  // where the lips meet, until they part
  float shut = 1. - smoothstep(.004, .04, uMouth.z + uMouth.w);
  base *= 1. - .74 * shut * smoothstep(.012, .002, abs(p.y - line)) * smoothstep(1.05, .90, abs(in_)) * front;
  // smile lines from the nose to the corners of the mouth
  float k = clamp((-.376 - p.y) / .245, 0., 1.), sm = clamp(uMouth.y, 0., 1.2) * smoothstep(.0, .25, k) * smoothstep(1., .75, k);
  fold = max(fold, exp(-pow((abs(p.x) - mix(.215, .375 + .25 * uMouth.x, pow(k, .8))) / .026, 2.)) * sm * .55 * front);
  base *= 1. - fold * vec3(.36, .42, .44);

  N = normalize(N + (vec3(noise(r * 46. + 3.), noise(r * 46. + 9.), noise(r * 46. + 17.)) - .5) * (.045 + tone * .16));
  vec3 col = skin(N, V, base, ao, glow, mix(.50, .66, tone) - lip * .06 - wet * .3, 1. + wet * 2.);
  col = mix(col, vec3(.016, .010, .009), lash * .92);
  outColor = vec4(finish(haze(col, distance(cameraPosition, vWorld))), a);
}`;

export const handFrag = /* glsl */`
${IN}
${SKIN}
void main() {
  vec3 V = normalize(cameraPosition - vWorld), base = mix(uSkin, uBlush, .06 + .30 * (1. - vData.x));
  base *= 1. + (noise(vRest * 18.) - .5) * .08;
  outColor = vec4(finish(haze(skin(normalize(vN), V, base, vData.x, .08, .52, 1.), distance(cameraPosition, vWorld))), 1.);
}`;

// ---- eyes --------------------------------------------------------------------------------------------------------------
export const eyeVert = /* glsl */`
out vec3 vWorld, vN, vDir;
flat out mat3 vRot;
uniform vec3 uAt;
${MOVE}
vec3 shape(vec3 p) { return jelly(p + uAt) - uAt; }
void main() {
  vec3 p = position, n = normal;
  vec3 a = normalize(cross(vec3(0., 1., .01), n)), b = cross(n, a);
  const float e = .012;
  vec3 q = shape(p), m = cross(shape(p + a * e) - q, shape(p + b * e) - q);
  vDir = normal; vRot = mat3(modelMatrix);
  vN = normalize(vRot * m);
  vec4 w = modelMatrix * vec4(q, 1.);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const eyeFrag = /* glsl */`
in vec3 vWorld, vN, vDir;
flat in mat3 vRot;
uniform vec3 uGaze, uIris, uFill;
uniform float uPupil;
uniform vec4 uLid;
${LID}
void main() {
  vec3 d = normalize(vDir), N = normalize(vN), V = normalize(cameraPosition - vWorld);
  vec3 g = normalize(uGaze), r = normalize(cross(vec3(0., 1., 0.), g)), u = cross(g, r);
  vec2 q = vec2(dot(d, r), dot(d, u));
  float ang = length(q); const float IR = .470;
  // looking through the clear dome: the iris sits deeper than the surface
  vec3 VL = transpose(vRot) * V, v = vec3(dot(VL, r), dot(VL, u), dot(VL, g));
  vec2 deep = q - v.xy / max(v.z, .4) * .050 * smoothstep(IR, .0, ang);
  float t = length(deep), px = max(fwidth(ang), .003), th = atan(deep.y, deep.x);
  float rays = noise(vec3(cos(th) * 11., sin(th) * 11., t * 3.)) * .5 + noise(vec3(cos(th) * 26., sin(th) * 26., t * 7.)) * .5;
  vec3 iris = uIris * (.55 + .8 * rays) * mix(.60, 1.9, smoothstep(.20, -.36, deep.y)) * mix(.8, 1.15, smoothstep(.14, .32, t));
  iris *= 1. - smoothstep(IR - .10, IR, t) * .80;
  float pr = .190 * uPupil;
  iris *= smoothstep(pr - px, pr + px + .02, t);
  vec3 white = vec3(.66, .625, .60) * mix(1., .62, smoothstep(.42, .84, abs(d.x))) - vec3(.0, .10, .10) * smoothstep(.60, .84, abs(d.x));
  vec3 base = mix(iris, white, smoothstep(IR - px, IR + px + .014, ang));
  vec2 ae = onEye(d.xy * .262);
  float gp = gap(ae, uLid), top = lidTop(ae.x, uLid) - ae.y;
  base = mix(base, vec3(.52, .24, .20), smoothstep(-.64, -.82, ae.x * uLid.z) * .85);          // the pink inner corner
  float ao = (smoothstep(-.02, .20, gp) * .55 + .45) * mix(.45, 1., smoothstep(.0, .24, top));      // the lids shade the eye
  float nl = dot(N, uSunDir), sh = sunlit(vWorld, N);
  vec3 col = base * (uSunCol * clamp((nl + .35) / 1.35, 0., 1.) * mix(.45, 1., sh) * .85 + skyAt(N) + uFill) * ao;
  // wet surface: a soft window above, a small glint below
  vec3 bulge = normalize(N - vRot * (r * q.x + u * q.y) * .20 * smoothstep(IR + .1, .1, ang)), R = reflect(-V, bulge);
  col += skyAt(R) * (.025 + .5 * pow(1. - max(dot(bulge, V), 0.), 5.)) * ao;
  vec3 h1 = normalize(vec3(-.36, .50, .80)), h2 = normalize(vec3(.34, -.26, .90)), R1 = R - h1 * dot(R, h1);
  float w1 = (1. - smoothstep(.115, .155, length(R1.xy * vec2(1., .85)))) * step(0., dot(R, h1));
  float w2 = 1. - smoothstep(.05, .10, length(R - h2));
  col += (w1 * vec3(1.05, 1.0, .95) + w2 * vec3(.24)) * smoothstep(.0, .05, gp) * clamp(dot(uSunCol, vec3(.33)) * .5, .35, 1.);
  outColor = vec4(finish(haze(col, distance(cameraPosition, vWorld))), 1.);
}`;

export const socketFrag = /* glsl */`
in vec3 vWorld, vN, vDir;
flat in mat3 vRot;
uniform vec3 uSkin, uBlush;
void main() { outColor = vec4(finish(haze(mix(uSkin, uBlush, .55) * (uSunCol * .16 + skyAt(vec3(0., .2, 1.)) * .55), distance(cameraPosition, vWorld))), 1.); }`;

// ---- hair ----------------------------------------------------------------------------------------------------------------
const HAIRLIGHT = /* glsl */`
uniform vec3 uHair, uSheen;
vec3 hairLight(vec3 Tn, vec3 N, vec3 V, float fine, float ao, float sh) {
  vec3 H = normalize(uSunDir + V);
  float nl = dot(N, uSunDir), tl = dot(Tn, uSunDir);
  vec3 T1 = normalize(Tn + N * (fine * .30 - .20)), T2 = normalize(Tn + N * (fine * .30 + .02));
  float a = dot(T1, H), b = dot(T2, H);
  float s1 = pow(sqrt(max(1. - a * a, 0.)), 90.), s2 = pow(sqrt(max(1. - b * b, 0.)), 18.);
  vec3 up = normalize(vec3(0., 1., .25) + V); float c = dot(T1, up);
  float s3 = pow(sqrt(max(1. - c * c, 0.)), 34.);
  float face_ = smoothstep(-.25, .6, nl) * sh;
  vec3 col = uHair * (.55 + .9 * fine) * (uSunCol * (sqrt(max(1. - tl * tl, 0.)) * .55 + .25) * face_ + skyAt(N) * ao);
  col += uSunCol * face_ * ao * (s1 * .040 + s2 * uSheen * .050 * (.4 + fine));
  return col + skyAt(vec3(0., 1., 0.)) * s3 * ao * .050 * (.4 + fine);
}`;

export const hairExtra = 'in vec4 more;\nout vec3 vAlong;\nout vec2 vLane;\n';
export const hairFirst = 'float th = data.y * 6.28318; vec3 ha = normalize(abs(n.y) < .95 ? cross(vec3(0., 1., 0.), n) : cross(vec3(0., 0., 1.), n)); vAlong = mat3(modelMatrix) * (ha * cos(th) + cross(n, ha) * sin(th)); vLane = more.xy;';

export const hairFrag = /* glsl */`
${IN}
in vec3 vAlong;
in vec2 vLane;
${HAIRLIGHT}
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld);
  float s = vData.z, id = vLane.y;
  vec3 Tn = normalize(vAlong - N * dot(vAlong, N)), B = cross(N, Tn);
  float lane = vLane.x * 4., go = s * 2.2 + (1. - vData.w) * vRest.y * 3.;
  float fine = noise(vec3(lane * 17. + id * 90., go, id * 40.)) * .5 + noise(vec3(lane * 7. + id * 50., go * .7, id * 70.)) * .5;
  N = normalize(N + B * (fine - .5) * .8);
  float ao = vData.x * vData.x;
  outColor = vec4(finish(haze(hairLight(Tn, N, V, fine, ao, sunlit(vWorld, N)) * .8, distance(cameraPosition, vWorld))), 1.);
}`;

// single hairs: thin ribbons that always face the viewer
export const strandVert = move => /* glsl */`
in vec3 dir;
in vec4 line;            // side, how far along, shade, random
out vec3 vWorld, vT, vN;
out vec3 vLine;
out float vThin;
uniform float uWidth, uPixel;
uniform vec4 uMove;
${MOVE}
vec3 shape(vec3 p, float s) { ${move} }
void main() {
  float s = line.y;
  vec3 q = shape(position, s), q2 = shape(position + dir * .012, min(s + .02, 1.));
  vec4 w = modelMatrix * vec4(q, 1.);
  vT = normalize(mat3(modelMatrix) * (q2 - q));
  vec3 V = normalize(cameraPosition - w.xyz);
  vec4 clip = projectionMatrix * viewMatrix * w;
  float wide = uWidth * (1. - s * s * .85) * (.75 + .5 * line.w), px = clip.w * uPixel;
  vThin = clamp(wide / (px * .75), 0., 1.);                                    // thinner than a pixel: see-through instead
  w.xyz += normalize(cross(vT, V)) * line.x * max(wide, px * .75);
  vN = normalize(mat3(modelMatrix) * (position - vec3(0., .1, -.1)));
  vWorld = w.xyz; vLine = line.yzw;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const strandFrag = /* glsl */`
in vec3 vWorld, vT, vN;
in vec3 vLine;
in float vThin;
${HAIRLIGHT}
void main() {
  vec3 V = normalize(cameraPosition - vWorld), N = normalize(vN);
  float ao = vLine.y * mix(.55, 1., vLine.x);
  outColor = vec4(finish(haze(hairLight(normalize(vT), N, V, vLine.z, ao, sunlit(vWorld, N)), distance(cameraPosition, vWorld))), vThin);
}`;

// ---- cloth and the inside of the mouth ----------------------------------------------------------------------------------------
export const clothFrag = /* glsl */`
${IN}
uniform vec3 uCloth;
uniform float uCut;
void main() {
  if (vWorld.y < uCut) discard;                      // hidden behind the wall he stands at
  vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld), r = vRest;
  vec2 k = vec2(atan(r.x, r.z + .3) * 1.1, r.y) * 150.;
  float px = max(fwidth(k.x), fwidth(k.y)), weave = (sin(k.x * 3.1) * sin(k.y * 3.1)) * smoothstep(1.2, .3, px);
  // soft folds that fall from the shoulders
  float f1 = noise(vec3(r.x * 2.6 + r.y * .9, r.y * .8, r.z * 2.)), f2 = noise(vec3(r.x * 5.5 - r.y * 1.4, r.y * 1.3, 4.));
  N = normalize(N + vec3((f1 - .5) * .42 + (f2 - .5) * .22, (f2 - .5) * .14, 0.) * smoothstep(-1.72, -2.05, r.y));
  // the seam that runs along every edge of the collar
  float h = vData.y * .25, sew = (1. - smoothstep(.003, .006, abs(h - .045))) * step(h, .2);
  vec3 base = uCloth * (1. + weave * .10) * (1. - sew * .35);
  float ao = vData.x, nl = dot(N, uSunDir), sh = sunlit(vWorld, N), nv = max(dot(N, V), 0.);
  vec3 col = base * (uSunCol * pow(clamp((nl + .18) / 1.18, 0., 1.), 1.15) * sh * mix(1., ao, .4) + skyAt(N) * ao);
  col += (skyAt(N) * .5 + uSunCol * sh * .10) * pow(1. - nv, 3.) * .20 * ao * (uCloth * .5 + .06);
  outColor = vec4(finish(haze(col, distance(cameraPosition, vWorld))), 1.);
}`;

export const mouthFrag = /* glsl */`
${IN}
uniform vec3 uTint, uFill;
uniform float uGloss;
void main() {
  vec3 N = normalize(vN) * (gl_FrontFacing ? 1. : -1.), V = normalize(cameraPosition - vWorld);
  float depth = smoothstep(.40, .68, vRest.z) * smoothstep(.36, .20, abs(vRest.x)), nl = dot(N, uSunDir);
  float sh = mix(.5, 1., sunlit(vWorld, N));
  vec3 col = uTint * (uSunCol * clamp((nl + .55) / 1.55, 0., 1.) * sh * .62 + skyAt(N) * .9 + uFill) * mix(.20, 1., depth);
  float nh = max(dot(N, normalize(uSunDir + V)), 0.);
  col += uSunCol * (pow(nh, 120.) * .30 + pow(nh, 20.) * .03) * uGloss * sh * depth;
  outColor = vec4(finish(haze(col, distance(cameraPosition, vWorld))), 1.);
}`;
