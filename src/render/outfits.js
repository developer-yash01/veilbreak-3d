// src/render/outfits.js — Agent G
// Data-driven clothing + props. characters_visual.js lists parts ({type, colour, ...}); builders here make them.
// Frames: limb bones have +Y along the bone and +Z = OUTWARD (lateral) side, so "decoration on the outer side" = local +Z.
// Chains are critically-damped spring chains simulated in world space (cloaks, coat tails, scarves) — no cloth sim.
import * as T from 'three';
import { rbox, boxSeg, gearGeo, wheelGeo, sphere, sphereSection, quatYZ, mergeGeos, cached } from './rig_util.js';

const SIDES = [['Left', 1], ['Right', -1]];
const FWD = new T.Vector3(0, 0, 1), DOWN = new T.Vector3(0, -1, 0);
const _a = new T.Vector3(), _p0 = new T.Vector3(), _rest = new T.Vector3(), _des = new T.Vector3(), _dir = new T.Vector3(), _al = new T.Vector3(), _bl = new T.Vector3();

export class SpringChain {
  constructor(rig, anchor, off, rest, segs, stiff = 14) {
    this.a = rig.bones[anchor]; this.off = new T.Vector3(...off); this.rest = new T.Vector3(...rest).normalize();
    this.segs = segs; this.stiff = stiff; this.nodes = segs.map(() => new T.Vector3()); this.init = false;
    this.meshes = segs.map((s) => rig.add('root', boxSeg(s.w, s.len, s.d), rig.mat(s.color, { side: T.DoubleSide }), 0, 0, 0));
  }
  tick(dt, inv) {
    const a = this.a; a.updateWorldMatrix(true, false);
    _p0.copy(this.off).applyMatrix4(a.matrixWorld);
    _rest.copy(this.rest).transformDirection(a.matrixWorld);
    if (!this.init) { _a.copy(_p0); this.nodes.forEach((n, i) => { n.copy(_a).addScaledVector(_rest, this.segs[i].len); _a.copy(n); }); this.init = true; }
    const k = 1 - Math.exp(-this.stiff * Math.min(dt, 1 / 30));
    _a.copy(_p0);
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i], len = this.segs[i].len;
      _des.copy(_rest).multiplyScalar(0.55).addScaledVector(DOWN, 0.45).normalize().multiplyScalar(len).add(_a);
      n.lerp(_des, k);
      _dir.subVectors(n, _a); const l = _dir.length(); if (l > 1e-6) n.copy(_a).addScaledVector(_dir, len / l);   // keep segment length
      _al.copy(_a).applyMatrix4(inv); _bl.copy(n).applyMatrix4(inv);
      const m = this.meshes[i]; m.position.copy(_al); _dir.subVectors(_bl, _al); quatYZ(m.quaternion, _dir, FWD);
      _a.copy(n);
    }
  }
}

const glow = (c, i = 1.6) => ({ emissive: c, emissiveIntensity: i });
const bandGeo = (r, h) => cached(`band${r.toFixed(3)}_${h.toFixed(3)}`, () => new T.CylinderGeometry(r, r, h, 12));

/* ============================== OUTFIT PARTS ============================== */
export const OUTFIT = {
  /** oversized gauntlets with spinning gears + emissive glow (tarek) */
  gauntlet(r, p) {
    const hs = r.v.handSize;
    for (const [S, s] of SIDES) {
      const b = `${S}ForeArm`;
      r.add(b, rbox(0.17 * hs, 0.22 * r.k, 0.17 * hs, 0.05), r.mat(p.color), 0, 0.16 * r.k, 0);
      const g = r.add(b, gearGeo(0.055 * hs, 0.03), r.mat(p.glow, glow(p.glow, 1.8)), 0, 0.16 * r.k, 0.095 * hs, { noOutline: true });
      r.tickers.push((c) => { g.rotation.z += c.dt * 1.6 * s; });
    }
  },
  bootShaft(r, p) { for (const [S] of SIDES) r.add(`${S}Leg`, rbox(0.14, 0.2 * r.k, 0.15, 0.045), r.mat(p.color), 0, 0.3 * r.k, 0); },
  belt(r, p) { r.add('Hips', rbox(r.v.hipW + 0.14, 0.07, 0.26, 0.025), r.mat(p.color), 0, 0.07, 0); },
  pouches(r, p) { for (const [, s] of SIDES) r.add('Hips', rbox(0.07, 0.09, 0.05, 0.015), r.mat(p.color), s * 0.15, 0, 0.07, {}); },
  collar(r, p) { r.add('Neck', rbox(0.19, 0.08, 0.17, 0.03), r.mat(p.color), 0, 0.025, -0.005); },
  hoodDown(r, p) { r.add('Neck', sphere(0.11), r.mat(p.color), 0, -0.01, -0.085, { scale: [1.15, 0.6, 0.8] }); },
  /** hood / headscarf: partial sphere with a front opening (+ optional cloak peak) */
  hood(r, p) {
    const R = 0.14 * r.v.headSize, y = 0.12 * r.k + 0.005, m = r.mat(p.color, { side: T.DoubleSide });
    r.add('Head', sphereSection(R, Math.PI / 2 + 0.75, Math.PI * 2 - 1.5, 0, 2.35), m, 0, y, -0.012);
    if (p.peak) { const g = cached('hoodpeak', () => { const c = new T.ConeGeometry(0.06, 0.2, 5); c.rotateX(-Math.PI / 2); return c; }); r.add('Head', g, m, 0, y - 0.03, -R * 0.95); }
  },
  /** side stripe along limb segments (where: ['UpLeg','Leg',...]) */
  stripe(r, p) {
    for (const w of p.where) for (const [S] of SIDES) {
      const len = r.len[w], rad = r.rad[w];
      r.add(`${S}${w}`, rbox(0.016, len * 0.85, 0.012, 0.004), r.mat(p.color, p.emissive ? glow(p.color, 1.2) : {}), 0, len * 0.5, rad + 0.004, { noOutline: true });
    }
  },
  /** bandage / band wraps (where: ['ForeArm','Leg']) */
  wraps(r, p) {
    const y = { ForeArm: 0.14, Leg: 0.2, UpLeg: 0.2 };
    for (const w of p.where) for (const [S] of SIDES) r.add(`${S}${w}`, bandGeo(r.rad[w] * 1.14, 0.09), r.mat(p.color), 0, (y[w] || 0.15) * r.k, 0, {});
  },
  /** emissive hand wraps (arjun) */
  handWraps(r, p) {
    const hs = r.v.handSize, m = r.mat(p.color, glow(p.color, 1.7));
    for (const [S] of SIDES) { r.add(`${S}Hand`, bandGeo(0.062 * hs, 0.05), m, 0, 0.04 * hs, 0, { noOutline: true }); r.add(`${S}ForeArm`, bandGeo(r.rad.ForeArm * 1.15, 0.05), m, 0, 0.21 * r.k, 0, { noOutline: true }); }
  },
  jacketTrim(r, p) { for (const sx of [-0.085, 0.085]) r.add('Spine1', rbox(0.022, 0.3 * r.k, 0.012, 0.005), r.mat(p.color), sx, 0.1 * r.k, 0.13, { noOutline: true }); },
  cargo(r, p) {
    for (const [S] of SIDES) {
      r.add(`${S}UpLeg`, rbox(0.1, 0.13, 0.05, 0.02), r.mat(p.color), 0, 0.24 * r.k, r.rad.UpLeg + 0.022);
      r.add(`${S}UpLeg`, bandGeo(r.rad.UpLeg * 1.12, 0.03), r.mat(p.strap), 0, 0.12 * r.k, 0, { noOutline: true });
    }
  },
  /** skates: emissive wheels that spin with ground speed */
  wheels(r, p) {
    const m = r.mat(p.color, glow(p.color, 2.0));
    for (const [S, s] of SIDES) for (const z of [0.03, 0.16]) {
      const w = r.add(`${S}Foot`, wheelGeo(0.022, 0.03), m, 0, -0.075, z, { noOutline: true });
      r.tickers.push((c) => { w.rotation.x += (c.speed * c.dt) / 0.022; });
    }
  },
  /** angular faceted pieces (nyxara): shoulder blades, forearm panels, heels, chest panel */
  facets(r, p) {
    const cone = cached('facetcone', () => new T.ConeGeometry(0.055, 0.2, 4));
    for (const [S, s] of SIDES) {
      r.add(`${S}Shoulder`, cone, r.mat(p.color), s * 0.03, 0.09, 0, { rot: [0, 0, -s * 0.6] });
      r.add(`${S}ForeArm`, rbox(0.014, 0.22 * r.k, 0.09, 0.005), r.mat(p.panel), 0, 0.15 * r.k, r.rad.ForeArm + 0.02);
      r.add(`${S}Foot`, rbox(0.045, 0.1, 0.045, 0.012), r.mat(p.heel), 0, -0.095, -0.075);
    }
    r.add('Spine1', rbox(0.2, 0.2, 0.02, 0.006), r.mat(p.panel), 0, 0.14 * r.k, 0.13, { noOutline: true });
  },
  /** generic spring chain: cape, coat tails, scarf, drawstrings. mirror:true adds the x-flipped twin */
  chain(r, p) {
    const make = (off, rest) => { const ch = new SpringChain(r, p.anchor, off, rest, p.segs, p.stiff || 14); r.chains.push(ch); r.tickers.push((c) => ch.tick(c.dt, c.inv)); };
    make(p.off, p.rest);
    if (p.mirror) make([-p.off[0], p.off[1], p.off[2]], [-p.rest[0], p.rest[1], p.rest[2]]);
  },
};

/* ============================== PROPS ============================== */
export const PROPS = {
  /** orbiting shards / paper cranes — meshes exposed in rig.orbiters as VFX anchors */
  orbit(r, p) {
    const crane = p.shape === 'crane';
    const geo = cached(crane ? 'crane' : 'shard', () => (crane ? new T.TetrahedronGeometry(0.05) : new T.OctahedronGeometry(0.05)));
    const ms = [];
    for (let i = 0; i < p.n; i++) {
      const m = r.add(p.anchor, geo, r.mat(p.color, p.emissive ? glow(p.color, 1) : {}), 0, 0, 0);
      m.scale.set(...(crane ? [1.6, 0.6, 1.1] : [0.6, 1.7, 0.6])); ms.push(m); r.orbiters.push(m);
    }
    r.tickers.push((c) => ms.forEach((m, i) => {
      const a = c.time * p.speed + (i * Math.PI * 2) / ms.length;
      m.position.set(Math.cos(a) * p.radius, p.height + Math.sin(c.time * 2 + i) * 0.05, Math.sin(a) * p.radius);
      m.rotation.y += c.dt * 2; m.rotation.x += c.dt * 1.3;
    }));
  },
  fan(r, p) {
    const geo = cached('fan', () => new T.CircleGeometry(0.16, 6, 0.2, 2.4));
    r.add('RightHand', geo, r.mat(p.color, { ...glow(p.color, 0.6), side: T.DoubleSide }), 0, 0.12 * r.v.handSize, 0, { noOutline: true, rot: [0, Math.PI / 2, 0] });
  },
  /** hourglass staff with fire; follows the right hand in rig space, stays upright */
  staff(r, p) {
    const k = r.k, hand = r.bones.RightHand;
    const pole = r.add('root', cached('pole' + k.toFixed(2), () => { const g = new T.CylinderGeometry(0.018, 0.018, 1.5 * k, 8); g.translate(0, 0.45 * k, 0); return g; }), r.mat(p.pole), 0, 0, 0);
    const hg = r.add('root', cached('hourglass', () => {
      const a = new T.ConeGeometry(0.06, 0.1, 8); a.rotateX(Math.PI); a.translate(0, 0.05, 0);
      const b = new T.ConeGeometry(0.06, 0.1, 8); b.translate(0, -0.05, 0); return mergeGeos([a, b]);
    }), r.mat('#a8743c'), 0, 0, 0);
    const fire = r.add('root', cached('fire', () => new T.ConeGeometry(0.045, 0.17, 6)), r.mat(p.fire, glow(p.fire, 2.6)), 0, 0, 0, { noOutline: true });
    r.fire = fire;
    r.tickers.push((c) => {
      const h = hand.position;
      pole.position.copy(h); hg.position.set(h.x, h.y + 1.1 * k, h.z); fire.position.set(h.x, h.y + 1.1 * k + 0.13, h.z);
      fire.scale.set(1, 1 + 0.18 * Math.sin(c.time * 13) + 0.1 * Math.sin(c.time * 7.3), 1);
    });
  },
};

export function buildOutfit(r) {
  for (const p of r.v.outfit || []) { const f = OUTFIT[p.type]; if (f) f(r, p); else console.warn('[Fighter3D] unknown outfit part: ' + p.type); }
  for (const p of r.v.props || []) { const f = PROPS[p.type]; if (f) f(r, p); else console.warn('[Fighter3D] unknown prop: ' + p.type); }
}
