// src/render/rig_procedural.js — Agent G
// 19-joint skeleton as THREE.Group bones (children of rig.root, driven analytically each frame — no skinning),
// toon-shaded meshes with inverted-hull outlines, painted face, hair/beard, outfit parts, 2-bone IK for all four limbs.
import * as T from 'three';
import { TOON } from '../config/characters_visual.js';
import { capsuleY, rbox, sphere, sphereSection, spikeGeo, quatYZ, quatZY, ik2, toonMat, outlineMat, faceTexture, cached } from './rig_util.js';
import { buildOutfit } from './outfits.js';

export const BONES = ['Hips', 'Spine', 'Spine1', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm',
  'LeftHand', 'RightHand', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot'];   // 19 (Mixamo-style names so VFX/others can getBone)
const SIDES = [['Left', 1], ['Right', -1]];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const Eu = new T.Euler(), qH = new T.Quaternion(), qS = new T.Quaternion(), qC = new T.Quaternion(), qD = new T.Quaternion(), qT = new T.Quaternion(), qT2 = new T.Quaternion();
const vHips = new T.Vector3(), vSpine = new T.Vector3(), vChest = new T.Vector3(), vNeck = new T.Vector3(), vHead = new T.Vector3();
const sh = new T.Vector3(), tgt = new T.Vector3(), rel = new T.Vector3(), pole = new T.Vector3(), hint = new T.Vector3(), mid = new T.Vector3(), end = new T.Vector3();
const dv = new T.Vector3(), dv2 = new T.Vector3(), hf = new T.Vector3(), flat = new T.Vector3(), perp = new T.Vector3(), fv = new T.Vector3(), yh = new T.Vector3(), UP = new T.Vector3(0, 1, 0);

export class ProceduralRig {
  constructor(id, v) {
    this.id = id; this.v = v; this.k = v.height / 1.8;
    const t = v.limbThickness, th = v.thick || {};
    this.rad = { Arm: 0.05 * t * (th.upperArm || 1), ForeArm: 0.042 * t * (th.foreArm || 1), UpLeg: 0.072 * t * (th.thigh || 1), Leg: 0.054 * t * (th.shin || 1) };
    this.len = { Arm: 0.30 * this.k, ForeArm: 0.27 * this.k, UpLeg: 0.45 * this.k, Leg: 0.44 * this.k };
    this.root = new T.Group(); this.root.name = 'rig_' + id;
    this.bones = {}; this.boneList = []; this.meshes = []; this.shells = []; this.tickers = []; this.chains = []; this.orbiters = [];
    this.allMats = new Map(); this.outlineOn = true;
    this.rimU = { rimColor: { value: new T.Color(v.accent) }, rimK: { value: v.rim ?? TOON.rim } };
    this.outlineU = { outlineW: { value: v.outline ?? TOON.outline } };
    this.outlineMat = outlineMat(this.outlineU);
    for (const n of BONES) { const g = new T.Group(); g.name = n; this.root.add(g); this.bones[n] = g; this.boneList.push(g); }
    this._body(); this._head(); buildOutfit(this);
    if (this.meshes.length > 40) console.warn(`[Fighter3D] ${id}: ${this.meshes.length} meshes (> 40)`);
  }

  /** cached toon material by colour+options */
  mat(color, o = {}) {
    const key = color + '|' + JSON.stringify(o);
    let m = this.allMats.get(key);
    if (!m) { m = toonMat(this.rimU, color, o); if (o.emissive) m.userData.glow = true; this.allMats.set(key, m); }
    return m;
  }
  add(bone, geo, mat, x = 0, y = 0, z = 0, o = {}) {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z);
    if (o.scale) m.scale.set(...o.scale); if (o.rot) m.rotation.set(...o.rot);
    m.castShadow = true; (bone === 'root' ? this.root : this.bones[bone]).add(m); this.meshes.push(m);
    if (!o.noOutline) { const s = new T.Mesh(geo, this.outlineMat); s.userData.shell = true; s.visible = this.outlineOn; m.add(s); this.shells.push(s); }
    return m;
  }

  _body() {
    const v = this.v, k = this.k, S = v.slots || {}, c = (n) => this.mat(S[n] || '#1a1c24'), hs = v.handSize, r = this.rad;
    const chestW = v.shoulderW * 0.78 * v.torsoTaper;
    this.add('Hips', rbox(v.hipW + 0.1, 0.2 * k, 0.22, 0.06), c('pelvis'));
    this.add('Spine', rbox(v.waistW, 0.24 * k, 0.19, 0.05), c('abdomen'), 0, 0.07 * k, 0);
    this.add('Spine1', rbox(chestW, 0.36 * k, 0.25, 0.07), c('chest'), 0, 0.1 * k, 0);
    this.add('Neck', capsuleY(0.04, 0.11 * k), this.mat(v.skinTone));
    for (const [N] of SIDES) {
      this.add(`${N}Arm`, capsuleY(r.Arm, this.len.Arm), c('upperArm'));
      this.add(`${N}ForeArm`, capsuleY(r.ForeArm, this.len.ForeArm), c('foreArm'));
      this.add(`${N}Hand`, rbox(0.1 * hs, 0.13 * hs, 0.11 * hs, 0.035 * hs), c('hand'), 0, 0.06 * hs, 0);
      this.add(`${N}UpLeg`, capsuleY(r.UpLeg, this.len.UpLeg), c('thigh'));
      this.add(`${N}Leg`, capsuleY(r.Leg, this.len.Leg), c('shin'));
      this.add(`${N}Foot`, rbox(0.11, 0.09, 0.27, 0.035), c('boot'), 0, -0.045, 0.075);
    }
  }

  /** shaped head (jaw, brow ridge, nose wedge), painted face patch, hair + beard primitives */
  _head() {
    const v = this.v, k = this.k, hs = v.headSize, R = 0.105 * hs, y = 0.12 * k, skin = this.mat(v.skinTone), sc = [1, 1.08, 0.97];
    this.add('Head', sphere(R), skin, 0, y, 0, { scale: sc });
    this.add('Head', rbox(0.13 * hs * (v.jaw || 1), 0.07, 0.12, 0.03), skin, 0, y - 0.055, 0.012);
    this.add('Head', cached('nose' + hs, () => { const g = new T.ConeGeometry(0.02 * hs, 0.05 * hs, 4); g.rotateX(Math.PI / 2); return g; }), skin, 0, y - 0.012, R * 0.98, { noOutline: true });
    this.add('Head', rbox(0.15 * hs, 0.02, 0.04, 0.008), skin, 0, y + 0.028, R * 0.88, { noOutline: true });
    this.faceTex = faceTexture(v.skinTone, v.face || {});
    this.add('Head', sphereSection(R * 1.012, Math.PI / 2 - 0.8, 1.6, 1.0, 1.15), this.mat('#ffffff', { map: this.faceTex, noRim: true }), 0, y, 0, { scale: sc, noOutline: true });

    const hr = v.hair;
    if (hr) {
      const hm = this.mat(hr.color);
      this.add('Head', sphereSection(R * 1.07, 0, Math.PI * 2, 0, 1.5), hm, 0, y + 0.012, -0.01, { scale: sc });
      if (hr.style === 'spiky' || hr.style === 'messy') {
        const messy = hr.style === 'messy', list = [];
        for (let i = 0; i < (messy ? 6 : 7); i++) {
          const a = (i * Math.PI * 2) / (messy ? 6 : 7) + (messy ? 0.4 : 0), j = messy ? 0.35 * Math.sin(i * 2.7) : 0;
          list.push({ pos: [Math.sin(a) * R * 0.7, R * 0.62, Math.cos(a) * R * 0.7 - R * 0.1], dir: [Math.sin(a) * (messy ? 1 : 0.5) + j, 1, Math.cos(a) * (messy ? 1 : 0.5) - 0.1], r: messy ? 0.04 : 0.035, h: messy ? 0.08 : 0.11 });
        }
        this.add('Head', spikeGeo(`${this.id}`, list, hr.color, hr.tip), this.mat('#ffffff', { vertexColors: true }), 0, y, 0);
      }
    }
    const bd = v.beard;
    if (bd) this.add('Head', sphereSection(R * (bd.style === 'stubble' ? 1.025 : 1.07), Math.PI / 2 - 1.25, 2.5, 1.45, 1.2), this.mat(bd.color), 0, y, 0.004, { scale: sc, noOutline: true });
  }

  getBone(n) { return this.bones[n] || this.bones[n.replace(/^mixamorig/, '')] || null; }
  setOutline(on) { this.outlineOn = on; for (const s of this.shells) s.visible = on; }
  /** white hit flash / accent glow pulse */
  flash(on) { for (const m of this.allMats.values()) { if (on) { m.emissive.setScalar(1); m.emissiveIntensity = m.userData.glow ? 3 : 0.8; } else { m.emissive.copy(m.userData.e0); m.emissiveIntensity = m.userData.i0; } } }
  glow(f) { for (const m of this.allMats.values()) if (m.userData.glow) m.emissiveIntensity = m.userData.i0 * f; }
  tick(c) { for (const f of this.tickers) f(c); }
  dispose() { for (const m of this.allMats.values()) m.dispose(); this.outlineMat.dispose(); if (this.faceTex) this.faceTex.dispose(); }

  _place(bone, pos, dir, hintv) { bone.position.copy(pos); quatYZ(bone.quaternion, dir, hintv); }

  /** pose (see poses.js) → bone transforms. Hand/foot targets are solved with 2-bone IK. */
  apply(P) {
    const k = this.k, v = this.v, B = this.bones;
    Eu.set(P.hp, P.hy, P.hz, 'YXZ'); qH.setFromEuler(Eu);
    Eu.set(P.sp * 0.5, P.sy * 0.5, P.sz * 0.5, 'YXZ'); qT.setFromEuler(Eu);
    qS.copy(qH).multiply(qT); qC.copy(qS).multiply(qT);
    Eu.set(P.dp, P.dy, 0, 'YXZ'); qT2.setFromEuler(Eu); qD.copy(qC).multiply(qT2);
    vHips.set(P.hip[0] * k, (0.98 + P.hip[1]) * k, P.hip[2] * k);
    vSpine.set(0, 0.08 * k, 0).applyQuaternion(qH).add(vHips);
    vChest.set(0, 0.18 * k, 0).applyQuaternion(qS).add(vSpine);
    vNeck.set(0, 0.26 * k, 0).applyQuaternion(qC).add(vChest);
    vHead.set(0, 0.07 * k, 0).applyQuaternion(qC).add(vNeck);
    B.Hips.position.copy(vHips); B.Hips.quaternion.copy(qH);
    B.Spine.position.copy(vSpine); B.Spine.quaternion.copy(qS);
    B.Spine1.position.copy(vChest); B.Spine1.quaternion.copy(qC);
    B.Neck.position.copy(vNeck); B.Neck.quaternion.copy(qC);
    B.Head.position.copy(vHead); B.Head.quaternion.copy(qD);

    for (const [N, s] of SIDES) {
      /* ---- arm ---- */
      sh.set(s * v.shoulderW * 0.5, 0.22 * k, 0).applyQuaternion(qC).add(vChest);
      const h = P[s > 0 ? 'hL' : 'hR'];
      tgt.set(h[0] * k, h[1] * k, h[2] * k);
      if (P.hf > 0) { rel.set(h[0] * k, (h[1] - 1.24) * k, h[2] * k).applyQuaternion(qC).add(vChest); tgt.lerp(rel, P.hf); }
      pole.set(s * 0.6, -1, -0.35).applyQuaternion(qC);
      hint.set(s, 0, 0).applyQuaternion(qC);                       // limb +Z = outward
      ik2(sh, tgt, this.len.Arm, this.len.ForeArm, pole, mid, end);
      this._place(B[`${N}Arm`], sh, dv.subVectors(mid, sh), hint);
      dv2.subVectors(end, mid);
      this._place(B[`${N}ForeArm`], mid, dv2, hint);
      this._place(B[`${N}Hand`], end, dv2, hint);
      B[`${N}Shoulder`].position.copy(sh); B[`${N}Shoulder`].quaternion.copy(qC);

      /* ---- leg ---- */
      const hip = sh.set(s * v.hipW * 0.5, -0.07 * k, 0).applyQuaternion(qH).add(vHips);
      const f = P[s > 0 ? 'fL' : 'fR'], ax = s * v.stanceWidth + f[0], ay = 0.08 + f[1], az = (s > 0 ? 0.18 : -0.18) + f[2];
      tgt.set(ax * k, ay * k, az * k);
      if (P.ff > 0) { rel.set(ax * k, (ay - 0.98) * k, az * k).applyQuaternion(qH).add(vHips); tgt.lerp(rel, P.ff); }
      pole.set(s * 0.2, 0, 1).applyQuaternion(qH);
      hint.set(s, 0, 0).applyQuaternion(qH);
      ik2(hip, tgt, this.len.UpLeg, this.len.Leg, pole, mid, end);
      this._place(B[`${N}UpLeg`], hip, dv.subVectors(mid, hip), hint);
      this._place(B[`${N}Leg`], mid, dv2.subVectors(end, mid), hint);

      /* ---- foot: flat when planted, follows the shin when lifted, toe-point for kicks ---- */
      dv.copy(dv2).normalize();
      hf.set(0, 0, 1).applyQuaternion(qH);
      perp.copy(hf).addScaledVector(dv, -hf.dot(dv)); if (perp.lengthSq() < 1e-6) perp.set(0, 1, 0); perp.normalize();
      flat.copy(hf); flat.y = 0;
      let lw = clamp((end.y / k - 0.08) / 0.2, 0, 1);
      if (flat.lengthSq() < 0.09) lw = 1; else flat.normalize();
      fv.copy(flat).lerp(perp, lw);
      fv.lerp(dv, P[s > 0 ? 'tL' : 'tR'] || 0).normalize();
      yh.copy(UP).lerp(dv2.set(-dv.x, -dv.y, -dv.z), lw);
      B[`${N}Foot`].position.copy(end); quatZY(B[`${N}Foot`].quaternion, fv, yh);
    }
  }
}
