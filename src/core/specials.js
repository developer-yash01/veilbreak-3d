// VEILBREAK 3D — specials.js (deterministic, no Math.random / Date.now)
// Exports: runSpecial, activateVeil, triggerBurst

import { TUNING } from '../config/moves.js';

const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

export function runSpecial(f, o, move, ctx) {
  if (!move || !move.type) return;

  switch (move.type) {
    case 'blink_decoy':
      runBlinkDecoy(f, o, move, ctx);
      break;
    case 'parry':
      runParry(f, o, move, ctx);
      break;
    case 'armored_command':
      runArmoredCommand(f, o, move, ctx);
      break;
    case 'feint_dash':
      runFeintDash(f, o, move, ctx);
      break;
    case 'radial':
      runRadial(f, o, move, ctx);
      break;
    case 'echo_hit':
      runEchoHit(f, o, move, ctx);
      break;
    default:
      break;
  }
}

/* ---- Nyxara: blink behind opponent + leave decoy ---- */
function runBlinkDecoy(f, o, move, ctx) {
  const { emit } = ctx;
  const startup = f.moveDur?.startup ?? move.startup ?? 20;
  const localFrame = f.moveFrame - startup;
  if (localFrame !== 1) return;

  const oldPos = { ...f.pos };
  const blinkDist = move.blinkBehind ?? 1.0;
  // Behind opponent is opposite to where opponent is facing
  const behindDir = -(o.facing || -f.facing || -1);
  f.pos.x = o.pos.x + behindDir * blinkDist;
  f.pos.z = o.pos.z;
  f.facing = sign(o.pos.x - f.pos.x) || -f.facing;

  f.decoy = {
    side: f.side,
    active: true,
    pos: oldPos,
    timer: 120,
    penaltyRecovery: move.decoyPenalty ?? 20,
  };
  f.specialCooldown = move.cooldown ?? 360;

  emit({
    type: 'special',
    side: f.side,
    fighterId: f.id,
    moveId: move.id,
    specialType: 'blink_decoy',
    pos: { ...f.pos, y: f.pos.y + 1.2 },
    facing: f.facing,
  });
}

/* ---- Soraia: 40-frame parry stance reflecting mid hits (grabs beat it) ---- */
function runParry(f, o, move, ctx) {
  const { emit } = ctx;
  const startup = f.moveDur?.startup ?? move.startup ?? 6;
  const localFrame = f.moveFrame - startup;

  if (localFrame === 1) {
    f.specialCooldown = move.cooldown ?? 390;
    emit({
      type: 'special',
      side: f.side,
      fighterId: f.id,
      moveId: move.id,
      specialType: 'parry',
      pos: { ...f.pos, y: f.pos.y + 1.2 },
      facing: f.facing,
    });
  }

  // Also check active incoming mid attack in case opponent stepped first
  if (o.state === 'attack' && o.phase === 'active' && !o.hasHit) {
    const oppMove = o.move;
    if (!oppMove || oppMove.level === 'throw' || oppMove.id === 'grab') return;
    if (!move.reflects || !move.reflects.includes(oppMove.level)) return;

    const dist = Math.hypot(f.pos.x - o.pos.x, f.pos.z - o.pos.z);
    const oppRange = (oppMove.range ?? 1.0) * (o.def?.stats?.rng ? (0.9 + o.def.stats.rng * 0.04) : 1.0);
    if (dist <= oppRange) {
      o.hasHit = true;
      const dmg = move.dmg ?? 10;
      o.hp -= dmg;
      o.state = 'hitstun';
      o.stunFrames = move.reflectStagger ?? 30;
      o.hitKind = 'stagger';
      o.vel.x = -o.facing * 0.45;
      o.hitFlash = 8;
      f.hitStop = 7;
      o.hitStop = 7;
      f.momentum = Math.min(100, f.momentum + 15);
      emit({
        type: 'counterHit',
        side: o.side,
        moveId: move.id,
        dmg,
        strength: 'heavy',
        pos: { x: (f.pos.x + o.pos.x) / 2, y: f.pos.y + 1.2, z: (f.pos.z + o.pos.z) / 2 },
        facing: f.facing,
      });
    }
  }
}

/* ---- Tarek: armored command strike (hit resolved via applyAttackFrame) ---- */
function runArmoredCommand(f, _o, move, ctx) {
  const { emit } = ctx;
  const startup = f.moveDur?.startup ?? move.startup ?? 34;
  if (f.moveFrame - startup !== 1) return;

  f.specialCooldown = move.cooldown ?? 360;
  emit({
    type: 'special',
    side: f.side,
    fighterId: f.id,
    moveId: move.id,
    specialType: 'armored_command',
    pos: { ...f.pos, y: f.pos.y + 1.2 },
    facing: f.facing,
  });
}

/* ---- Zain: feint dash (+ optional kick/grab follow-up handled in sim) ---- */
function runFeintDash(f, _o, move, ctx) {
  const { emit } = ctx;
  const startup = f.moveDur?.startup ?? move.startup ?? 6;
  const localFrame = f.moveFrame - startup;
  const dash = move.dash || { dist: 2.5, frames: 12 };

  if (localFrame === 1) {
    f.specialCooldown = move.cooldown ?? 270;
    emit({
      type: 'special',
      side: f.side,
      fighterId: f.id,
      moveId: move.id,
      specialType: 'feint_dash',
      pos: { ...f.pos, y: f.pos.y + 1.0 },
      facing: f.facing,
    });
  }

  if (localFrame >= 1 && localFrame <= dash.frames) {
    f.pos.x += f.facing * (dash.dist / dash.frames);
  }
}

/* ---- Dorian: point-blank radial shove (hits guard, pushes 2 m) ---- */
function runRadial(f, o, move, ctx) {
  const { emit } = ctx;
  const startup = f.moveDur?.startup ?? move.startup ?? 10;
  if (f.moveFrame - startup !== 1) return;

  f.specialCooldown = move.cooldown ?? 330;
  emit({
    type: 'special',
    side: f.side,
    fighterId: f.id,
    moveId: move.id,
    specialType: 'radial',
    pos: { ...f.pos, y: f.pos.y + 1.0 },
    facing: f.facing,
  });

  const dist = Math.hypot(f.pos.x - o.pos.x, f.pos.z - o.pos.z);
  const radius = move.radius ?? 1.8;
  if (dist <= radius && o.state !== 'dodge') {
    const pushDir = sign(o.pos.x - f.pos.x) || f.facing;
    const pushDist = move.push ?? 2.0;
    o.vel.x = pushDir * pushDist * 0.16;
    o.state = 'hitstun';
    o.stunFrames = 14;
    o.hitKind = 'stagger';
    o.hitFlash = 5;
    const dmg = move.dmg ?? 8;
    o.hp -= dmg;
    f.hitStop = 5;
    o.hitStop = 5;
    f.momentum = Math.min(100, f.momentum + 8);
    o.momentum = Math.min(100, o.momentum + 3);
    o.comboCount = (o.comboCount || 0) + 1;
    o.comboDamage = (o.comboDamage || 0) + dmg;

    emit({
      type: 'hit',
      side: o.side,
      moveId: move.id,
      dmg,
      strength: 'heavy',
      pos: { x: (f.pos.x + o.pos.x) / 2, y: f.pos.y + 1.0, z: (f.pos.z + o.pos.z) / 2 },
      facing: f.facing,
    });
  }
}

/* ---- Arjun: strike now + schedule shadow echo 24 frames later ---- */
function runEchoHit(f, _o, move, ctx) {
  const { emit } = ctx;
  const startup = f.moveDur?.startup ?? move.startup ?? 16;
  if (f.moveFrame - startup !== 1) return;

  f.specialCooldown = move.cooldown ?? 330;
  const delay = move.echo?.delay ?? 24;
  f._echo = {
    side: f.side,
    pos: { ...f.pos },
    facing: f.facing,
    timer: delay,
    ttl: delay,
    dmg: move.echo?.dmg ?? 8,
    range: move.range ?? 1.1,
    moveId: move.id,
  };

  emit({
    type: 'special',
    side: f.side,
    fighterId: f.id,
    moveId: move.id,
    specialType: 'echo_hit',
    pos: { ...f.pos, y: f.pos.y + 1.2 },
    facing: f.facing,
  });
}

/* ---- Veil Awakening ---- */
export function activateVeil(f, { emit }) {
  f.veil = true;
  f.veilTimer = TUNING.momentum?.veilTicks ?? 480;
  emit({
    type: 'veilOn',
    side: f.side,
    pos: { ...f.pos, y: f.pos.y + 1.2 },
  });
}

/* ---- Veil Burst (40 momentum, 300-tick cooldown, shoves both away) ---- */
export function triggerBurst(f, o, { emit }) {
  const burstCfg = TUNING.burst || {};
  const cost = burstCfg.cost ?? 40;
  if (!f.burstReady || f.momentum < cost) return;

  f.momentum -= cost;
  f.burstReady = false;
  f.burstCooldown = burstCfg.cooldown ?? 300;

  // Free user from hitstun/blockstun if bursting defensively
  if (f.state === 'hitstun' || f.state === 'blockstun') {
    f.state = 'idle';
    f.stunFrames = 0;
    f.hitKind = null;
  }

  const pushDist = burstCfg.push ?? 1.5;
  const dir = sign(o.pos.x - f.pos.x) || f.facing || 1;
  o.vel.x = dir * pushDist * 0.14;
  f.vel.x = -dir * pushDist * 0.1;

  if (o.state !== 'launched' && o.state !== 'ko') {
    o.state = 'hitstun';
    o.stunFrames = burstCfg.stun ?? 20;
    o.hitKind = 'stagger';
  }

  f.comboCount = 0;
  f.comboDamage = 0;

  emit({
    type: 'burst',
    side: f.side,
    pos: { ...f.pos, y: f.pos.y + 1.2 },
    facing: f.facing,
  });
}
