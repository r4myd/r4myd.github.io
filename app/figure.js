// The small Ram of the city: a toy figure with real joints. Arms and legs reach for points, so every pose is a list of targets.
import * as T from './vendor/three.js';
import { Ram } from './ram.js';
import { plaster } from './city.js';

const DOWN = new T.Vector3(0, -1, 0), v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), n = new T.Vector3(), q1 = new T.Quaternion(), q2 = new T.Quaternion();

// two bones bend so that the end of the second one touches the target; `pole` says which way the joint points
function reach(upper, lower, a, b, target, pole) {
  v1.copy(target).sub(upper.position);
  const d = Math.min(Math.max(v1.length(), .15), a + b - .004), A = Math.acos((a * a + d * d - b * b) / (2 * a * d));
  v1.normalize();
  n.crossVectors(v1, pole).normalize();
  v2.copy(v1).applyAxisAngle(n, A);                          // where the first bone points
  q1.setFromUnitVectors(DOWN, v2);
  v3.copy(v1).multiplyScalar(d).addScaledVector(v2, -a).normalize();
  q2.setFromUnitVectors(DOWN, v3);
  upper.quaternion.copy(q1);
  lower.quaternion.copy(q1.invert()).multiply(q2);
}

export class Figure {
  constructor(parts, head, { helmet = false } = {}) {
    const root = this.root = new T.Group(), toy = this.toy = plaster({ defines: { TOY: 1 } });
    const add = (name, parent, x = 0, y = 0, z = 0, mirror = 1) => {
      const g = new T.Group(), m = new T.Mesh(parts[name], toy);
      g.position.set(x, y, z);
      m.scale.x = mirror;
      g.add(m);
      parent.add(g);
      return g;
    };
    this.torso = add('torso', root);
    this.ram = new Ram(head, null, true);
    this.ram.root.position.set(0, 2.92, .10);
    Object.assign(this.ram.face, { low: 0, up: 0, smile: .9, wide: .10, under: .35 });
    this.ram.apply();
    this.torso.add(this.ram.root);
    if (helmet) { this.helmet = new T.Mesh(parts.helmet, toy); this.ram.head.add(this.helmet); this.ram.hair.visible = false; }
    this.arms = [1, -1].map(s => { const up = add('arm', this.torso, s * .60, 1.37, -.02, s), low = add('fore', up, 0, -.74, 0, s); return { up, low, s }; });
    this.legs = [1, -1].map(s => { const up = add('thigh', root, s * .25, -.10, 0, s), low = add('shin', up, 0, -.80, 0, s); return { up, low, s }; });
    this.pole = new T.Vector3();
  }

  // targets are measured from the hips, in the figure's own units
  hand(i, x, y, z, px = 0, py = -1, pz = -.6) {
    const { up, low, s } = this.arms[i];
    reach(up, low, .74, .74, v3.set(x, y, z).clone(), this.pole.set(px + s * .35, py, pz));
  }

  foot(i, x, y, z) {
    const { up, low } = this.legs[i];
    reach(up, low, .80, .86, v3.set(x, y, z).clone(), this.pole.set(0, .1, 1));
  }
}
