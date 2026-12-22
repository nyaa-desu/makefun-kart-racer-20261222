// Canvas 2D renderer: one warm-dusk art direction everywhere — teal
// sea, coral kerbs, cream lanterns, sunset sky glow. Draws the world
// (island, spline ribbon track, Sandcut, furniture, karts) under a
// follow camera, then the HUD / title / results in screen space.
import {
  centreline, pointAt, TRACK_LENGTH, HALF_WIDTH, SHORTCUT, GRANDSTAND_S,
  itemById, ordinal, makeRng, RACERS, LAPS,
} from './track.js';

export const VIEW_W = 1280, VIEW_H = 720;
// Click targets shared with main.js input handling (screen space).
export const START_BUTTON = { x: 470, y: 588, w: 340, h: 64 };
export const SWATCH_Y = 508;

const INK = '#17323b', CREAM = '#fff6e3', CORAL = '#ff6b4a', GOLD = '#ffd23f';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(ctx, x, y, w, h, alpha = 0.82) {
  ctx.fillStyle = `rgba(16,44,54,${alpha})`;
  rr(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,246,227,0.35)'; ctx.lineWidth = 2; ctx.stroke();
}
function text(ctx, str, x, y, size, color = CREAM, align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px "Trebuchet MS","Segoe UI",Verdana,sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 7); ctx.strokeStyle = 'rgba(10,32,40,0.75)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
const fmtTime = (t) => {
  if (!isFinite(t)) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
};
export { fmtTime };

// Deterministic decoration, seeded once: lanterns alternate along both
// verges, palms and rocks scatter off-track, boats ride the bay.
const DECO = (() => {
  const rng = makeRng(20261222);
  const lanterns = [], palms = [], rocks = [];
  for (let s = 120; s < TRACK_LENGTH; s += 235) {
    const c = pointAt(s), side = (Math.floor(s / 235) % 2) ? 1 : -1;
    lanterns.push({ x: c.x + c.nx * 122 * side, y: c.y + c.ny * 122 * side, phase: rng() * 6.28 });
  }
  for (let s = 60; s < TRACK_LENGTH; s += 150) {
    const c = pointAt(s + rng() * 90);
    const side = rng() < 0.5 ? -1 : 1, lat = 165 + rng() * 130;
    const p = { x: c.x + c.nx * lat * side, y: c.y + c.ny * lat * side, r: 0.8 + rng() * 0.7, lean: rng() * 6.28 };
    (rng() < 0.72 ? palms : rocks).push(p);
  }
  const boats = [
    { x: 210, y: 1490, a: 0.4, c: '#ef476f' }, { x: 2260, y: 1180, a: -0.7, c: '#ffd23f' },
    { x: 1240, y: 1560, a: 0.1, c: '#4cc9f0' }, { x: 2280, y: 240, a: 2.4, c: '#06d6a0' },
    { x: 120, y: 180, a: 1.1, c: '#ff8fab' },
  ];
  return { lanterns, palms, rocks, boats };
})();

// ---- world -----------------------------------------------------------
function ribbonPath(ctx, lat = 0, step = 3) {
  const pts = centreline();
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += step) {
    const p = pts[i], q = pts[(i + step) % pts.length];
    let tx = q.x - p.x, ty = q.y - p.y;
    const m = Math.hypot(tx, ty) || 1; tx /= m; ty /= m;
    const x = p.x - ty * lat, y = p.y + tx * lat;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}
function strokeRibbon(ctx, lat, width, style, dash = null) {
  ribbonPath(ctx, lat);
  ctx.strokeStyle = style; ctx.lineWidth = width;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.setLineDash(dash || []);
  ctx.stroke(); ctx.setLineDash([]);
}

function drawSeaAndIsland(ctx, state, cam) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#2e7f8c'); g.addColorStop(0.55, '#1d6472'); g.addColorStop(1, '#144a5c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Sunset glow + sun disc, fixed in screen space (the bay at dusk).
  const sun = ctx.createRadialGradient(1080, 96, 10, 1080, 96, 430);
  sun.addColorStop(0, 'rgba(255,190,90,0.85)'); sun.addColorStop(0.25, 'rgba(255,140,80,0.35)');
  sun.addColorStop(1, 'rgba(255,140,80,0)');
  ctx.fillStyle = sun; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(1080, 96, 42, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,246,227,0.9)';
  ctx.beginPath(); ctx.arc(1080, 96, 34, 0, 6.29); ctx.fill();

  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2); ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  // Wave flecks on a world grid, twinkling with time.
  ctx.strokeStyle = 'rgba(255,246,227,0.20)'; ctx.lineWidth = 3 / cam.scale;
  const x0 = cam.x - VIEW_W / cam.scale / 2 - 80, x1 = cam.x + VIEW_W / cam.scale / 2 + 80;
  const y0 = cam.y - VIEW_H / cam.scale / 2 - 80, y1 = cam.y + VIEW_H / cam.scale / 2 + 80;
  ctx.beginPath();
  for (let gx = Math.floor(x0 / 150) * 150; gx < x1; gx += 150) {
    for (let gy = Math.floor(y0 / 110) * 110; gy < y1; gy += 110) {
      const h = Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453;
      const ox = (h - Math.floor(h)) * 90, oy = ((h * 7) % 1) * 50;
      const wob = Math.sin(state.time * 1.6 + gx * 0.01 + gy * 0.013) * 5;
      ctx.moveTo(gx + ox + wob, gy + oy);
      ctx.quadraticCurveTo(gx + ox + 16 + wob, gy + oy - 6, gx + ox + 34 + wob, gy + oy);
    }
  }
  ctx.stroke();
  // Island: sand rim, then lantern-grove grass.
  ctx.fillStyle = '#eec98a';
  ctx.beginPath(); ctx.ellipse(1160, 760, 1190, 745, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#f4d79b';
  ctx.beginPath(); ctx.ellipse(1160, 760, 1120, 688, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#5da864';
  ctx.beginPath(); ctx.ellipse(1160, 760, 1040, 612, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#67b56e';
  ctx.beginPath(); ctx.ellipse(1080, 720, 860, 480, 0.12, 0, 6.29); ctx.fill();
  for (const b of DECO.boats) drawBoat(ctx, b, state.time);
  ctx.restore();
}

function drawBoat(ctx, b, time) {
  ctx.save(); ctx.translate(b.x, b.y + Math.sin(time * 1.3 + b.x) * 4); ctx.rotate(b.a);
  ctx.fillStyle = 'rgba(10,40,50,0.25)';
  ctx.beginPath(); ctx.ellipse(4, 10, 58, 17, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = b.c;
  ctx.beginPath(); ctx.moveTo(-58, 0); ctx.lineTo(58, 0); ctx.lineTo(38, 20); ctx.lineTo(-38, 20);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#7a4a21'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -64); ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.beginPath(); ctx.moveTo(4, -62); ctx.lineTo(4, -6); ctx.lineTo(42, -6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,107,74,0.9)';
  ctx.beginPath(); ctx.moveTo(-4, -56); ctx.lineTo(-4, -6); ctx.lineTo(-30, -6); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawTrack(ctx, state) {
  // Sandcut first (under the asphalt joins): a pale sandy chord with
  // tyre ruts and a warning sign, cutting the north-east hairpin.
  const { ax, ay, bx, by } = SHORTCUT;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#e8c37c'; ctx.lineWidth = SHORTCUT.halfWidth * 2 + 26;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  ctx.strokeStyle = '#f0d093'; ctx.lineWidth = SHORTCUT.halfWidth * 2;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  const dx = bx - ax, dy = by - ay, m = Math.hypot(dx, dy);
  const nx = -dy / m, ny = dx / m;
  ctx.strokeStyle = 'rgba(150,105,55,0.45)'; ctx.lineWidth = 9; ctx.setLineDash([26, 30]);
  for (const lat of [-26, 26]) {
    ctx.beginPath();
    ctx.moveTo(ax + nx * lat, ay + ny * lat); ctx.lineTo(bx + nx * lat, by + ny * lat);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // Sand shoulder, coral/white kerbs, asphalt, edge lines, centre dashes.
  strokeRibbon(ctx, 0, HALF_WIDTH * 2 + 56, '#eec98a');
  strokeRibbon(ctx, 0, HALF_WIDTH * 2 + 20, '#d9a05b');
  strokeRibbon(ctx, 0, HALF_WIDTH * 2, '#4a4e5a');
  strokeRibbon(ctx, 0, HALF_WIDTH * 2 - 14, '#565b68');
  for (const lat of [HALF_WIDTH + 5, -HALF_WIDTH - 5]) {
    strokeRibbon(ctx, lat, 13, CORAL);
    strokeRibbon(ctx, lat, 13, CREAM, [44, 44]);
  }
  for (const lat of [HALF_WIDTH - 7, -HALF_WIDTH + 7]) strokeRibbon(ctx, lat, 4, 'rgba(255,246,227,0.85)');
  strokeRibbon(ctx, 0, 5, 'rgba(255,246,227,0.5)', [34, 40]);
  drawStartLine(ctx);
  drawGrandstand(ctx, state.time);
  drawSandcutSign(ctx);
}

function drawStartLine(ctx) {
  const c = pointAt(0);
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(Math.atan2(c.ty, c.tx));
  const rows = 4, cols = 10, cw = 20, ch = (HALF_WIDTH * 2) / cols;
  for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
    ctx.fillStyle = (r + i) % 2 ? '#20242e' : CREAM;
    ctx.fillRect(-rows * cw / 2 + r * cw, -HALF_WIDTH + i * ch, cw, ch);
  }
  // Start gantry just past the line, so the checkers stay visible.
  ctx.fillStyle = '#7a4a21';
  ctx.fillRect(40, -HALF_WIDTH - 34, 14, 34); ctx.fillRect(40, HALF_WIDTH, 14, 34);
  ctx.fillStyle = CORAL; rr(ctx, 28, -HALF_WIDTH - 62, 38, HALF_WIDTH * 2 + 124, 12); ctx.fill();
  ctx.save(); ctx.translate(47, 0); ctx.rotate(Math.PI / 2);
  text(ctx, 'LANTERN BAY GP', 0, 0, 34, CREAM, 'center');
  ctx.restore(); ctx.restore();
}

function drawGrandstand(ctx, time) {
  const c = pointAt(TRACK_LENGTH * GRANDSTAND_S);
  const gx = c.x - c.nx * 205, gy = c.y - c.ny * 205; // inside (north) of home straight
  ctx.save(); ctx.translate(gx, gy); ctx.rotate(Math.atan2(c.ty, c.tx));
  ctx.fillStyle = 'rgba(10,40,50,0.25)'; rr(ctx, -188, -58, 396, 128, 16); ctx.fill();
  ctx.fillStyle = '#8c5a2b'; rr(ctx, -196, -72, 392, 128, 14); ctx.fill();
  const rng = makeRng(777);
  const crowd = ['#ef476f', '#ffd23f', '#4cc9f0', '#06d6a0', '#ff8fab', '#fff6e3', '#b388ff'];
  for (let row = 0; row < 4; row++) {
    ctx.fillStyle = row % 2 ? '#a06a33' : '#96622e';
    ctx.fillRect(-188, -64 + row * 30, 376, 28);
    for (let i = 0; i < 30; i++) {
      const bob = Math.sin(time * 5 + i * 1.7 + row) * 2.2;
      ctx.fillStyle = crowd[Math.floor(rng() * crowd.length)];
      ctx.beginPath(); ctx.arc(-178 + i * 12.2 + rng() * 4, -50 + row * 30 + bob, 5.2, 0, 6.29); ctx.fill();
    }
  }
  ctx.fillStyle = CORAL; rr(ctx, -196, -104, 392, 36, 10); ctx.fill();
  text(ctx, '★ LANTERN BAY GRAND PRIX ★', 0, -86, 25, CREAM, 'center');
  ctx.restore();
}

function drawSandcutSign(ctx) {
  const { ax, ay, bx, by } = SHORTCUT;
  const mx = ax + (bx - ax) * 0.16, my = ay + (by - ay) * 0.16;
  ctx.save(); ctx.translate(mx + 92, my + 30); ctx.rotate(-0.12);
  ctx.fillStyle = '#7a4a21'; ctx.fillRect(-4, 0, 8, 44);
  ctx.fillStyle = GOLD; rr(ctx, -86, -46, 172, 50, 9); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 3; rr(ctx, -86, -46, 172, 50, 9); ctx.stroke();
  text(ctx, 'SANDCUT →', 0, -21, 27, INK, 'center');
  ctx.restore();
}

function drawFurniture(ctx, state) {
  // Boost pads: coral chevrons that pulse toward travel.
  for (const pad of state.pads) {
    ctx.save(); ctx.translate(pad.x, pad.y); ctx.rotate(Math.atan2(pad.ty, pad.tx));
    ctx.fillStyle = 'rgba(255,107,74,0.62)'; rr(ctx, -46, -62, 92, 124, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,227,0.85)'; ctx.lineWidth = 3;
    rr(ctx, -46, -62, 92, 124, 12); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const pulse = 0.7 + 0.3 * Math.sin(state.time * 6 - i * 1.1);
      ctx.fillStyle = `rgba(255,224,102,${pulse})`;
      ctx.beginPath();
      ctx.moveTo(-34 + i * 30, -46); ctx.lineTo(-6 + i * 30, 0); ctx.lineTo(-34 + i * 30, 46);
      ctx.lineTo(-20 + i * 30, 46); ctx.lineTo(8 + i * 30, 0); ctx.lineTo(-20 + i * 30, -46);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  // Ink hazards (dropped blots + the two harbour slicks).
  for (const hz of state.hazards) {
    ctx.save(); ctx.translate(hz.x, hz.y);
    ctx.fillStyle = 'rgba(24,24,58,0.88)';
    ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * 6.283, r = hz.r * (0.78 + 0.3 * Math.sin(i * 2.7 + hz.seed));
      const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.8;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(150,160,255,0.5)';
    ctx.beginPath(); ctx.ellipse(-hz.r * 0.3, -hz.r * 0.25, hz.r * 0.32, hz.r * 0.14, -0.5, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  // Pick-up boxes: glowing floating cubes with a star, bobbing + spinning.
  for (const box of state.boxes) {
    if (!box.active) continue;
    const bob = Math.sin(state.time * 3.2 + box.x * 0.02) * 5;
    ctx.save(); ctx.translate(box.x, box.y + bob);
    ctx.fillStyle = 'rgba(10,40,50,0.30)';
    ctx.beginPath(); ctx.ellipse(0, 26 - bob, 24, 8, 0, 0, 6.29); ctx.fill();
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 52);
    glow.addColorStop(0, 'rgba(255,210,63,0.55)'); glow.addColorStop(1, 'rgba(255,210,63,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 52, 0, 6.29); ctx.fill();
    ctx.rotate(Math.sin(state.time * 2.4 + box.y * 0.01) * 0.28);
    ctx.fillStyle = '#ff9f1c'; rr(ctx, -23, -23, 46, 46, 9); ctx.fill();
    ctx.fillStyle = GOLD; rr(ctx, -23, -23, 46, 20, 9); ctx.fill();
    ctx.strokeStyle = CREAM; ctx.lineWidth = 3.5; rr(ctx, -23, -23, 46, 46, 9); ctx.stroke();
    text(ctx, '?', 0, 2, 34, '#7a3b00', 'center');
    ctx.restore();
  }
}

function drawDeco(ctx, state, cam) {
  const viewR = VIEW_W / cam.scale * 0.75;
  for (const r of DECO.rocks) {
    if (Math.hypot(r.x - cam.x, r.y - cam.y) > viewR) continue;
    ctx.fillStyle = '#8d99a6';
    ctx.beginPath(); ctx.ellipse(r.x, r.y, 26 * r.r, 18 * r.r, r.lean, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#a7b4c0';
    ctx.beginPath(); ctx.ellipse(r.x - 6, r.y - 6, 16 * r.r, 10 * r.r, r.lean, 0, 6.29); ctx.fill();
  }
  for (const p of DECO.palms) {
    if (Math.hypot(p.x - cam.x, p.y - cam.y) > viewR) continue;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.r, p.r);
    ctx.fillStyle = 'rgba(10,40,50,0.22)';
    ctx.beginPath(); ctx.ellipse(16, 12, 34, 12, 0.5, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#7a4a21'; ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(8, -26, 20, -44); ctx.stroke();
    ctx.strokeStyle = '#2e8b57'; ctx.lineWidth = 7;
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * 6.283 + p.lean + Math.sin(state.time * 1.4 + p.x) * 0.05;
      ctx.beginPath(); ctx.moveTo(20, -44);
      ctx.quadraticCurveTo(20 + Math.cos(a) * 30, -44 + Math.sin(a) * 22 - 12,
                           20 + Math.cos(a) * 52, -44 + Math.sin(a) * 34 + 8);
      ctx.stroke();
    }
    ctx.fillStyle = '#8c5a2b';
    ctx.beginPath(); ctx.arc(16, -40, 6, 0, 6.29); ctx.arc(26, -38, 6, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  // Lanterns on posts: the bay's namesake, glowing against the dusk.
  for (const l of DECO.lanterns) {
    if (Math.hypot(l.x - cam.x, l.y - cam.y) > viewR) continue;
    const flicker = 0.85 + 0.15 * Math.sin(state.time * 7 + l.phase);
    ctx.save(); ctx.translate(l.x, l.y);
    const glow = ctx.createRadialGradient(0, -34, 2, 0, -34, 58 * flicker);
    glow.addColorStop(0, 'rgba(255,190,90,0.65)'); glow.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -34, 58 * flicker, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#5d3a17'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(0, -46); ctx.stroke();
    ctx.fillStyle = '#ffdf9e';
    ctx.beginPath(); ctx.ellipse(0, -34, 13, 16, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = CORAL; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, -34, 13, 16, 0, 0, 6.29); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-13, -34); ctx.lineTo(13, -34); ctx.stroke();
    ctx.fillStyle = CORAL; ctx.fillRect(-7, -54, 14, 6); ctx.fillRect(-7, -20, 14, 6);
    ctx.restore();
  }
}

function drawKart(ctx, k, state) {
  ctx.save(); ctx.translate(k.x, k.y);
  // Shadow + boost flames + drift sparks under the body.
  ctx.fillStyle = 'rgba(10,40,50,0.32)';
  ctx.beginPath(); ctx.ellipse(4, 10, 34, 20, k.angle, 0, 6.29); ctx.fill();
  ctx.rotate(k.angle + (k.driftVis || 0) + (k.spinVis || 0));
  if (k.boostT > 0) {
    for (const side of [-11, 11]) {
      const len = 62 + Math.sin(state.time * 40 + side) * 16;
      const g = ctx.createLinearGradient(-30, side, -30 - len, side);
      g.addColorStop(0, '#fff3b0'); g.addColorStop(0.35, '#ffb703'); g.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-28, side - 10); ctx.lineTo(-30 - len, side); ctx.lineTo(-28, side + 10);
      ctx.closePath(); ctx.fill();
    }
  }
  if (k.drifting) {
    const sparkColors = k.driftCharge > 0.75 ? ['#4cc9f0', '#b388ff', '#fff'] : ['#ffd23f', '#ff9f1c', '#fff'];
    for (let i = 0; i < 14; i++) {
      const a = Math.PI + (Math.sin(i * 37.7 + state.time * 31) * 0.7);
      const d = 26 + ((i * 53 + Math.floor(state.time * 60) * 17) % 30);
      ctx.fillStyle = sparkColors[i % 3];
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d, Math.sin(a) * d * 0.7 + (i % 2 ? 14 : -14), 3.4, 0, 6.29);
      ctx.fill();
    }
  }
  // Wheels.
  ctx.fillStyle = '#20242e';
  for (const [wx, wy] of [[16, -19], [16, 19], [-17, -20], [-17, 20]]) {
    rr(ctx, wx - 9, wy - 6, 18, 12, 5); ctx.fill();
  }
  ctx.fillStyle = '#454b58';
  for (const [wx, wy] of [[16, -19], [16, 19], [-17, -20], [-17, 20]]) {
    ctx.beginPath(); ctx.arc(wx, wy, 4, 0, 6.29); ctx.fill();
  }
  // Body: long nose cone, tub, side pods, rear wing, racing stripe.
  ctx.fillStyle = k.trim; rr(ctx, -34, -27, 13, 54, 6); ctx.fill();       // rear wing
  ctx.fillStyle = 'rgba(10,32,40,0.55)'; rr(ctx, -34, -27, 13, 8, 4); ctx.fill();
  rr(ctx, -34, 19, 13, 8, 4); ctx.fill();
  ctx.fillStyle = k.color;
  ctx.beginPath();
  ctx.moveTo(42, 0); ctx.quadraticCurveTo(38, -10, 22, -14);
  ctx.lineTo(-14, -19); ctx.quadraticCurveTo(-29, -19, -29, 0);
  ctx.quadraticCurveTo(-29, 19, -14, 19); ctx.lineTo(22, 14);
  ctx.quadraticCurveTo(38, 10, 42, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(10,32,40,0.5)'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = k.trim;
  rr(ctx, -8, -22, 26, 10, 5); ctx.fill(); rr(ctx, -8, 12, 26, 10, 5); ctx.fill();
  ctx.fillStyle = CREAM; rr(ctx, 14, -4, 26, 8, 4); ctx.fill();           // nose stripe
  ctx.fillStyle = k.trim; ctx.beginPath(); ctx.arc(30, 0, 5, 0, 6.29); ctx.fill();
  // Cockpit + driver: dark tub, suit shoulders, small helmet set back
  // with a single visor band facing travel (no face, just a racer).
  ctx.fillStyle = '#2b2f3a'; rr(ctx, -22, -13, 30, 26, 9); ctx.fill();
  ctx.fillStyle = k.trim;
  ctx.beginPath(); ctx.ellipse(-8, 0, 12, 11, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = k.trim; ctx.lineWidth = 6.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-2, -8); ctx.lineTo(9, -5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-2, 8); ctx.lineTo(9, 5); ctx.stroke();
  ctx.strokeStyle = '#14181f'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(11, 0, 4.5, 8.5, 0, 0, 6.29); ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.beginPath(); ctx.arc(-11, 0, 10, 0, 6.29); ctx.fill();
  ctx.strokeStyle = k.trim; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.arc(-11, 0, 10, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = '#17323b'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(-11, 0, 7.5, -0.85, 0.85); ctx.stroke();      // visor band
  ctx.fillStyle = k.color; rr(ctx, -20, -3.5, 6, 7, 2); ctx.fill();       // helmet stripe
  ctx.restore();

  // Orbiting lantern blockers + bubble shield, in world space.
  if (k.lanterns > 0) {
    for (let i = 0; i < k.lanterns; i++) {
      const a = state.time * 3.4 + i * (6.283 / 3) + k.x * 0.001;
      const lx = k.x + Math.cos(a) * 52, ly = k.y + Math.sin(a) * 40;
      const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 34);
      glow.addColorStop(0, 'rgba(255,200,90,0.8)'); glow.addColorStop(1, 'rgba(255,200,90,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(lx, ly, 34, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#ffdf9e';
      ctx.beginPath(); ctx.ellipse(lx, ly, 12, 15, 0, 0, 6.29); ctx.fill();
      ctx.strokeStyle = CORAL; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(lx, ly, 12, 15, 0, 0, 6.29); ctx.stroke();
    }
  }
  if (k.shieldT > 0) {
    const pulse = 1 + Math.sin(state.time * 5 + k.y * 0.01) * 0.04;
    ctx.save(); ctx.translate(k.x, k.y); ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(127,231,220,0.20)';
    ctx.beginPath(); ctx.arc(0, 0, 50, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(190,255,248,0.9)'; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, 40, -2.4, -1.5); ctx.stroke();
    ctx.restore();
  }
  if (k.magnetT > 0) {
    ctx.strokeStyle = 'rgba(239,71,111,0.65)'; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(k.x, k.y, 40 + i * 14 + Math.sin(state.time * 8) * 4, k.angle - 0.8, k.angle + 0.8);
      ctx.stroke();
    }
  }
  // Name tag (player gets a bouncing arrow instead of just a name).
  if (k.isPlayer) {
    const bob = Math.sin(state.time * 5) * 4;
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(k.x - 13, k.y - 56 + bob); ctx.lineTo(k.x + 13, k.y - 56 + bob);
    ctx.lineTo(k.x, k.y - 40 + bob); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
  }
  const labelY = k.y - (k.isPlayer ? 74 : 48);
  const labelW = k.name.length * (k.isPlayer ? 15 : 12.5) + 18;
  ctx.fillStyle = 'rgba(16,44,54,0.62)';
  rr(ctx, k.x - labelW / 2, labelY - 15, labelW, 30, 15); ctx.fill();
  text(ctx, k.name, k.x, labelY + 1, k.isPlayer ? 25 : 21,
       k.isPlayer ? GOLD : CREAM, 'center');
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.fillStyle = p.color;
    if (p.rect) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    } else {
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.29); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// ---- HUD -------------------------------------------------------------
function drawMinimap(ctx, state) {
  const x = VIEW_W - 272, y = 16, w = 256, h = 178;
  panel(ctx, x, y, w, h, 0.78);
  text(ctx, 'LANTERN BAY', x + w / 2, y + 20, 17, GOLD, 'center');
  const sx = (wx) => x + 14 + (wx / 2360) * (w - 28);
  const sy = (wy) => y + 36 + (wy / 1560) * (h - 48);
  const pts = centreline();
  ctx.strokeStyle = 'rgba(255,246,227,0.9)'; ctx.lineWidth = 7; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 6) {
    const px = sx(pts[i].x), py = sy(pts[i].y);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(sx(SHORTCUT.ax), sy(SHORTCUT.ay));
  ctx.lineTo(sx(SHORTCUT.bx), sy(SHORTCUT.by)); ctx.stroke(); ctx.setLineDash([]);
  for (const k of state.karts) {
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(sx(k.x), sy(k.y), k.isPlayer ? 7 : 5, 0, 6.29); ctx.fill();
    ctx.strokeStyle = k.isPlayer ? GOLD : INK; ctx.lineWidth = k.isPlayer ? 3 : 1.6; ctx.stroke();
  }
}

function drawItemSlot(ctx, state) {
  const p = state.player;
  const x = 22, y = VIEW_H - 148, s = 126;
  panel(ctx, x, y, s, s, 0.85);
  text(ctx, 'ITEM [E]', x + 10, y + 19, 16, GOLD, 'left');
  const badges = `${p.shieldT > 0 ? '◎ ' : ''}${p.lanterns > 0 ? `✦×${p.lanterns}` : ''}`;
  if (badges) text(ctx, badges, x + s - 8, y + 19, 17, '#7fe7dc', 'right');
  const shown = p.rouletteT > 0 ? p.rouletteItem : p.item;
  if (shown) {
    const item = itemById(shown);
    const wob = p.rouletteT > 0 ? Math.sin(state.time * 30) * 4 : 0;
    ctx.fillStyle = item.color;
    ctx.beginPath(); ctx.arc(x + s / 2 + wob, y + 66, 33, 0, 6.29); ctx.fill();
    ctx.strokeStyle = CREAM; ctx.lineWidth = 3.5; ctx.stroke();
    text(ctx, item.icon, x + s / 2 + wob, y + 68, 42, shown === 'ink' ? CREAM : INK, 'center');
    text(ctx, p.rouletteT > 0 ? 'ROLLING…' : item.name, x + s / 2, y + 112, 15.5, CREAM, 'center');
  } else {
    text(ctx, '?', x + s / 2, y + 66, 52, 'rgba(255,246,227,0.4)', 'center');
    text(ctx, 'hit a ? box', x + s / 2, y + 112, 15.5, 'rgba(255,246,227,0.65)', 'center');
  }
}

function drawHud(ctx, state) {
  const p = state.player;
  // Lap + race clock, top-left, big enough to read at thumbnail size.
  panel(ctx, 16, 16, 252, 104, 0.82);
  text(ctx, `LAP ${p.lap}/${LAPS}`, 34, 50, 46, p.lap === LAPS ? GOLD : CREAM, 'left');
  text(ctx, `⏱ ${fmtTime(state.raceTime)}`, 34, 94, 27, '#bfe8e2', 'left');
  if (p.bestLap) text(ctx, `best ${fmtTime(p.bestLap)}`, 252, 94, 19, 'rgba(255,246,227,0.75)', 'right');
  // Running order strip under the lap panel.
  panel(ctx, 16, 132, 176, 8 * 27 + 14, 0.72);
  state.order.forEach((k, i) => {
    const y = 132 + 22 + i * 27;
    ctx.fillStyle = k.color; rr(ctx, 28, y - 9, 18, 18, 5); ctx.fill();
    text(ctx, `${i + 1} ${k.name}`, 54, y + 1, 19, k.isPlayer ? GOLD : CREAM, 'left');
    if (k.finished) text(ctx, '🏁', 182, y + 1, 16, CREAM, 'right');
  });
  drawMinimap(ctx, state);
  drawItemSlot(ctx, state);
  // Position badge, bottom-centre.
  const bw = 230, bx = VIEW_W / 2 - bw / 2, by = VIEW_H - 104;
  panel(ctx, bx, by, bw, 88, 0.85);
  text(ctx, ordinal(p.place), VIEW_W / 2 - 34, by + 46, 58, GOLD, 'center');
  text(ctx, '/ 8', VIEW_W / 2 + 62, by + 52, 34, CREAM, 'center');
  // Speedometer, bottom-right: arc + number (hidden under results).
  if (state.shot === 'finish' || state.mode === 'results') return;
  const cx = VIEW_W - 118, cy = VIEW_H - 96;
  panel(ctx, cx - 96, cy - 78, 192, 156, 0.82);
  const ratio = Math.min(1, Math.abs(p.speed) / 560);
  ctx.strokeStyle = 'rgba(255,246,227,0.25)'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy + 16, 62, Math.PI * 0.85, Math.PI * 2.15); ctx.stroke();
  ctx.strokeStyle = p.boostT > 0 ? GOLD : CORAL;
  ctx.beginPath(); ctx.arc(cx, cy + 16, 62, Math.PI * 0.85, Math.PI * (0.85 + 1.3 * ratio)); ctx.stroke();
  text(ctx, String(Math.round(Math.abs(p.speed) * 0.32)), cx, cy + 8, 46, CREAM, 'center');
  text(ctx, 'km/h', cx, cy + 44, 18, '#bfe8e2', 'center');
  if (p.drifting || p.driftCharge > 0.05) {
    ctx.fillStyle = 'rgba(255,246,227,0.25)'; rr(ctx, cx - 70, cy + 58, 140, 12, 6); ctx.fill();
    ctx.fillStyle = p.driftCharge > 0.75 ? '#4cc9f0' : GOLD;
    rr(ctx, cx - 70, cy + 58, 140 * Math.min(1, p.driftCharge), 12, 6); ctx.fill();
    text(ctx, 'DRIFT', cx, cy + 64, 12, INK, 'center');
  }
  if (state.muted) text(ctx, '🔇 M', VIEW_W - 24, VIEW_H - 196, 20, CREAM, 'right');
  if (state.paused) {
    ctx.fillStyle = 'rgba(8,28,36,0.55)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 24, 72, CREAM, 'center');
    text(ctx, 'P resume · R restart · M mute', VIEW_W / 2, VIEW_H / 2 + 34, 26, GOLD, 'center');
  }
}

function drawBanner(ctx, state) {
  if (!state.banner) return;
  const scale = state.bannerScale || 1;
  ctx.save(); ctx.translate(VIEW_W / 2 + (state.bannerX || 0), 218); ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(255,107,74,0.92)';
  rr(ctx, -330, -58, 660, 116, 22); ctx.fill();
  ctx.strokeStyle = CREAM; ctx.lineWidth = 4; rr(ctx, -330, -58, 660, 116, 22); ctx.stroke();
  text(ctx, state.banner, 0, state.bannerSub ? -18 : 2, 64, CREAM, 'center');
  if (state.bannerSub) text(ctx, state.bannerSub, 0, 34, 27, '#ffe9b8', 'center');
  ctx.restore();
}

// ---- title & results -------------------------------------------------
function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(8,28,36,0.42)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 190, 44, 900, 632, 0.88);
  text(ctx, '🏮 LANTERN BAY 🏮', VIEW_W / 2, 104, 66, GOLD, 'center');
  text(ctx, 'GRAND PRIX', VIEW_W / 2, 164, 66, CREAM, 'center');
  text(ctx, '8 karts · 3 laps · 5 pick-ups · 1 sandcut shortcut · sunset over the bay',
       VIEW_W / 2, 212, 24, '#bfe8e2', 'center');
  const counts = [
    ['8', 'named racers'], ['3', 'laps'], ['5', 'items'], ['1', 'shortcut'],
  ];
  counts.forEach(([n, label], i) => {
    const x = 330 + i * 210;
    ctx.fillStyle = 'rgba(255,107,74,0.9)';
    ctx.beginPath(); ctx.arc(x, 276, 40, 0, 6.29); ctx.fill();
    ctx.strokeStyle = CREAM; ctx.lineWidth = 3; ctx.stroke();
    text(ctx, n, x, 278, 42, CREAM, 'center');
    text(ctx, label, x, 336, 21, CREAM, 'center');
  });
  text(ctx, 'WASD / arrows drive · SHIFT or SPACE drift (charge → mini-boost) · E use item',
       VIEW_W / 2, 388, 23, CREAM, 'center');
  text(ctx, 'hold mouse to steer toward the pointer · P pause · R restart · M mute',
       VIEW_W / 2, 422, 21, 'rgba(255,246,227,0.8)', 'center');
  text(ctx, '★ Starfruit Boost   ◎ Bubble Shield   ● Ink Blot   ∩ Harbour Magnet   ✦ Triple Lanterns',
       VIEW_W / 2, 450, 21, GOLD, 'center');
  text(ctx, 'Pick your kart colour:', VIEW_W / 2, SWATCH_Y - 27, 20, CREAM, 'center');
  RACERS.forEach((r, i) => {
    const x = VIEW_W / 2 + (i - 3.5) * 74;
    ctx.fillStyle = r.color; rr(ctx, x - 27, SWATCH_Y - 24, 54, 48, 12); ctx.fill();
    ctx.strokeStyle = i === state.selected ? GOLD : 'rgba(255,246,227,0.5)';
    ctx.lineWidth = i === state.selected ? 6 : 2.5;
    rr(ctx, x - 27, SWATCH_Y - 24, 54, 48, 12); ctx.stroke();
    if (i === state.selected) text(ctx, 'Wren', x, SWATCH_Y + 44, 19, GOLD, 'center');
  });
  const b = START_BUTTON;
  ctx.fillStyle = CORAL; rr(ctx, b.x, b.y, b.w, b.h, 18); ctx.fill();
  ctx.strokeStyle = CREAM; ctx.lineWidth = 4; rr(ctx, b.x, b.y, b.w, b.h, 18); ctx.stroke();
  text(ctx, '🏁 START RACE', VIEW_W / 2, b.y + b.h / 2 + 2, 36, CREAM, 'center');
}

function drawResults(ctx, state, sidePanel = false) {
  const w = sidePanel ? 430 : 620, h = sidePanel ? 8 * 42 + 118 : 8 * 44 + 150;
  const x = sidePanel ? VIEW_W - w - 26 : VIEW_W / 2 - w / 2;
  const y = sidePanel ? 204 : 96;
  panel(ctx, x, y, w, h, 0.94);
  text(ctx, '🏆 RESULTS', x + w / 2, y + 40, 40, GOLD, 'center');
  state.order.forEach((k, i) => {
    const ry = y + (sidePanel ? 88 : 96) + i * (sidePanel ? 42 : 44);
    if (k.isPlayer) { ctx.fillStyle = 'rgba(255,210,63,0.22)'; rr(ctx, x + 14, ry - 19, w - 28, 38, 10); ctx.fill(); }
    text(ctx, ordinal(i + 1), x + 62, ry, 27, i === 0 ? GOLD : CREAM, 'center');
    ctx.fillStyle = k.color; rr(ctx, x + 104, ry - 13, 34, 26, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(10,32,40,0.5)'; ctx.lineWidth = 2; rr(ctx, x + 104, ry - 13, 34, 26, 7); ctx.stroke();
    text(ctx, k.name + (k.isPlayer ? ' (you)' : ''), x + 154, ry, 27, k.isPlayer ? GOLD : CREAM, 'left');
    text(ctx, k.finished ? fmtTime(k.finishTime) : 'racing…', x + w - 26, ry, 24, '#bfe8e2', 'right');
  });
  if (!sidePanel) {
    text(ctx, 'ENTER / click — race again', x + w / 2, y + h - 30, 23, GOLD, 'center');
  }
}

// ---- frame -----------------------------------------------------------
export function render(ctx, state) {
  const cam = state.camera;
  drawSeaAndIsland(ctx, state, cam);
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2); ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  drawTrack(ctx, state);
  drawFurniture(ctx, state);
  drawDeco(ctx, state, cam);
  const sorted = [...state.karts].sort((a, b) => a.y - b.y);
  for (const k of sorted) drawKart(ctx, k, state);
  drawParticles(ctx, state);
  ctx.restore();

  if (state.mode === 'title') { drawTitle(ctx, state); return; }
  drawHud(ctx, state);
  drawBanner(ctx, state);
  if (state.mode === 'results') drawResults(ctx, state, false);
  if (state.shot === 'finish') drawResults(ctx, state, true);
  if (state.shot === 'cover') {
    ctx.save(); ctx.translate(VIEW_W / 2, 52);
    ctx.fillStyle = 'rgba(16,44,54,0.82)'; rr(ctx, -392, -34, 784, 68, 18); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; rr(ctx, -392, -34, 784, 68, 18); ctx.stroke();
    text(ctx, '🏮 LANTERN BAY GRAND PRIX 🏮', 0, 2, 40, GOLD, 'center');
    ctx.restore();
  }
}
