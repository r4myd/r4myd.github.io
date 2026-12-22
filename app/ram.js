// Ram, the 3D character. Every feature is driven by a few numbers (see `face`), so any mood can flow into any other.
import * as T from './vendor/three.js';
import { material } from './gl.js';
import { EYE, R_EYE, vertex, skinFrag, handFrag, eyeVert, eyeFrag, socketFrag, hairExtra, hairFirst, hairFrag, strandVert, strandFrag, clothFrag, mouthFrag } from './face.js';

const c = hex => ({ value: new T.Color(hex) });
const val = value => ({ value });

export const face = () => ({
  lidL: 1, lidR: 1,           // 0 shut, 1 open, 1.3 wide
  under: .36,                 // lower lids pushed up by a real smile
  browInL: 0, browOutL: 0, browInR: 0, browOutR: 0,
  wide: .075, smile: .78, up: .010, low: .060,   // mouth: at rest he smiles with his upper teeth showing
  puff: 0,                    // cheeks
  gazeX: 0, gazeY: 0, pupil: 1,
});

export class Ram {
  // mini: the light copy used for the small figure in the city, without single hairs and without the inside of the mouth
  constructor(pack, lines, mini = false) {
    this.root = new T.Group();
    this.body = new T.Group();
    this.neck = new T.Group();            // the head turns here
    this.head = new T.Group();
    this.neck.position.set(0, -1.05, -.22);
    this.head.position.set(0, 1.05, .22);
    this.neck.add(this.head);
    this.root.add(this.body, this.neck);
    this.face = face();

    const shared = this.shared = {
      uMouth: val(new T.Vector4()), uBrow: val(new T.Vector4()), uPuff: val(0),
      uLidR: val(new T.Vector4(1, 0, 1, 0)), uLidL: val(new T.Vector4(1, 0, -1, 0)),
      uGrabAt: val(new T.Vector3(0, 0, .8)), uGrab: val(new T.Vector3()), uSwing: val(new T.Vector3()), uMove: val(new T.Vector4()),
      uSkin: c('#aa7054'), uBlush: c('#a85445'), uLip: c('#8a4f47'),
      uFill: c('#000000'), uCut: val(-99), uHair: c('#0e0a09'), uSheen: c('#6f6058'), uPixel: this.pixel = val(.002),
    };
    const mesh = (geo, opts, parent = this.head) => {
      const m = new T.Mesh(geo, material({ ...opts, uniforms: { ...shared, ...opts.uniforms } }));
      m.frustumCulled = false;
      parent.add(m);
      return m;
    };
    const aa = { alphaToCoverage: true };
    // single hairs are blended in, thinner than a pixel if need be
    const fine = { fragment: strandFrag, side: T.DoubleSide, transparent: true, depthWrite: false };
    const hairs = (geo, move, width, u = {}) => { const m = mesh(geo, { ...fine, vertex: strandVert(move), uniforms: { uWidth: val(width), ...u } }); m.castsShadow = false; m.renderOrder = 2; return m; };

    mesh(pack.skin, { vertex: vertex('return jelly(mimic(p));', 'in vec4 more;\nout vec3 vFace;\nout float vBrow;', 'vFace = mimic(p); vBrow = more.x;'), fragment: skinFrag, ...aa });
    this.sway = val(new T.Vector4());
    this.hair = mesh(pack.hair, { vertex: vertex('float s = data.z; return jelly(p + uMove.xyz * s * s);', hairExtra, hairFirst), fragment: hairFrag, uniforms: { uMove: this.sway } });
    if (lines) this.strands = [
      hairs(lines.hair, 'return jelly(p + uMove.xyz * s * s);', .0046, { uMove: this.sway }),
      hairs(lines.brow, 'return jelly(mimic(p));', .0034),
      hairs(lines.beard, 'return jelly(mimic(p));', .0034),
    ];

    const ball = mini ? new T.SphereGeometry(R_EYE, 20, 14) : new T.SphereGeometry(R_EYE, 48, 32);
    this.eyes = [1, -1].map(side => {
      const at = new T.Vector3(EYE[0] * side, EYE[1], EYE[2]);
      const u = { uAt: val(at), uLid: shared[side > 0 ? 'uLidR' : 'uLidL'], uGaze: val(new T.Vector3(0, 0, 1)), uPupil: val(1), uIris: c('#43281b') };
      const eye = mesh(ball, { vertex: eyeVert, fragment: eyeFrag, uniforms: u });
      eye.position.copy(at);
      // soft tissue behind the eye, seen only in its corners
      const back = mesh(ball, { vertex: eyeVert, fragment: socketFrag, side: T.BackSide, uniforms: { uAt: val(at) } });
      back.position.copy(at);
      back.scale.set(1.22, 1.05, 1.0);
      eye.castsShadow = back.castsShadow = false;
      return u;
    });

    this.jaw = val(new T.Vector4());
    if (mini) return;

    // inside the mouth: the lower teeth and the tongue ride on the jaw
    const inside = (name, tint, gloss, move, side = T.FrontSide) => {
      const m = mesh(pack[name], { vertex: vertex(`${move} return jelly(p);`), fragment: mouthFrag, side, uniforms: { uTint: c(tint), uGloss: val(gloss), uMove: this.jaw } });
      m.castsShadow = false;
    };
    inside('bag', '#7a2620', 0, 'p += uMove.xyz * smoothstep(-.56, -.80, p.y);', T.BackSide);
    inside('upper', '#ddd2c6', 1, '');
    inside('lower', '#cfc3b6', 1, 'p += uMove.xyz;');
    inside('tongue', '#b8504a', 1, 'p += uMove.xyz;');

    this.cloth = c('#1b1d22');
    for (const name of ['shirt', 'collar']) mesh(pack[name], { vertex: vertex('return p;'), fragment: clothFrag, uniforms: { uCloth: this.cloth } }, this.body);
    mesh(pack.buttons, { vertex: vertex('return p;'), fragment: clothFrag, uniforms: { uCloth: c('#3a3d45') } }, this.body);
    this.handMaterial = material({ vertex: vertex('return p;'), fragment: handFrag, uniforms: shared });
  }

  // copy the numbers of the face into the shaders
  apply() {
    const f = this.face, s = this.shared;
    s.uMouth.value.set(f.wide, f.smile, f.up, f.low);
    s.uBrow.value.set(f.browInR, f.browOutR, f.browInL, f.browOutL);
    s.uPuff.value = f.puff;
    this.jaw.value.set(0, -f.low * .72, -f.low * .22, 0);
    s.uLidR.value.x = f.lidR; s.uLidL.value.x = f.lidL;
    s.uLidR.value.y = s.uLidL.value.y = f.under;
    for (const u of this.eyes) {
      u.uPupil.value = f.pupil;
      u.uGaze.value.set(Math.sin(f.gazeX) * Math.cos(f.gazeY), Math.sin(f.gazeY), Math.cos(f.gazeX) * Math.cos(f.gazeY));
    }
  }
}
