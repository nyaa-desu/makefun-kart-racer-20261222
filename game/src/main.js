// Lantern Bay Grand Prix — race state, physics, AI, items, input.
// 8 named karts, 3 laps of the sunset spline circuit, 5 pick-ups and
// the Sandcut shortcut. Deterministic frozen frames for screenshots
// live behind ?shot=cover|grid|items|finish&seed=7; normal play is
// title -> countdown grid -> race -> results, keyboard + mouse.
import {
  RACERS, LAPS, TRACK_LENGTH, HALF_WIDTH, SHORTCUT, pointAt, nearestS,
  lapOf, isFinished, lapDelta, rollItem, makeRng, itemBoxPositions,
  boostPadPositions, inkSlickPositions,
} from './track.js';
import { render, VIEW_W, VIEW_H, START_BUTTON, SWATCH_Y } from './render.js';
import { initAudio, setEngine, toggleMute, isMuted, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed') || 7) || 7;
const rng = makeRng(SEED * 7919 + 13);

const MAX_SPEED = 432, BOOST_SPEED = 565, ACCEL = 345;
// Grid order front-to-back; Wren (the player) starts 4th.
const GRID = ['Juno', 'Vera', 'Ada', 'Wren', 'Felix', 'Cleo', 'Bruno', 'Otis'];

const state = {
  mode: 'title', time: 0, raceTime: 0, countdown: 0, countShown: 4,
  karts: [], player: null, order: [], boxes: [], pads: [], hazards: [],
  particles: [], camera: { x: 1160, y: 760, scale: 0.44 },
  banner: '', bannerSub: '', bannerT: 0, bannerScale: 1,
  selected: 0, paused: false, muted: false, shot: SHOT,
  finishWait: 0, startedAt: 0,
};

function makeKart(def, gridSlot) {
  const row = Math.floor(gridSlot / 2), col = gridSlot % 2;
  const back = 78 + row * 82, lat = col === 0 ? -44 : 44;
  const c = pointAt(-back);
  return {
    name: def.name, color: def.color, trim: def.trim, skill: def.skill,
    isPlayer: def.name === 'Wren', gridSlot,
    x: c.x + c.nx * lat, y: c.y + c.ny * lat,
    angle: Math.atan2(c.ty, c.tx), speed: 0,
    s: c.s, sIndex: c.index, raceDist: -back, lap: 1, place: gridSlot + 1,
    item: null, rouletteT: 0, rouletteItem: null, itemDelay: 0,
    shieldT: 0, lanterns: 0, boostT: 0, magnetT: 0, slowT: 0,
    spinT: 0, spinVis: 0, drifting: false, driftVis: 0, driftCharge: 0,
    padCd: 0, slickCd: 0, offTrack: false, onShortcut: false,
    finished: false, finishTime: Infinity, bestLap: 0, lapStart: 0,
    phase: rng() * 6.28, shortcutFan: def.name === 'Felix' || def.name === 'Vera',
    steerVis: 0,
  };
}

function resetRace() {
  state.karts = GRID.map((name, i) => makeKart(RACERS.find((r) => r.name === name), i));
  state.player = state.karts.find((k) => k.isPlayer);
  applySelectedColour();
  state.boxes = itemBoxPositions().map((b) => ({ ...b, active: true, respawn: 0 }));
  state.pads = boostPadPositions();
  state.hazards = inkSlickPositions().map((h, i) => ({ ...h, slick: true, seed: i * 2.3 }));
  state.particles = [];
  state.raceTime = 0; state.finishWait = 0; state.paused = false;
  updateOrder();
}

function applySelectedColour() {
  const sel = RACERS[state.selected];
  if (!state.player) return;
  state.player.color = sel.color; state.player.trim = sel.trim;
  for (const k of state.karts) {
    if (!k.isPlayer && k.name === sel.name) { k.color = RACERS[0].color; k.trim = RACERS[0].trim; }
  }
}

function setBanner(main, sub = '', dur = 2.2, scale = 1) {
  state.banner = main; state.bannerSub = sub;
  state.bannerT = dur; state.bannerScale = scale;
}

function updateOrder() {
  state.order = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.raceDist - a.raceDist;
  });
  state.order.forEach((k, i) => { k.place = i + 1; });
}

// ---- input -----------------------------------------------------------
const keys = new Set();
let mouseDown = false, mouseX = 0, mouseY = 0;

function canvasPos(ev) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (ev.clientX - r.left) / r.width * VIEW_W,
    y: (ev.clientY - r.top) / r.height * VIEW_H,
  };
}
function startRace() {
  initAudio();
  resetRace();
  state.mode = 'countdown';
  state.countdown = 3.6; state.countShown = 4;
  setBanner('', '', 0);
}
addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) ev.preventDefault();
  if (ev.repeat) return;
  keys.add(k);
  initAudio();
  if (k === 'm') state.muted = toggleMute();
  if (state.mode === 'title') {
    if (k === 'arrowleft' || k === 'a') { state.selected = (state.selected + 7) % 8; applySelectedColour(); }
    if (k === 'arrowright' || k === 'd') { state.selected = (state.selected + 1) % 8; applySelectedColour(); }
    if (k === 'enter' || k === ' ') startRace();
  } else if (state.mode === 'results') {
    if (k === 'enter' || k === ' ') startRace();
  } else {
    if (k === 'p') state.paused = !state.paused;
    if (k === 'r') startRace();
    if (k === 'e') useItem(state.player);
  }
});
addEventListener('keyup', (ev) => keys.delete(ev.key.toLowerCase()));
canvas.addEventListener('mousedown', (ev) => {
  initAudio();
  const p = canvasPos(ev); mouseX = p.x; mouseY = p.y; mouseDown = true;
  if (state.mode === 'title') {
    RACERS.forEach((r, i) => {
      const x = VIEW_W / 2 + (i - 3.5) * 74;
      if (Math.abs(p.x - x) < 34 && Math.abs(p.y - SWATCH_Y) < 34) {
        state.selected = i; applySelectedColour();
      }
    });
    const b = START_BUTTON;
    if (p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h) startRace();
  } else if (state.mode === 'results') {
    startRace();
  } else if (state.mode === 'race') {
    useItem(state.player); // click fires the item; holding then steers
  }
});
addEventListener('mousemove', (ev) => { const p = canvasPos(ev); mouseX = p.x; mouseY = p.y; });
addEventListener('mouseup', () => { mouseDown = false; });

function playerInput() {
  const input = { throttle: 0, steer: 0, drift: false };
  if (keys.has('w') || keys.has('arrowup')) input.throttle = 1;
  if (keys.has('s') || keys.has('arrowdown')) input.throttle = -0.65;
  if (keys.has('a') || keys.has('arrowleft')) input.steer -= 1;
  if (keys.has('d') || keys.has('arrowright')) input.steer += 1;
  if (keys.has('shift') || keys.has(' ')) input.drift = true;
  if (mouseDown && state.mode === 'race') {
    // Hold-to-steer: aim the kart at the pointer's world position.
    const cam = state.camera, p = state.player;
    const wx = cam.x + (mouseX - VIEW_W / 2) / cam.scale;
    const wy = cam.y + (mouseY - VIEW_H / 2) / cam.scale;
    const want = Math.atan2(wy - p.y, wx - p.x);
    let diff = want - p.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    input.steer = Math.max(-1, Math.min(1, diff * 1.8));
    if (input.throttle === 0) input.throttle = 0.92;
  }
  return input;
}

// ---- items -----------------------------------------------------------
function spawnParticles(x, y, n, colors, speed = 160, size = 6, rect = false) {
  for (let i = 0; i < n && state.particles.length < 420; i++) {
    const a = rng() * 6.283, v = speed * (0.3 + rng() * 0.9);
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: 0.7 + rng() * 0.9, maxLife: 1.4, size: size * (0.6 + rng() * 0.9),
      color: colors[Math.floor(rng() * colors.length)], rect, rot: rng() * 6.28,
    });
  }
}

function useItem(k) {
  if (!k || state.mode !== 'race' || k.rouletteT > 0 || !k.item || k.spinT > 0) return;
  const id = k.item; k.item = null;
  if (id === 'boost') {
    k.boostT = Math.max(k.boostT, 1.7);
    if (k.isPlayer) sfx.boost();
    spawnParticles(k.x, k.y, 16, ['#ffd23f', '#ff9f1c', '#fff3b0'], 220, 7);
  } else if (id === 'shield') {
    k.shieldT = 7;
    if (k.isPlayer) sfx.shield();
  } else if (id === 'ink') {
    const bx = k.x - Math.cos(k.angle) * 52, by = k.y - Math.sin(k.angle) * 52;
    state.hazards.push({ x: bx, y: by, r: 30, slick: false, seed: rng() * 6, owner: k.name, grace: 1.2 });
    if (k.isPlayer) sfx.ink();
    spawnParticles(bx, by, 10, ['#3a3a6e', '#6a6ab0'], 110, 7);
  } else if (id === 'magnet') {
    k.magnetT = 2.8;
    // The kart directly ahead feels the pull too (slowed a touch).
    const ahead = state.order[k.place - 2];
    if (ahead && !ahead.finished) ahead.slowT = Math.max(ahead.slowT, 2.2);
    if (k.isPlayer) sfx.boost();
    spawnParticles(k.x, k.y, 14, ['#ef476f', '#ffd23f'], 180, 6);
  } else if (id === 'lantern') {
    k.lanterns = 3;
    if (k.isPlayer) sfx.item();
  }
}

// One spin per hazard hit; shield / orbiting lanterns each block once.
function hitHazard(k, hz) {
  if (hz.owner === k.name && hz.grace > 0) return false;
  if (k.shieldT > 0) {
    k.shieldT = 0;
    spawnParticles(k.x, k.y, 18, ['#7fe7dc', '#fff'], 200, 6);
    if (k.isPlayer) sfx.shield();
    return true;
  }
  if (k.lanterns > 0) {
    k.lanterns--;
    spawnParticles(k.x, k.y, 16, ['#ffb703', '#ffdf9e'], 200, 7);
    if (k.isPlayer) sfx.item();
    return true;
  }
  k.spinT = 1.15; k.speed *= 0.25; k.driftCharge = 0;
  spawnParticles(k.x, k.y, 16, ['#3a3a6e', '#9aa0ff', '#fff'], 190, 7);
  if (k.isPlayer) sfx.spin();
  return true;
}

function checkPickups(k, dt) {
  if (!k.item && k.rouletteT <= 0 && !k.finished) {
    for (const box of state.boxes) {
      if (!box.active) continue;
      if (Math.hypot(k.x - box.x, k.y - box.y) < 40) {
        box.active = false; box.respawn = 6;
        k.rouletteT = 0.95; k.rouletteItem = 'boost';
        if (k.isPlayer) sfx.pickup();
        spawnParticles(box.x, box.y, 12, ['#ffd23f', '#fff'], 170, 6);
        break;
      }
    }
  }
  if (k.rouletteT > 0) {
    k.rouletteT -= dt;
    const ids = ['boost', 'shield', 'ink', 'magnet', 'lantern'];
    k.rouletteItem = ids[Math.floor(state.time * 11 + k.phase) % ids.length];
    if (k.isPlayer && Math.floor(state.time * 11) !== Math.floor((state.time - dt) * 11)) sfx.roulette();
    if (k.rouletteT <= 0) {
      k.item = rollItem(k.place, rng);
      k.itemDelay = 1 + rng() * 3.5; // AI fire after a human-ish pause
      if (k.isPlayer) sfx.item();
    }
  }
  if (k.padCd <= 0) {
    for (const pad of state.pads) {
      if (Math.hypot(k.x - pad.x, k.y - pad.y) < 62) {
        k.boostT = Math.max(k.boostT, 1.15); k.padCd = 2.5;
        if (k.isPlayer) sfx.boost();
        spawnParticles(k.x, k.y, 12, ['#ffd23f', '#ff6b4a'], 200, 6);
        break;
      }
    }
  }
  if (k.spinT <= 0 && k.slickCd <= 0) {
    for (let i = state.hazards.length - 1; i >= 0; i--) {
      const hz = state.hazards[i];
      if (Math.hypot(k.x - hz.x, k.y - hz.y) < hz.r + 14) {
        if (hitHazard(k, hz)) {
          if (hz.slick) k.slickCd = 2.5;
          else state.hazards.splice(i, 1);
        }
        break;
      }
    }
  }
}

// ---- AI + physics ----------------------------------------------------
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function aiInput(k) {
  // Aim at a look-ahead point on the racing line, wobbling laterally
  // per driver; shortcut fans aim down the Sandcut chord instead.
  const look = 140 + Math.abs(k.speed) * 0.42;
  let tx, ty;
  const toCut = lapDelta(SHORTCUT.sA, k.s);
  if (k.shortcutFan && toCut < 300 && toCut > -40 && !k.onShortcut &&
      lapDelta(k.s, SHORTCUT.sB) < 0) {
    tx = SHORTCUT.ax + (SHORTCUT.bx - SHORTCUT.ax) * 0.3;
    ty = SHORTCUT.ay + (SHORTCUT.by - SHORTCUT.ay) * 0.3;
  } else if (k.onShortcut) {
    tx = SHORTCUT.bx; ty = SHORTCUT.by;
  } else {
    const c = pointAt(k.s + look);
    let lat = Math.sin(state.time * 0.45 + k.phase) * 36;
    for (const hz of state.hazards) {           // swerve around ink
      const d = Math.hypot(hz.x - k.x, hz.y - k.y);
      if (d < 150) lat += (hz.x - c.x) * c.nx + (hz.y - c.y) * c.ny > 0 ? -46 : 46;
    }
    tx = c.x + c.nx * lat; ty = c.y + c.ny * lat;
  }
  const diff = angleDiff(Math.atan2(ty - k.y, tx - k.x), k.angle);
  const sharp = Math.abs(diff) > 0.62 && k.speed > 300;
  return {
    throttle: sharp ? 0.25 : 1,
    steer: Math.max(-1, Math.min(1, diff * 2.3)),
    drift: Math.abs(diff) > 0.5 && k.speed > 260,
  };
}

function stepKart(k, input, dt) {
  for (const key of ['boostT', 'shieldT', 'magnetT', 'slowT', 'padCd', 'slickCd']) {
    if (k[key] > 0) k[key] -= dt;
  }
  if (k.spinT > 0) {
    k.spinT -= dt;
    k.spinVis += dt * 11;
    k.speed *= Math.pow(0.12, dt);
    if (k.spinT <= 0) k.spinVis = 0;
  } else {
    const wasDrifting = k.drifting;
    k.drifting = input.drift && Math.abs(input.steer) > 0.25 && k.speed > 205;
    if (k.drifting) {
      k.driftCharge = Math.min(1.25, k.driftCharge + dt * 0.85);
      if (k.isPlayer && k.driftCharge > 0.75 && !wasDrifting) sfx.drift();
      if (rng() < 0.5) spawnParticles(k.x, k.y, 1, ['#e8e2d4'], 60, 8);
    } else {
      if (wasDrifting && k.driftCharge > 0.35) {
        k.boostT = Math.max(k.boostT, 0.45 + k.driftCharge * 0.85); // mini-boost
        if (k.isPlayer) sfx.boost();
      }
      k.driftCharge = Math.max(0, k.driftCharge - dt * 2.4);
    }
    k.driftVis += ((k.drifting ? input.steer * 0.52 : 0) - k.driftVis) * Math.min(1, dt * 10);
    const turn = 2.55 * (k.drifting ? 1.5 : 1) *
      Math.max(-1, Math.min(1, k.speed / 215));
    k.angle += input.steer * turn * dt;
    k.steerVis = input.steer;

    let maxSpeed = MAX_SPEED * (k.isPlayer ? 1 : k.skill);
    if (!k.isPlayer) { // rubber-banding keeps the pack honest but close
      const gap = state.player.raceDist - k.raceDist;
      maxSpeed *= 1 + Math.max(-0.055, Math.min(0.085, gap / 6500));
    }
    if (k.boostT > 0) maxSpeed = BOOST_SPEED;
    if (k.magnetT > 0) maxSpeed += 78;
    if (k.slowT > 0) maxSpeed *= 0.82;
    if (k.onShortcut) maxSpeed = Math.min(maxSpeed, 318);       // sand drag
    else if (k.offTrack) maxSpeed = Math.min(maxSpeed, 215);    // shoulder
    if (input.throttle > 0) {
      k.speed += ACCEL * input.throttle * dt * (k.boostT > 0 ? 1.7 : 1);
    } else if (input.throttle < 0) {
      k.speed += (k.speed > 12 ? -520 : -190) * dt;
    }
    const drag = k.offTrack && !k.onShortcut ? 1.5 : 0.32;
    k.speed -= k.speed * drag * dt * (input.throttle > 0 ? 0.35 : 1);
    k.speed = Math.max(-150, Math.min(maxSpeed, k.speed));
    if (k.finished) k.speed = Math.min(k.speed, 240);
  }
  const moveAngle = k.angle + k.driftVis * 0.55;
  k.x += Math.cos(moveAngle) * k.speed * dt;
  k.y += Math.sin(moveAngle) * k.speed * dt;

  // Progress, lap, surface — from the pure track module.
  const near = nearestS(k.x, k.y, k.sIndex);
  k.sIndex = near.index;
  const delta = lapDelta(near.s, k.s);
  if (Math.abs(delta) < 260) k.raceDist += delta;
  k.s = near.s;
  k.onShortcut = near.onShortcut;
  k.offTrack = !near.onShortcut && near.dist > HALF_WIDTH;
  // Soft wall at the kerb's outer edge (the Sandcut corridor exempt).
  if (!near.onShortcut && near.dist > HALF_WIDTH + 34) {
    const c = near.centre;
    const rx = k.x - c.x, ry = k.y - c.y, m = Math.hypot(rx, ry) || 1;
    k.x = c.x + rx / m * (HALF_WIDTH + 34);
    k.y = c.y + ry / m * (HALF_WIDTH + 34);
    if (k.speed > 190) { k.speed *= 0.7; if (k.isPlayer) sfx.bump(); }
  }
  const newLap = lapOf(k.raceDist);
  if (newLap > k.lap) {
    const lapTime = state.raceTime - k.lapStart;
    if (k.lapStart > 0 && (!k.bestLap || lapTime < k.bestLap)) k.bestLap = lapTime;
    k.lapStart = state.raceTime;
    if (k.isPlayer && newLap === LAPS && !k.finished) {
      setBanner('🔔 FINAL LAP!', 'One more circuit of Lantern Bay', 2.4);
      sfx.lap();
    } else if (k.isPlayer) sfx.lap();
  }
  k.lap = newLap;
  if (!k.finished && isFinished(k.raceDist)) {
    k.finished = true; k.finishTime = state.raceTime;
    spawnParticles(k.x, k.y, 42, ['#ffd23f', '#ef476f', '#4cc9f0', '#06d6a0', '#fff'], 320, 9, true);
    if (k.isPlayer) {
      setBanner('🏁 FINISH!', `${ordinal(k.place)} place — ${state.raceTime.toFixed(1)}s`, 3.4, 1.05);
      sfx.fanfare();
    }
  }
}

function bumpKarts() {
  for (let i = 0; i < state.karts.length; i++) {
    for (let j = i + 1; j < state.karts.length; j++) {
      const a = state.karts[i], b = state.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0 && d < 46) {
        const push = (46 - d) / 2, ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        // Orbiting lanterns punish a rival who barges in.
        for (const [victim, holder] of [[a, b], [b, a]]) {
          if (holder.lanterns > 0 && victim.spinT <= 0 && Math.abs(victim.speed) > 120) {
            holder.lanterns--;
            if (victim.shieldT > 0) victim.shieldT = 0;
            else { victim.spinT = 1.0; victim.speed *= 0.3; }
            spawnParticles(victim.x, victim.y, 16, ['#ffb703', '#fff'], 210, 7);
            if (victim.isPlayer || holder.isPlayer) sfx.spin();
          }
        }
        const rel = Math.abs(a.speed - b.speed);
        if (rel > 90) {
          const slower = a.speed < b.speed ? a : b;
          slower.speed *= 0.82;
          if (a.isPlayer || b.isPlayer) sfx.bump();
        }
      }
    }
  }
}

// ---- race update -----------------------------------------------------
function update(dt) {
  state.time += dt;
  if (state.bannerT > 0) {
    state.bannerT -= dt;
    if (state.bannerT <= 0 && state.mode !== 'countdown') state.banner = '';
  }
  for (const p of state.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= 0.96; p.vy = p.vy * 0.96 + 130 * dt; p.rot += dt * 6;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const box of state.boxes) {
    if (!box.active) { box.respawn -= dt; if (box.respawn <= 0) box.active = true; }
  }
  for (const hz of state.hazards) if (hz.grace > 0) hz.grace -= dt;

  if (state.mode === 'title') {
    state.camera.x = 1160; state.camera.y = 760; state.camera.scale = 0.44;
    return;
  }
  if (state.mode === 'countdown') {
    state.countdown -= dt;
    const shown = Math.ceil(state.countdown - 0.6);
    if (shown !== state.countShown && shown >= 0) {
      state.countShown = shown;
      if (shown > 0) { setBanner(String(shown), 'Get ready…', 1, 1.08); sfx.count(false); }
      else { setBanner('GO! 🏁', '', 1.1, 1.08); sfx.count(true); }
    }
    if (state.countdown <= 0.6 && state.mode === 'countdown') {
      state.mode = 'race'; state.raceTime = 0;
      for (const k of state.karts) k.lapStart = 0;
    }
    followCamera(dt, true);
    return;
  }
  if (state.mode !== 'race' || state.paused) { followCamera(dt); return; }

  state.raceTime += dt;
  const steps = 2, sub = dt / steps;
  for (let s = 0; s < steps; s++) {
    for (const k of state.karts) {
      const input = k.isPlayer ? playerInput() : aiInput(k);
      stepKart(k, input, sub);
    }
    bumpKarts();
  }
  for (const k of state.karts) {
    checkPickups(k, dt);
    if (!k.isPlayer && k.item && k.rouletteT <= 0) {
      k.itemDelay -= dt;
      if (k.itemDelay <= 0) useItem(k);
    }
    if (k.boostT > 0 && rng() < 0.75) {
      spawnParticles(k.x - Math.cos(k.angle) * 30, k.y - Math.sin(k.angle) * 30,
                     1, ['#ffd23f', '#ff9f1c'], 70, 7);
    }
  }
  updateOrder();
  setEngine(Math.min(1, Math.abs(state.player.speed) / BOOST_SPEED), true);
  followCamera(dt);

  // Results once the player is home and the field has had its chance.
  if (state.player.finished) {
    state.finishWait += dt;
    const allHome = state.karts.every((k) => k.finished);
    if (allHome || state.finishWait > 14) {
      state.mode = 'results';
      state.banner = '';
      setEngine(0, false);
    }
  }
}

function followCamera(dt, snap = false) {
  const p = state.player;
  const lookX = p.x + Math.cos(p.angle) * 130;
  const lookY = p.y + Math.sin(p.angle) * 130;
  const targetScale = state.mode === 'countdown' ? 0.92 : 0.98;
  if (snap || dt === 0) {
    state.camera.x = lookX; state.camera.y = lookY; state.camera.scale = targetScale;
    return;
  }
  const f = Math.min(1, dt * 4.2);
  state.camera.x += (lookX - state.camera.x) * f;
  state.camera.y += (lookY - state.camera.y) * f;
  state.camera.scale += (targetScale - state.camera.scale) * Math.min(1, dt * 2);
}

// ---- deterministic screenshot scenes ---------------------------------
// ?shot=cover|grid|items|finish freezes a rich, seeded frame: no
// update runs, time is pinned, so headless captures are repeatable.
function placeKart(name, frac, lat, lap, opts = {}) {
  const k = state.karts.find((r) => r.name === name);
  const c = pointAt(TRACK_LENGTH * frac);
  k.x = c.x + c.nx * lat; k.y = c.y + c.ny * lat;
  k.angle = Math.atan2(c.ty, c.tx) + (opts.angleOff || 0);
  k.s = c.s; k.sIndex = c.index;
  k.raceDist = (lap - 1) * TRACK_LENGTH + frac * TRACK_LENGTH;
  k.lap = lap; k.speed = opts.speed ?? 420;
  Object.assign(k, opts.props || {});
  return k;
}

function setupShot(name) {
  resetRace();
  state.mode = 'race';
  state.time = 12.34;
  if (name === 'grid') {
    state.mode = 'countdown';
    state.raceTime = 0;
    setBanner('3', 'Get ready… 8 karts · 3 laps', 99, 0.74);
    const c = pointAt(-40);
    state.camera = { x: c.x + 60, y: c.y - 90, scale: 0.92 };
  } else if (name === 'cover') {
    state.raceTime = 84.6;
    placeKart('Juno', 0.058, 34, 2, { speed: 505 });
    placeKart('Vera', 0.053, -56, 2, { speed: 498 });
    const p = placeKart('Wren', 0.045, -14, 2, {
      speed: 512, angleOff: 0.16,
      props: { drifting: true, driftVis: 0.5, driftCharge: 0.92, boostT: 1.2, item: 'boost', bestLap: 47.3 },
    });
    placeKart('Ada', 0.037, 48, 2, { speed: 470 });
    placeKart('Felix', 0.030, -44, 2, { speed: 455, props: { lanterns: 3 } });
    placeKart('Cleo', 0.022, 20, 2, { speed: 440 });
    placeKart('Bruno', 0.015, -30, 2, { speed: 425 });
    placeKart('Otis', 0.008, 44, 2, { speed: 410 });
    spawnParticles(p.x - 30, p.y + 16, 22, ['#4cc9f0', '#ffd23f', '#fff'], 200, 5);
    state.camera = { x: p.x + 150, y: p.y - 36, scale: 1.0 };
  } else if (name === 'items') {
    state.raceTime = 96.2;
    placeKart('Juno', 0.170, -30, 2, { speed: 480 });
    const p = placeKart('Wren', 0.145, 12, 2, {
      speed: 452,
      props: { shieldT: 5, rouletteT: 0.5, rouletteItem: 'magnet', bestLap: 48.1 },
    });
    const cleo = placeKart('Cleo', 0.132, -26, 2, {
      speed: 120, angleOff: 0.9, props: { spinT: 0.8, spinVis: 2.1 },
    });
    placeKart('Ada', 0.120, 46, 2, { speed: 445, props: { lanterns: 2 } });
    placeKart('Felix', 0.108, -48, 2, { speed: 438 });
    placeKart('Vera', 0.098, 24, 2, { speed: 430 });
    placeKart('Bruno', 0.088, -18, 2, { speed: 418 });
    placeKart('Otis', 0.079, 40, 2, { speed: 405 });
    state.hazards.push({ x: cleo.x - 52, y: cleo.y + 22, r: 40, slick: false, seed: 1.7 });
    spawnParticles(p.x, p.y - 30, 14, ['#7fe7dc', '#ffd23f', '#fff'], 160, 6);
    setBanner('★ PICK-UP! ★', 'Bubble Shield up — rolling for the next item', 99, 0.86);
    state.camera = { x: p.x + 120, y: p.y - 30, scale: 1.0 };
  } else if (name === 'finish') {
    state.raceTime = 154.2;
    const p = placeKart('Wren', 0.016, -16, 3, {
      speed: 498, props: { boostT: 0.9, bestLap: 46.8, finished: true, finishTime: 154.2 },
    });
    p.raceDist = LAPS * TRACK_LENGTH + 83;
    const rest = [
      ['Juno', 0.988, 36, 155.4], ['Vera', 0.981, -48, 156.1],
      ['Ada', 0.972, 18, 157.8], ['Felix', 0.964, -34, 158.6],
      ['Cleo', 0.955, 44, 160.2], ['Bruno', 0.947, -14, 161.5],
      ['Otis', 0.938, 30, 163.0],
    ];
    for (const [n, f, lat, t] of rest) {
      const k = placeKart(n, f, lat, 3, { speed: 455, props: { finished: true, finishTime: t } });
      k.raceDist = LAPS * TRACK_LENGTH - (1 - f) * TRACK_LENGTH;
    }
    for (let i = 0; i < 130; i++) {
      state.particles.push({
        x: p.x - 260 + rng() * 620, y: p.y - 300 + rng() * 420,
        vx: 0, vy: 0, life: 1.4, maxLife: 1.4, size: 8 + rng() * 8,
        color: ['#ffd23f', '#ef476f', '#4cc9f0', '#06d6a0', '#ff8fab'][i % 5],
        rect: true, rot: rng() * 6.28,
      });
    }
    setBanner('🏁 FINISH!', 'Wren wins the Lantern Bay Grand Prix!', 99, 0.94);
    state.bannerX = -196;
    state.camera = { x: p.x + 300, y: p.y - 70, scale: 0.95 };
  }
  updateOrder();
}

// ---- boot + loop -----------------------------------------------------
resetRace();
if (SHOT) setupShot(SHOT);
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!SHOT) update(dt);          // shot scenes stay frozen
  render(ctx, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
