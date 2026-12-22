// Dependency-free autotest for Lantern Bay Grand Prix.
// Run: node autotest.mjs   (exit code is non-zero on any failure)
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TRACK_LENGTH, LAPS, RACERS, ITEMS, pointAt, nearestS, lapOf, isFinished,
  lapDelta, rollItem, makeRng, ordinal, SHORTCUT, itemBoxPositions,
} from './game/src/track.js';

const here = dirname(fileURLToPath(import.meta.url));
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

// ---- layout ----------------------------------------------------------
const required = [
  'main.ts', 'serve.ts', 'vendor/makefun-game.ts', 'LICENSE', 'README.md',
  'shots.json', 'game/index.html', 'game/src/track.js', 'game/src/main.js',
  'game/src/render.js', 'game/src/audio.js',
  'screenshots/1-cover.jpg', 'screenshots/2-grid.jpg',
  'screenshots/3-items.jpg', 'screenshots/4-finish.jpg',
];
for (const f of required) check(`exists ${f}`, existsSync(join(here, f)));

// ---- offline rule: no URLs anywhere under game/ ----------------------
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
}
const gameFiles = walk(join(here, 'game'));
const urlOffenders = gameFiles.filter((f) => /https?:\/\//.test(readFileSync(f, 'utf8')));
check('no http/https URLs in game/', urlOffenders.length === 0,
      urlOffenders.map((f) => f.slice(here.length)).join(', '));

// ---- index references resolve ----------------------------------------
const html = readFileSync(join(here, 'game/index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
check('index.html references exist',
      refs.length > 0 && refs.every((r) => existsSync(join(here, 'game', r))),
      refs.join(', '));
check('title names the race', /Lantern Bay Grand Prix/.test(html));

// ---- pure track maths --------------------------------------------------
check('8 named racers, Wren first', RACERS.length === 8 && RACERS[0].name === 'Wren');
check('5 items', ITEMS.length === 5, ITEMS.map((i) => i.id).join('/'));
check('track length sane', TRACK_LENGTH > 4000 && TRACK_LENGTH < 7000,
      `${Math.round(TRACK_LENGTH)} units`);
const start = pointAt(0), loop = pointAt(TRACK_LENGTH);
check('pointAt wraps the lap',
      Math.hypot(start.x - loop.x, start.y - loop.y) < 0.01);
check('start straight heads east', start.tx > 0.9, `tx=${start.tx.toFixed(2)}`);
const mid = pointAt(TRACK_LENGTH / 2);
const nearMid = nearestS(mid.x, mid.y);
check('nearestS finds centreline point',
      nearMid.dist < 4 && Math.abs(lapDelta(nearMid.s, TRACK_LENGTH / 2)) < 4,
      `dist=${nearMid.dist.toFixed(2)} (sample spacing ~7)`);
const cutMid = nearestS((SHORTCUT.ax + SHORTCUT.bx) / 2, (SHORTCUT.ay + SHORTCUT.by) / 2);
check('Sandcut midpoint counts as shortcut progress',
      cutMid.onShortcut && cutMid.s > SHORTCUT.sA && cutMid.s < SHORTCUT.sB,
      `s=${Math.round(cutMid.s)} in [${Math.round(SHORTCUT.sA)}, ${Math.round(SHORTCUT.sB)}]`);
const chord = Math.hypot(SHORTCUT.bx - SHORTCUT.ax, SHORTCUT.by - SHORTCUT.ay);
check('Sandcut is genuinely shorter than the hairpin',
      chord < (SHORTCUT.sB - SHORTCUT.sA) * 0.92,
      `${Math.round(chord)} vs ${Math.round(SHORTCUT.sB - SHORTCUT.sA)}`);
check('lap counting', lapOf(-50) === 1 && lapOf(0) === 1 &&
      lapOf(TRACK_LENGTH + 1) === 2 && lapOf(2 * TRACK_LENGTH + 1) === 3 &&
      lapOf(9 * TRACK_LENGTH) === LAPS);
check('finish at exactly 3 laps',
      !isFinished(LAPS * TRACK_LENGTH - 1) && isFinished(LAPS * TRACK_LENGTH));
check('ordinals', ['1st', '2nd', '3rd', '4th', '8th'].every((o, i) =>
      ordinal([1, 2, 3, 4, 8][i]) === o));
check('12 item boxes in 3 rows', itemBoxPositions().length === 12);

// ---- item roulette: deterministic + position-aware -------------------
const rollSeq = (place, seed) => {
  const r = makeRng(seed);
  return Array.from({ length: 60 }, () => rollItem(place, r)).join(',');
};
check('item roll deterministic for a seed', rollSeq(4, 7) === rollSeq(4, 7));
check('item roll differs by seed', rollSeq(4, 7) !== rollSeq(4, 8));
const countId = (place, id) => {
  const r = makeRng(99);
  let n = 0;
  for (let i = 0; i < 4000; i++) if (rollItem(place, r) === id) n++;
  return n;
};
check('tail-enders get more magnets than leaders',
      countId(8, 'magnet') > countId(1, 'magnet') * 3,
      `8th=${countId(8, 'magnet')} 1st=${countId(1, 'magnet')}`);
check('leaders get more lanterns than tail-enders',
      countId(1, 'lantern') > countId(8, 'lantern'));

// ---- simulated lap: progress is monotonic around the circuit ----------
{
  let raceDist = -80, prevS = pointAt(-80).s, idx = pointAt(-80).index, ok = true;
  for (let s = -80; s < LAPS * TRACK_LENGTH + 40; s += 37) {
    const p = pointAt(s);
    const near = nearestS(p.x, p.y, idx);
    idx = near.index;
    const d = lapDelta(near.s, prevS);
    if (Math.abs(d) < 260) raceDist += d;
    prevS = near.s;
    if (near.dist > 5) ok = false;
  }
  check('simulated 3-lap drive tracks progress', ok && isFinished(raceDist),
        `raceDist=${Math.round(raceDist)}`);
}

// ---- screenshots: 4 JPEGs, 1280x720, each under 256 KiB --------------
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}
const shots = readdirSync(join(here, 'screenshots')).sort();
check('exactly 4 screenshots', shots.length === 4, shots.join(', '));
for (const name of shots) {
  const buf = readFileSync(join(here, 'screenshots', name));
  const size = jpegSize(buf);
  check(`${name} is a 1280x720 JPEG under 256 KiB`,
        buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff &&
        size && size.w === 1280 && size.h === 720 && buf.length < 262144,
        `${size ? `${size.w}x${size.h}` : 'no SOF'}, ${buf.length} bytes`);
}
const shotsJson = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));
check('shots.json lists the 4 frames with queries',
      shotsJson.shots.length === 4 &&
      shotsJson.shots.every((s) => s.query.startsWith('?shot=')));

// ---- README badges + licence -------------------------------------------
const readme = readFileSync(join(here, 'README.md'), 'utf8');
const badgeCount = (readme.match(/make\.fun\/badge\//g) || []).length;
const shieldsCount = (readme.match(/shields\.io/g) || []).length;
check('README has exactly 3 make.fun badges, 0 shields',
      badgeCount === 3 && shieldsCount === 0,
      `badges=${badgeCount} shields=${shieldsCount}`);
const license = readFileSync(join(here, 'LICENSE'), 'utf8');
check('LICENSE carries the exact SPDX line',
      license.split('\n').some((l) => l.trim() === 'SPDX-License-Identifier: MIT'));

// ---- source size fits the dossier text cap -----------------------------
const sourceBytes = gameFiles.reduce((n, f) => n + statSync(f).size, 0);
check('game/ source fits dossier text cap', sourceBytes < 150000,
      `${sourceBytes} bytes across ${gameFiles.length} files`);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
