// Move, dodge and tuning data. Frames = 60 Hz ticks. Ranges in metres, centre-to-centre on X-Z.
// onBlock/onHit = attacker frame advantage (null = n/a). hitstop = frames both fighters freeze.

export const MOVES = {
  jab: {
    id: 'jab', name: 'Jab', input: 'Punch',
    startup: 10, active: 3, recovery: 12, dmg: 7, level: 'mid', track: null, range: 1.0,
    onBlock: -2, onHit: 8, pushbackBlock: 0.4, knock: 'stagger', hitstop: 4,
    notes: 'Fastest move; interrupts slower moves.',
  },
  hook: {
    id: 'hook', name: 'Hook', input: 'Forward + Punch',
    startup: 14, active: 3, recovery: 18, dmg: 12, level: 'mid',
    track: 'near', trackAlt: 'far', trackBySidePref: true, // fighter.sidePref 'far' uses trackAlt
    range: 1.1, onBlock: -10, onHit: 4, pushbackBlock: 0.5, knock: 'stagger', hitstop: 7,
    notes: 'Catches one sidestep direction.',
  },
  kick: {
    id: 'kick', name: 'Kick', input: 'Kick',
    startup: 15, active: 3, recovery: 20, dmg: 10, level: 'mid', track: null, range: 1.3,
    onBlock: -9, onHit: 2, pushbackBlock: 0.5, knock: 'stagger', hitstop: 4,
    notes: 'General purpose mid.',
  },
  roundhouse: {
    id: 'roundhouse', name: 'Roundhouse', input: 'Forward + Kick',
    startup: 22, active: 4, recovery: 30, dmg: 16, level: 'mid', track: 'both', range: 1.5,
    onBlock: -14, onHit: 0, counterHitKnock: 'launch', pushbackBlock: 0.6, knock: 'stagger', hitstop: 7,
    notes: 'Slow; catches both sidesteps; launches on counter-hit; loses to back-dash and jab interrupt.',
  },
  lowkick: {
    id: 'lowkick', name: 'Low Kick', input: 'Crouch + Kick',
    startup: 16, active: 3, recovery: 22, dmg: 8, level: 'low', track: null, range: 1.2,
    onBlock: -13, onHit: 1, pushbackBlock: 0.4, knock: 'stagger', hitstop: 4,
    notes: 'Must be crouch-guarded or dodged.',
  },
  uppercut: {
    id: 'uppercut', name: 'Uppercut', input: 'Crouch + Punch',
    startup: 18, active: 3, recovery: 28, dmg: 14, level: 'mid', track: null, range: 1.0,
    onBlock: -17, onHit: null, pushbackBlock: 0.6, knock: 'launch', hitstop: 9,
    notes: 'Juggle starter; huge whiff punish.',
  },
  grab: {
    id: 'grab', name: 'Grab', input: 'Grab',
    startup: 14, active: 3, recovery: 38, dmg: 14, level: 'throw', track: null, range: 0.8,
    onBlock: null, onHit: null, pushbackBlock: 0, knock: 'down', hitstop: 7, techWindow: 15,
    notes: 'Beats guard; any dodge avoids it; tech by pressing Grab within 15f. Recovery 38 on whiff.',
  },
  veil_counter: {
    id: 'veil_counter', name: 'Veil Counter', input: 'Punch (after Perfect Dodge)',
    startup: 6, active: 3, recovery: 20, dmg: 18, level: 'mid', track: null, range: 1.4,
    onBlock: null, onHit: null, pushbackBlock: 0.5, knock: 'launch', hitstop: 9,
    requires: 'counterWindow', notes: 'Guaranteed after Perfect Dodge.',
  },
  special: {
    id: 'special', name: 'Special', input: 'Special', perCharacter: true,
    notes: 'Resolved per fighter: FIGHTERS[id].special.moveId.',
  },

  // ---- Specials (data for the 6 generic handlers) ----
  special_nyxara: {
    id: 'special_nyxara', owner: 'nyxara', special: true, type: 'blink_decoy',
    name: 'Paper Swap', input: 'Special',
    startup: 20, active: 0, recovery: 14, dmg: 0, level: null, track: null, range: 0,
    invuln: 5, decoyPenalty: 20, blinkBehind: 1.0, cooldown: 360,
    notes: 'Blinks behind opponent, leaves decoy; hitting decoy = attacker eats 20f recovery.',
  },
  special_soraia: {
    id: 'special_soraia', owner: 'soraia', special: true, type: 'parry',
    name: 'Prism Wall', input: 'Special',
    startup: 6, active: 40, recovery: 20, dmg: 10, level: 'mid', track: null, range: 1.4,
    reflects: ['mid'], reflectStagger: 30, beatenBy: 'throw', cooldown: 390,
    notes: '40f parry stance; mid hit reflected; grab beats it.',
  },
  special_tarek: {
    id: 'special_tarek', owner: 'tarek', special: true, type: 'armored_command',
    name: 'Overwind Strike', input: 'Special',
    startup: 34, active: 4, recovery: 32, dmg: 20, level: 'mid', track: null, range: 1.3,
    armorHits: 1, guardBreak: true, guardBreakStun: 30, pdMomentum: 40, knock: 'stagger', hitstop: 9,
    cooldown: 360, notes: 'Telegraphed; armor vs 1 hit; guard break; PD gives +40 momentum.',
  },
  special_zain: {
    id: 'special_zain', owner: 'zain', special: true, type: 'feint_dash',
    name: 'Drift Feint', input: 'Special',
    startup: 6, active: 12, recovery: 10, dmg: 9, level: 'mid', track: null, range: 1.0,
    dash: { dist: 2.5, frames: 12 }, followWindow: 10,
    follow: { kick: { dmg: 9, level: 'mid' }, grab: { dmg: 10, level: 'throw' } },
    cooldown: 270, notes: 'Dash; next input within 10f: Kick = burst, Grab = throw, none = plain dash.',
  },
  special_dorian: {
    id: 'special_dorian', owner: 'dorian', special: true, type: 'radial',
    name: 'Shard Burst', input: 'Special',
    startup: 10, active: 3, recovery: 26, dmg: 8, level: 'mid', track: 'both', range: 1.8,
    radius: 1.8, push: 2.0, hitsGuard: true, cooldown: 330,
    notes: 'Point-blank radial shove; hits guard; pushes opponent 2 m.',
  },
  special_arjun: {
    id: 'special_arjun', owner: 'arjun', special: true, type: 'echo_hit',
    name: 'Afterimage Strike', input: 'Special',
    startup: 16, active: 3, recovery: 22, dmg: 8, level: 'mid', track: null, range: 1.1,
    echo: { delay: 24, dmg: 8, fromOldPos: true }, cooldown: 330,
    notes: 'Strike now; shadow repeats it 24f later from the old position.',
  },

  // ---- Dodges (one Dodge button; kind chosen by direction at press tick) ----
  // iframes / pdWindow are inclusive dodge-frame ranges. Perfect Dodge = late i-frames.
  dodge_side: {
    id: 'dodge_side', type: 'dodge', kind: 'side', name: 'Sidestep', input: 'Dodge + Up/Down',
    startup: 2, iframes: [3, 12], pdWindow: [3, 8], pdWindowStale: [3, 10], recovery: 12,
    travel: { axis: 'z', dist: 1.6, frames: 10 }, cost: 1,
    evades: ['mid', 'low', 'throw'], losesTo: ['tracking-same-side', 'both', 'area'],
  },
  dodge_back: {
    id: 'dodge_back', type: 'dodge', kind: 'back', name: 'Back-dash', input: 'Dodge + Away/Neutral',
    startup: 1, iframes: null, pdWindow: null, pdWindowStale: null, recovery: 8,
    travel: { axis: 'x', dist: 2.0, frames: 12 }, cost: 1,
    evades: ['distance'], losesTo: ['range>=2.0', 'forward-dash-punish'],
  },
  dodge_slip: {
    id: 'dodge_slip', type: 'dodge', kind: 'slip', name: 'Slip-through', input: 'Dodge + Toward',
    startup: 2, iframes: [3, 9], pdWindow: [3, 6], pdWindowStale: [3, 8], recovery: 16,
    travel: { axis: 'through', zOffset: 0.6 }, cost: 1,
    evades: ['mid', 'low'], losesTo: ['throw', 'both'],
  },
};

export const DODGES = {
  side: MOVES.dodge_side,
  back: MOVES.dodge_back,
  slip: MOVES.dodge_slip,
};

// Global numbers from the combat doc (+ chosen defaults, see docs/DECISIONS.md).
export const TUNING = {
  tickRate: 60,
  inputBuffer: 6,
  maxHp: 200,
  baseWalkSpeed: 2.2, // m/s at spd 3
  hit: { depthTol: 0.55, trackTol: 1.4 },
  hitstop: { light: 4, heavy: 7, launch: 9 },
  counterHit: { dmgMul: 1.25, stunBonus: 4 },
  pushbackBlock: [0.4, 0.6],
  throwTech: 15,
  pd: {
    timeScale: 0.3, slowTicks: 20, dodgerMomentum: 25, attackerMomentum: -20,
    attackerRecoveryBonus: 10, counterWindowTicks: 40,
  },
  dodgeGauge: { max: 3, regenTicks: 240, cost: 1 },
  read: { window: 3, staleAt: 2, staleDmgMul: 0.7, recoveryAt: 3, recoveryBonus: 6, pdWindowBonus: 2 },
  combo: { scale: [1, 0.8, 0.6, 0.4], maxFollowUps: 3, techInvulnTicks: 60 },
  burst: { cost: 40, startup: 6, push: 1.5, stun: 20, cooldown: 300 },
  momentum: { gainHit: 6, gainTaken: 3, gainPD: 25, veilAt: 100, veilTicks: 480, veilDmgMul: 1.15 },
  round: { rounds: 3, seconds: 60, introTicks: 90, endTicks: 120 },
  bounds: {
    stageX: 6, stageZ: 2, closeAtSec: 20, marginPerSec: 0.18,
    marginPerSecByMap: { saltflats: 0.28 }, outsideDps: 8,
  },
  wallSplat: { dmg: 6, extraStun: 20 },
  domino: {
    enabled: true,
    exposeTicks: 480,
    exposeDmgMul: 0.6,
    exposeRecBonus: 8,
    edgeDist: 1.2,
    edgeShrink: 0.3,
    faultRadius: 1.0,
    faultTicks: 360,
    faultKnockBonusDmg: 6,
    faultDodgeRegenMul: 0.5,
    maxFaults: 2,
    refundMomentum: 10,
    refundDodgeCharges: 1,
    eruptHitstop: 10,
    eruptVelY: 0.38,
  },
};