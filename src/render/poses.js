// src/render/poses.js — Agent G
// Key-pose library + frame-lock evaluators. NO three.js import (pure data/maths → testable in node).
// Coordinates: body space, metres at the 1.8 m baseline (rig scales by height/1.8). +X = character's LEFT, +Z = forward, Y up.
// Pose = scalars (radians) + vectors:
//   hp/hy/hz hips pitch/yaw/roll   sp/sy/sz torso (spine+chest) pitch/yaw/roll   dp/dy head pitch/yaw
//   tL/tR toe-point 0..1   hf/ff  hands relative to chest / feet relative to hips (0..1, for lying/flying poses)
//   hip [x,y,z] offset of the pelvis   hL/hR absolute wrist targets   fL/fR ankle OFFSETS from the (data-driven) stance
// Overrides below are merged onto each fighter's own idle base, so stance width / guard height stay per-character.

export const CONTRACT = { MOVEFRAME_CUMULATIVE: true, EVENT_SIDE_IS_VICTIM: true };   // assumptions about sim contract
export const BLEND = { default: 3, loop: 4, attack: 2, dodge: 2, hit: 1, block: 1 };    // crossfade ticks by target kind
export const GETUP_TICKS = 30;
export const DODGE = { side: { frames: 22, iStart: 3, iEnd: 12 }, back: { frames: 22, iStart: 3, iEnd: 12 }, slip: { frames: 22, iStart: 3, iEnd: 12 } };
export const HIT_SPRING = { light: 2.5, heavy: 5, launch: 8 };
export const SPRING_SIGN = 1;   // flip if the hit lean goes toward the attacker

const S = ['hp', 'hy', 'hz', 'sp', 'sy', 'sz', 'dp', 'dy', 'tL', 'tR', 'hf', 'ff'];
const V = ['hip', 'hL', 'hR', 'fL', 'fR'];
export const newPose = () => { const p = {}; for (const k of S) p[k] = 0; for (const k of V) p[k] = [0, 0, 0]; return p; };
export function copyPose(o, a) { for (const k of S) o[k] = a[k]; for (const k of V) { const s = a[k], d = o[k]; d[0] = s[0]; d[1] = s[1]; d[2] = s[2]; } return o; }
export const clonePose = (a) => copyPose(newPose(), a);
export function lerpPose(o, a, b, t) {
  for (const k of S) o[k] = a[k] + (b[k] - a[k]) * t;
  for (const k of V) { const x = a[k], y = b[k], d = o[k]; d[0] = x[0] + (y[0] - x[0]) * t; d[1] = x[1] + (y[1] - x[1]) * t; d[2] = x[2] + (y[2] - x[2]) * t; }
  return o;
}
export function mergeOver(base, over) { const p = clonePose(base); for (const k in over) p[k] = V.includes(k) ? [...over[k]] : over[k]; return p; }
/** left↔right mirror of an override set (used for dodge-left) */
export function mirrorOver(o) {
  const r = {}, neg = ['hy', 'hz', 'sy', 'sz', 'dy'], mx = (v) => [-v[0], v[1], v[2]], swap = { hL: 'hR', hR: 'hL', fL: 'fR', fR: 'fL', tL: 'tR', tR: 'tL' };
  for (const k in o) {
    const v = o[k];
    if (neg.includes(k)) r[k] = -v; else if (k === 'hip') r.hip = mx(v); else if (swap[k]) r[swap[k]] = Array.isArray(v) ? mx(v) : v; else r[k] = v;
  }
  return r;
}

/** per-fighter idle: orthodox bladed stance, hands at the character's guardHeight */
export function basePose(v) {
  const p = newPose();
  p.hy = -0.35; p.sp = 0.06; p.dp = 0.05; p.hip = [0, -0.03, 0];
  p.hL = [0.17, v.guardHeight, 0.34]; p.hR = [-0.15, v.guardHeight + 0.03, 0.27];
  return p;
}

/* ============================== key poses (overrides on the base) ============================== */
const OV = {
  crouch:   { hip: [0, -0.36, 0], sp: 0.28, hL: [0.2, 1.08, 0.34], hR: [-0.14, 1.12, 0.28], fL: [0.08, 0, 0.05], fR: [-0.08, 0, -0.03] },
  guard:    { sp: 0.12, dp: 0.08, hip: [0, -0.05, -0.02], hL: [0.1, 1.6, 0.3], hR: [-0.08, 1.57, 0.27] },
  guardC:   { hip: [0, -0.36, 0], sp: 0.3, dp: 0.1, hL: [0.1, 1.36, 0.32], hR: [-0.08, 1.33, 0.28], fL: [0.08, 0, 0.05], fR: [-0.08, 0, -0.03] },
  blockhit: { sp: 0.2, dp: 0.2, hip: [0, -0.08, -0.14], hL: [0.1, 1.56, 0.34], hR: [-0.1, 1.52, 0.3] },
  hit_light:{ sp: -0.3, dp: -0.35, hip: [0, 0, -0.09], hy: -0.15, hz: 0.06, hL: [0.3, 1.22, 0.14], hR: [-0.26, 1.2, 0.1] },
  hit_heavy:{ sp: -0.55, dp: -0.55, hip: [0, -0.1, -0.22], hy: 0.2, hz: 0.14, hL: [0.5, 1.2, 0], hR: [-0.46, 1.3, -0.1], fL: [0, 0, -0.12], fR: [0, 0, 0.12] },
  launched: { hp: -1.25, hip: [0, 0.28, -0.1], hf: 1, hL: [0.55, 1.2, 0.1], hR: [-0.55, 1.3, -0.1], dp: -0.6, sp: -0.2, fL: [0.05, 0.3, 0.1], fR: [-0.05, 0.5, 0.05] },
  down:     { hp: -1.5, hip: [0, -0.81, 0], hf: 1, ff: 1, dp: 0.15, hL: [0.42, 1.14, -0.06], hR: [-0.42, 1.14, -0.06], fL: [0.04, 0, -0.2], fR: [-0.04, 0, -0.2] },
  ko:       { hp: -1.5, hz: 0.1, hip: [0, -0.81, 0], hf: 1, ff: 1, dp: 0.25, hL: [0.6, 1.12, -0.04], hR: [-0.55, 1.16, -0.06], fL: [0.1, 0, -0.2], fR: [-0.12, 0, -0.2] },
  thrown:   { hp: -0.8, hip: [0, -0.2, -0.2], hf: 1, hL: [0.6, 1.3, 0.2], hR: [-0.6, 1.2, -0.2], dp: -0.4, sp: -0.3, fL: [0, 0.2, 0.2], fR: [0, 0.3, -0.1] },
  kneel:    { hip: [0, -0.55, 0.05], sp: 0.3, hL: [0.25, 0.5, 0.5], hR: [-0.2, 0.55, 0.4], fL: [0.05, 0, 0.3], fR: [-0.05, 0.1, -0.38] },
  win:      { sp: -0.12, dp: -0.2, hip: [0, 0.02, 0], hy: 0, hL: [0.42, 2.0, 0.12], hR: [-0.42, 2.0, 0.12], fL: [0.05, 0, 0], fR: [-0.05, 0, 0] },
  introA:   { sp: 0.2, dp: 0.3, hip: [0, -0.04, 0], hy: 0, hL: [-0.12, 1.3, 0.25], hR: [0.12, 1.28, 0.22] },

  /* ---- attacks: *_w = wind-up peak, *_h = impact ---- */
  jab_w:    { hy: -0.5, sy: -0.15, sp: 0.08, hL: [0.14, 1.4, 0.14], hR: [-0.12, 1.5, 0.26], hip: [0, -0.04, -0.04] },
  jab_h:    { hy: -0.62, sy: -0.25, sp: 0.14, hip: [0, -0.04, 0.14], hL: [0.08, 1.56, 0.66], hR: [-0.12, 1.5, 0.24], fL: [0, 0, 0.08] },
  hook_w:   { hy: -0.1, sy: -0.45, hip: [0, -0.06, -0.02], hR: [-0.46, 1.4, -0.02], hL: [0.15, 1.5, 0.3] },
  hook_h:   { hy: 0.55, sy: 0.45, sz: -0.12, hip: [0, -0.06, 0.08], hR: [0.12, 1.55, 0.52], hL: [0.2, 1.5, 0.2], fR: [0, 0, 0.12] },
  upper_w:  { hip: [0, -0.3, 0], sp: 0.32, hy: -0.2, hR: [-0.2, 0.85, 0.24], hL: [0.18, 1.4, 0.3] },
  upper_h:  { hip: [0, 0, 0.1], sp: -0.2, hy: 0.35, sy: 0.25, hR: [-0.08, 1.72, 0.42], hL: [0.15, 1.45, 0.25] },
  kick_w:   { sp: -0.08, fR: [0, 0.5, 0.12], hip: [0, -0.03, 0] },
  kick_h:   { sp: -0.32, dp: 0.1, hip: [0, 0, -0.03], fR: [-0.02, 0.92, 0.78], tR: 1, hy: 0.05, hL: [0.25, 1.5, 0.3], hR: [-0.2, 1.45, 0.2] },
  round_w:  { sp: -0.05, hy: -0.5, fR: [-0.15, 0.5, -0.1], hz: -0.1 },
  round_h:  { hy: 1.0, hz: 0.45, hip: [0, -0.02, 0.05], fR: [0.15, 1.25, 0.5], tR: 0.6, hL: [0.35, 1.35, 0.15], hR: [-0.3, 1.5, 0.1], dp: -0.05 },
  low_w:    { sp: 0.15, hip: [0, -0.12, -0.04], fR: [0, 0.08, -0.3] },
  low_h:    { sp: 0.25, hip: [0, -0.16, 0.08], fR: [-0.04, 0.1, 0.7], tR: 0.5, hL: [0.2, 1.2, 0.3], hR: [-0.1, 1.2, 0.25] },
  grab_w:   { sp: 0.1, hL: [0.35, 1.35, 0.22], hR: [-0.35, 1.35, 0.22], hip: [0, -0.06, -0.04] },
  grab_h:   { sp: 0.3, hip: [0, -0.1, 0.2], hL: [0.18, 1.35, 0.58], hR: [-0.18, 1.35, 0.58], hy: 0, dp: 0.1 },
  veil_w:   { hip: [0, -0.12, -0.04], sp: 0.12, hL: [0.3, 1.1, 0.3], hR: [-0.25, 1.15, 0.28] },
  veil_h:   { hy: 0.1, sy: 0.25, sp: 0.05, hR: [-0.15, 1.4, 0.5], hL: [0.38, 1.25, 0.38], hip: [0, -0.1, 0.04] },
  cast_w:   { sp: -0.08, hL: [0.1, 1.3, 0.15], hR: [-0.1, 1.3, 0.15], hip: [0, -0.08, -0.04] },
  cast_h:   { sp: 0.18, hip: [0, -0.06, 0.1], hL: [0.12, 1.5, 0.66], hR: [-0.12, 1.5, 0.66], hy: 0, dp: 0.05 },

  /* ---- per-fighter specials (01 §7 handler types) ---- */
  sp_tarek_w:  { hip: [0, -0.3, -0.05], sp: 0.2, hy: -0.2, sy: -0.6, hR: [-0.4, 1.25, -0.2], hL: [0.2, 1.5, 0.3] },                                   // Overwind Strike (armored command)
  sp_tarek_h:  { hip: [0, -0.2, 0.28], sp: 0.3, hy: 0.7, sy: 0.6, hR: [-0.04, 1.45, 0.74], hL: [0.3, 1.4, 0.25], fR: [0, 0, 0.12] },
  sp_zain_w:   { hip: [0, -0.3, 0], sp: 0.45, hL: [0.2, 1.0, 0.3], hR: [-0.2, 1.0, 0.25] },                                                           // Drift Feint (feint dash)
  sp_zain_h:   { hip: [0, -0.32, 0.15], sp: 0.5, hy: -0.1, fL: [0, 0, 0.45], fR: [0, 0, -0.3], hL: [0.3, 1.0, 0.5], hR: [-0.3, 1.05, 0.1] },
  sp_dorian_w: { hip: [0, -0.08, 0], sp: -0.15, hL: [0.15, 1.98, 0.1], hR: [-0.15, 1.98, 0.1] },                                                      // Shard Burst (radial burst)
  sp_dorian_h: { hip: [0, -0.32, 0.1], sp: 0.55, hL: [0.28, 0.45, 0.42], hR: [-0.28, 0.45, 0.42] },
  sp_arjun_w:  { hip: [0, -0.1, -0.06], sp: 0.2, hL: [-0.1, 1.3, 0.28], hR: [0.1, 1.3, 0.28], hy: -0.5 },                                            // Afterimage Strike (echo strike)
  sp_arjun_h:  { hip: [0, -0.05, 0.3], hy: -0.1, sy: 0.3, sp: 0.2, hR: [-0.05, 1.5, 0.74], hL: [0.2, 1.4, 0.2], fL: [0, 0, 0.25] },
  sp_nyxara_w: { hip: [0, -0.3, 0], sp: 0.3, hL: [-0.1, 1.1, 0.25], hR: [0.1, 1.1, 0.25] },                                                           // Paper Swap (blink + decoy)
  sp_nyxara_h: { hip: [0, -0.05, 0], hy: 1.2, sy: 0.5, hL: [0.55, 1.4, 0.2], hR: [-0.55, 1.4, 0.2], hz: 0.15 },
  sp_soraia_w: { hip: [0, -0.1, -0.05], sp: 0.1, hL: [0.2, 1.2, 0.2], hR: [-0.2, 1.2, 0.2] },                                                         // Prism Wall (parry)
  sp_soraia_h: { hip: [0, -0.06, 0.06], sp: 0.05, hy: -0.1, hL: [0.2, 1.45, 0.6], hR: [-0.2, 1.45, 0.6] },

  /* ---- dodges (authored for a step to the character's RIGHT; left = mirrored) ---- */
  dodge_side: { hip: [-0.34, -0.22, 0], hz: 0.45, sz: 0.1, hy: -0.2, fR: [-0.22, 0, 0.0], fL: [-0.28, 0, 0.0] },
  dodge_back: { hip: [0, -0.2, -0.5], sp: -0.2, dp: 0.2, fL: [0, 0, -0.4], fR: [0, 0, -0.4] },
  slip:       { hip: [0, -0.55, 0.3], sp: 0.6, dp: -0.2, hy: -0.2, fL: [0, 0, 0.1], fR: [-0.06, 0, 0.05], hL: [0.2, 1.2, 0.4], hR: [-0.12, 1.25, 0.3] },
};

/** every pose resolved for one fighter (id selects its special) */
export function buildPosePack(v, id) {
  const base = basePose(v), P = { base };
  for (const k in OV) P[k] = mergeOver(base, OV[k]);
  P.dodge_side_R = P.dodge_side;
  P.dodge_side_L = mergeOver(base, mirrorOver(OV.dodge_side));
  return P;
}

/* ============================== moves ============================== */
export const MOVES = {
  jab:          { w: 'jab_w',   h: 'jab_h',   reach: { eff: 'hL', y: 1.55, max: 0.66 }, trail: 'handL' },
  hook:         { w: 'hook_w',  h: 'hook_h',  reach: { eff: 'hR', y: 1.55, max: 0.6 },  trail: 'handR' },
  uppercut:     { w: 'upper_w', h: 'upper_h', reach: { eff: 'hR', y: 1.62, max: 0.5 },  trail: 'handR' },
  kick:         { w: 'kick_w',  h: 'kick_h',  reach: { eff: 'fR', y: 1.0, max: 0.75 },  trail: 'footR' },
  roundhouse:   { w: 'round_w', h: 'round_h', reach: { eff: 'fR', y: 1.35, max: 0.55 }, trail: 'footR' },
  lowkick:      { w: 'low_w',   h: 'low_h',   reach: { eff: 'fR', y: 0.25, max: 0.7 },  trail: 'footR' },
  grab:         { w: 'grab_w',  h: 'grab_h',  reach: { eff: 'hL', y: 1.35, max: 0.58 }, trail: 'handL' },
  veil_counter: { w: 'veil_w',  h: 'veil_h',  reach: null, trail: 'handR' },
  special:      { w: 'cast_w',  h: 'cast_h',  reach: null, trail: 'handR' },
};
const SPECIAL = {
  tarek: { reach: { eff: 'hR', y: 1.45, max: 0.75 }, trail: 'handR' }, arjun: { reach: { eff: 'hR', y: 1.5, max: 0.75 }, trail: 'handR' },
  zain: { trail: 'footL' }, dorian: { trail: 'handL' }, nyxara: { trail: 'handR' }, soraia: { trail: 'handR' },
};
/** moveId from moves.js → pose names; heuristic fallbacks so unknown ids never crash */
export function resolveMove(moveId, id, pack) {
  const m = moveId || '';
  let key = MOVES[m] ? m : /special/i.test(m) ? 'special' : /round/i.test(m) ? 'roundhouse' : /low/i.test(m) ? 'lowkick' : /upper/i.test(m) ? 'uppercut'
    : /hook/i.test(m) ? 'hook' : /kick/i.test(m) ? 'kick' : /grab|throw/i.test(m) ? 'grab' : /veil|counter/i.test(m) ? 'veil_counter' : 'jab';
  if (key === 'special' && pack[`sp_${id}_w`]) { const s = SPECIAL[id] || {}; return { key: 'sp_' + id, w: `sp_${id}_w`, h: `sp_${id}_h`, reach: s.reach || null, trail: s.trail || 'handR' }; }
  return { key, ...MOVES[key] };
}

const ease = { sm: (t) => t * t * (3 - 2 * t), out: (t) => 1 - (1 - t) * (1 - t), in: (t) => t * t };
/** FRAME-LOCK: startup frames span idle→wind-up→snap to impact; active holds impact; recovery eases back (slower = more frames).
 *  Returns the reach weight (0..1) used to aim the striking limb at the opponent. f may be fractional. */
export function evalMove(out, pack, mv, f, dur) {
  const a = pack[mv.w] || pack.base, b = pack[mv.h] || pack.base, s = dur.startup, ac = dur.active, r = dur.recovery;
  if (f < s) {
    const p = s > 0 ? f / s : 1;
    if (p < 0.62) { lerpPose(out, pack.base, a, ease.sm(p / 0.62)); return 0; }
    const q = ease.in((p - 0.62) / 0.38); lerpPose(out, a, b, q); return q;
  }
  if (f < s + ac) { copyPose(out, b); return 1; }
  const q = ease.sm(Math.min(1, (f - s - ac) / Math.max(1, r))); lerpPose(out, b, pack.base, q); return 1 - q;
}
/** dodge: idle→peak before i-frames, peak held through iStart..iEnd (the dramatic window), back to idle after */
export function evalDodge(out, pack, name, d, f) {
  const peak = pack[name], base = pack.base;
  if (f < d.iStart) lerpPose(out, base, peak, ease.out(f / Math.max(1, d.iStart)));
  else if (f <= d.iEnd) { copyPose(out, peak); out.hip[1] -= 0.02 * ((f - d.iStart) / Math.max(1, d.iEnd - d.iStart)); }
  else lerpPose(out, peak, base, ease.sm(Math.min(1, (f - d.iEnd) / Math.max(1, d.frames - d.iEnd))));
}

/** procedural gait: foot swing ≈ ground speed (amplitude 0.17 m ⇒ ~0.94 cycles per m/s) so feet don't slide */
export function walkPose(out, pack, phase, dir) {
  copyPose(out, pack.base);
  const A = 0.17, s = Math.sin(phase), c = Math.cos(phase);
  out.fL[2] += s * A * dir; out.fR[2] -= s * A * dir;
  out.fL[1] += Math.max(0, c * dir) * 0.09; out.fR[1] += Math.max(0, -c * dir) * 0.09;
  out.hip[1] -= Math.abs(s) * 0.025; out.sy -= s * 0.08 * dir;
}
/** idle personality: breathing, weight shift, sway, bounce (amt scales it by state) */
export function modulate(p, v, t, amt) {
  if (amt <= 0.001) return;
  const b = Math.sin(t * Math.PI * 2 * v.breathRate), sw = Math.sin(t * Math.PI * 2 * 0.35);
  p.hip[1] += (b * v.breathAmp + v.bounce * Math.sin(t * Math.PI * 2 * 1.6)) * amt;
  p.hip[0] += v.idleSway * sw * amt; p.hz += v.idleSway * 2 * sw * amt;
  p.sp += b * 0.02 * amt; p.hL[1] += b * 0.01 * amt; p.hR[1] += b * 0.01 * amt;
}
