// VEILBREAK 3D — combat.js (deterministic, no Math.random / Date.now)
// Called every tick while f.phase === 'active'.
// Exports: applyAttackFrame, applyThrowFrame

import { MOVES, TUNING } from '../config/moves.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

function distXZ(aPos, bPos) {
  const dx = aPos.x - bPos.x;
  const dz = aPos.z - bPos.z;
  return Math.sqrt(dx * dx + dz * dz);
}

function strengthFromMove(move) {
  if (move.knock === 'launch') return 'launch';
  if ((move.dmg ?? 0) >= 14 || (move.hitstop ?? 0) >= 7) return 'heavy';
  return 'light';
}

function getDodgeWindows(o, attackerStale) {
  const dodgeDef = o.dodgeKind ? MOVES['dodge_' + o.dodgeKind] : null;
  const iframes = dodgeDef && 'iframes' in dodgeDef
    ? dodgeDef.iframes
    : (TUNING.dodge?.iframes ?? [3, 12]);
  const basePd = dodgeDef && 'pdWindow' in dodgeDef
    ? dodgeDef.pdWindow
    : (TUNING.dodge?.pdWindow ?? [3, 8]);
  const stalePd = dodgeDef && dodgeDef.pdWindowStale ? dodgeDef.pdWindowStale : basePd;
  const pdWindow = attackerStale ? stalePd : basePd;
  return { iframes, pdWindow, dodgeDef };
}

function getDodgeTiming(dodgeFrame, pdWindow) {
  const win = pdWindow || [3, 8];
  if (dodgeFrame >= win[0] && dodgeFrame <= win[1]) return 'perfect';
  if (dodgeFrame < win[0]) return 'early';
  return 'late';
}

function resolveTrack(move, attacker) {
  if (move.trackBySidePref && attacker.def?.sidePref === 'far' && move.trackAlt) {
    return move.trackAlt;
  }
  return move.track || null;
}

function doesTrackCatchDodge(track, dodgeKind, dodgeTargetZ) {
  if (track === 'both') return true;
  if (dodgeKind === 'back') return false;
  if (dodgeKind === 'side' && track) {
    if (track === 'near' && dodgeTargetZ > 0) return true;
    if (track === 'far' && dodgeTargetZ < 0) return true;
  }
  return false;
}

function dodgeAvoidsMove(move, dodgeKind) {
  if (move.level === 'throw' || move.id === 'grab') return true;
  if (dodgeKind === 'back' && (move.range ?? 1.0) < 2.0) return true;
  return false;
}

function handlePerfectDodge(attacker, dodger, move, emit, onPerfectDodge) {
  const pdTicks = TUNING.pd?.counterWindowTicks ?? 40;
  dodger.perfectDodgeWindow = TUNING.dodge?.perfectWindow ?? 14;
  dodger.veilCounterReady = pdTicks;
  const bonusMom = move.pdMomentum ?? TUNING.pd?.dodgerMomentum ?? TUNING.momentum?.gainPD ?? 25;
  dodger.momentum = Math.min(100, dodger.momentum + bonusMom);
  attacker.momentum = Math.max(0, attacker.momentum + (TUNING.pd?.attackerMomentum ?? -20));
  if (attacker.moveDur) {
    attacker.moveDur.recovery += (TUNING.pd?.attackerRecoveryBonus ?? 10);
  }
  dodger.requestSlowMo = (TUNING.pd?.slowTicks ?? 20) / 60;
  emit({
    type: 'perfectDodge',
    side: dodger.side,
    dodgeKind: dodger.dodgeKind,
    pos: { ...dodger.pos, y: dodger.pos.y + 1.1 },
    facing: dodger.facing,
  });
  if (typeof onPerfectDodge === 'function') {
    onPerfectDodge(dodger, attacker, move);
  }
}

export function applyAttackFrame(f, o, move, ctx) {
  const { emit, calcDmg, rules, onPerfectDodge, isInFault } = ctx;
  if (f.hasHit) return;
  if (!move || (move.dmg ?? 0) <= 0) return;

  const rangeMul = f.def?.stats?.rng ? (0.9 + f.def.stats.rng * 0.04) : 1.0;
  const effectiveRange = (move.range ?? 1.0) * rangeMul;
  const dist = distXZ(f.pos, o.pos);

  // Check Nyxara decoy hit before checking miss against defender
  if (o.decoy && o.decoy.active && dist > effectiveRange) {
    const decoyDist = distXZ(f.pos, o.decoy.pos);
    if (decoyDist <= effectiveRange) {
      f.hasHit = true;
      o.decoy.active = false;
      if (f.moveDur) {
        f.moveDur.recovery += (o.decoy.penaltyRecovery ?? 20);
      }
      emit({
        type: 'whiff',
        side: f.side,
        moveId: move.id,
        pos: { ...o.decoy.pos, y: 1.2 },
        facing: f.facing,
      });
      return;
    }
  }

  if (dist > effectiveRange) {
    if (f.moveDur && f.moveFrame === (f.moveDur.startup + f.moveDur.active)) {
      emit({
        type: 'whiff',
        side: f.side,
        moveId: move.id,
        pos: { x: f.pos.x + f.facing * 0.5, y: f.pos.y + 1.2, z: f.pos.z },
        facing: f.facing,
      });
    }
    return;
  }

  const strength = strengthFromMove(move);
  const hitPos = {
    x: (f.pos.x + o.pos.x) / 2,
    y: Math.max(f.pos.y, o.pos.y) + 1.2,
    z: (f.pos.z + o.pos.z) / 2,
  };

  // --- Soraia parry stance interception ---
  if (
    o.state === 'attack' &&
    o.move?.type === 'parry' &&
    o.phase === 'active' &&
    move.level !== 'throw' &&
    o.move.reflects?.includes(move.level)
  ) {
    f.hasHit = true;
    const parryMove = o.move;
    const dmg = parryMove.dmg ?? 10;
    f.hp -= dmg;
    f.state = 'hitstun';
    f.stunFrames = parryMove.reflectStagger ?? 30;
    f.hitKind = 'stagger';
    f.vel.x = -f.facing * 0.45;
    f.hitFlash = 8;
    f.hitStop = 7;
    o.hitStop = 7;
    o.momentum = Math.min(100, o.momentum + 15);
    emit({
      type: 'counterHit',
      side: f.side,
      moveId: parryMove.id,
      dmg,
      strength: 'heavy',
      pos: hitPos,
      facing: o.facing,
    });
    return;
  }

  // --- Nyxara startup invulnerability ---
  if (o.state === 'attack' && o.move?.invuln && o.moveFrame <= o.move.invuln) {
    return;
  }

  // --- Dodge interaction ---
  if (o.state === 'dodge') {
    const track = resolveTrack(move, f);
    const caught = doesTrackCatchDodge(track, o.dodgeKind, o.dodgeTargetZ);

    if (!caught) {
      const attackerStale = Boolean(rules.readSystem && f.staleCount >= (TUNING.read?.staleAt ?? 2));
      const { iframes, pdWindow } = getDodgeWindows(o, attackerStale);
      const inIframes = Boolean(iframes && o.dodgeFrame >= iframes[0] && o.dodgeFrame <= iframes[1]);
      const timing = getDodgeTiming(o.dodgeFrame, pdWindow);

      if (inIframes) {
        f.hasHit = true;
        emit({
          type: 'dodge',
          side: o.side,
          dodgeKind: o.dodgeKind,
          dodgeTiming: timing,
          pos: { ...o.pos, y: o.pos.y + 0.6 },
          facing: o.facing,
        });
        if (timing === 'perfect') {
          handlePerfectDodge(f, o, move, emit, onPerfectDodge);
        }
        return;
      }

      if (dodgeAvoidsMove(move, o.dodgeKind)) {
        f.hasHit = true;
        emit({
          type: 'dodge',
          side: o.side,
          dodgeKind: o.dodgeKind,
          dodgeTiming: timing,
          pos: { ...o.pos, y: o.pos.y + 0.6 },
          facing: o.facing,
        });
        return;
      }

      // Dodging outside i-frames (early or late): record timing before taking hit
      emit({
        type: 'dodge',
        side: o.side,
        dodgeKind: o.dodgeKind,
        dodgeTiming: timing,
        pos: { ...o.pos, y: o.pos.y + 0.6 },
        facing: o.facing,
      });
    }
  }

  // --- Guard interaction ---
  let brokeGuard = false;
  if (o.state === 'guard' || o.state === 'blockstun') {
    if (move.level !== 'throw') {
      const isLow = move.level === 'low';
      const blocked = isLow ? Boolean(o.crouching) : true;
      if (blocked && !move.guardBreak && !move.hitsGuard) {
        f.hasHit = true;
        const rec = f.moveDur?.recovery ?? move.recovery ?? 12;
        const blockStun = Math.max(4, rec + (move.onBlock ?? -4));
        o.state = 'blockstun';
        o.stunFrames = blockStun;
        o.hitKind = 'block';
        o.vel.x = f.facing * (move.pushbackBlock ?? 0.4) * 0.2;
        f.hitStop = Math.max(2, (move.hitstop ?? 4) - 2);
        o.hitStop = f.hitStop;
        o.momentum = Math.min(100, o.momentum + (TUNING.momentum?.gainTaken ?? 3));
        emit({
          type: 'block',
          side: o.side,
          moveId: move.id,
          dmg: 0,
          strength,
          pos: hitPos,
          facing: f.facing,
        });
        return;
      }
      if (move.guardBreak) {
        brokeGuard = true;
      }
    }
  }

  // --- Counter-hit & Damage ---
  const isCounter = o.state === 'attack' && o.phase === 'startup' && (o.armorHits || 0) <= 0;
  let knock = move.knock || 'stagger';
  if (isCounter && move.counterHitKnock) {
    knock = move.counterHitKnock;
  }
  const faultBonus =
    (TUNING.domino?.enabled && (knock === 'launch' || knock === 'down') && typeof isInFault === 'function' && isInFault(o))
      ? (TUNING.domino.faultKnockBonusDmg ?? 6)
      : 0;
  const dmg = calcDmg(f, o, move, isCounter, false) + faultBonus;

  f.hasHit = true;
  o.hp -= dmg;
  o.hitFlash = 6;
  o.momentum = Math.min(100, o.momentum + (TUNING.momentum?.gainTaken ?? 3));
  f.momentum = Math.min(100, f.momentum + (TUNING.momentum?.gainHit ?? 6));

  f.hitStop = move.hitstop ?? 4;
  o.hitStop = move.hitstop ?? 4;

  // --- Armor absorption (Tarek Overwind Strike) ---
  if (o.armorHits > 0 && move.level !== 'throw') {
    o.armorHits -= 1;
    emit({
      type: 'hit',
      side: o.side,
      moveId: move.id,
      dmg,
      strength,
      pos: hitPos,
      facing: f.facing,
    });
    return;
  }

  // --- Combo tracking ---
  o.comboCount = (o.comboCount || 0) + 1;
  o.comboDamage = (o.comboDamage || 0) + dmg;

  // --- Knock / Stun ---
  const pushDir = sign(o.pos.x - f.pos.x) || f.facing;
  if (knock === 'launch') {
    o.state = 'launched';
    o.vel.y = 0.34;
    o.vel.x = pushDir * 0.16;
    o.stunFrames = 0;
    o.hitKind = 'launch';
    emit({
      type: 'launch',
      side: o.side,
      moveId: move.id,
      pos: hitPos,
      facing: f.facing,
      strength: 'launch',
    });
  } else if (knock === 'down') {
    o.state = 'down';
    o.stunFrames = 22;
    o.hitKind = 'down';
    o.vel.x = pushDir * 0.25;
  } else {
    const rec = f.moveDur?.recovery ?? move.recovery ?? 12;
    const baseHitStun = Math.max(8, rec + (move.onHit ?? 4)) + (isCounter ? (TUNING.counterHit?.stunBonus ?? 4) : 0);
    o.state = 'hitstun';
    o.stunFrames = brokeGuard ? Math.max(baseHitStun, move.guardBreakStun ?? 30) : baseHitStun;
    o.hitKind = 'stagger';
    o.vel.x = pushDir * (move.pushbackBlock ?? 0.4) * 0.22;
  }

  emit({
    type: isCounter ? 'counterHit' : 'hit',
    side: o.side,
    moveId: move.id,
    dmg,
    strength,
    pos: hitPos,
    facing: f.facing,
  });

  if (rules.readSystem && f.staleCount >= (TUNING.read?.staleAt ?? 2)) {
    emit({
      type: 'read',
      side: f.side,
      pos: { ...f.pos, y: f.pos.y + 1.8 },
    });
  }
}

export function applyThrowFrame(f, o, move, ctx) {
  const { emit, calcDmg, isInFault } = ctx;
  if (f.hasHit) return;

  const rangeMul = f.def?.stats?.rng ? (0.9 + f.def.stats.rng * 0.04) : 1.0;
  const throwRange = (move.range ?? 0.8) * rangeMul;
  const dist = distXZ(f.pos, o.pos);

  if (dist > throwRange) {
    if (f.moveDur && f.moveFrame === (f.moveDur.startup + f.moveDur.active)) {
      emit({
        type: 'whiff',
        side: f.side,
        moveId: move.id,
        pos: { x: f.pos.x + f.facing * 0.4, y: f.pos.y + 1.0, z: f.pos.z },
        facing: f.facing,
      });
    }
    return;
  }

  // Any dodge avoids grab
  if (o.state === 'dodge') {
    f.hasHit = true;
    emit({
      type: 'dodge',
      side: o.side,
      dodgeKind: o.dodgeKind,
      dodgeTiming: getDodgeTiming(o.dodgeFrame, [3, 8]),
      pos: { ...o.pos, y: o.pos.y + 0.6 },
      facing: o.facing,
    });
    return;
  }

  // Throw tech if opponent also pressed grab simultaneously
  if (o.state === 'attack' && o.moveId === 'grab' && o.moveFrame <= (move.techWindow ?? 15)) {
    f.hasHit = true;
    o.hasHit = true;
    const pushDir = sign(o.pos.x - f.pos.x) || f.facing;
    f.state = 'hitstun';
    o.state = 'hitstun';
    f.stunFrames = 10;
    o.stunFrames = 10;
    f.vel.x = -pushDir * 0.25;
    o.vel.x = pushDir * 0.25;
    emit({
      type: 'techThrow',
      side: o.side,
      moveId: move.id,
      pos: { x: (f.pos.x + o.pos.x) / 2, y: 1.0, z: (f.pos.z + o.pos.z) / 2 },
      facing: f.facing,
    });
    return;
  }

  // Throw beats guard & parry
  f.hasHit = true;
  const faultBonus =
    (TUNING.domino?.enabled && typeof isInFault === 'function' && isInFault(o))
      ? (TUNING.domino.faultKnockBonusDmg ?? 6)
      : 0;
  const dmg = calcDmg(f, o, move, false, false) + faultBonus;
  o.hp -= dmg;
  o.hitFlash = 6;
  o.momentum = Math.min(100, o.momentum + (TUNING.momentum?.gainTaken ?? 3));
  f.momentum = Math.min(100, f.momentum + (TUNING.momentum?.gainHit ?? 6));

  const pushDir = sign(o.pos.x - f.pos.x) || f.facing;
  o.state = 'down';
  o.stunFrames = 24;
  o.hitKind = 'down';
  o.vel.x = pushDir * 0.28;

  f.hitStop = move.hitstop ?? 7;
  o.hitStop = move.hitstop ?? 7;

  o.comboCount = 0;
  o.comboDamage = 0;

  emit({
    type: 'throw',
    side: o.side,
    moveId: move.id,
    dmg,
    strength: 'heavy',
    pos: {
      x: (f.pos.x + o.pos.x) / 2,
      y: Math.max(f.pos.y, o.pos.y) + 1.0,
      z: (f.pos.z + o.pos.z) / 2,
    },
    facing: f.facing,
  });
}
