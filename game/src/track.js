// Lantern Bay Grand Prix — pure track, racer and item data.
// No DOM, no canvas: node can import this file for the autotest.
// The circuit is a closed Catmull-Rom spline through the control points
// below, sampled once into an arc-length table. Everything that needs
// "where on the lap am I" goes through pointAt / nearestS, and the
// Sandcut shortcut is a straight sandy chord whose projection maps back
// onto the same lap-progress axis, so cutting the hairpin still counts
// as honest progress (just shorter, slower, and bumpier).

export const TRACK_NAME = 'Lantern Bay Sunset Circuit';
export const LAPS = 3;
export const RACER_COUNT = 8;
export const HALF_WIDTH = 84;          // asphalt half width, world units
export const KART_RADIUS = 24;

// Control points, counter-clockwise from the start/finish straight on
// the south shore. The bay (sea) is outside, the lantern grove inside.
export const CONTROL = [
  [920, 1330], [1520, 1290], [1960, 1060], [2080, 660],
  [1780, 360], [1410, 540], [1160, 290], [790, 170],
  [440, 320], [240, 660], [390, 980], [340, 1240],
];

export const RACERS = [
  { name: 'Wren',  color: '#ffcf3f', trim: '#e4572e', skill: 1.00 },
  { name: 'Juno',  color: '#ef476f', trim: '#7b2d8b', skill: 1.02 },
  { name: 'Felix', color: '#06d6a0', trim: '#0b6e4f', skill: 0.99 },
  { name: 'Ada',   color: '#4cc9f0', trim: '#1d4e89', skill: 1.01 },
  { name: 'Bruno', color: '#f4845f', trim: '#8c3b1b', skill: 0.97 },
  { name: 'Cleo',  color: '#b388ff', trim: '#4a2c82', skill: 1.00 },
  { name: 'Otis',  color: '#8ac926', trim: '#386641', skill: 0.96 },
  { name: 'Vera',  color: '#ff8fab', trim: '#9d2c4a', skill: 1.03 },
];

// Five pick-ups. `weight` is the roulette weight for a mid-pack racer;
// rollItem bends it by position (leaders get lanterns, tail-enders get
// the magnet and the boost), the classic kart catch-up bargain.
export const ITEMS = [
  { id: 'boost',   name: 'Starfruit Boost', icon: '★', color: '#ffd23f', weight: 30 },
  { id: 'shield',  name: 'Bubble Shield',   icon: '◎', color: '#7fe7dc', weight: 24 },
  { id: 'ink',     name: 'Ink Blot',        icon: '●', color: '#3a3a6e', weight: 20 },
  { id: 'magnet',  name: 'Harbour Magnet',  icon: '∩', color: '#ef476f', weight: 14 },
  { id: 'lantern', name: 'Triple Lanterns', icon: '✦', color: '#ffb703', weight: 12 },
];
export const itemById = (id) => ITEMS.find((i) => i.id === id) || ITEMS[0];

// Deterministic RNG (mulberry32) so ?seed= races and shots repeat.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Position-aware item roll: place 1..8, rng() in [0,1). Pure + testable.
export function rollItem(place, rng) {
  const bend = {
    boost:   place <= 2 ? 0.45 : place >= 7 ? 1.5 : 1,
    shield:  place <= 2 ? 1.1 : 1,
    ink:     place === 1 ? 0.25 : 1,
    magnet:  place <= 3 ? 0.15 : place >= 6 ? 2.2 : 1,
    lantern: place <= 2 ? 1.8 : 0.8,
  };
  let total = 0;
  const weights = ITEMS.map((i) => { const w = i.weight * bend[i.id]; total += w; return w; });
  let r = rng() * total;
  for (let k = 0; k < ITEMS.length; k++) { r -= weights[k]; if (r <= 0) return ITEMS[k].id; }
  return ITEMS[ITEMS.length - 1].id;
}

// ---- spline sampling -------------------------------------------------
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t +
    (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

const SAMPLES_PER_SEG = 64;
const pts = [];        // {x, y, s} centreline samples, s = arc length
{
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEG; j++) {
      const [x, y] = catmull(p0, p1, p2, p3, j / SAMPLES_PER_SEG);
      pts.push({ x, y, s: 0 });
    }
  }
  let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    a.s = acc;
    acc += Math.hypot(b.x - a.x, b.y - a.y);
  }
  pts.total = acc;
}
export const TRACK_LENGTH = pts.total;
export const SAMPLE_COUNT = pts.length;
export const centreline = () => pts;

const wrapS = (s) => ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;

// Point + tangent + normal at arc length s (wraps). Binary search.
export function pointAt(s) {
  const w = wrapS(s);
  let lo = 0, hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].s <= w) lo = mid; else hi = mid - 1;
  }
  const a = pts[lo], b = pts[(lo + 1) % pts.length];
  const segLen = ((b.s - a.s) + TRACK_LENGTH) % TRACK_LENGTH || 1;
  const t = Math.min(1, Math.max(0, (w - a.s) / segLen));
  const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
  let tx = b.x - a.x, ty = b.y - a.y;
  const m = Math.hypot(tx, ty) || 1; tx /= m; ty /= m;
  return { x, y, tx, ty, nx: -ty, ny: tx, s: w, index: lo };
}

// Signed smallest difference a-b on the lap circle, in (-L/2, L/2].
export function lapDelta(a, b) {
  let d = wrapS(a) - wrapS(b);
  if (d > TRACK_LENGTH / 2) d -= TRACK_LENGTH;
  if (d <= -TRACK_LENGTH / 2) d += TRACK_LENGTH;
  return d;
}

// Lap (1-based, clamped) and finished flag for an unwrapped race
// distance: grid slots sit at negative distances behind the line, the
// finish is exactly LAPS full circuits from the line.
export function lapOf(raceDist) {
  if (raceDist < 0) return 1;
  return Math.min(LAPS, Math.floor(raceDist / TRACK_LENGTH) + 1);
}
export const isFinished = (raceDist) => raceDist >= LAPS * TRACK_LENGTH;
export const ordinal = (n) =>
  n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');

// ---- the Sandcut shortcut -------------------------------------------
// A sandy chord across the north-east hairpin. Its ends sit on the
// centreline; projecting a kart onto the chord maps linearly onto the
// lap-progress interval [sA, sB], so the cut is shorter in metres but
// identical in progress — you gain by distance, lose by sand drag.
export const SHORTCUT = (() => {
  const sA = TRACK_LENGTH * 0.22, sB = TRACK_LENGTH * 0.34;
  const a = pointAt(sA), b = pointAt(sB);
  return { sA, sB, ax: a.x, ay: a.y, bx: b.x, by: b.y, halfWidth: 58 };
})();

export function shortcutAt(x, y) {
  const { ax, ay, bx, by, sA, sB } = SHORTCUT;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2));
  const px = ax + dx * t, py = ay + dy * t;
  return { t, dist: Math.hypot(x - px, y - py), s: sA + (sB - sA) * t, x: px, y: py };
}

// Nearest centreline progress for a kart. Searches a window around the
// kart's last sample index (karts move continuously), widening to a
// full scan only when the window looks lost (teleport / shot setup).
// Returns {s, dist, lateral, index, onShortcut} where lateral is the
// signed offset from the centreline (positive = left of travel).
export function nearestS(x, y, hintIndex = -1) {
  const n = pts.length;
  const scan = (from, to) => {
    let best = null;
    for (let k = from; k <= to; k++) {
      const i = ((k % n) + n) % n, p = pts[i];
      const d2 = (x - p.x) ** 2 + (y - p.y) ** 2;
      if (!best || d2 < best.d2) best = { i, d2 };
    }
    return best;
  };
  let best = hintIndex >= 0 ? scan(hintIndex - 40, hintIndex + 90) : scan(0, n - 1);
  if (best.d2 > 420 * 420) best = scan(0, n - 1);
  const c = pointAt(pts[best.i].s);
  const relX = x - c.x, relY = y - c.y;
  const along = relX * c.tx + relY * c.ty;
  const lateral = relX * c.nx + relY * c.ny;
  let result = {
    s: wrapS(c.s + along), dist: Math.hypot(relX, relY),
    lateral, index: best.i, onShortcut: false, centre: c,
  };
  // The shortcut wins when the kart is clearly on the sand and the
  // chord explains its position better than the hairpin does.
  const cut = shortcutAt(x, y);
  if (cut.dist < SHORTCUT.halfWidth + 14 && cut.dist < result.dist - 6 &&
      cut.t > 0.02 && cut.t < 0.98) {
    result = { s: cut.s, dist: cut.dist, lateral: 0, index: best.i,
               onShortcut: true, centre: c };
  }
  return result;
}

// ---- track furniture (fractions of a lap) ----------------------------
// Three rows of four pick-up boxes, three boost pads, two ink slicks
// left by the harbour crew, and the grandstand on the home straight.
export const ITEM_ROWS = [0.07, 0.42, 0.72];
export const BOOST_PADS = [0.16, 0.52, 0.88];
export const INK_SLICKS = [0.27, 0.78];
export const GRANDSTAND_S = 0.985;

export function itemBoxPositions() {
  const out = [];
  for (const f of ITEM_ROWS) {
    const c = pointAt(TRACK_LENGTH * f);
    for (const lat of [-52, -18, 18, 52]) {
      out.push({ x: c.x + c.nx * lat, y: c.y + c.ny * lat, s: c.s, lat });
    }
  }
  return out;
}
export function boostPadPositions() {
  return BOOST_PADS.map((f) => {
    const c = pointAt(TRACK_LENGTH * f);
    return { x: c.x, y: c.y, tx: c.tx, ty: c.ty, nx: c.nx, ny: c.ny, s: c.s };
  });
}
export function inkSlickPositions() {
  return INK_SLICKS.map((f, i) => {
    const c = pointAt(TRACK_LENGTH * f);
    const lat = i === 0 ? 30 : -34;
    return { x: c.x + c.nx * lat, y: c.y + c.ny * lat, r: 30 };
  });
}
