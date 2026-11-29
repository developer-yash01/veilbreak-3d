// Offline Web Audio synthesizer generating crisp procedural fallbacks for every SFX, crowd bed, and 128 BPM music loop

const SR = 44100;

async function renderBuffer(durationSec, buildFn) {
  const length = Math.max(1, Math.floor(durationSec * SR));
  const octx = new OfflineAudioContext(1, length, SR);
  buildFn(octx, durationSec);
  return octx.startRendering();
}

function makeNoiseBuffer(ctx, durationSec) {
  const len = Math.floor(durationSec * ctx.sampleRate);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function synthHit(octx, dur, fStart, fEnd, noiseAmt) {
  const osc = octx.createOscillator();
  const g = octx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(fStart, 0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), dur * 0.75);
  g.gain.setValueAtTime(0.95, 0);
  g.gain.exponentialRampToValueAtTime(0.001, dur);
  osc.connect(g).connect(octx.destination);
  osc.start(0);
  osc.stop(dur);

  if (noiseAmt > 0) {
    const n = octx.createBufferSource();
    n.buffer = makeNoiseBuffer(octx, dur);
    const bp = octx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = fStart * 3.2;
    bp.Q.value = 1.2;
    const ng = octx.createGain();
    ng.gain.setValueAtTime(noiseAmt, 0);
    ng.gain.exponentialRampToValueAtTime(0.001, dur * 0.65);
    n.connect(bp).connect(ng).connect(octx.destination);
    n.start(0);
  }
}

function synthWhoosh(octx, dur, f0, f1) {
  const n = octx.createBufferSource();
  n.buffer = makeNoiseBuffer(octx, dur);
  const bp = octx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 2.6;
  bp.frequency.setValueAtTime(f0, 0);
  bp.frequency.exponentialRampToValueAtTime(f1, dur);
  const g = octx.createGain();
  g.gain.setValueAtTime(0.001, 0);
  g.gain.linearRampToValueAtTime(0.55, dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.001, dur);
  n.connect(bp).connect(g).connect(octx.destination);
  n.start(0);
}

function synthTone(octx, dur, freqs, type = 'sine', peak = 0.6) {
  freqs.forEach((f, idx) => {
    const osc = octx.createOscillator();
    const g = octx.createGain();
    osc.type = type;
    const t0 = idx * (dur / freqs.length) * 0.45;
    osc.frequency.setValueAtTime(f, t0);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(peak / Math.sqrt(freqs.length), t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, dur);
    osc.connect(g).connect(octx.destination);
    osc.start(t0);
    osc.stop(dur);
  });
}

function synthBeatLoop(octx, dur, intense = false) {
  const bpm = 128;
  const step = 60 / bpm / 2; // 8th notes
  const bassNotes = intense ? [55, 55, 65.4, 73.4, 55, 82.4, 73.4, 65.4] : [55, 55, 61.7, 55, 49, 49, 55, 65.4];
  const steps = Math.floor(dur / step);

  for (let i = 0; i < steps; i++) {
    const t = i * step;
    if (i % 2 === 0) {
      const k = octx.createOscillator();
      const kg = octx.createGain();
      k.frequency.setValueAtTime(135, t);
      k.frequency.exponentialRampToValueAtTime(38, t + 0.14);
      kg.gain.setValueAtTime(intense ? 0.52 : 0.38, t);
      kg.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      k.connect(kg).connect(octx.destination);
      k.start(t);
      k.stop(t + 0.18);
    }
    const b = octx.createOscillator();
    const bf = octx.createBiquadFilter();
    const bg = octx.createGain();
    b.type = intense ? 'sawtooth' : 'triangle';
    b.frequency.setValueAtTime(bassNotes[i % bassNotes.length], t);
    bf.type = 'lowpass';
    bf.frequency.setValueAtTime(intense ? 920 : 420, t);
    bg.gain.setValueAtTime(intense ? 0.24 : 0.18, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + step * 0.9);
    b.connect(bf).connect(bg).connect(octx.destination);
    b.start(t);
    b.stop(t + step);

    if (i % 2 === 1 || intense) {
      const h = octx.createBufferSource();
      h.buffer = makeNoiseBuffer(octx, 0.05);
      const hp = octx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6500;
      const hg = octx.createGain();
      hg.gain.setValueAtTime(intense ? 0.14 : 0.08, t);
      hg.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      h.connect(hp).connect(hg).connect(octx.destination);
      h.start(t);
    }
  }
}

export async function buildProceduralAudioBank() {
  const bank = new Map();
  const add = async (key, dur, fn) => { bank.set(key, await renderBuffer(dur, fn)); };

  await add('hit_light_1', 0.14, (c, d) => synthHit(c, d, 260, 75, 0.45));
  await add('hit_light_2', 0.13, (c, d) => synthHit(c, d, 290, 82, 0.5));
  await add('hit_light_3', 0.15, (c, d) => synthHit(c, d, 240, 70, 0.4));
  await add('hit_heavy_1', 0.24, (c, d) => synthHit(c, d, 190, 42, 0.72));
  await add('hit_heavy_2', 0.26, (c, d) => synthHit(c, d, 175, 38, 0.78));
  await add('hit_heavy_3', 0.23, (c, d) => synthHit(c, d, 210, 46, 0.68));
  await add('hit_launch_1', 0.34, (c, d) => synthHit(c, d, 280, 34, 0.85));
  await add('hit_launch_2', 0.36, (c, d) => synthHit(c, d, 310, 32, 0.9));
  await add('crack_1', 0.07, (c, d) => synthHit(c, d, 1400, 360, 0.9));
  await add('crack_2', 0.08, (c, d) => synthHit(c, d, 1650, 420, 0.95));
  await add('thump_1', 0.22, (c, d) => synthHit(c, d, 110, 28, 0.1));
  await add('thump_2', 0.25, (c, d) => synthHit(c, d, 98, 25, 0.12));
  await add('counter_ding', 0.35, (c, d) => synthTone(c, d, [880, 1320], 'sine', 0.55));

  await add('whoosh_light_1', 0.14, (c, d) => synthWhoosh(c, d, 650, 2200));
  await add('whoosh_light_2', 0.13, (c, d) => synthWhoosh(c, d, 750, 2500));
  await add('whoosh_light_3', 0.15, (c, d) => synthWhoosh(c, d, 600, 1900));
  await add('whoosh_heavy_1', 0.24, (c, d) => synthWhoosh(c, d, 350, 1250));
  await add('whoosh_heavy_2', 0.26, (c, d) => synthWhoosh(c, d, 310, 1100));
  await add('whoosh_heavy_3', 0.22, (c, d) => synthWhoosh(c, d, 400, 1400));
  await add('whoosh_kick_1', 0.2, (c, d) => synthWhoosh(c, d, 420, 1750));
  await add('whoosh_kick_2', 0.22, (c, d) => synthWhoosh(c, d, 380, 1600));

  await add('block_1', 0.16, (c, d) => synthTone(c, d, [420, 630], 'square', 0.42));
  await add('block_2', 0.17, (c, d) => synthTone(c, d, [390, 585], 'square', 0.42));
  await add('dodge_dash_1', 0.16, (c, d) => synthWhoosh(c, d, 900, 3200));
  await add('dodge_dash_2', 0.15, (c, d) => synthWhoosh(c, d, 1050, 3400));
  await add('perfect_dodge', 0.42, (c, d) => synthTone(c, d, [587, 880, 1175], 'sine', 0.65));
  await add('timewarp', 0.55, (c, d) => synthHit(c, d, 440, 55, 0.25));
  await add('read_blip', 0.22, (c, d) => synthTone(c, d, [320, 240], 'sawtooth', 0.45));
  await add('burst', 0.48, (c, d) => synthHit(c, d, 320, 30, 0.85));
  await add('wall_splat', 0.42, (c, d) => synthHit(c, d, 160, 26, 0.95));
  await add('veil_on', 0.55, (c, d) => synthTone(c, d, [220, 330, 440, 660], 'sawtooth', 0.5));
  await add('veil_loop', 1.6, (c, d) => {
    const osc = c.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 110;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    const g = c.createGain();
    g.gain.value = 0.22;
    osc.connect(lp).connect(g).connect(c.destination);
    osc.start(0);
    osc.stop(d);
  });
  await add('ko_hit', 0.72, (c, d) => synthHit(c, d, 220, 22, 0.98));
  await add('bell', 0.95, (c, d) => synthTone(c, d, [784, 1568, 2352], 'sine', 0.65));
  await add('special_cast', 0.36, (c, d) => synthTone(c, d, [330, 660, 990], 'triangle', 0.58));

  await add('ui_move', 0.06, (c, d) => synthTone(c, d, [660], 'sine', 0.35));
  await add('ui_select', 0.14, (c, d) => synthTone(c, d, [523, 784], 'triangle', 0.48));
  await add('ui_back', 0.12, (c, d) => synthTone(c, d, [440, 311], 'triangle', 0.42));

  await add('crowd_loop', 2.4, (c, d) => {
    const n = c.createBufferSource();
    n.buffer = makeNoiseBuffer(c, d);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 0.7;
    const g = c.createGain();
    g.gain.value = 0.25;
    n.connect(bp).connect(g).connect(c.destination);
    n.start(0);
  });
  await add('crowd_cheer', 0.9, (c, d) => synthWhoosh(c, d, 500, 1400));
  await add('crowd_gasp', 0.55, (c, d) => synthWhoosh(c, d, 1200, 420));

  const bar4 = (60 / 128) * 16;
  await add('music_menu', bar4, (c, d) => synthBeatLoop(c, d, false));
  await add('music_fight_a', bar4, (c, d) => synthBeatLoop(c, d, false));
  await add('music_fight_b', bar4, (c, d) => synthBeatLoop(c, d, true));
  await add('music_result', 2.4, (c, d) => synthTone(c, d, [261.6, 329.6, 392, 523.2], 'triangle', 0.55));

  return bank;
}

export function createArenaReverbIR(ctx, duration = 0.85, decay = 3.2) {
  const len = Math.floor(ctx.sampleRate * duration);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return ir;
}

const ANNOUNCER_LINES = {
  round_1: 'Round one!',
  round_2: 'Round two!',
  final_round: 'Final round!',
  fight: 'Fight!',
  ko: 'K O!',
  perfect: 'Perfect!',
  you_win: 'You win!',
  p1_wins: 'Player one wins!',
  p2_wins: 'Player two wins!',
};

export function speakAnnouncerFallback(key) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const line = ANNOUNCER_LINES[key];
  if (!line) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(line);
    u.rate = 1.08;
    u.pitch = 0.78;
    u.volume = 0.85;
    window.speechSynthesis.speak(u);
  } catch {
    // Ignore browser speech errors
  }
}