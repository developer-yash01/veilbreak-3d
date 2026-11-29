import {
  buildProceduralAudioBank,
  createArenaReverbIR,
  speakAnnouncerFallback,
} from './synth.js';

const AUDIO_MANIFEST = [
  ['hit_light_1', 'sfx/hit_light_1'],
  ['hit_light_2', 'sfx/hit_light_2'],
  ['hit_light_3', 'sfx/hit_light_3'],
  ['hit_heavy_1', 'sfx/hit_heavy_1'],
  ['hit_heavy_2', 'sfx/hit_heavy_2'],
  ['hit_heavy_3', 'sfx/hit_heavy_3'],
  ['hit_launch_1', 'sfx/hit_launch_1'],
  ['hit_launch_2', 'sfx/hit_launch_2'],
  ['crack_1', 'sfx/crack_1'],
  ['crack_2', 'sfx/crack_2'],
  ['thump_1', 'sfx/thump_1'],
  ['thump_2', 'sfx/thump_2'],
  ['whoosh_light_1', 'sfx/whoosh_light_1'],
  ['whoosh_light_2', 'sfx/whoosh_light_2'],
  ['whoosh_light_3', 'sfx/whoosh_light_3'],
  ['whoosh_heavy_1', 'sfx/whoosh_heavy_1'],
  ['whoosh_heavy_2', 'sfx/whoosh_heavy_2'],
  ['whoosh_heavy_3', 'sfx/whoosh_heavy_3'],
  ['whoosh_kick_1', 'sfx/whoosh_kick_1'],
  ['whoosh_kick_2', 'sfx/whoosh_kick_2'],
  ['block_1', 'sfx/block_1'],
  ['block_2', 'sfx/block_2'],
  ['dodge_dash_1', 'sfx/dodge_dash_1'],
  ['dodge_dash_2', 'sfx/dodge_dash_2'],
  ['perfect_dodge', 'sfx/perfect_dodge'],
  ['timewarp', 'sfx/timewarp'],
  ['read_blip', 'sfx/read_blip'],
  ['burst', 'sfx/burst'],
  ['wall_splat', 'sfx/wall_splat'],
  ['veil_on', 'sfx/veil_on'],
  ['veil_loop', 'sfx/veil_loop'],
  ['ko_hit', 'sfx/ko_hit'],
  ['bell', 'sfx/bell'],
  ['special_cast', 'sfx/special_cast'],
  ['ui_move', 'sfx/ui_move'],
  ['ui_select', 'sfx/ui_select'],
  ['ui_back', 'sfx/ui_back'],
  ['crowd_loop', 'ambience/crowd_loop'],
  ['crowd_cheer', 'ambience/crowd_cheer'],
  ['crowd_gasp', 'ambience/crowd_gasp'],
  ['music_menu', 'music/menu'],
  ['music_fight_a', 'music/fight_a'],
  ['music_fight_b', 'music/fight_b'],
  ['music_result', 'music/result'],
  ['voice_round_1', 'voice/round_1'],
  ['voice_round_2', 'voice/round_2'],
  ['voice_final_round', 'voice/final_round'],
  ['voice_fight', 'voice/fight'],
  ['voice_ko', 'voice/ko'],
  ['voice_perfect', 'voice/perfect'],
  ['voice_you_win', 'voice/you_win'],
  ['voice_p1_wins', 'voice/p1_wins'],
  ['voice_p2_wins', 'voice/p2_wins'],
];

const MOVE_WHOOSH_CLASS = {
  jab: 'light',
  grab: 'light',
  hook: 'heavy',
  uppercut: 'heavy',
  veil_counter: 'heavy',
  kick: 'kick',
  roundhouse: 'kick',
  lowkick: 'kick',
  special: 'heavy',
};

const STORAGE_KEY = 'veilbreak3d_audio_v1';

function loadSavedVolumes() {
  const defaults = { master: 0.85, music: 0.55, sfx: 0.9, voice: 0.95, muted: false };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

function saveVolumes(vols) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(vols));
  } catch {}
}

export function createAudio() {
  let ctx = null;
  let initialized = false;
  let preloaded = false;
  let preloadPromise = null;

  const volumes = loadSavedVolumes();
  const buffers = new Map();
  const warnedFiles = new Set();

  let masterGain = null;
  let compressor = null;
  let sfxBus = null;
  let sfxDry = null;
  let sfxWet = null;
  let convolver = null;
  let sfxFilter = null;
  let musicBus = null;
  let musicFilter = null;
  let musicDuckGain = null;
  let musicIntensityShelf = null;
  let voiceBus = null;
  let uiBus = null;

  let currentMusicState = null;
  let musicA = null;
  let musicB = null;
  let musicSingleTrack = false;
  let crowdHandle = null;
  let veilLoopHandle = null;

  let activeVoices = 0;
  const MAX_SIMULTANEOUS_SFX = 24;
  let slowMoHold = 0;
  let koSlowHold = 0;
  let isSlowFilterActive = false;
  let musicClock = 0;
  let lastPhases = [null, null];
  let lastCombo = [0, 0];
  let lastSimPhase = null;
  let lastRound = 0;
  let duckTimer = 0;

  function warnOnce(key, msg) {
    if (warnedFiles.has(key)) return;
    warnedFiles.add(key);
    console.warn(msg);
  }

  function applyVolumes() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const m = volumes.muted ? 0 : volumes.master;
    masterGain.gain.setTargetAtTime(m, t, 0.02);
    sfxBus.gain.setTargetAtTime(volumes.sfx, t, 0.02);
    musicBus.gain.setTargetAtTime(volumes.music, t, 0.03);
    voiceBus.gain.setTargetAtTime(volumes.voice, t, 0.02);
    uiBus.gain.setTargetAtTime(volumes.sfx * 0.85, t, 0.02);
  }

  function init() {
    if (initialized && ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      warnOnce('no_webaudio', '[audio] Web Audio API unavailable in this browser.');
      return null;
    }

    ctx = new AudioCtx();
    initialized = true;

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 12;
    compressor.ratio.value = 12;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.14;

    masterGain = ctx.createGain();
    masterGain.connect(compressor).connect(ctx.destination);

    sfxBus = ctx.createGain();
    sfxFilter = ctx.createBiquadFilter();
    sfxFilter.type = 'lowpass';
    sfxFilter.frequency.value = 20000;
    sfxFilter.Q.value = 0.7;

    sfxDry = ctx.createGain();
    sfxDry.gain.value = 0.9;
    sfxWet = ctx.createGain();
    sfxWet.gain.value = 0.11;

    convolver = ctx.createConvolver();
    convolver.buffer = createArenaReverbIR(ctx, 0.85, 3.2);

    sfxBus.connect(sfxFilter);
    sfxFilter.connect(sfxDry).connect(masterGain);
    sfxFilter.connect(convolver).connect(sfxWet).connect(masterGain);

    musicBus = ctx.createGain();
    musicIntensityShelf = ctx.createBiquadFilter();
    musicIntensityShelf.type = 'lowshelf';
    musicIntensityShelf.frequency.value = 140;
    musicIntensityShelf.gain.value = 0;

    musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = 20000;
    musicFilter.Q.value = 0.8;

    musicDuckGain = ctx.createGain();
    musicDuckGain.gain.value = 1.0;

    musicBus.connect(musicIntensityShelf).connect(musicFilter).connect(musicDuckGain).connect(masterGain);

    voiceBus = ctx.createGain();
    voiceBus.connect(masterGain);

    uiBus = ctx.createGain();
    uiBus.connect(masterGain);

    applyVolumes();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  async function tryFetchAudioBuffer(baseRelPath) {
    const exts = ['.ogg', '.mp3', '.wav'];
    for (const ext of exts) {
      const url = `./assets/audio/${baseRelPath}${ext}`;
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const arr = await res.arrayBuffer();
        const decodeCtx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        const decoded = await decodeCtx.decodeAudioData(arr);
        if (!ctx) decodeCtx.close().catch(() => {});
        return decoded;
      } catch {}
    }
    return null;
  }

  async function preload(onProgress = null) {
    if (preloaded) {
      if (typeof onProgress === 'function') onProgress(1);
      return;
    }
    if (preloadPromise) return preloadPromise;

    preloadPromise = (async () => {
      const forceProc = typeof window !== 'undefined' && window.VEILBREAK_MODE === 'procedural';
      const procBank = await buildProceduralAudioBank();
      for (const [k, buf] of procBank.entries()) buffers.set(k, buf);
      if (typeof onProgress === 'function') onProgress(forceProc ? 1 : 0.35);

      if (!forceProc) {
        let done = 0;
        const total = AUDIO_MANIFEST.length;
        let hasRealFightA = false;
        let hasRealFightB = false;

        await Promise.all(
          AUDIO_MANIFEST.map(async ([key, relPath]) => {
            const realBuf = await tryFetchAudioBuffer(relPath);
            if (realBuf) {
              buffers.set(key, realBuf);
              if (key === 'music_fight_a') hasRealFightA = true;
              if (key === 'music_fight_b') hasRealFightB = true;
            } else {
              warnOnce(key, `[audio] Missing ./assets/audio/${relPath}.* — using synthesized fallback.`);
            }
            done++;
            if (typeof onProgress === 'function') onProgress(0.35 + (done / total) * 0.65);
          })
        );

        if (hasRealFightA && !hasRealFightB) {
          buffers.set('music_fight_b', buffers.get('music_fight_a'));
          musicSingleTrack = true;
        }
      }
      preloaded = true;
    })();

    return preloadPromise;
  }

  function pickVariant(prefix, count) {
    return `${prefix}_${1 + Math.floor(Math.random() * count)}`;
  }

  function playBuffer(key, {
    bus = 'sfx',
    gain = 1.0,
    rate = 1.0,
    pan = 0,
    randomPitch = 0,
    randomGainDb = 0,
    extraReverb = false,
  } = {}) {
    if (!ctx || ctx.state !== 'running') return null;
    if (bus === 'sfx' && activeVoices >= MAX_SIMULTANEOUS_SFX) return null;

    const buf = buffers.get(key);
    if (!buf) return null;

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const pitchFactor = randomPitch > 0 ? (1 + (Math.random() * 2 - 1) * randomPitch) : 1;
    src.playbackRate.value = Math.max(0.25, rate * pitchFactor);

    const dbJitter = randomGainDb > 0 ? (Math.random() * 2 - 1) * randomGainDb : 0;
    const gainLinear = gain * Math.pow(10, dbJitter / 20);

    const gNode = ctx.createGain();
    gNode.gain.value = gainLinear;

    let tailNode = gNode;
    if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.55, Math.min(0.55, pan));
      gNode.connect(panner);
      tailNode = panner;
    }

    const dest = bus === 'voice' ? voiceBus : bus === 'ui' ? uiBus : sfxBus;
    src.connect(gNode);
    tailNode.connect(dest);

    if (extraReverb && convolver && bus === 'sfx') {
      const revSend = ctx.createGain();
      revSend.gain.value = 0.25;
      tailNode.connect(revSend).connect(convolver);
    }

    if (bus === 'sfx') activeVoices++;
    src.onended = () => {
      if (bus === 'sfx') activeVoices = Math.max(0, activeVoices - 1);
      src.disconnect();
      gNode.disconnect();
    };

    src.start();
    return src;
  }

  function panFromPos(pos) {
    if (!pos || typeof pos.x !== 'number') return 0;
    return Math.max(-0.5, Math.min(0.5, pos.x / 6));
  }

  function playLayeredHit(strength = 'light', pan = 0, isCounter = false) {
    const bodyKey = strength === 'launch'
      ? pickVariant('hit_launch', 2)
      : strength === 'heavy'
        ? pickVariant('hit_heavy', 3)
        : pickVariant('hit_light', 3);

    playBuffer(bodyKey, {
      gain: strength === 'launch' ? 0.95 : strength === 'heavy' ? 0.85 : 0.72,
      pan,
      randomPitch: 0.05,
      randomGainDb: 1.5,
      extraReverb: strength !== 'light',
    });
    playBuffer(pickVariant('crack', 2), {
      gain: strength === 'light' ? 0.42 : 0.65,
      pan,
      randomPitch: 0.06,
      randomGainDb: 1.5,
    });
    playBuffer(pickVariant('thump', 2), {
      gain: strength === 'launch' ? 0.85 : strength === 'heavy' ? 0.68 : 0.45,
      pan: pan * 0.4,
      randomPitch: 0.04,
      randomGainDb: 1.5,
    });
    if (isCounter) playBuffer('counter_ding', { gain: 0.55, pan, randomPitch: 0.03 });
  }

  function playWhoosh(moveId, pan = 0) {
    const cls = MOVE_WHOOSH_CLASS[moveId] || 'light';
    const key = cls === 'kick'
      ? pickVariant('whoosh_kick', 2)
      : cls === 'heavy'
        ? pickVariant('whoosh_heavy', 3)
        : pickVariant('whoosh_light', 3);
    playBuffer(key, { gain: 0.5, pan, randomPitch: 0.06, randomGainDb: 1.5 });
  }

  function playVoice(key) {
    if (!ctx) init();
    duckTimer = 1.1;
    if (musicDuckGain && ctx) musicDuckGain.gain.setTargetAtTime(0.5, ctx.currentTime, 0.04);

    const bufKey = `voice_${key}`;
    if (buffers.has(bufKey)) playBuffer(bufKey, { bus: 'voice', gain: 1.0 });
    else speakAnnouncerFallback(key);
  }

  function startCrowdBed() {
    if (!ctx || crowdHandle || !buffers.has('crowd_loop')) return;
    const src = ctx.createBufferSource();
    src.buffer = buffers.get('crowd_loop');
    src.loop = true;
    const g = ctx.createGain();
    g.gain.value = 0.125;
    src.connect(g).connect(sfxBus);
    src.start();
    crowdHandle = { src, gain: g };
  }

  function stopCrowdBed() {
    if (!crowdHandle) return;
    try { crowdHandle.src.stop(); } catch {}
    crowdHandle.src.disconnect();
    crowdHandle.gain.disconnect();
    crowdHandle = null;
  }

  function setVeilLoop(active) {
    if (!ctx) return;
    if (active && !veilLoopHandle && buffers.has('veil_loop')) {
      const src = ctx.createBufferSource();
      src.buffer = buffers.get('veil_loop');
      src.loop = true;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 0.25);
      src.connect(g).connect(sfxBus);
      src.start();
      veilLoopHandle = { src, gain: g };
    } else if (!active && veilLoopHandle) {
      const h = veilLoopHandle;
      veilLoopHandle = null;
      h.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
      setTimeout(() => {
        try { h.src.stop(); } catch {}
        h.src.disconnect();
        h.gain.disconnect();
      }, 300);
    }
  }

  function stopMusicHandles() {
    for (const h of [musicA, musicB]) {
      if (!h) continue;
      try { h.src.stop(); } catch {}
      h.src.disconnect();
      h.gain.disconnect();
    }
    musicA = null;
    musicB = null;
  }

  function setMusicState(state) {
    if (state === currentMusicState) return;
    currentMusicState = state;
    if (!ctx) return;

    const t = ctx.currentTime;
    if ((state === 'fight' || state === 'fightHigh') && musicA && musicB) {
      const high = state === 'fightHigh';
      if (musicSingleTrack) {
        musicIntensityShelf.gain.setTargetAtTime(high ? 5.5 : 0, t, 0.35);
      } else {
        musicA.gain.gain.setTargetAtTime(high ? 0.001 : 1.0, t, 0.45);
        musicB.gain.gain.setTargetAtTime(high ? 1.0 : 0.001, t, 0.45);
      }
      return;
    }

    stopMusicHandles();
    musicIntensityShelf.gain.setTargetAtTime(0, t, 0.1);

    if (state === 'fight' || state === 'fightHigh') {
      const bufA = buffers.get('music_fight_a');
      const bufB = buffers.get('music_fight_b') || bufA;
      if (bufA) {
        const sA = ctx.createBufferSource();
        sA.buffer = bufA;
        sA.loop = true;
        const gA = ctx.createGain();
        gA.gain.value = state === 'fightHigh' && !musicSingleTrack ? 0.001 : 1.0;
        sA.connect(gA).connect(musicBus);
        sA.start(t);
        musicA = { src: sA, gain: gA };
      }
      if (bufB && !musicSingleTrack) {
        const sB = ctx.createBufferSource();
        sB.buffer = bufB;
        sB.loop = true;
        const gB = ctx.createGain();
        gB.gain.value = state === 'fightHigh' ? 1.0 : 0.001;
        sB.connect(gB).connect(musicBus);
        sB.start(t);
        musicB = { src: sB, gain: gB };
      }
      startCrowdBed();
    } else if (state === 'menu') {
      stopCrowdBed();
      const buf = buffers.get('music_menu');
      if (buf) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const g = ctx.createGain();
        g.gain.value = 0.85;
        src.connect(g).connect(musicBus);
        src.start(t);
        musicA = { src, gain: g };
      }
    } else if (state === 'result') {
      stopCrowdBed();
      const buf = buffers.get('music_result');
      if (buf) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = false;
        const g = ctx.createGain();
        g.gain.value = 0.9;
        src.connect(g).connect(musicBus);
        src.start(t);
        musicA = { src, gain: g };
      }
    }
  }

  function playUi(name) {
    if (!ctx) init();
    const map = { move: 'ui_move', select: 'ui_select', back: 'ui_back' };
    playBuffer(map[name] || 'ui_select', { bus: 'ui', gain: 0.7 });
  }

  function onEvent(ev) {
    if (!ev || !ev.type || !ctx) return;
    const pan = panFromPos(ev.pos);
    const strength = ev.strength || 'light';

    switch (ev.type) {
      case 'hit':
        playLayeredHit(strength, pan, false);
        break;
      case 'counterHit':
        playLayeredHit(strength === 'light' ? 'heavy' : strength, pan, true);
        break;
      case 'block':
        playBuffer(pickVariant('block', 2), { gain: 0.78, pan, randomPitch: 0.05, randomGainDb: 1.5 });
        break;
      case 'whiff':
        playWhoosh(ev.moveId || 'jab', pan);
        break;
      case 'dodge':
        playBuffer(pickVariant('dodge_dash', 2), { gain: 0.65, pan, randomPitch: 0.06 });
        break;
      case 'perfectDodge':
        playBuffer('perfect_dodge', { gain: 0.9, pan, extraReverb: true });
        playBuffer('timewarp', { gain: 0.78, pan: 0 });
        slowMoHold = 0.45;
        break;
      case 'read':
        playBuffer('read_blip', { gain: 0.55, pan });
        break;
      case 'burst':
        playBuffer('burst', { gain: 0.95, pan, extraReverb: true });
        playBuffer('crowd_cheer', { gain: 0.25, pan: 0 });
        break;
      case 'domino':
        if (ev.step === 'erupt') {
          playLayeredHit('launch', pan, true);
          playBuffer('burst', { gain: 0.72, pan, extraReverb: true });
        } else if (ev.chain) {
          playBuffer('timewarp', { gain: 0.55, rate: 1.35, pan });
        }
        break;
      case 'launch':
        playLayeredHit('launch', pan, false);
        break;
      case 'wallSplat':
        playBuffer('wall_splat', { gain: 0.95, pan, extraReverb: true });
        playBuffer('crowd_cheer', { gain: 0.3, pan: 0 });
        break;
      case 'veilOn':
        playBuffer('veil_on', { gain: 0.85, pan, extraReverb: true });
        setVeilLoop(true);
        break;
      case 'veilOff':
        setVeilLoop(false);
        break;
      case 'special':
        playBuffer(`special_${ev.fighterId || ''}`, { gain: 0.8, pan }) ||
          playBuffer('special_cast', { gain: 0.78, pan, randomPitch: 0.06, extraReverb: true });
        break;
      case 'throw':
      case 'techThrow':
        playLayeredHit('heavy', pan, ev.type === 'techThrow');
        break;
      case 'ko':
        playBuffer('ko_hit', { gain: 1.0, pan, extraReverb: true });
        playBuffer('crowd_gasp', { gain: 0.48, pan: 0 });
        playVoice('ko');
        koSlowHold = 1.5;
        setVeilLoop(false);
        break;
      case 'roundStart': {
        playBuffer('bell', { gain: 0.72, pan: 0, extraReverb: true });
        const r = ev.round || 1;
        playVoice(r === 1 ? 'round_1' : r === 2 ? 'round_2' : 'final_round');
        break;
      }
      case 'roundEnd':
        playBuffer('bell', { gain: 0.65, pan: 0 });
        playBuffer('crowd_cheer', { gain: 0.42, pan: 0 });
        break;
      case 'matchEnd': {
        setVeilLoop(false);
        setMusicState('result');
        const winner = ev.side;
        if (winner === 0) playVoice('p1_wins');
        else if (winner === 1) playVoice('p2_wins');
        else playVoice('you_win');
        break;
      }
      default:
        break;
    }
  }

  function update(snapshot, dt = 1 / 60) {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    musicClock += safeDt;

    if (!ctx) return;
    const t = ctx.currentTime;

    if (duckTimer > 0) {
      duckTimer = Math.max(0, duckTimer - safeDt);
      if (duckTimer === 0 && musicDuckGain) musicDuckGain.gain.setTargetAtTime(1.0, t, 0.18);
    }

    if (slowMoHold > 0) slowMoHold = Math.max(0, slowMoHold - safeDt);
    if (koSlowHold > 0) koSlowHold = Math.max(0, koSlowHold - safeDt);
    const wantSlow = Boolean((snapshot && snapshot.timeScale < 1) || slowMoHold > 0 || koSlowHold > 0);

    if (wantSlow !== isSlowFilterActive) {
      isSlowFilterActive = wantSlow;
      const cutoff = wantSlow ? 900 : 20000;
      const rate = wantSlow ? 0.8 : 1.0;
      sfxFilter.frequency.setTargetAtTime(cutoff, t, wantSlow ? 0.04 : 0.16);
      musicFilter.frequency.setTargetAtTime(cutoff, t, wantSlow ? 0.04 : 0.18);
      if (musicA) musicA.src.playbackRate.setTargetAtTime(rate, t, 0.08);
      if (musicB) musicB.src.playbackRate.setTargetAtTime(rate, t, 0.08);
    }

    if (!snapshot) return;

    const fighters = snapshot.fighters || [];
    let anyVeil = false;
    let lowHp = false;

    for (let i = 0; i < 2; i++) {
      const f = fighters[i];
      if (!f) continue;

      if (f.phase === 'active' && lastPhases[i] !== 'active' && f.moveId) {
        playWhoosh(f.moveId, panFromPos(f.pos));
      }
      lastPhases[i] = f.phase;

      if ((f.comboCount || 0) >= 3 && f.comboCount > lastCombo[i]) {
        playBuffer('crowd_cheer', { gain: 0.34, pan: 0 });
      }
      lastCombo[i] = f.comboCount || 0;

      if (f.veil) anyVeil = true;
      if (f.maxHp > 0 && f.hp / f.maxHp < 0.3) lowHp = true;
    }

    setVeilLoop(anyVeil && snapshot.phase === 'fight');

    if (lastSimPhase === 'intro' && snapshot.phase === 'fight') playVoice('fight');
    if (snapshot.round !== lastRound && snapshot.phase === 'intro') lastRound = snapshot.round;
    lastSimPhase = snapshot.phase;

    if (currentMusicState === 'fight' || currentMusicState === 'fightHigh') {
      const intense = lowHp || anyVeil || (snapshot.timer ?? 60) <= 20;
      setMusicState(intense ? 'fightHigh' : 'fight');
    }
  }

  function setVolume(bus, value) {
    const v = Math.max(0, Math.min(1, Number(value)));
    if (Number.isNaN(v)) return;
    if (bus in volumes) {
      volumes[bus] = v;
      saveVolumes(volumes);
      applyVolumes();
    }
  }

  function toggleMute() {
    volumes.muted = !volumes.muted;
    saveVolumes(volumes);
    applyVolumes();
    return volumes.muted;
  }

  function getBeat() {
    const frac = (musicClock * (128 / 60)) % 1;
    return Math.pow(1 - frac, 3);
  }

  function dispose() {
    stopMusicHandles();
    stopCrowdBed();
    setVeilLoop(false);
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
      initialized = false;
    }
  }

  return {
    init,
    preload,
    onEvent,
    update,
    playUi,
    playVoice,
    setMusicState,
    setVolume,
    getVolumes: () => ({ ...volumes }),
    toggleMute,
    isMuted: () => volumes.muted,
    getBeat,
    dispose,
  };
}