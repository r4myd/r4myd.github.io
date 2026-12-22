// One day in Jaipur. Every colour of the page comes from the hour on this clock.
import * as T from './vendor/three.js';
import { light } from './gl.js';

const L = (hex, k = 1) => new T.Color(hex).multiplyScalar(k);
// hour, sky (top, middle, horizon), sunlight, light from the sky, light from the ground, haze, sun direction, window lamps, stars
const KEYS = [
  [5.4, '#141c44', '#4a3f77', '#c97f86', ['#8f86c4', .55], ['#5a64a6', .62], ['#5f4a6b', .42], '#7a5f88', [-.70, .30, .60], 1, .8],
  [6.3, '#4a78c4', '#e9aab4', '#ffd6a0', ['#ffbd86', 2.45], ['#a9b8e8', .84], ['#d6968a', .54], '#f0b7b4', [-.66, .40, .62], .45, 0],
  [7.6, '#3f80d2', '#98c3ee', '#ffe8cc', ['#ffd9ae', 2.35], ['#a9c6f0', .95], ['#e0ac97', .60], '#f3cfc0', [-.60, .62, .60], 0, 0],
  [12., '#2f78d2', '#7db8ee', '#d3ebf6', ['#fff0d8', 2.30], ['#a3caf7', .98], ['#e0b397', .60], '#bfd9ec', [-.40, .74, .56], 0, 0],
  [15.5, '#3f80d0', '#98c4ea', '#fbe9cf', ['#ffe2ba', 2.30], ['#a6c5ef', .94], ['#e0aa8e', .60], '#e6d6cb', [.42, .62, .62], 0, 0],
  [17.6, '#5b82c8', '#f0b6a6', '#ffd693', ['#ffc588', 2.45], ['#9ca6e4', .86], ['#cf9080', .54], '#eebba6', [.66, .36, .58], 0, 0],
  [18.6, '#38407e', '#b86a8c', '#ffa066', ['#ff9560', 1.60], ['#8078bc', .66], ['#a35f5f', .44], '#c07a86', [.72, .22, .54], .6, .10],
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
