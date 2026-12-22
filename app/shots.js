// The path of the camera. A shot either frames a box of the world inside a part of the screen, or says exactly where to stand.
import * as T from './vendor/three.js';

const D = Math.PI / 180;
// where the places stand along the road
export const Z = { square: -25, home: -50, mahal: -82, kites: -92, roof: -110, lake: -129.5 };
const S = Z.square, H = Z.home;
// t: moment on the page's own clock. at: what to look at. yaw, up: from which side and how high, in degrees.
// w, h: how much of the world must fit. box: the free part of the screen [left, top, right, bottom], next to the text.
// n: what is different on a tall, narrow window.
const RIGHT = [.40, .06, 1, .96], LEFT = [0, .06, .60, .96], TOP = [0, .08, 1, .52];
export const SHOTS = [
  { t: 0, at: [.44, 3.12, 0], yaw: 0, up: 2, w: 12.6, h: 6.7, fov: 30, box: [.02, .045, .98, .80], n: { at: [.22, 4.5, 0], w: 11.6, h: 9.4, fov: 34, box: [0, .10, 1, .68] } },
  { t: .55, eye: [.02, 1.05, 4.6], look: [0, .92, -4], fov: 36 },
  { t: .95, eye: [0, .80, -.6], look: [0, .74, -8], fov: 44 },
  { t: 1.5, eye: [.10, .86, -4.2], look: [-.02, .66, -12], fov: 44 },
  { t: 2, eye: [-.08, 1.00, -8.4], look: [0, .66, -18], fov: 42 },
  { t: 3, at: [-.4, 1.5, S - 1.2], yaw: 13, up: 8, w: 8.6, h: 4.6, fov: 32, box: RIGHT, n: { at: [-1.75, 1.5, S - 1.4], yaw: 6, w: 4.6 } },
  { t: 4, at: [-1.2, 1.4, S - 1.2], yaw: 24, up: 6, w: 6.6, h: 3.9, fov: 32, box: RIGHT, n: { at: [-1.7, 1.75, S - 1.4], yaw: 12, w: 4.3 } },
  { t: 5, at: [1.3, 1.5, S - 1.2], yaw: -11, up: 8, w: 8.0, h: 4.4, fov: 32, box: RIGHT, n: { at: [1.6, 1.7, S - 1.6], yaw: -4, w: 6.5 } },
  { t: 5.5, eye: [2.6, 4.6, S - 5], look: [0, 1.5, H], fov: 34 },
  { t: 6, at: [.6, 1.35, H], yaw: 22, up: 9, w: 8.0, h: 4.7, fov: 30, box: RIGHT, n: { at: [0, 1.3, H], w: 5.6 } },
  { t: 7, at: [-.1, .85, H + 1.1], yaw: 10, up: 6, w: 3.6, h: 2.5, fov: 30, box: RIGHT, n: { w: 3.0 } },
  { t: 8, at: [0, 1.25, H + .4], yaw: -4, up: 6, w: 8.0, h: 3.3, fov: 30, box: RIGHT, n: { yaw: 0, w: 5.9 } },
  { t: 9, at: [.3, 2.1, H], yaw: -24, up: 32, w: 6.6, h: 4.2, fov: 30, box: RIGHT, n: { at: [0, 2.2, H], w: 5.4 } },
  { t: 10, at: [.4, 1.45, H + 1.2], yaw: -10, up: 6, w: 5.8, h: 3.5, fov: 30, box: RIGHT, n: { at: [.55, 1.4, H + 1.2], w: 4.6 } },
  { t: 11, at: [0, 2.2, H], yaw: 14, up: 7, w: 7.4, h: 5.6, fov: 30, box: RIGHT, n: { at: [0, 2.3, H], w: 5.4 } },
  { t: 11.55, eye: [-1.6, 7.0, H - 4], look: [0, 3.4, Z.mahal], fov: 34 },
  { t: 12, at: [0, 3.2, Z.mahal], yaw: 0, up: 5, w: 11.6, h: 7.6, fov: 30, box: RIGHT, n: { w: 10.2 } },
  ...[[-3.05, 1.52], [0, 1.52], [3.05, 1.52], [3.05, 3.02], [0, 3.02], [-3.05, 3.02]].map(([x, y], i) => (
    { t: 13 + i, at: [x, y + .55, Z.mahal + 1.4], yaw: i % 2 ? -9 : 9, up: 3, w: 3.7, h: 2.7, fov: 30, box: i % 2 ? LEFT : RIGHT, n: { at: [x, y + .5, Z.mahal + 1.4], yaw: i % 2 ? -5 : 5, w: 3.5 } })),
  { t: 18.5, eye: [0, 7.6, Z.mahal + 9.5], look: [1.0, 9.6, Z.mahal - 6], fov: 36 },
  { t: 19, at: [0, 12.6, Z.kites], yaw: 0, up: -10, w: 13, h: 8, fov: 36, box: RIGHT, n: { at: [0, 12.9, Z.kites], w: 8.6, box: [0, .08, 1, .50] } },
  { t: 20, at: [.9, 3.35, Z.roof + .6], yaw: 16, up: 6, w: 6.0, h: 3.5, fov: 32, box: LEFT, n: { at: [.75, 3.35, Z.roof + .6], w: 3.6 } },
  { t: 21, at: [1.0, 4.1, Z.roof + .6], yaw: -14, up: 1, w: 7.0, h: 4.9, fov: 32, box: LEFT, n: { at: [1.1, 4.2, Z.roof + .6], w: 4.4 } },
  { t: 21.5, eye: [0, 7.6, Z.roof - 1], look: [0, 3.4, Z.lake - 14], fov: 36 },
  { t: 22, eye: [0, 1.9, Z.lake - 1.7], look: [0, 6.1, Z.lake - 18.5], fov: 38, n: { look: [0, 3.4, Z.lake - 18.5], fov: 50 } },
  { t: 23, eye: [0, 2.3, Z.lake - 2.1], look: [0, 11.2, Z.lake - 18.5], fov: 36, n: { look: [0, 14, Z.lake - 18.5], fov: 48 } },
];

export class Path {
  constructor(camera) {
    this.camera = camera;
    this.look = new T.Vector3();
    this.eye = new T.Vector3();
    this.right = new T.Vector3();
    this.up = new T.Vector3();
  }

  // work out every shot for this window
  fit(w, h) {
    const aspect = this.aspect = w / h, tall = this.tall = aspect < .86;
    this.keys = SHOTS.map(k => {
      const s = tall ? { ...k, ...(k.at ? { fov: 42, box: TOP } : { fov: k.fov * 1.2 }), ...k.n } : k;
      if (s.eye) return [s.t, ...s.eye, ...s.look, s.fov, 0, 0];
      const [x0, y0, x1, y1] = s.box, half = Math.tan(s.fov * D / 2);
      const d = Math.max(s.h / (2 * half * (y1 - y0)), s.w / (2 * half * aspect * (x1 - x0)));
      const a = s.yaw * D, e = s.up * D, [x, y, z] = s.at;
      return [s.t, x + d * Math.sin(a) * Math.cos(e), y + d * Math.sin(e), z + d * Math.cos(a) * Math.cos(e), x, y, z, s.fov, x0 + x1 - 1, 1 - y0 - y1];
    });
    // speeds at the keys, limited so that nothing overshoots
    const k = this.keys, n = k.length;
    this.slope = k.map((_, i) => k[0].map((_, c) => {
      if (!i || i === n - 1) return 0;
      const h0 = k[i][0] - k[i - 1][0], h1 = k[i + 1][0] - k[i][0], d0 = (k[i][c] - k[i - 1][c]) / h0, d1 = (k[i + 1][c] - k[i][c]) / h1;
      if (d0 * d1 <= 0) return 0;
      const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
      return (w0 + w1) / (w0 / d0 + w1 / d1);
    }));
  }

  at(t, sway = { x: 0, y: 0 }) {
    const k = this.keys, c = this.camera;
    let i = 0;
    while (i < k.length - 2 && t > k[i + 1][0]) i++;
    const a = k[i], b = k[i + 1], h = b[0] - a[0], u = Math.min(Math.max((t - a[0]) / h, 0), 1), u2 = u * u, u3 = u2 * u;
    const v = j => (2 * u3 - 3 * u2 + 1) * a[j] + (u3 - 2 * u2 + u) * h * this.slope[i][j] + (3 * u2 - 2 * u3) * b[j] + (u3 - u2) * h * this.slope[i + 1][j];
    this.eye.set(v(1), v(2), v(3));
    this.look.set(v(4), v(5), v(6));
    // the pointer moves your head a little
    const far = this.eye.distanceTo(this.look);
    c.position.copy(this.eye);
    c.up.set(0, 1, 0);
    c.lookAt(this.look);
    this.right.setFromMatrixColumn(c.matrix, 0);
    this.up.setFromMatrixColumn(c.matrix, 1);
    c.position.addScaledVector(this.right, sway.x * far * .030).addScaledVector(this.up, sway.y * far * .018);
    c.lookAt(this.look);
    c.fov = v(7);
    c.aspect = this.aspect;
    c.updateProjectionMatrix();
    c.projectionMatrix.elements[8] = -v(8);
    c.projectionMatrix.elements[9] = -v(9);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.updateMatrixWorld();
  }
}
