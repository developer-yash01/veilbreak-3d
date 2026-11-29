// src/config/characters_visual.js — Agent G
// ALL numbers/colours that shape a fighter. The rig reads this; nothing is hardcoded there.
// Colours are taken from the team's concept art (pitch-deck crops) + docs/12 table; tune here after comparing with
// assets/reference/sprite_<id>.png. Units: metres (rig baseline 1.8 m; vertical dims scale by height/1.8).
//
// body:   shoulderW / waistW / hipW (joint & box widths), torsoTaper (chest width mult), limbThickness / handSize / headSize (mults),
//         stanceWidth (half distance between feet), guardHeight (idle wrist height), breathRate Hz, breathAmp m, idleSway m, bounce m
// slots:  colour of each body region (chest, abdomen, pelvis, upperArm, foreArm, hand, thigh, shin, boot) — this IS the base clothing
// thick:  optional per-segment radius multipliers (baggy trousers etc.)
// hair:{style:'short'|'spiky'|'messy', color, tip}   beard:{style:'full'|'stubble', color}   face:{brow, browW, eye, kohl, lips, eyeShadow}
// outfit: parts built by outfits.js OUTFIT table      props: PROPS table (orbiting shards, fan, staff …)

export const TOON = { outline: 0.012, rim: 0.9 };

const chainBack = (color, lining, anchor = 'Hips') => ({
  type: 'chain', anchor, mirror: true, off: [0.08, -0.02, -0.1], rest: [0, -1, -0.45], stiff: 10,
  segs: [{ len: 0.22, w: 0.13, d: 0.022, color }, { len: 0.22, w: 0.13, d: 0.022, color: lining || color }],
});

export const CHARACTERS_VISUAL = {
  tarek: {
    sex: 'M', role: 'Clockwork Pugilist', height: 1.88, shoulderW: 0.50, waistW: 0.36, hipW: 0.24, torsoTaper: 1.12,
    limbThickness: 1.25, handSize: 1.5, headSize: 1.0, stanceWidth: 0.21, breathRate: 0.45, breathAmp: 0.012,
    guardHeight: 1.52, idleSway: 0.012, bounce: 0.004, accent: '#ffae1a', skinTone: '#c28a62', jaw: 1.2,
    // brown waistcoat over cream shirt, sleeves rolled (bare forearms), slate trousers, brown boots, brass gauntlets
    slots: { chest: '#6b4527', abdomen: '#e8dcc0', pelvis: '#59606b', upperArm: '#e8dcc0', foreArm: '#c28a62', hand: '#c9921a', thigh: '#59606b', shin: '#59606b', boot: '#6a4426' },
    hair: { style: 'short', color: '#2a1b12' }, beard: { style: 'full', color: '#2a1b12' },
    face: { brow: '#22160e', browW: 6, eye: '#2a170c', lips: '#8a4a3a' },
    outfit: [{ type: 'belt', color: '#3b2a1b' }, { type: 'gauntlet', color: '#c9921a', glow: '#ffae1a' }, { type: 'bootShaft', color: '#6a4426' }],
    props: [],
  },
  zain: {
    sex: 'M', role: 'Neon Skater', height: 1.76, shoulderW: 0.40, waistW: 0.27, hipW: 0.20, torsoTaper: 1.0,
    limbThickness: 0.88, handSize: 0.95, headSize: 0.95, stanceWidth: 0.17, breathRate: 0.9, breathAmp: 0.008,
    guardHeight: 1.30, idleSway: 0.03, bounce: 0.03, accent: '#2ee6ff', skinTone: '#9a6540', jaw: 0.9,
    // neon lime hoodie (hood down), black joggers + lime stripe, black/lime skates, fingerless gloves
    slots: { chest: '#b7f10a', abdomen: '#b7f10a', pelvis: '#15171c', upperArm: '#b7f10a', foreArm: '#b7f10a', hand: '#15171c', thigh: '#15171c', shin: '#15171c', boot: '#15171c' },
    hair: { style: 'spiky', color: '#101010', tip: '#b7f10a' }, beard: null,
    face: { brow: '#101010', browW: 3, eye: '#1b0f08', lips: '#7a4030' },
    outfit: [
      { type: 'hoodDown', color: '#b7f10a' },
      { type: 'chain', anchor: 'Neck', mirror: true, off: [0.045, 0.0, 0.075], rest: [0, -1, 0.3], stiff: 18, segs: [{ len: 0.11, w: 0.014, d: 0.014, color: '#f2fff0' }] },
      { type: 'stripe', where: ['UpLeg', 'Leg'], color: '#b7f10a', emissive: true },
      { type: 'wheels', color: '#2ee6ff' },
    ],
    props: [],
  },
  dorian: {
    sex: 'M', role: 'Ferro-Brawler', height: 1.84, shoulderW: 0.50, waistW: 0.34, hipW: 0.23, torsoTaper: 1.1,
    limbThickness: 1.2, handSize: 1.2, headSize: 1.0, stanceWidth: 0.22, breathRate: 0.6, breathAmp: 0.015,
    guardHeight: 1.42, idleSway: 0.004, bounce: 0.0, accent: '#94a3b8', skinTone: '#d4a483', jaw: 1.15,
    // long olive trench coat (coat tails on springs), grey henley open at the neck, brown trousers, black boots/gloves
    slots: { chest: '#556b2f', abdomen: '#4f6430', pelvis: '#6b4a2d', upperArm: '#556b2f', foreArm: '#556b2f', hand: '#17181c', thigh: '#6b4a2d', shin: '#6b4a2d', boot: '#17181c' },
    hair: { style: 'messy', color: '#6b5d4f' }, beard: { style: 'stubble', color: '#7c6f62' },
    face: { brow: '#4d4338', browW: 6, eye: '#3a2a1c', lips: '#8a5a4a' },
    outfit: [
      { type: 'collar', color: '#8a8f98' },
      { type: 'chain', anchor: 'Hips', mirror: true, off: [0.1, -0.02, -0.1], rest: [0, -1, -0.45], stiff: 10, segs: [{ len: 0.22, w: 0.15, d: 0.025, color: '#4f6430' }, { len: 0.22, w: 0.15, d: 0.025, color: '#475a2a' }] },
      { type: 'chain', anchor: 'Hips', mirror: true, off: [0.1, -0.02, 0.1], rest: [0, -1, 0.2], stiff: 12, segs: [{ len: 0.2, w: 0.14, d: 0.025, color: '#556b2f' }, { len: 0.2, w: 0.14, d: 0.025, color: '#4f6430' }] },
    ],
    props: [{ type: 'orbit', n: 5, anchor: 'Spine1', radius: 0.55, height: 0.05, shape: 'shard', color: '#8f98a3', speed: 1.4 }],
  },
  arjun: {
    sex: 'M', role: 'Shadow-Mirror', height: 1.80, shoulderW: 0.44, waistW: 0.30, hipW: 0.21, torsoTaper: 1.05,
    limbThickness: 1.0, handSize: 1.0, headSize: 1.0, stanceWidth: 0.18, breathRate: 0.5, breathAmp: 0.008,
    guardHeight: 1.46, idleSway: 0.006, bounce: 0.004, accent: '#ff2bd6', skinTone: '#a0714a', jaw: 1.0,
    // black leather jacket with red trim + high collar, black shirt, black cargo pants with straps, combat boots, red-lined coat tails
    slots: { chest: '#14151a', abdomen: '#0e0f13', pelvis: '#101116', upperArm: '#14151a', foreArm: '#14151a', hand: '#0e0f13', thigh: '#101116', shin: '#101116', boot: '#0b0c10' },
    hair: { style: 'spiky', color: '#0b0b0f' }, beard: null,
    face: { brow: '#0b0b0f', browW: 5, eye: '#1b0f08', lips: '#7a4030' },
    outfit: [
      { type: 'collar', color: '#14151a' },
      { type: 'jacketTrim', color: '#c81e3c' },
      { type: 'cargo', color: '#101116', strap: '#c81e3c' },
      chainBack('#14151a', '#c81e3c'),
      { type: 'handWraps', color: '#ff2bd6' },
    ],
    props: [],
  },
  nyxara: {
    sex: 'F', role: 'Origami Blade', height: 1.72, shoulderW: 0.36, waistW: 0.22, hipW: 0.21, torsoTaper: 1.0,
    limbThickness: 0.82, handSize: 0.85, headSize: 1.05, stanceWidth: 0.16, breathRate: 1.0, breathAmp: 0.009,
    guardHeight: 1.36, idleSway: 0.02, bounce: 0.02, accent: '#c084fc', skinTone: '#b9aebd', jaw: 0.85,
    // faceted purple hooded cloak with trailing cape, angular purple suit, heeled boots, pink fan, paper cranes
    slots: { chest: '#5b2a86', abdomen: '#4a2270', pelvis: '#43206a', upperArm: '#4a2270', foreArm: '#4a2270', hand: '#3a1a58', thigh: '#43206a', shin: '#43206a', boot: '#2b1346' },
    hair: null, beard: null,
    face: { brow: '#241033', browW: 3, eye: '#2a1038', kohl: true, eyeShadow: 'rgba(40,10,60,.45)', lips: '#4a1a5e' },
    outfit: [
      { type: 'hood', color: '#6c2fa8', peak: true },
      { type: 'chain', anchor: 'Spine1', off: [0, 0.2, -0.12], rest: [0, -1, -0.4], stiff: 9, segs: [{ len: 0.22, w: 0.3, d: 0.02, color: '#5b2a86' }, { len: 0.22, w: 0.34, d: 0.02, color: '#6c2fa8' }, { len: 0.2, w: 0.3, d: 0.02, color: '#7d3fc0' }] },
      { type: 'facets', color: '#8a4fd0', panel: '#9b6ae0', heel: '#2b1346' },
    ],
    props: [{ type: 'fan', color: '#ff7fd0' }, { type: 'orbit', n: 3, anchor: 'Spine1', radius: 0.5, height: 0.25, shape: 'crane', color: '#d9b8ff', emissive: true, speed: 1.1 }],
  },
  soraia: {
    sex: 'F', role: 'Glass Alchemist', height: 1.70, shoulderW: 0.37, waistW: 0.24, hipW: 0.22, torsoTaper: 1.0,
    limbThickness: 0.9, handSize: 0.9, headSize: 1.05, stanceWidth: 0.17, breathRate: 0.6, breathAmp: 0.008,
    guardHeight: 1.38, idleSway: 0.012, bounce: 0.006, accent: '#ff8a1e', skinTone: '#a56a45', jaw: 0.9,
    thick: { thigh: 1.22, shin: 1.15 },
    // tan/orange hooded headscarf + long scarf, red-orange wrap robe + cream sash, cream baggy pants, bandage wraps, sandals, hourglass staff
    slots: { chest: '#c4452a', abdomen: '#c4452a', pelvis: '#eadfc6', upperArm: '#c4452a', foreArm: '#a56a45', hand: '#a56a45', thigh: '#eadfc6', shin: '#eadfc6', boot: '#8a5a3a' },
    hair: null, beard: null,
    face: { brow: '#1c120c', browW: 4, eye: '#1a0e08', kohl: true, lips: '#8a3a2a' },
    outfit: [
      { type: 'hood', color: '#d9893a', peak: false },
      { type: 'chain', anchor: 'Neck', off: [-0.05, 0, -0.06], rest: [0, -0.6, -1], stiff: 9, segs: [0, 1, 2, 3].map((i) => ({ len: 0.2, w: 0.1, d: 0.015, color: i % 2 ? '#e0a050' : '#d9893a' })) },
      { type: 'belt', color: '#efe3c5' },
      { type: 'pouches', color: '#a8743c' },
      { type: 'wraps', color: '#efe3c5', where: ['ForeArm', 'Leg'] },
    ],
    props: [{ type: 'staff', pole: '#6a4a2a', fire: '#ff8a1e' }],
  },
};

export const DEFAULT_VISUAL_ID = 'arjun';   // used (with a warning) for unknown fighter ids
