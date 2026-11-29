// Deterministic 60Hz fighting game simulation engine (zero Math.random, zero Date.now)

import { FIGHTERS, getFighter } from '../config/fighters.js';
import { MAPS, getMap } from '../config/maps.js';
import { MOVES, TUNING } from '../config/moves.js';
import { applyAttackFrame, applyThrowFrame } from './combat.js';
import { runSpecial, activateVeil, triggerBurst } from './specials.js';

function normalizeMoves(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  return Object.entries(raw).map(([id, def]) => ({ id, ...def }));
}

const MOVE_LIST = normalizeMoves(MOVES);
const MOVE_BY_ID = new Map(MOVE_LIST.map((m) => [m.id, m]));

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

function getRulesForMode(mode) {
  if (mode === 'training') {
    return {
      readSystem: false,
      comboScaling: true,
      outOfBounds: false,
      roundTime: 99,
      roundsToWin: 99,
      infiniteHp: true,
    };
  }
  return {
    readSystem: true,
    comboScaling: true,
    outOfBounds: true,
    roundTime: TUNING.roundTime ?? 60,
    roundsToWin: TUNING.roundsToWin ?? 2,
    infiniteHp: false,
  };
}

export function createSim(opts = {}) {
  const mode = opts.mode || 'arcade';
  const rules = getRulesForMode(mode);

  const f0Def = getFighter(opts.p0 || FIGHTERS[0]?.id || 'tarek');
  const f1Def = getFighter(opts.p1 || FIGHTERS[1]?.id || FIGHTERS[0]?.id || 'arjun');
  const mapDef = getMap(opts.map || MAPS[0]?.id || 'monsoon');

  let rngState = ((opts.seed ?? 1337) >>> 0) || 1337;
  function nextRngFloat() {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const events = [];
  function emit(ev) {
    events.push(ev);
  }

  function makeFighter(side, def) {
    const maxHp = def.maxHp ?? TUNING.maxHp ?? 200;
    return {
      side,
      id: def.id,
      name: def.name || def.id,
      def,
      hp: maxHp,
      maxHp,
      momentum: 0,
      veil: false,
      veilTimer: 0,
      burstReady: true,
      burstCooldown: 0,
      pos: { x: side === 0 ? -2.1 : 2.1, y: 0, z: 0 },
      vel: { x: 0, y: 0, z: 0 },
      facing: side === 0 ? 1 : -1,
      state: 'idle',
      crouching: false,
      move: null,
      moveId: null,
      moveFrame: 0,
      moveDur: null,
      phase: null,
      hasHit: false,
      hitStop: 0,
      stunFrames: 0,
      hitKind: null,
      hitFlash: 0,
      armorHits: 0,
      dodgeCharges: TUNING.dodge?.maxCharges ?? 3,
      dodgeChargeTimer: 0,
      dodgeKind: null,
      dodgeFrame: 0,
      dodgeOrigin: null,
      dodgeTargetZ: 0,
      perfectDodgeWindow: 0,
      veilCounterReady: 0,
      comboCount: 0,
      comboDamage: 0,
      hist: [],
      staleCount: 0,
      decoy: null,
      _echo: null,
      specialCooldown: 0,
      requestSlowMo: 0,
      exposedMoveId: null,
      exposedTicks: 0,
      _dominoDone: false,
    };
  }

  let fighters = [makeFighter(0, f0Def), makeFighter(1, f1Def)];
  let round = 1;
  let wins = [0, 0];
  let timer = rules.roundTime;
  let frameCount = 0;
  let phase = 'intro';
  let phaseTimer = TUNING.introFrames ?? 55;
  let hitStop = 0;
  let timeScale = 1;
  let slowMoTimer = 0;
  let winner = null;
  let boundMargin = 0;
  let edgeShrink = [0, 0]; // [left, right] permanent per-side shrink for this round
  let faults = []; // { x, z, ttl, maxTtl, radius, ownerSide }

  const opp = (f) => fighters[f.side === 0 ? 1 : 0];
  const getMoveDef = (id) => MOVE_BY_ID.get(id) || MOVE_LIST[0];

  function getBoundsX() {
    const baseX = TUNING.bounds?.stageX ?? 6;
    let timeMargin = 0;
    if (rules.outOfBounds) {
      const shrinkTime = TUNING.bounds?.shrinkStartTime ?? 20;
      const remaining = Math.max(0, timer);
      const shrinkFactor = remaining < shrinkTime ? (shrinkTime - remaining) / shrinkTime : 0;
      timeMargin = shrinkFactor * (TUNING.bounds?.maxShrink ?? 2.2);
    }
    const leftMargin = timeMargin + edgeShrink[0];
    const rightMargin = timeMargin + edgeShrink[1];
    boundMargin = Math.max(leftMargin, rightMargin);
    return {
      minX: -Math.max(2.6, baseX - leftMargin),
      maxX: Math.max(2.6, baseX - rightMargin),
      leftMargin,
      rightMargin,
    };
  }

  function isInFault(f) {
    for (let i = 0; i < faults.length; i++) {
      const ft = faults[i];
      if (Math.hypot(f.pos.x - ft.x, f.pos.z - ft.z) <= ft.radius) return ft;
    }
    return null;
  }

  function triggerDominoCascade(dodger, attacker, move) {
    const cfg = TUNING.domino;
    if (!cfg || !cfg.enabled) return;
    if (attacker._dominoDone) return;
    attacker._dominoDone = true;

    const chain = [];

    // 1. READ chain: expose the attacker's dodged move
    const exposedId = move?.id || attacker.moveId || null;
    if (exposedId) {
      attacker.exposedMoveId = exposedId;
      attacker.exposedTicks = cfg.exposeTicks ?? 480;
    }
    chain.push('expose');
    emit({
      type: 'domino',
      step: 'expose',
      side: dodger.side,
      attackerSide: attacker.side,
      moveId: exposedId,
      pos: { ...attacker.pos, y: 1.4 },
    });

    // 2. ARENA chain: near wall -> shrink that side's boundary; mid-stage -> spawn Fault Line
    const bounds = getBoundsX();
    const edgeDist = cfg.edgeDist ?? 1.2;
    const nearLeft = attacker.pos.x <= 0 && (attacker.pos.x - bounds.minX) <= edgeDist;
    const nearRight = attacker.pos.x > 0 && (bounds.maxX - attacker.pos.x) <= edgeDist;

    let faultCenter = { x: attacker.pos.x, z: attacker.pos.z };
    if (nearLeft || nearRight) {
      const sideIdx = nearLeft ? 0 : 1;
      edgeShrink[sideIdx] += cfg.edgeShrink ?? 0.3;
      const newBounds = getBoundsX();
      const edgeX = sideIdx === 0 ? newBounds.minX : newBounds.maxX;
      faultCenter = { x: edgeX, z: attacker.pos.z };
      chain.push('edge');
      emit({
        type: 'domino',
        step: 'edge',
        side: dodger.side,
        edgeSide: sideIdx,
        pos: { x: edgeX, y: 1.0, z: attacker.pos.z },
      });
    } else {
      const maxFaults = cfg.maxFaults ?? 2;
      if (faults.length >= maxFaults) faults.shift();
      const fault = {
        x: attacker.pos.x,
        z: attacker.pos.z,
        ttl: cfg.faultTicks ?? 360,
        maxTtl: cfg.faultTicks ?? 360,
        radius: cfg.faultRadius ?? 1.0,
        ownerSide: dodger.side,
      };
      faults.push(fault);
      chain.push('fault');
      emit({
        type: 'domino',
        step: 'fault',
        side: dodger.side,
        pos: { x: fault.x, y: 0.1, z: fault.z },
      });
    }

    // 3. MOMENTUM / VEIL chain: in Veil -> fault/edge ERUPTS & launches A; out of Veil -> refund dodge + momentum
    if (dodger.veil) {
      // Remove any fault beneath attacker that just erupted
      const idx = faults.findIndex((ft) => Math.hypot(attacker.pos.x - ft.x, attacker.pos.z - ft.z) <= ft.radius);
      if (idx >= 0) faults.splice(idx, 1);

      attacker.state = 'launched';
      attacker.vel.y = cfg.eruptVelY ?? 0.38;
      attacker.vel.x = (sign(attacker.pos.x - dodger.pos.x) || dodger.facing || 1) * 0.14;
      attacker.stunFrames = 0;
      attacker.hitKind = 'launch';
      attacker.hitFlash = 8;
      // Combo scaling starts fresh for follow-up
      attacker.comboCount = 0;
      attacker.comboDamage = 0;
      const eruptStop = cfg.eruptHitstop ?? 10;
      attacker.hitStop = Math.max(attacker.hitStop, eruptStop);
      dodger.hitStop = Math.max(dodger.hitStop, eruptStop);

      chain.push('erupt');
      emit({
        type: 'domino',
        step: 'erupt',
        side: dodger.side,
        targetSide: attacker.side,
        strength: 'launch',
        pos: { x: faultCenter.x, y: 0.6, z: faultCenter.z },
      });
    } else {
      const maxC = TUNING.dodge?.maxCharges ?? 3;
      dodger.dodgeCharges = Math.min(maxC, dodger.dodgeCharges + (cfg.refundDodgeCharges ?? 1));
      dodger.momentum = Math.min(100, dodger.momentum + (cfg.refundMomentum ?? 10));
      chain.push('refund');
      emit({
        type: 'domino',
        step: 'refund',
        side: dodger.side,
        pos: { ...dodger.pos, y: 1.0 },
      });
    }

    // 4. Summary event for UI / HUD / Audio / VFX
    emit({
      type: 'domino',
      side: dodger.side,
      attackerSide: attacker.side,
      chain,
      depth: chain.length,
      pos: { x: attacker.pos.x, y: 1.5, z: attacker.pos.z },
      facing: dodger.facing,
    });
  }

  function resetRound(nextRoundNum, keepWins = true) {
    round = nextRoundNum;
    if (!keepWins) wins = [0, 0];
    timer = rules.roundTime;
    phase = 'intro';
    phaseTimer = TUNING.introFrames ?? 55;
    hitStop = 0;
    timeScale = 1;
    slowMoTimer = 0;
    boundMargin = 0;
    edgeShrink = [0, 0];
    faults = [];
    fighters = [makeFighter(0, f0Def), makeFighter(1, f1Def)];
  }

  function calcDmg(atk, def, mv, counter, ignoreScale) {
    let d = mv.dmg ?? 10;
    const spdStat = atk.def?.stats?.spd ?? 3;
    const pwrStat = atk.def?.stats?.pwr ?? 3;
    d *= 0.88 + pwrStat * 0.05 + (spdStat - 3) * 0.015;
    if (atk.veil) d *= TUNING.momentum?.veilDmgMul ?? TUNING.veil?.dmgMul ?? 1.15;
    if (rules.readSystem && atk.staleCount >= (TUNING.read?.staleAt ?? 2)) d *= TUNING.read?.staleDmgMul ?? 0.7;
    if (TUNING.domino?.enabled && atk.exposedTicks > 0 && mv.id === atk.exposedMoveId) {
      d *= TUNING.domino.exposeDmgMul ?? 0.6;
    }
    if (!ignoreScale && rules.comboScaling) {
      const table = TUNING.combo?.scale || [1, 0.85, 0.7, 0.58, 0.48];
      const idx = Math.min(def.comboCount || 0, table.length - 1);
      d *= table[idx];
    }
    if (counter) d *= TUNING.counterHit?.dmgMul ?? 1.25;
    return Math.max(1, Math.round(d));
  }

  function startMove(f, move, entry = 'neutral') {
    const o = opp(f);
    if (f.state === 'dodge') {
      f.dodgeKind = null;
      f.dodgeFrame = 0;
      f.dodgeOrigin = null;
    }
    if (Math.abs(o.pos.x - f.pos.x) > 0.05) {
      f.facing = sign(o.pos.x - f.pos.x) || f.facing;
    }
    f.hist.push(move.id);
    const winLen = TUNING.read?.window ?? 3;
    if (f.hist.length > winLen) f.hist.shift();
    const cnt = f.hist.filter((id) => id === move.id).length;
    const staleAt = TUNING.read?.staleAt ?? 2;
    const recoveryAt = TUNING.read?.recoveryAt ?? 3;
    f.staleCount = rules.readSystem && cnt >= staleAt ? cnt : 0;
    let recBonus = rules.readSystem && cnt >= recoveryAt ? (TUNING.read?.recoveryBonus ?? 6) : 0;
    if (TUNING.domino?.enabled && f.exposedTicks > 0 && move.id === f.exposedMoveId) {
      recBonus += TUNING.domino.exposeRecBonus ?? 8;
    }

    f.state = 'attack';
    f.crouching = false;
    f.move = move;
    f.moveId = move.id;
    f.moveFrame = 1;
    f.moveDur = {
      startup: move.startup ?? 10,
      active: move.special ? Math.max(1, move.active ?? 0) : (move.active ?? 3),
      recovery: (move.recovery ?? 14) + recBonus,
    };
    f.phase = 'startup';
    f.hasHit = false;
    f._dominoDone = false;
    f.armorHits = (move.armor || (move.armorHits ?? 0) > 0) ? (move.armorHits ?? 1) : 0;
    f.vel.x = (move.lunge ?? 0) * f.facing * 0.08;
    f.vel.z = 0;

    emit({
      type: 'attackStart',
      side: f.side,
      moveId: move.id,
      entry,
      pos: { ...f.pos, y: f.pos.y + 1.2 },
      facing: f.facing,
    });
  }

  function startDodge(f, kind, dirZ) {
    const maxC = TUNING.dodge?.maxCharges ?? 3;
    if (f.dodgeCharges <= 0) return false;
    f.dodgeCharges -= 1;
    f.state = 'dodge';
    f.crouching = false;
    f.move = null;
    f.moveId = null;
    f.moveFrame = 0;
    f.moveDur = null;
    f.phase = null;
    f.dodgeKind = kind;
    f.dodgeFrame = 1;
    f.dodgeOrigin = { ...f.pos };
    f.dodgeTargetZ = dirZ;

    const o = opp(f);
    const oppAttacking = o.state === 'attack' && (o.phase === 'startup' || o.phase === 'active');
    const remFrames = o.moveDur
      ? Math.max(0, (o.moveDur.startup || 0) - (o.moveFrame || 0))
      : 99;

    let dodgeTiming = null;
    if (oppAttacking) {
      if (remFrames >= 2 && remFrames <= 9) {
        dodgeTiming = 'perfect';
        f.perfectDodgeWindow = TUNING.dodge?.perfectWindow ?? 14;
        f.veilCounterReady = TUNING.dodge?.veilCounterWindow ?? 24;
        f.momentum = Math.min(100, f.momentum + (TUNING.dodge?.perfectMomentum ?? 20));
        slowMoTimer = Math.max(slowMoTimer, 0.22);
        emit({
          type: 'perfectDodge',
          side: f.side,
          dodgeKind: kind,
          pos: { ...f.pos, y: f.pos.y + 1.1 },
          facing: f.facing,
        });
        triggerDominoCascade(f, o, o.move);
      } else if (remFrames > 9) {
        dodgeTiming = 'early';
      } else {
        dodgeTiming = 'late';
      }
    }

    emit({
      type: 'dodge',
      side: f.side,
      dodgeKind: kind,
      dodgeTiming,
      pos: { ...f.pos, y: f.pos.y + 0.6 },
      facing: f.facing,
    });
    return true;
  }

  function normalizeInput(raw) {
    if (!raw) {
      return { moveX: 0, moveZ: 0, crouch: false, punch: false, kick: false, grab: false, dodge: false, special: false, burst: false };
    }
    const p = raw.pressed || {};
    return {
      moveX: raw.moveX ?? 0,
      moveZ: raw.dirZ ?? raw.moveZ ?? 0,
      crouch: Boolean(raw.crouch),
      punch: Boolean(p.punch ?? raw.punch),
      kick: Boolean(p.kick ?? raw.kick),
      grab: Boolean(p.grab ?? raw.grab),
      dodge: Boolean(p.dodge ?? raw.dodge),
      special: Boolean(p.special ?? raw.special),
      burst: Boolean(p.burst ?? raw.burst),
    };
  }

  function selectMoveFromInput(f, inp) {
    if (inp.special && (f.specialCooldown <= 0 || f.veil)) {
      const spMove = MOVE_BY_ID.get(`special_${f.id}`) || MOVE_BY_ID.get('special') || {
        id: 'special',
        name: 'Special',
        startup: 12,
        active: 4,
        recovery: 16,
        dmg: 18,
        hitstun: 18,
        blockstun: 10,
        hitstop: 7,
        strength: 'heavy',
        range: 1.85,
        level: 'mid',
      };
      return { move: spMove, isSpecial: true };
    }
    if (f.veilCounterReady > 0 && (inp.punch || inp.kick)) {
      f.veilCounterReady = 0;
      const vc = MOVE_BY_ID.get('veil_counter') || {
        id: 'veil_counter',
        name: 'Veil Counter',
        startup: 6,
        active: 4,
        recovery: 12,
        dmg: 22,
        hitstun: 20,
        blockstun: 10,
        hitstop: 8,
        strength: 'heavy',
        range: 1.75,
        level: 'mid',
      };
      return { move: vc, isSpecial: false };
    }
    if (inp.grab) {
      return { move: getMoveDef('grab'), isSpecial: false };
    }
    // inp.moveX is facing-relative (+1 = forward toward opponent, -1 = backward)
    const fwd = (inp.moveX || 0) > 0.25;
    if (inp.punch) {
      if (f.crouching || inp.crouch) return { move: getMoveDef('uppercut'), isSpecial: false };
      if (fwd) return { move: getMoveDef('hook'), isSpecial: false };
      return { move: getMoveDef('jab'), isSpecial: false };
    }
    if (inp.kick) {
      if (f.crouching || inp.crouch) return { move: getMoveDef('lowkick'), isSpecial: false };
      if (fwd) return { move: getMoveDef('roundhouse'), isSpecial: false };
      return { move: getMoveDef('kick'), isSpecial: false };
    }
    return null;
  }

  function stepFighter(f, inp) {
    const o = opp(f);
    const safeInp = normalizeInput(inp);

    if (f.perfectDodgeWindow > 0) f.perfectDodgeWindow -= 1;
    if (f.veilCounterReady > 0) f.veilCounterReady -= 1;
    if (f.hitFlash > 0) f.hitFlash -= 1;
    if (f.specialCooldown > 0) f.specialCooldown -= 1;
    if (f.exposedTicks > 0) {
      f.exposedTicks -= 1;
      if (f.exposedTicks === 0) f.exposedMoveId = null;
    }
    if (f.burstCooldown > 0) {
      f.burstCooldown -= 1;
      if (f.burstCooldown === 0) f.burstReady = true;
    }

    // Nyxara decoy lifetime
    if (f.decoy && f.decoy.active) {
      f.decoy.timer -= 1;
      if (f.decoy.timer <= 0) f.decoy.active = false;
    }

    // Arjun delayed echo strike
    if (f._echo) {
      f._echo.timer -= 1;
      f._echo.ttl = f._echo.timer;
      if (f._echo.timer <= 0) {
        const echo = f._echo;
        f._echo = null;
        const dist = Math.hypot(echo.pos.x - o.pos.x, echo.pos.z - o.pos.z);
        const range = (echo.range ?? 1.1) * 1.25;
        if (dist <= range && o.state !== 'dodge' && o.state !== 'ko') {
          const isBlocked = o.state === 'guard' || o.state === 'blockstun';
          if (isBlocked) {
            o.state = 'blockstun';
            o.stunFrames = 6;
            o.hitKind = 'block';
            emit({
              type: 'block',
              side: o.side,
              moveId: echo.moveId,
              dmg: 0,
              strength: 'light',
              pos: { x: (echo.pos.x + o.pos.x) / 2, y: 1.2, z: (echo.pos.z + o.pos.z) / 2 },
              facing: echo.facing,
            });
          } else {
            o.hp -= echo.dmg;
            o.hitFlash = 4;
            o.state = 'hitstun';
            o.stunFrames = 10;
            o.hitKind = 'stagger';
            o.momentum = Math.min(100, o.momentum + 3);
            f.momentum = Math.min(100, f.momentum + 4);
            o.comboCount = (o.comboCount || 0) + 1;
            o.comboDamage = (o.comboDamage || 0) + echo.dmg;
            emit({
              type: 'hit',
              side: o.side,
              moveId: echo.moveId,
              dmg: echo.dmg,
              strength: 'light',
              pos: { x: (echo.pos.x + o.pos.x) / 2, y: 1.2, z: (echo.pos.z + o.pos.z) / 2 },
              facing: echo.facing,
            });
          }
        }
      }
    }

    // Dodge charge regeneration (50% slower while standing inside a Fault Line)
    const maxC = TUNING.dodge?.maxCharges ?? 3;
    const regenFrames = TUNING.dodge?.regenFrames ?? 90;
    if (f.dodgeCharges < maxC) {
      const regenStep = (TUNING.domino?.enabled && isInFault(f))
        ? (TUNING.domino.faultDodgeRegenMul ?? 0.5)
        : 1;
      f.dodgeChargeTimer += regenStep;
      if (f.dodgeChargeTimer >= regenFrames) {
        f.dodgeCharges += 1;
        f.dodgeChargeTimer = 0;
      }
    } else {
      f.dodgeChargeTimer = 0;
    }

    // Veil timer decay
    if (f.veil) {
      f.veilTimer -= 1;
      if (f.veilTimer <= 0) {
        f.veil = false;
        f.veilTimer = 0;
        f.momentum = 0;
        emit({ type: 'veilOff', side: f.side, pos: { ...f.pos, y: f.pos.y + 1.2 } });
      }
    }

    // Burst activation
    if (safeInp.burst && f.burstReady && !f.veil && f.momentum >= (TUNING.burst?.cost ?? 40)) {
      triggerBurst(f, o, { emit, nextRngFloat });
    }

    // Vertical / launch gravity physics
    if (f.state === 'launched' || f.pos.y > 0 || f.vel.y > 0) {
      f.pos.x += f.vel.x;
      f.pos.y += f.vel.y;
      f.pos.z += f.vel.z;
      f.vel.y -= TUNING.gravity ?? 0.022;
      f.vel.x *= 0.94;
      f.vel.z *= 0.92;
      if (f.pos.y <= 0) {
        f.pos.y = 0;
        f.vel.y = 0;
        f.vel.x = 0;
        f.vel.z = 0;
        if (f.state === 'launched') {
          f.state = rules.infiniteHp || f.hp > 0 ? 'down' : 'ko';
          f.stunFrames = rules.infiniteHp || f.hp > 0 ? 22 : 999;
          emit({
            type: 'knockdown',
            side: f.side,
            pos: { x: f.pos.x, y: 0.1, z: f.pos.z },
          });
        }
      }
      return;
    }

    // Stun / knockdown handling
    if (f.stunFrames > 0) {
      f.stunFrames -= 1;
      f.pos.x += f.vel.x;
      f.pos.z += f.vel.z;
      f.vel.x *= 0.85;
      f.vel.z *= 0.85;
      if (f.stunFrames === 0 && (rules.infiniteHp || f.hp > 0)) {
        if (f.state === 'down') {
          f.state = 'idle';
          f.hitKind = null;
          f.comboCount = 0;
          f.comboDamage = 0;
          emit({ type: 'getup', side: f.side, pos: { ...f.pos, y: f.pos.y + 0.5 } });
        } else if (f.state === 'hitstun' || f.state === 'blockstun' || f.state === 'thrown') {
          f.state = 'idle';
          f.hitKind = null;
          f.comboCount = 0;
          f.comboDamage = 0;
        }
      }
      return;
    }

    if (f.state === 'ko') {
      f.vel.x *= 0.85;
      f.pos.x += f.vel.x;
      return;
    }

    // Active dodge state
    if (f.state === 'dodge') {
      const dodgeDur = TUNING.dodge?.frames ?? 22;
      const spd = (TUNING.dodge?.speed ?? 5.5) / 60;
      if (f.dodgeKind === 'back') {
        f.pos.x -= f.facing * spd * 1.05;
      } else {
        const travelEnd = MOVES['dodge_' + f.dodgeKind]?.iframes?.[1] ?? 12;
        if (f.dodgeFrame <= travelEnd) {
          const dz = f.dodgeTargetZ || 1;
          f.pos.z += dz * spd;
        } else {
          // Ease back onto the opponent's lane during dodge recovery
          const rem = Math.max(1, dodgeDur - f.dodgeFrame + 1);
          f.pos.z += (o.pos.z - f.pos.z) / rem;
        }
      }
      f.dodgeFrame += 1;
      if (f.dodgeFrame >= dodgeDur) {
        f.state = 'idle';
        f.dodgeKind = null;
        f.dodgeFrame = 0;
        f.dodgeOrigin = null;
      }
      return;
    }

    // Active attack state
    if (f.state === 'attack' && f.move && f.moveDur) {
      // Zain feint dash optional follow-up (kick burst or grab throw)
      if (f.move.type === 'feint_dash' && (f.phase === 'active' || f.phase === 'recovery')) {
        if (safeInp.grab) {
          startMove(f, getMoveDef('grab'), 'feint');
          return;
        }
        if (safeInp.kick) {
          startMove(f, getMoveDef('kick'), 'feint');
          return;
        }
      }

      const { startup, active, recovery } = f.moveDur;
      if (f.moveFrame <= startup) {
        f.phase = 'startup';
      } else if (f.moveFrame <= startup + active) {
        f.phase = 'active';
      } else if (f.moveFrame <= startup + active + recovery) {
        f.phase = 'recovery';
      } else {
        f.state = 'idle';
        f.move = null;
        f.moveId = null;
        f.moveFrame = 0;
        f.moveDur = null;
        f.phase = null;
        return;
      }

      if (f.phase === 'active') {
        const specialType = f.move.type;
        const customSpecial =
          specialType === 'blink_decoy' ||
          specialType === 'parry' ||
          specialType === 'radial' ||
          specialType === 'feint_dash';

        if (f.move.id === 'grab') {
          applyThrowFrame(f, o, f.move, {
            emit,
            calcDmg: (a, d, m, c, ign) => calcDmg(a, d, m, c, ign),
            rules,
            isInFault,
          });
        } else if (!customSpecial) {
          applyAttackFrame(f, o, f.move, {
            emit,
            calcDmg: (a, d, m, c, ign) => calcDmg(a, d, m, c, ign),
            rules,
            nextRngFloat,
            onPerfectDodge: triggerDominoCascade,
            isInFault,
          });
        }
        if (f.move.id.startsWith('special') || f.moveId === 'special') {
          runSpecial(f, o, f.move, { emit, nextRngFloat });
        }
      }

      f.pos.x += f.vel.x;
      f.vel.x *= 0.82;
      f.moveFrame += 1;
      return;
    }

    // Neutral / movement / guard / dodge initiation
    if (Math.abs(o.pos.x - f.pos.x) > 0.05) {
      f.facing = sign(o.pos.x - f.pos.x) || f.facing;
    }

    const picked = selectMoveFromInput(f, safeInp);
    if (picked) {
      startMove(f, picked.move, picked.isSpecial ? 'special' : 'neutral');
      return;
    }

    if (safeInp.dodge) {
      const moveZ = safeInp.moveZ || 0;
      const moveX = safeInp.moveX || 0;
      if (Math.abs(moveZ) > 0.25) {
        if (startDodge(f, 'side', sign(moveZ))) return;
      } else if (moveX < -0.25) {
        if (startDodge(f, 'back', 0)) return;
      } else {
        if (startDodge(f, 'side', f.facing > 0 ? 1 : -1)) return;
      }
    }

    const holdingBack = (safeInp.moveX || 0) < -0.25;
    const crouching = Boolean(safeInp.crouch);
    f.crouching = crouching;

    const oppAttackingNear =
      o.state === 'attack' &&
      (o.phase === 'startup' || o.phase === 'active') &&
      Math.abs(o.pos.x - f.pos.x) <= (o.move?.range ?? 1.6) + 0.65;

    if (holdingBack && (oppAttackingNear || o.state === 'attack')) {
      f.state = 'guard';
      f.vel.x = 0;
      f.vel.z = 0;
      return;
    }

    const spdStat = f.def?.stats?.spd ?? 3;
    const baseSpd = ((TUNING.walkSpeed ?? 3.6) + (spdStat - 3) * 0.35) / 60;
    const vx = (safeInp.moveX || 0) * f.facing * baseSpd;
    let vz = (safeInp.moveZ || 0) * baseSpd * 0.82;
    if (!safeInp.moveZ && Math.abs(safeInp.moveX || 0) > 0.25 && Math.abs(o.pos.z - f.pos.z) > 0.02) {
      vz = clamp(o.pos.z - f.pos.z, -baseSpd * 0.7, baseSpd * 0.7);
    }

    if (Math.abs(vx) > 0.0005 || Math.abs(vz) > 0.0005) {
      f.state = crouching ? 'crouch' : 'walk';
      f.pos.x += vx;
      f.pos.z += vz;
      f.vel.x = vx;
      f.vel.z = vz;
    } else {
      f.state = crouching ? 'crouch' : 'idle';
      f.vel.x = 0;
      f.vel.z = 0;
    }
  }

  function resolveBodyPush() {
    const f0 = fighters[0];
    const f1 = fighters[1];
    if (f0.state === 'launched' || f1.state === 'launched' || f0.state === 'ko' || f1.state === 'ko') return;
    const minSep = TUNING.bodyRadius ?? 0.65;
    const dx = f1.pos.x - f0.pos.x;
    const dz = f1.pos.z - f0.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.0001 && dist < minSep) {
      const push = (minSep - dist) * 0.5;
      const nx = dx / dist;
      const nz = dz / dist;
      f0.pos.x -= nx * push;
      f0.pos.z -= nz * push;
      f1.pos.x += nx * push;
      f1.pos.z += nz * push;
    }
  }

  function clampToStage() {
    const { minX, maxX } = getBoundsX();
    const maxZ = TUNING.bounds?.stageZ ?? 3.4;
    for (const f of fighters) {
      if (f.pos.x < minX) {
        f.pos.x = minX;
        if (f.state === 'launched' && Math.abs(f.vel.x) > 0.08) {
          emit({ type: 'wallSplat', side: f.side, pos: { ...f.pos, y: Math.max(0.8, f.pos.y + 1.0) } });
          f.vel.x *= -0.35;
        }
      } else if (f.pos.x > maxX) {
        f.pos.x = maxX;
        if (f.state === 'launched' && Math.abs(f.vel.x) > 0.08) {
          emit({ type: 'wallSplat', side: f.side, pos: { ...f.pos, y: Math.max(0.8, f.pos.y + 1.0) } });
          f.vel.x *= -0.35;
        }
      }
      f.pos.z = clamp(f.pos.z, -maxZ, maxZ);
    }
  }

  function checkRoundEnd() {
    if (phase !== 'fight') return;
    const ko0 = !rules.infiniteHp && fighters[0].hp <= 0;
    const ko1 = !rules.infiniteHp && fighters[1].hp <= 0;
    const timeUp = timer <= 0;

    if (!ko0 && !ko1 && !timeUp) return;

    let roundWinner = null;
    if (ko0 && !ko1) roundWinner = 1;
    else if (ko1 && !ko0) roundWinner = 0;
    else if (fighters[0].hp > fighters[1].hp) roundWinner = 0;
    else if (fighters[1].hp > fighters[0].hp) roundWinner = 1;

    if (ko0) { fighters[0].state = 'ko'; fighters[0].stunFrames = 999; }
    if (ko1) { fighters[1].state = 'ko'; fighters[1].stunFrames = 999; }

    if (roundWinner === 0 || roundWinner === 1) {
      wins[roundWinner] += 1;
      fighters[roundWinner].state = 'win';
      emit({
        type: 'ko',
        side: ko0 ? 0 : ko1 ? 1 : 1 - roundWinner,
        pos: { ...fighters[roundWinner === 0 ? 1 : 0].pos, y: 1.1 },
      });
      emit({
        type: 'roundEnd',
        side: roundWinner,
        round,
        wins: [...wins],
      });
    } else {
      emit({ type: 'roundEnd', side: null, round, wins: [...wins] });
    }

    if (wins[0] >= rules.roundsToWin || wins[1] >= rules.roundsToWin) {
      winner = wins[0] >= rules.roundsToWin ? 0 : 1;
      phase = 'matchEnd';
      phaseTimer = 999;
      emit({
        type: 'matchEnd',
        side: winner,
        wins: [...wins],
      });
    } else {
      phase = 'roundEnd';
      phaseTimer = TUNING.roundEndFrames ?? 110;
    }
  }

  function step(inputs = []) {
    events.length = 0;
    frameCount += 1;

    if (slowMoTimer > 0) {
      slowMoTimer = Math.max(0, slowMoTimer - 1 / 60);
      timeScale = slowMoTimer > 0 ? 0.35 : 1;
    } else {
      timeScale = 1;
    }

    if (hitStop > 0) {
      hitStop -= 1;
      return events.splice(0, events.length);
    }

    if (phase === 'intro') {
      phaseTimer -= 1;
      if (phaseTimer <= 0) {
        phase = 'fight';
        emit({ type: 'roundStart', round });
      }
      return events.splice(0, events.length);
    }

    if (phase === 'roundEnd') {
      phaseTimer -= 1;
      if (phaseTimer <= 0) {
        resetRound(round + 1, true);
      }
      return events.splice(0, events.length);
    }

    if (phase === 'matchEnd') {
      return events.splice(0, events.length);
    }

    if (timer > 0) {
      timer = Math.max(0, timer - 1 / 60);
    }

    stepFighter(fighters[0], inputs[0]);
    stepFighter(fighters[1], inputs[1]);

    // Tick active Fault Line zones
    for (let i = faults.length - 1; i >= 0; i--) {
      faults[i].ttl -= 1;
      if (faults[i].ttl <= 0) faults.splice(i, 1);
    }

    for (const f of fighters) {
      if (f.requestSlowMo > 0) {
        slowMoTimer = Math.max(slowMoTimer, f.requestSlowMo);
        f.requestSlowMo = 0;
      }
      if (!f.veil && f.momentum >= 100 && !rules.infiniteHp) {
        activateVeil(f, { emit });
      }
      if (f.hitStop > 0) {
        hitStop = Math.max(hitStop, f.hitStop);
        f.hitStop = 0;
      }
    }

    resolveBodyPush();
    clampToStage();
    checkRoundEnd();

    return events.splice(0, events.length);
  }

  function getSnapshot() {
    const bounds = getBoundsX();
    const decoys = fighters
      .filter((f) => f.decoy && f.decoy.active)
      .map((f) => ({ side: f.side, pos: { ...f.decoy.pos } }));
    const echoes = fighters
      .filter((f) => f._echo)
      .map((f) => ({ side: f.side, pos: { ...f._echo.pos }, ttl: f._echo.ttl, range: f._echo.range }));

    return {
      tick: frameCount,
      frame: frameCount,
      mode,
      map: mapDef.id,
      round,
      wins: [...wins],
      timer,
      phase,
      winner,
      hitStop,
      timeScale,
      boundMargin,
      boundMarginLeft: bounds.leftMargin,
      boundMarginRight: bounds.rightMargin,
      hazards: {
        decoys,
        echoes,
        faults: faults.map((ft) => ({ x: ft.x, z: ft.z, ttl: ft.ttl, radius: ft.radius })),
      },
      fighters: fighters.map((f) => ({
        side: f.side,
        id: f.id,
        name: f.name,
        hp: f.hp,
        maxHp: f.maxHp,
        momentum: f.momentum,
        veil: f.veil,
        veilTimer: f.veilTimer,
        burstReady: f.burstReady && f.momentum >= (TUNING.burst?.cost ?? 40),
        pos: { ...f.pos },
        vel: { ...f.vel },
        facing: f.facing,
        state: f.state,
        crouch: f.crouching,
        moveId: f.moveId,
        moveFrame: f.moveFrame,
        moveDur: f.moveDur ? { ...f.moveDur } : null,
        phase: f.phase,
        hitKind: f.hitKind,
        hitFlash: f.hitFlash,
        dodgeCharges: f.dodgeCharges,
        dodgeChargeFrac: f.dodgeChargeTimer / Math.max(1, TUNING.dodge?.regenFrames ?? 90),
        dodgeKind: f.dodgeKind,
        dodgeFrame: f.dodgeFrame,
        comboCount: f.comboCount,
        staleCount: f.staleCount,
        specialCd: f.specialCooldown,
        counterWindow: f.veilCounterReady > 0,
        veilCounterReady: f.veilCounterReady > 0,
        exposedMoveId: f.exposedMoveId,
        exposedTicks: f.exposedTicks,
      })),
    };
  }

  return {
    step,
    getSnapshot,
    reset: () => resetRound(1, false),
    // Aliases for compatibility with consumers
    snapshot: getSnapshot,
    tick: step,
    events: () => [],
  };
}