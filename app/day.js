// One day in Jaipur. Every colour of the page comes from the hour on this clock.
import * as T from './vendor/three.js';
import { light } from './gl.js';

const L = (hex, k = 1) => new T.Color(hex).multiplyScalar(k);
// hour, sky (top, middle, horizon), sunlight, light from the sky, light from the ground, haze, sun direction, window lamps, stars
const KEYS = [
  [5.4, '#141c44', '#4a3f77', '#c97f86', ['#8f86c4', .55], ['#5a64a6', .62], ['#5f4a6b', .42], '#7a5f88', [-.70, .30, .60], 1, .8],
  [6.3, '#3f5ea6', '#c795b4', '#ffcf9f', ['#ffb887', 2.30], ['#a3b2e2', .80], ['#d6968a', .52], '#eeb3a3', [-.66, .40, .62], .55, 0],
  [7.6, '#4f86cf', '#a9c6e6', '#ffe6cc', ['#ffd9ae', 2.65], ['#a9c6f0', .95], ['#e0ac97', .60], '#f3cfc0', [-.60, .62, .60], 0, 0],
  [12., '#3f86d8', '#93c3ee', '#e9f1f4', ['#fff1dc', 2.75], ['#a9cdf5', 1.05], ['#e6bba2', .66], '#dfe5ea', [-.22, .88, .50], 0, 0],
  [15.5, '#4584cf', '#a3c6e6', '#fdeeda', ['#ffe6c4', 2.65], ['#a9c6ee', .98], ['#e4b096', .62], '#f0dccc', [.42, .66, .60], 0, 0],
  [17.6, '#49619f', '#e0a08e', '#ffc06a', ['#ffb066', 2.55], ['#a59fcf', .80], ['#d88a68', .56], '#f2ae84', [.68, .34, .56], 0, 0],
  [18.6, '#2b2f66', '#a0567f', '#ff9466', ['#ff8a5e', 1.35], ['#7a72b4', .66], ['#a35f5f', .44], '#b56c7c', [.74, .18, .52], .6, .15],
  [20.5, '#080d26', '#161f4a', '#3a3a70', ['#8f9fdc', .52], ['#38467f', .55], ['#2c2c55', .38], '#232a55', [.38, .62, .60], 1, 1],
].map(([h, top, mid, low, sun, sky, ground, fog, dir, lamp, stars]) => ({ h, top: L(top), mid: L(mid), low: L(low), sun: L(...sun), sky: L(...sky), ground: L(...ground), fog: L(fog), dir: new T.Vector3(...dir).normalize(), lamp, stars }));

export const sky = {
  uTop: { value: new T.Color() }, uMid: { value: new T.Color() }, uLow: { value: new T.Color() },
  uDisc: { value: new T.Vector3(0, .1, -1) }, uDiscCol: { value: new T.Color() }, uDiscSize: { value: .105 }, uGlow: { value: 1 }, uStars: { value: 0 }, uLamp: { value: 0 },
};

export function setHour(h) {
  let i = 0;
  while (i < KEYS.length - 2 && h > KEYS[i + 1].h) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = Math.min(Math.max((h - a.h) / (b.h - a.h), 0), 1), k = t * t * (3 - 2 * t);
  const mix = (u, p) => u.value.copy(a[p]).lerp(b[p], k);
  mix(sky.uTop, 'top'); mix(sky.uMid, 'mid'); mix(sky.uLow, 'low');
  mix(light.uSunCol, 'sun'); mix(light.uSkyCol, 'sky'); mix(light.uGroundCol, 'ground'); mix(light.uFogCol, 'fog');
  light.uSunDir.value.copy(a.dir).lerp(b.dir, k).normalize();
  sky.uLamp.value = a.lamp + (b.lamp - a.lamp) * k;
  sky.uStars.value = a.stars + (b.stars - a.stars) * k;
}
