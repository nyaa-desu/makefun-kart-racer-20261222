// Generated WebAudio: engine hum tied to speed, plus short beeps for
// pick-ups, boosts, spins, countdown and the finish fanfare. No files,
// no network. Everything is created lazily on the first user gesture
// (browser autoplay rules) and M mutes the master gain.

let ctx = null, master = null, engineOsc = null, engineGain = null;
let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  // Engine: a sawtooth through a low-pass, pitch follows speed.
  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 55;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 420;
  engineGain = ctx.createGain(); engineGain.gain.value = 0;
  engineOsc.connect(filter).connect(engineGain).connect(master);
  engineOsc.start();
}

export function setEngine(speedRatio, racing) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(52 + speedRatio * 165, t, 0.06);
  engineGain.gain.setTargetAtTime(racing ? 0.05 + speedRatio * 0.05 : 0, t, 0.09);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;

function tone(freq, dur, { type = 'sine', vol = 0.22, slide = 0, delay = 0 } = {}) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  pickup()  { tone(880, 0.12, { type: 'triangle' }); tone(1318, 0.16, { type: 'triangle', delay: 0.07 }); },
  roulette(){ tone(660, 0.07, { type: 'square', vol: 0.08 }); },
  item()    { tone(1046, 0.14, { type: 'triangle' }); tone(1568, 0.2, { type: 'triangle', delay: 0.08 }); },
  boost()   { tone(320, 0.45, { type: 'sawtooth', vol: 0.16, slide: 720 }); },
  shield()  { tone(523, 0.3, { type: 'sine', slide: 260 }); },
  ink()     { tone(240, 0.25, { type: 'sine', slide: -140 }); },
  spin()    { tone(900, 0.5, { type: 'triangle', slide: -640 }); },
  bump()    { tone(140, 0.12, { type: 'square', vol: 0.14, slide: -60 }); },
  drift()   { tone(1500, 0.2, { type: 'sawtooth', vol: 0.05, slide: 500 }); },
  count(final) { tone(final ? 1046 : 587, final ? 0.5 : 0.22, { type: 'square', vol: 0.18 }); },
  lap()     { tone(784, 0.15, { type: 'triangle' }); tone(1175, 0.22, { type: 'triangle', delay: 0.1 }); },
  fanfare() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
      tone(f, 0.34, { type: 'triangle', vol: 0.24, delay: i * 0.16 }));
  },
};
