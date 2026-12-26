import { DEFAULT_WORLD_RADIUS } from './config.mjs';

export const EDGE_TO_DIR = [
  { q: 1, r: 0 }, { q: 0, r: 1 }, { q: -1, r: 1 },
  { q: -1, r: 0 }, { q: 0, r: -1 }, { q: 1, r: -1 }
];

export const hexKey = (q, r) => q + ',' + r;
export const getNeighbors = (q, r) => EDGE_TO_DIR.map(d => ({ q: q + d.q, r: r + d.r }));
export const hexDistance = (a, b) =>
  (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2;

export function axialRound(fq, fr) {
  const fs = -fq - fr;
  let q = Math.round(fq), r = Math.round(fr), s = Math.round(fs);
  const qd = Math.abs(q - fq), rd = Math.abs(r - fr), sd = Math.abs(s - fs);
  if (qd > rd && qd > sd) q = -r - s;
  else if (rd > sd) r = -q - s;
  return { q, r };
}

export function hexLineDraw(a, b) {
  const N = hexDistance(a, b), res = [];
  for (let i = 0; i <= N; i++) {
    const t = N === 0 ? 0 : i / N;
    res.push(axialRound(a.q + (b.q - a.q) * t + 1e-6, a.r + (b.r - a.r) * t + 1e-6));
  }
  return res;
}

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class SimplexNoise2D {
  constructor(seed) {
    const rand = mulberry32(seed), p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    this.perm = new Uint8Array(512);
    this.permMod12 = new Uint8Array(512);
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
      this.permMod12[i] = this.perm[i] % 12;
    }
    this.grad3 = [[1,1],[-1,1],[1,-1],[-1,-1],[1,0],[-1,0],[1,0],[-1,0],[0,1],[0,-1],[0,1],[0,-1]];
    this.F2 = 0.5 * (Math.sqrt(3) - 1);
    this.G2 = (3 - Math.sqrt(3)) / 6;
  }
  noise2D(xin, yin) {
    const { perm, permMod12, grad3, F2, G2 } = this;
    const s = (xin + yin) * F2, i = Math.floor(xin + s), j = Math.floor(yin + s), t = (i + j) * G2;
    const x0 = xin - (i - t), y0 = yin - (j - t), i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n0 = 0, n1 = 0, n2 = 0;
    let t0 = 0.5 - x0*x0 - y0*y0;
    if (t0 >= 0) { const g = grad3[permMod12[ii + perm[jj]]]; t0 *= t0; n0 = t0 * t0 * (g[0]*x0 + g[1]*y0); }
    let t1 = 0.5 - x1*x1 - y1*y1;
    if (t1 >= 0) { const g = grad3[permMod12[ii + i1 + perm[jj + j1]]]; t1 *= t1; n1 = t1 * t1 * (g[0]*x1 + g[1]*y1); }
    let t2 = 0.5 - x2*x2 - y2*y2;
    if (t2 >= 0) { const g = grad3[permMod12[ii + 1 + perm[jj + 1]]]; t2 *= t2; n2 = t2 * t2 * (g[0]*x2 + g[1]*y2); }
    return 70.0 * (n0 + n1 + n2);
  }
  fbm(x, y, octaves = 4) {
    let total = 0, freq = 1, amp = 1, maxVal = 0;
    for (let o = 0; o < octaves; o++) {
      total += this.noise2D(x * freq, y * freq) * amp;
      maxVal += amp; amp *= 0.5; freq *= 2.0;
    }
    return (total / maxVal + 1) * 0.5;
  }
}

export function generateSimplexContinent(seed = 20261225, radius = DEFAULT_WORLD_RADIUS) {
  const elevN = new SimplexNoise2D(seed), tempN = new SimplexNoise2D(seed + 1013);
  const moistN = new SimplexNoise2D(seed + 2027), warpN = new SimplexNoise2D(seed + 3041);
  const SQRT3 = Math.sqrt(3), map = new Map();
  for (let q = -radius; q <= radius; q++) {
    for (let r = -radius; r <= radius; r++) {
      const dist = hexDistance({ q: 0, r: 0 }, { q, r });
      if (dist > radius) continue;
      const wx = 1.5 * q, wy = (SQRT3 / 2) * q + SQRT3 * r;
      const warpX = (warpN.fbm(wx * 0.055, wy * 0.055, 2) - 0.5) * 4.2;
      const warpY = (warpN.fbm(wx * 0.055 + 47, wy * 0.055 - 47, 2) - 0.5) * 4.2;
      const elev = elevN.fbm((wx + warpX) * 0.09, (wy + warpY) * 0.09, 4) - Math.pow(dist / radius, 2.35) * 0.65;
      if (dist > 2 && elev < 0.41) continue;
      const temp = tempN.fbm(wx * 0.085, wy * 0.085, 3);
      const moist = moistN.fbm(wx * 0.085 + 31, wy * 0.085 - 27, 3);
      let terrain = 'grass';
      if (elev > 0.76) terrain = 'rock';
      else if (temp < 0.37) terrain = 'snow';
      else if (temp > 0.62 && moist < 0.54) terrain = 'desert';
      map.set(hexKey(q, r), { q, r, terrain, is_bridge: 0 });
    }
  }
  const visited = new Set(), comps = [];
  for (const [k, t] of map.entries()) {
    if (visited.has(k)) continue;
    const comp = [], qArr = [t]; visited.add(k);
    while (qArr.length) {
      const cur = qArr.shift(); comp.push(cur);
      for (const n of getNeighbors(cur.q, cur.r)) {
        const nk = hexKey(n.q, n.r);
        if (map.has(nk) && !visited.has(nk)) { visited.add(nk); qArr.push(map.get(nk)); }
      }
    }
    comps.push(comp);
  }
  if (comps.length > 1) {
    comps.sort((a, b) => b.length - a.length);
    const main = comps[0];
    for (let i = 1; i < comps.length; i++) {
      const isl = comps[i];
      if (isl.length < 3) { isl.forEach(t => map.delete(hexKey(t.q, t.r))); continue; }
      let bestA = null, bestB = null, minD = Infinity;
      for (const a of isl) for (const b of main) {
        const d = hexDistance(a, b);
        if (d < minD) { minD = d; bestA = a; bestB = b; }
      }
      for (const p of hexLineDraw(bestA, bestB)) {
        const pk = hexKey(p.q, p.r);
        if (!map.has(pk)) {
          const bt = { q: p.q, r: p.r, terrain: 'grass', is_bridge: 1 };
          map.set(pk, bt); main.push(bt);
        }
      }
      main.push(...isl);
    }
  }
  return Array.from(map.values());
}
