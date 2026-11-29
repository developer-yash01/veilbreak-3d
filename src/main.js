// VEILBREAK 3D — Application entry point wiring Three.js renderer, sim.js, AI, Audio, HUD, and Menus

import * as THREE from 'three';
import { createSim } from './core/sim.js';
import { createInput } from './core/input.js';
import { createAI } from './ai/ai.js';
import { createAudio } from './audio/audio.js';
import { createMenus } from './ui/menus.js';
import { createHud } from './ui/hud.js';
import { createStage } from './render/stage.js';
import { createVfx } from './render/vfx.js';
import { createCameraRig } from './render/camera.js';
import { Fighter3D, preloadAll } from './render/fighter3d.js';
import { createFighterPortrait } from './render/textures.js';
import { FIGHTERS, getFighter } from './config/fighters.js';
import { MAPS, getMap } from './config/maps.js';
import { MOVES, TUNING } from './config/moves.js';
import { CHARACTERS_VISUAL } from './config/characters_visual.js';

const canvasEl = document.getElementById('game-canvas');
const hudContainer = document.getElementById('hud');
const menuContainer = document.getElementById('menu');

const renderer = new THREE.WebGLRenderer({
  canvas: canvasEl,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 140);
camera.position.set(0, 2.35, 7.6);

const audio = createAudio();
const input = createInput();
const cameraRig = createCameraRig(camera);

let stage = createStage(scene, renderer, 'monsoon');
let vfx = createVfx(scene);
let fighterViews = [null, null];

let sim = null;
let aiRight = null;
let currentConfig = null;
let matchActive = false;
let matchEndTimer = 0;
let pendingMatchEndPayload = null;
let latestSnapshot = null;
const fighterPortraits = new Map();

function loadFighterPortrait(fighter) {
  const rawBase = import.meta.env?.BASE_URL ?? '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const realUrl = `${base}assets/ui/portraits/${fighter.id}.jpg`;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0) resolve(realUrl);
      else resolve(createFighterPortrait(fighter, CHARACTERS_VISUAL[fighter.id]));
    };
    img.onerror = () => {
      resolve(createFighterPortrait(fighter, CHARACTERS_VISUAL[fighter.id]));
    };
    img.src = realUrl;
  });
}

function disposeFighters() {
  for (let i = 0; i < 2; i++) {
    if (fighterViews[i]) {
      scene.remove(fighterViews[i].group);
      fighterViews[i].dispose();
      fighterViews[i] = null;
    }
  }
}

function rebuildStage(mapId) {
  if (vfx) {
    vfx.dispose();
    vfx = null;
  }
  if (stage) {
    stage.dispose();
    stage = null;
  }
  stage = createStage(scene, renderer, mapId);
  vfx = createVfx(scene);
}

const hud = createHud(hudContainer, {
  moves: MOVES,
  audio,
  onResume: () => {
    audio.init();
    if (matchActive) audio.setMusicState('fight');
  },
  onQuit: () => {
    matchActive = false;
    matchEndTimer = 0;
    pendingMatchEndPayload = null;
    disposeFighters();
    sim = null;
    latestSnapshot = null;
    hud.setVisible(false);
    hud.setPaused(false);
    hud.setTrainingMode(false);
    cameraRig.reset();
    audio.setMusicState('menu');
    menus.showScreen('mode');
  },
});

const menus = createMenus(menuContainer, {
  fighters: FIGHTERS,
  maps: MAPS,
  audio,
  onStartMatch: async (cfg) => {
    await startMatch(cfg);
  },
});

async function startMatch(cfg) {
  audio.init();
  currentConfig = { ...cfg };
  matchActive = true;
  matchEndTimer = 0;
  pendingMatchEndPayload = null;

  menus.hideAll();
  hud.setPaused(false);
  hud.setVisible(true);
  hud.setTrainingMode(cfg.mode === 'training');
  hud.resetMatchStats();
  cameraRig.reset();

  const f0Def = getFighter(cfg.p0Id);
  const f1Def = getFighter(cfg.p1Id);
  hud.setFightersMeta(f0Def, f1Def);

  rebuildStage(cfg.mapId);
  disposeFighters();

  const v0 = await Fighter3D.load(THREE, f0Def, 0);
  const v1 = await Fighter3D.load(THREE, f1Def, 1);
  fighterViews = [v0, v1];
  scene.add(v0.group);
  scene.add(v1.group);

  const p0Url = fighterPortraits.get(f0Def.id) || v0.renderPortrait(128) || createFighterPortrait(f0Def, CHARACTERS_VISUAL[f0Def.id]);
  const p1Url = fighterPortraits.get(f1Def.id) || v1.renderPortrait(128) || createFighterPortrait(f1Def, CHARACTERS_VISUAL[f1Def.id]);
  if (p0Url) hud.setPortrait(0, p0Url);
  if (p1Url) hud.setPortrait(1, p1Url);

  const mapDef = getMap(cfg.mapId);
  const simMode = cfg.mode === 'training' ? 'training' : cfg.mode === 'versus' ? 'versus' : 'arcade';

  sim = createSim({
    mode: simMode,
    p0: f0Def.id,
    p1: f1Def.id,
    map: mapDef.id,
    seed: 1337,
  });

  aiRight = simMode === 'arcade'
    ? createAI({ side: 1, difficulty: cfg.difficulty || 'sharp', seed: 9001 })
    : null;

  latestSnapshot = sim.getSnapshot();
  audio.setMusicState('fight');
}

input.setPauseCallback(() => {
  if (!matchActive || menus.getScreen() !== 'none') return;
  const nextPaused = !hud.isPaused();
  hud.setPaused(nextPaused);
  if (nextPaused) audio.playUi('move');
  else audio.playUi('select');
});

input.setMuteCallback(() => {
  audio.init();
  audio.toggleMute();
});

function handleSimEvents(events) {
  if (!Array.isArray(events) || events.length === 0) return;
  for (const ev of events) {
    audio.onEvent(ev);
    hud.onEvent(ev);
    vfx.onEvent(ev);
    cameraRig.onEvent(ev);
    for (let i = 0; i < 2; i++) {
      if (fighterViews[i]) fighterViews[i].onEvent(ev);
    }

    if (ev.type === 'matchEnd' && !pendingMatchEndPayload) {
      const snap = sim ? sim.getSnapshot() : latestSnapshot;
      pendingMatchEndPayload = {
        winner: ev.side ?? snap?.winner ?? null,
        wins: snap?.wins ? [...snap.wins] : [0, 0],
        p0Id: currentConfig?.p0Id || 'tarek',
        p1Id: currentConfig?.p1Id || 'arjun',
        stats: hud.getMatchStats(),
      };
      matchEndTimer = 1.65;
    }
  }
}

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
});

const FIXED_DT = 1 / (TUNING.fps || 60);
let accumulator = 0;
let lastTime = performance.now();

function frame(now) {
  requestAnimationFrame(frame);

  const rawDt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.1);
  lastTime = now;

  const menuScreen = menus.getScreen();
  const paused = matchActive && hud.isPaused();

  if (matchActive && !paused && sim) {
    accumulator += rawDt;
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < 4) {
      const snapBefore = sim.getSnapshot();
      const [in0, in1] = input.getFrames(snapBefore);
      const p1Input = aiRight ? aiRight.getInput(snapBefore) : in1;

      const events = sim.step([in0, p1Input]);
      handleSimEvents(events);
      latestSnapshot = sim.getSnapshot();

      accumulator -= FIXED_DT;
      steps++;
    }

    if (pendingMatchEndPayload && matchEndTimer > 0) {
      matchEndTimer -= rawDt;
      if (matchEndTimer <= 0) {
        matchActive = false;
        hud.setVisible(false);
        hud.setTrainingMode(false);
        menus.showScreen('result', pendingMatchEndPayload);
        pendingMatchEndPayload = null;
      }
    }
  } else {
    input.getFrames(latestSnapshot);
  }

  const beat = audio.getBeat();
  const timeScale = latestSnapshot?.timeScale ?? 1;

  if (stage) stage.update(latestSnapshot, rawDt, beat);

  if (latestSnapshot?.fighters) {
    for (let i = 0; i < 2; i++) {
      const view = fighterViews[i];
      const sf = latestSnapshot.fighters[i];
      const opp = latestSnapshot.fighters[1 - i];
      if (view && sf) {
        view.update(sf, rawDt, timeScale, {
          opponent: opp,
          phase: latestSnapshot.phase,
          hitStop: (latestSnapshot.hitStop || 0) > 0,
        });
      }
    }
  }

  if (vfx) vfx.update(latestSnapshot, rawDt, beat);
  cameraRig.update(latestSnapshot, rawDt, menuScreen);

  hud.update(latestSnapshot, rawDt);
  audio.update(latestSnapshot, rawDt);

  renderer.render(scene, camera);
}

(async function boot() {
  menus.showScreen('loading');
  menus.setLoadingProgress(0.15, 'PREPARING FIGHTERS...');

  const allFighterIds = FIGHTERS.map((f) => f.id);
  await preloadAll(allFighterIds);
  menus.setLoadingProgress(0.45, 'LOADING PORTRAITS...');

  await Promise.all(FIGHTERS.map(async (f) => {
    const url = await loadFighterPortrait(f);
    if (url) {
      fighterPortraits.set(f.id, url);
      menus.setPortrait(f.id, url);
    }
  }));

  menus.setLoadingProgress(0.6, 'BUILDING AUDIO BANK...');
  await audio.preload((p) => {
    menus.setLoadingProgress(0.6 + p * 0.4, `LOADING AUDIO... ${Math.round(60 + p * 40)}%`);
  });

  menus.setLoadingProgress(1, 'READY');
  menus.showScreen('title');
  requestAnimationFrame(frame);
})();