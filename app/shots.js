// The path of the camera. A shot either frames a box of the world inside a part of the screen, or says exactly where to stand.
import * as T from './vendor/three.js';

const D = Math.PI / 180;
// t: moment on the page's own clock. at: what to look at. yaw, up: from which side and how high, in degrees.
// w, h: how much of the world must fit. wide, tall: the free part of the screen [left, top, right, bottom] on wide and on tall windows.
const LEFT_TEXT = [.40, .06, 1, .96], RIGHT_TEXT = [0, .06, .60, .96], TOP = [0, .07, 1, .56];
export const SHOTS = [
  { t: 0, at: [.44, 2.55, 0], yaw: 0, up: 2, w: 11.4, h: 6.3, fov: 30, wide: [.02, .03, .98, .82], tall: [0, .10, 1, .74], tallW: 10.9 },
  { t: .55, eye: [.02, 1.05, 4.6], look: [0, .92, -4], fov: 36 },
  { t: .95, eye: [0, .80, -.6], look: [0, .74, -8], fov: 44 },
  { t: 1.5, eye: [.10, .86, -4.2], look: [-.02, .66, -12], fov: 44 },
  { t: 2, eye: [-.08, 1.00, -8.0], look: [0, .62, -15], fov: 42 },
  { t: 3, at: [-.4, 1.35, -19.2], yaw: 14, up: 14, w: 8.4, h: 4.6, fov: 32, wide: LEFT_TEXT, tall: TOP },
  { t: 4, at: [-1.2, 1.25, -19.2], yaw: 24, up: 9, w: 6.4, h: 3.9, fov: 32, wide: LEFT_TEXT, tall: TOP },
  { t: 5, at: [1.4, 1.45, -19.2], yaw: -10, up: 12, w: 7.6, h: 4.4, fov: 32, wide: LEFT_TEXT, tall: TOP },
  { t: 5.5, eye: [3.0, 6.0, -22], look: [0, 1.6, -34], fov: 34 },
  { t: 6, at: [0, 1.35, -34], yaw: 24, up: 16, w: 6.6, h: 4.7, fov: 30, wide: LEFT_TEXT, tall: TOP },
  { t: 7, at: [-.1, .75, -32.9], yaw: 10, up: 10, w: 3.6, h: 2.5, fov: 30, wide: LEFT_TEXT, tall: TOP },
  { t: 8, at: [0, 1.15, -33.6], yaw: -4, up: 9, w: 6.0, h: 3.1, fov: 30, wide: LEFT_TEXT, tall: TOP },
  { t: 9, at: [0, 2.35, -34], yaw: -24, up: 34, w: 4.8, h: 2.9, fov: 30, wide: LEFT_TEXT, tall: TOP },
  { t: 10, at: [.4, 1.35, -32.8], yaw: -10, up: 8, w: 5.0, h: 3.3, fov: 30, wide: LEFT_TEXT, tall: TOP },
  { t: 11, at: [0, 2.1, -34], yaw: 14, up: 12, w: 7.2, h: 5.6, fov: 30, wide: LEFT_TEXT, tall: TOP },
  { t: 11.5, eye: [-3.5, 5.6, -36.5], look: [0, 2.9, -50], fov: 34 },
  { t: 12, at: [0, 3.2, -50], yaw: 0, up: 5, w: 11.6, h: 7.6, fov: 30, wide: LEFT_TEXT, tall: TOP },
  ...[[-3.05, 1.52], [0, 1.52], [3.05, 1.52], [3.05, 3.02], [0, 3.02], [-3.05, 3.02]].map(([x, z], i) => (
    { t: 13 + i, at: [x, z + .55, -48.6], yaw: i % 2 ? -9 : 9, up: 3, w: 3.7, h: 2.7, fov: 30, wide: i % 2 ? RIGHT_TEXT : LEFT_TEXT, tall: TOP })),
  { t: 18.5, eye: [0, 7.6, -40.5], look: [1.0, 9.6, -56], fov: 36 },
  { t: 19, at: [0, 12.6, -60], yaw: 0, up: -10, w: 13, h: 8, fov: 36, wide: LEFT_TEXT, tall: [0, .05, 1, .46] },
  { t: 20, at: [-.4, 3.6, -77.4], yaw: 16, up: 7, w: 7.4, h: 4.2, fov: 32, wide: RIGHT_TEXT, tall: TOP },
  { t: 21, at: [.5, 4.3, -77.4], yaw: -16, up: 1, w: 7.6, h: 5.0, fov: 32, wide: RIGHT_TEXT, tall: TOP },
  { t: 22, eye: [0, 1.9, -99.2], look: [0, 2.2, -116], fov: 34 },
  { t: 23, eye: [0, 2.3, -99.6], look: [0, 6.4, -116], fov: 36 },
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
    this.keys = SHOTS.map(s => {
      if (s.eye) return [s.t, ...s.eye, ...s.look, s.fov * (tall ? 1.18 : 1), 0, 0];
      const [x0, y0, x1, y1] = tall ? s.tall : s.wide, half = Math.tan(s.fov * D / 2);
      const d = Math.max(s.h / (2 * half * (y1 - y0)), (tall && s.tallW || s.w) / (2 * half * aspect * (x1 - x0)));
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
