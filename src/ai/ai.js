// VEILBREAK 3D — Agent F: Adaptive fighting-game AI (Chill / Sharp / Master)
// Purely reads snapshot; outputs InputFrame matching 00_OVERVIEW_AND_CONTRACT.md.
// Deterministic via seeded PRNG (no Math.random).

import { FIGHTERS, statMods } from '../config/fighters.js';
import { MOVES, TUNING } from '../config/moves.js';

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PROFILES = {
  chill: {
    reactionDelay: 12,
    decisionGap: 18,
    guardRate: 0.42,
    lowGuardRate: 0.35,
    dodgeRate: 0.22,
    pdTargetRate: 0.25,
    spamPunishRate: 0.35,
    counterFollowRate: 0.55,
    whiffPunishRate: 0.3,
    throwTechRate: 0.12,
    burstRate: 0.25,
    specialRate: 0.28,
    juggleRate: 0.35,
    aggression: 0.46,
    trackDodgeRate: 0.3,
    idlePauseChance: 0.22,
  },
  sharp: {
    reactionDelay: 6,
    decisionGap: 10,
    guardRate: 0.72,
    lowGuardRate: 0.65,
    dodgeRate: 0.58,
    pdTargetRate: 0.68,
    spamPunishRate: 0.85,
    counterFollowRate: 0.92,
    whiffPunishRate: 0.72,
    throwTechRate: 0.45,
    burstRate: 0.75,
    specialRate: 0.58,
    juggleRate: 0.78,
    aggression: 0.62,
    trackDodgeRate: 0.72,
    idlePauseChance: 0.06,
  },
  master: {
    reactionDelay: 3,
    decisionGap: 6,
    guardRate: 0.88,
    lowGuardRate: 0.84,
    dodgeRate: 0.82,
    pdTargetRate: 0.92,
    spamPunishRate: 0.97,
    counterFollowRate: 0.99,
    whiffPunishRate: 0.92,
    throwTechRate: 0.78,
    burstRate: 0.92,
    specialRate: 0.78,
    juggleRate: 0.95,
    aggression: 0.7,
    trackDodgeRate: 0.9,
    idlePauseChance: 0.01,
  },
};

function blankInput(moveX = 0, crouch = false, dirZ = 0, action = null) {
  const pressed = {
    punch: false, kick: false, grab: false, dodge: false, special: false, burst: false,
  };
  if (action && action in pressed) pressed[action] = true;
  return {
    moveX,
    crouch,
    dirZ,
    pressed,
    held: { ...pressed },
  };
}

export function createAI({ side = 1, difficulty = 'sharp', seed = 42 } = {}) {
  const prof = PROFILES[difficulty] || PROFILES.sharp;
  let rng = mulberry32(seed + side * 7919);

  // Rolling observation memory (derived purely from snapshot)
  let oppMoveHistory = [];
  let lastOppMoveKey = '';
  let oppDodgeCount = 0;
  let oppGuardTicks = 0;
  let lastOppState = 'idle';

  // Defense reaction lock per incoming enemy attack
  let reactKey = '';
  let reactPlan = null;

  // Neutral cadence state
  let cooldown = 0;
  let walkHold = 0;
  let walkDir = 0;
  let zainFollowSent = false;

  function reset() {
    rng = mulberry32(seed + side * 7919);
    oppMoveHistory = [];
    lastOppMoveKey = '';
    oppDodgeCount = 0;
    oppGuardTicks = 0;
    lastOppState = 'idle';
    reactKey = '';
    reactPlan = null;
    cooldown = 0;
    walkHold = 0;
    walkDir = 0;
    zainFollowSent = false;
  }

  function effectiveRange(fighter, moveId) {
    const mv = MOVES[moveId];
    if (!mv || !mv.range) return 1.0;
    const cfg = FIGHTERS[fighter.id];
    const add = cfg ? statMods(cfg.stats).rangeAdd : 0;
    return mv.range + add;
  }

  function observeOpponent(opp, tick) {
    if (opp.state === 'guard' || opp.state === 'blockstun') {
      oppGuardTicks = Math.min(120, oppGuardTicks + 1);
    } else if (oppGuardTicks > 0) {
      oppGuardTicks = Math.max(0, oppGuardTicks - 2);
    }

    if (opp.state === 'dodge' && lastOppState !== 'dodge') {
      oppDodgeCount = Math.min(6, oppDodgeCount + 1);
    } else if (tick % 90 === 0 && oppDodgeCount > 0) {
      oppDodgeCount--;
    }

    if (opp.state === 'attack' && opp.moveId && opp.moveFrame <= 2) {
      const key = `${opp.moveId}:${tick - opp.moveFrame}`;
      if (key !== lastOppMoveKey) {
        lastOppMoveKey = key;
        oppMoveHistory.push(opp.moveId);
        if (oppMoveHistory.length > 6) oppMoveHistory.shift();
      }
    }
    lastOppState = opp.state;
  }

  function isOpponentSpamming(opp) {
    if ((opp.staleCount || 0) >= 2) return true;
    if (oppMoveHistory.length < 2) return false;
    const last = oppMoveHistory[oppMoveHistory.length - 1];
    let repeats = 0;
    for (let i = oppMoveHistory.length - 1; i >= Math.max(0, oppMoveHistory.length - 3); i--) {
      if (oppMoveHistory[i] === last) repeats++;
    }
    return repeats >= 2;
  }

  function resolveOppTrack(opp, mv) {
    const cfg = FIGHTERS[opp.id];
    if (mv.trackBySidePref && cfg && cfg.sidePref === 'far' && mv.trackAlt) return mv.trackAlt;
    return mv.track || null;
  }

  function planDefense(me, opp, dist, tick) {
    const mv = opp.moveId ? MOVES[opp.moveId] : null;
    if (!mv || !opp.moveDur) return { kind: 'none', triggerAt: 0, dirZ: 0 };

    const threatRange = effectiveRange(opp, mv.id) + 0.35;
    if (dist > threatRange && mv.type !== 'feint_dash') return { kind: 'none', triggerAt: 0, dirZ: 0 };

    const startup = opp.moveDur.startup || mv.startup || 12;
    const spamming = isOpponentSpamming(opp);
    const track = resolveOppTrack(opp, mv);
    const isHoming = track === 'both' || mv.type === 'radial';
    const isThrow = mv.level === 'throw';
    const isLow = mv.level === 'low';
    const isGuardBreak = Boolean(mv.guardBreak || mv.hitsGuard);

    // Choose safe sidestep direction (away from stage Z edge and opposite single-side Hook tracking)
    let safeDirZ = me.pos.z > 0.5 ? -1 : me.pos.z < -0.5 ? 1 : (rng() < 0.5 ? 1 : -1);
    if (track === 'near') safeDirZ = -1;
    if (track === 'far') safeDirZ = 1;

    // 1. Soraia Prism Wall parry against linear/telegraphed mid attacks
    if (
      me.id === 'soraia' &&
      me.specialCd === 0 &&
      mv.level === 'mid' &&
      !isThrow &&
      startup >= 12 &&
      rng() < prof.specialRate * 0.75
    ) {
      return { kind: 'parry', triggerAt: Math.max(prof.reactionDelay, startup - 8), dirZ: 0 };
    }

    // 2. Against telegraphed guard-breaks, sidestep for Perfect Dodge
    if (isGuardBreak && me.dodgeCharges > 0) {
      const targetFrame = Math.max(prof.reactionDelay, startup - 5);
      return { kind: 'sidestep', triggerAt: targetFrame, dirZ: safeDirZ };
    }

    // 3. Against throws: sidestep or backdash
    if (isThrow) {
      if (me.dodgeCharges > 0 && rng() < Math.max(prof.dodgeRate, 0.5)) {
        const useSide = rng() < 0.65;
        return {
          kind: useSide ? 'sidestep' : 'backdash',
          triggerAt: Math.max(prof.reactionDelay, startup - 5),
          dirZ: useSide ? safeDirZ : 0,
        };
      }
      return { kind: 'interrupt', triggerAt: prof.reactionDelay, dirZ: 0 };
    }

    // 4. Against homing roundhouse: backdash or fast jab interrupt or guard
    if (isHoming) {
      if (dist <= effectiveRange(me, 'jab') + 0.05 && startup >= 20 && rng() < 0.45) {
        return { kind: 'interrupt', triggerAt: prof.reactionDelay, dirZ: 0 };
      }
      const bound = TUNING.bounds.stageX - 0.8;
      const roomBehind = Math.abs(me.pos.x - me.facing * 1.5) < bound;
      if (me.dodgeCharges > 0 && roomBehind && rng() < prof.dodgeRate * 0.65) {
        return { kind: 'backdash', triggerAt: Math.max(prof.reactionDelay, startup - 6), dirZ: 0 };
      }
      return { kind: rng() < prof.guardRate ? 'guard' : 'none', triggerAt: prof.reactionDelay, dirZ: 0 };
    }

    // 5. Anti-spam & timing-based Perfect Dodge sidestep
    const wantDodgeProb = spamming ? prof.spamPunishRate : prof.dodgeRate;
    if (me.dodgeCharges > 0 && startup >= prof.reactionDelay + 2 && rng() < wantDodgeProb) {
      const aimOffset = rng() < prof.pdTargetRate ? 5 : (rng() < 0.5 ? 8 : 2);
      const triggerAt = Math.max(prof.reactionDelay, startup - aimOffset);
      return { kind: 'sidestep', triggerAt, dirZ: safeDirZ };
    }

    // 6. Fallback to proper guard (low vs mid)
    if (isLow) {
      return { kind: rng() < prof.lowGuardRate ? 'crouchGuard' : 'guard', triggerAt: prof.reactionDelay, dirZ: 0 };
    }
    return { kind: rng() < prof.guardRate ? 'guard' : 'none', triggerAt: prof.reactionDelay, dirZ: 0 };
  }

  function pickSpecial(me, opp, dist, nearMyWall) {
    if (me.specialCd > 0 && !me.veil) return false;
    if (rng() > prof.specialRate) return false;

    switch (me.id) {
      case 'tarek':
        return dist >= 0.9 && dist <= 1.35 && (oppGuardTicks > 18 || rng() < 0.45);
      case 'zain':
        return dist >= 1.55 && dist <= 3.1;
      case 'dorian':
        return dist <= 1.75 && (nearMyWall || oppGuardTicks > 15 || rng() < 0.45);
      case 'arjun':
        return dist >= 0.85 && dist <= 1.2;
      case 'nyxara':
        return (dist >= 1.2 && dist <= 2.7) || (nearMyWall && dist <= 2.4);
      case 'soraia':
        return dist <= 1.35 && opp.state === 'walk' && rng() < 0.25;
      default:
        return false;
    }
  }

  function getInput(snapshot) {
    if (!snapshot || snapshot.phase !== 'fight' || !snapshot.fighters || snapshot.fighters.length < 2) {
      return blankInput();
    }

    const me = snapshot.fighters[side];
    const opp = snapshot.fighters[1 - side];
    if (!me || !opp) return blankInput();

    const tick = snapshot.tick || 0;
    observeOpponent(opp, tick);

    const dist = Math.hypot(opp.pos.x - me.pos.x, opp.pos.z - me.pos.z);
    const bound = TUNING.bounds.stageX - (snapshot.boundMargin || 0);
    const myWallDist = bound - Math.abs(me.pos.x);
    const nearMyWall = myWallDist < 1.35;
    const outsideOOB = Math.abs(me.pos.x) > bound - 0.15;

    // 0. Zain Drift Feint follow-up (Kick or Grab mixup inside active dash window)
    if (me.id === 'zain' && me.state === 'attack' && me.moveId === 'special_zain') {
      if (me.phase === 'active' && !zainFollowSent && me.moveFrame >= 8 && dist <= 1.35) {
        zainFollowSent = true;
        const chooseGrab = oppGuardTicks > 12 || rng() < 0.45;
        return blankInput(0, false, 0, chooseGrab ? 'grab' : 'kick');
      }
      return blankInput();
    } else {
      zainFollowSent = false;
    }

    // 1. Throw tech while grabbed
    if (me.state === 'thrown') {
      if (rng() < prof.throwTechRate * 0.14) {
        return blankInput(0, false, 0, 'grab');
      }
      return blankInput();
    }

    // 2. Veil Burst escape when getting comboed in hitstun
    if (me.state === 'hitstun' || me.state === 'blockstun') {
      const pressure = opp.comboCount >= 2 || me.hp < me.maxHp * 0.45 || nearMyWall;
      if (me.state === 'hitstun' && me.burstReady && pressure && rng() < prof.burstRate * 0.18) {
        return blankInput(0, false, 0, 'burst');
      }
      return blankInput(-1, opp.crouching);
    }

    // 3. Guaranteed Veil Counter immediately after Perfect Dodge
    if (me.counterWindow && dist <= effectiveRange(me, 'veil_counter') + 0.55) {
      if (rng() < prof.counterFollowRate) {
        return blankInput(0, false, 0, 'punch');
      }
    }

    // Cannot act while already committed to attack/dodge/launched/down/ko
    if (me.state !== 'idle' && me.state !== 'walk' && me.state !== 'crouch' && me.state !== 'guard') {
      return blankInput();
    }

    // 4. Urgent: walk back inside shrinking Out Of Bounds zone
    if (outsideOOB) {
      const towardCenter = me.pos.x > 0 ? -1 : 1;
      const moveX = towardCenter * me.facing;
      return blankInput(moveX, false, 0, null);
    }

    // 5. Threat check: incoming Arjun delayed echo
    const echoes = snapshot.hazards?.echoes || [];
    for (let i = 0; i < echoes.length; i++) {
      const ec = echoes[i];
      if (ec.side !== side && ec.ttl <= 6 && ec.ttl >= 1) {
        const edist = Math.hypot(me.pos.x - ec.pos.x, me.pos.z - ec.pos.z);
        if (edist <= (ec.range || 1.2) + 0.35) {
          if (me.dodgeCharges > 0 && ec.ttl <= 5 && rng() < prof.dodgeRate) {
            const dz = me.pos.z > 0 ? -1 : 1;
            return blankInput(0, false, dz, 'dodge');
          }
          return blankInput(-1, false, 0, null);
        }
      }
    }

    // 6. Reactive defense against opponent's active/startup attack
    if (opp.state === 'attack' && opp.moveId && (opp.phase === 'startup' || opp.phase === 'active')) {
      const key = `${opp.moveId}:${tick - opp.moveFrame}`;
      if (key !== reactKey) {
        reactKey = key;
        reactPlan = planDefense(me, opp, dist, tick);
      }

      if (reactPlan && reactPlan.kind !== 'none' && opp.moveFrame >= reactPlan.triggerAt) {
        if (reactPlan.kind === 'sidestep' && opp.phase === 'startup') {
          const dz = reactPlan.dirZ || 1;
          reactPlan.kind = 'done';
          return blankInput(0, false, dz, 'dodge');
        }
        if (reactPlan.kind === 'backdash' && opp.phase === 'startup') {
          reactPlan.kind = 'done';
          return blankInput(-1, false, 0, 'dodge');
        }
        if (reactPlan.kind === 'parry' && opp.phase === 'startup') {
          reactPlan.kind = 'done';
          return blankInput(0, false, 0, 'special');
        }
        if (reactPlan.kind === 'interrupt' && opp.phase === 'startup') {
          reactPlan.kind = 'done';
          return blankInput(0, false, 0, 'punch');
        }
        if (reactPlan.kind === 'crouchGuard') {
          return blankInput(-1, true, 0, null);
        }
        if (reactPlan.kind === 'guard') {
          return blankInput(-1, false, 0, null);
        }
      }
    } else {
      reactKey = '';
      reactPlan = null;
    }

    // 7. Juggle follow-up when opponent is launched in air
    if (opp.state === 'launched' && dist <= effectiveRange(me, 'kick') + 0.15 && rng() < prof.juggleRate) {
      if (dist <= effectiveRange(me, 'jab')) return blankInput(0, false, 0, 'punch');
      return blankInput(0, false, 0, 'kick');
    }

    // 8. Whiff punish opponent stuck in recovery
    if (opp.state === 'attack' && opp.phase === 'recovery' && opp.moveDur) {
      const rem = opp.moveDur.startup + opp.moveDur.active + opp.moveDur.recovery - opp.moveFrame;
      if (rem >= 13 && rng() < prof.whiffPunishRate) {
        if (rem >= 19 && dist <= effectiveRange(me, 'uppercut')) {
          return blankInput(0, true, 0, 'punch');
        }
        if (dist <= effectiveRange(me, 'hook')) {
          return blankInput(1, false, 0, 'punch');
        }
        if (dist <= effectiveRange(me, 'kick')) {
          return blankInput(0, false, 0, 'kick');
        }
      }
    }

    // Avoid standing in Domino Fault Line zones
    const faults = snapshot.hazards?.faults || [];
    for (let i = 0; i < faults.length; i++) {
      const ft = faults[i];
      if (Math.hypot(me.pos.x - ft.x, me.pos.z - ft.z) <= (ft.radius ?? 1.0) + 0.15) {
        const awayWorld = me.pos.x >= ft.x ? 1 : -1;
        return blankInput(awayWorld * me.facing, false, 0, null);
      }
    }

    // Avoid hitting Nyxara's decoy directly if it sits right in front of us
    const decoys = snapshot.hazards?.decoys || [];
    for (let i = 0; i < decoys.length; i++) {
      const dc = decoys[i];
      if (dc.side !== side && Math.hypot(dc.pos.x - me.pos.x, dc.pos.z - me.pos.z) < 1.15 && dist > 1.2) {
        return blankInput(1, false, 0, null);
      }
    }

    // 9. Neutral spacing & offense cadence
    if (cooldown > 0) {
      cooldown--;
      if (walkHold > 0) {
        walkHold--;
        return blankInput(walkDir, false, 0, null);
      }
      if (dist > 1.35) return blankInput(1, false, 0, null);
      return blankInput();
    }

    if (rng() < prof.idlePauseChance) {
      cooldown = prof.decisionGap;
      return blankInput();
    }

    const kickRng = effectiveRange(me, 'kick');
    const rhRng = effectiveRange(me, 'roundhouse');
    if (dist > rhRng + 0.15) {
      if (pickSpecial(me, opp, dist, nearMyWall)) {
        cooldown = prof.decisionGap + 6;
        return blankInput(0, false, 0, 'special');
      }
      walkDir = 1;
      walkHold = 8 + Math.floor(rng() * 10);
      cooldown = 6;
      return blankInput(1, false, 0, null);
    }

    cooldown = prof.decisionGap + Math.floor(rng() * 6);

    if (pickSpecial(me, opp, dist, nearMyWall)) {
      return blankInput(0, false, 0, 'special');
    }

    if (oppDodgeCount >= 2 && rng() < prof.trackDodgeRate) {
      if (dist <= rhRng && rng() < 0.6) return blankInput(1, false, 0, 'kick');
      if (dist <= effectiveRange(me, 'hook')) return blankInput(1, false, 0, 'punch');
    }

    const oppParrying = opp.state === 'attack' && opp.moveId === 'special_soraia';
    if (oppParrying || oppGuardTicks > 22) {
      if (dist <= effectiveRange(me, 'grab') + 0.12 && rng() < 0.62) {
        return blankInput(0, false, 0, 'grab');
      }
      if (!oppParrying && dist <= effectiveRange(me, 'lowkick') && rng() < 0.65) {
        return blankInput(0, true, 0, 'kick');
      }
    }

    if (rng() < prof.aggression) {
      const roll = rng();
      const jabRng = effectiveRange(me, 'jab');
      const hookRng = effectiveRange(me, 'hook');
      const lowRng = effectiveRange(me, 'lowkick');
      const grabRng = effectiveRange(me, 'grab') + 0.08;

      const exp = (me.exposedTicks || 0) > 0 ? me.exposedMoveId : null;
      if (dist <= grabRng && roll < 0.16 && exp !== 'grab') return blankInput(0, false, 0, 'grab');
      if (dist <= jabRng && roll < 0.36 && me.staleCount < 1 && exp !== 'jab') return blankInput(0, false, 0, 'punch');
      if (dist <= hookRng && roll < 0.56 && exp !== 'hook') return blankInput(1, false, 0, 'punch');
      if (dist <= lowRng && roll < 0.74 && exp !== 'lowkick') return blankInput(0, true, 0, 'kick');
      if (dist <= jabRng && roll < 0.84 && exp !== 'uppercut') return blankInput(0, true, 0, 'punch');
      if (dist <= kickRng && roll < 0.94 && exp !== 'kick') return blankInput(0, false, 0, 'kick');
      if (dist <= rhRng && exp !== 'roundhouse') return blankInput(1, false, 0, 'kick');
    }

    walkDir = nearMyWall ? 1 : (dist < 0.95 ? -1 : 1);
    walkHold = 8 + Math.floor(rng() * 8);
    return blankInput(walkDir, false, 0, null);
  }

  return { getInput, reset };
}