// src/render/rig_util.js — Agent G
// Shared helpers: cached geometry, rounded boxes with analytic normals, geometry merge, 2-bone IK,
// basis helpers, toon material (3-step ramp + fresnel rim), inverted-hull outline material, face texture.
import * as T from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const f3 = (x) => x.toFixed(3);
const _gc = new Map();
export const cached = (key, make) => { let g = _gc.get(key); if (!g) { g = make(); _gc.set(key, g); } return g; };

/* ---------- geometry (all shared via cache) ---------- */
/** capsule from y=0 (joint) to y=len (child joint) */
export const capsuleY = (r, len) => cached(`c${f3(r)}_${f3(len)}`, () => {
  const g = new T.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 4, 10); g.translate(0, len / 2, 0); return g;
});
export const sphere = (r, ws = 16, hs = 12) => cached(`s${f3(r)}_${ws}_${hs}`, () => new T.SphereGeometry(r, ws, hs));
export const sphereSection = (r, phiS, phiL, thS, thL) =>
  cached(`ss${f3(r)}_${f3(phiS)}_${f3(phiL)}_${f3(thS)}_${f3(thL)}`, () => new T.SphereGeometry(r, 18, 12, phiS, phiL, thS, thL));

/** rounded box; normals computed analytically from the rounding vector -> smooth shading AND a crack-free outline hull */
export const rbox = (w, h, d, r) => cached(`b${f3(w)}_${f3(h)}_${f3(d)}_${f3(r)}`, () => {
  r = Math.min(r, w / 2, h / 2, d / 2) * 0.999;
  const g = new T.BoxGeometry(w, h, d, 4, 4, 4), p = g.attributes.position, nrm = g.attributes.normal;
  const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r, v = new T.Vector3(), c = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(clamp(v.x, -hw, hw), clamp(v.y, -hh, hh), clamp(v.z, -hd, hd));
    v.sub(c); if (v.lengthSq() > 1e-12) v.normalize(); else v.set(0, 0, 1);
    nrm.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r);
  }
  return g;
});
/** rounded box hanging from y=0 down... extends from y=0 to y=len (cloth/cape segments) */
export const boxSeg = (w, len, d) => cached(`seg${f3(w)}_${f3(len)}_${f3(d)}`, () => { const g = rbox(w, len, d, Math.min(w, d) * 0.3).clone(); g.translate(0, len / 2, 0); return g; });
export const gearGeo = (r = 0.055, h = 0.03) => cached(`gear${f3(r)}_${f3(h)}`, () => { const g = new T.CylinderGeometry(r, r, h, 10); g.rotateX(Math.PI / 2); return g; }); // axis = Z
export const wheelGeo = (r = 0.02, h = 0.03) => cached(`wheel${f3(r)}_${f3(h)}`, () => { const g = new T.CylinderGeometry(r, r, h, 12); g.rotateZ(Math.PI / 2); return g; }); // axis = X

export function mergeGeos(list) {
  const P = [], N = [], C = [];
  for (let g of list) {
    if (g.index) g = g.toNonIndexed();
    const n = g.attributes.position.count * 3, pa = g.attributes.position.array, na = g.attributes.normal.array, ca = g.attributes.color;
    for (let i = 0; i < n; i++) { P.push(pa[i]); N.push(na[i]); C.push(ca ? ca.array[i] : 1); }
  }
  const o = new T.BufferGeometry();
  o.setAttribute('position', new T.Float32BufferAttribute(P, 3));
  o.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
  o.setAttribute('color', new T.Float32BufferAttribute(C, 3));
  return o;
}
/** merged spikes with base→tip vertex colours. list: [{pos:[x,y,z], dir:[x,y,z], r, h}] */
export function spikeGeo(key, list, baseCol, tipCol) {
  return cached('spk' + key, () => {
    const bc = new T.Color(baseCol), tc = new T.Color(tipCol || baseCol), Y = new T.Vector3(0, 1, 0), q = new T.Quaternion();
    return mergeGeos(list.map((s) => {
      const g = new T.ConeGeometry(s.r, s.h, 5, 2); g.translate(0, s.h / 2, 0);
      const p = g.attributes.position, col = [];
      for (let i = 0; i < p.count; i++) { const c = p.getY(i) / s.h > 0.55 ? tc : bc; col.push(c.r, c.g, c.b); }
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      q.setFromUnitVectors(Y, new T.Vector3(...s.dir).normalize()); g.applyQuaternion(q); g.translate(...s.pos);
      return g;
    }));
  });
}

/* ---------- basis + IK ---------- */
const _x = new T.Vector3(), _y = new T.Vector3(), _z = new T.Vector3(), _m = new T.Matrix4(), ALT = new T.Vector3(0, 0, 1), ALT2 = new T.Vector3(1, 0, 0);
/** orientation with +Y along `y`, +Z as close as possible to `zh` */
export function quatYZ(q, y, zh) {
  _y.copy(y).normalize(); _x.crossVectors(_y, zh);
  if (_x.lengthSq() < 1e-6) _x.crossVectors(_y, Math.abs(_y.z) > 0.9 ? ALT2 : ALT);
  _x.normalize(); _z.crossVectors(_x, _y); _m.makeBasis(_x, _y, _z); return q.setFromRotationMatrix(_m);
}
/** orientation with +Z along `z`, +Y as close as possible to `yh` */
export function quatZY(q, z, yh) {
  _z.copy(z).normalize(); _x.crossVectors(yh, _z);
  if (_x.lengthSq() < 1e-6) _x.crossVectors(ALT2, _z);
  _x.normalize(); _y.crossVectors(_z, _x); _m.makeBasis(_x, _y, _z); return q.setFromRotationMatrix(_m);
}
const _d = new T.Vector3(), _p = new T.Vector3();
/** analytic 2-bone IK (law of cosines). Writes elbow/knee into outMid, clamped end into outEnd. */
export function ik2(root, target, l1, l2, pole, outMid, outEnd) {
  _d.subVectors(target, root);
  let dist = _d.length(); if (dist < 1e-6) _d.set(0, -1, 0); else _d.divideScalar(dist);
  dist = clamp(dist, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4);
  const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_p.lengthSq() < 1e-8) _p.set(0, 0, 1).addScaledVector(_d, -_d.z);
  _p.normalize();
  outMid.copy(root).addScaledVector(_d, l1 * cosA).addScaledVector(_p, l1 * sinA);
  outEnd.copy(root).addScaledVector(_d, dist);
}

/* ---------- toon material: 3-step ramp + fresnel rim ---------- */
let _ramp = null;
export function ramp() {
  if (!_ramp) { _ramp = new T.DataTexture(new Uint8Array([85, 165, 255]), 3, 1, T.RedFormat); _ramp.minFilter = _ramp.magFilter = T.NearestFilter; _ramp.unpackAlignment = 1; _ramp.needsUpdate = true; }
  return _ramp;
}
export function toonMat(rimU, color, o = {}) {
  const { noRim, ...mo } = o;
  const m = new T.MeshToonMaterial({ color, gradientMap: ramp(), ...mo });
  if (!noRim) {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.rimColor = rimU.rimColor; sh.uniforms.rimK = rimU.rimK;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 rimColor;\nuniform float rimK;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float rimF = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.4); totalEmissiveRadiance += rimColor * rimF * rimK; }');
    };
    m.customProgramCacheKey = () => 'toonrim';
  }
  m.userData.e0 = m.emissive.clone(); m.userData.i0 = m.emissiveIntensity;
  return m;
}
/** inverted hull: back-faces pushed out along the normal */
export function outlineMat(u) {
  const m = new T.MeshBasicMaterial({ color: 0x07080d, side: T.BackSide, fog: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.outlineW = u.outlineW;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float outlineW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normalize(normal) * outlineW;');
  };
  m.customProgramCacheKey = () => 'outlinehull';
  return m;
}

/* ---------- painted face (canvas) ---------- */
export function faceTexture(skin, f = {}) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = skin; g.fillRect(0, 0, 128, 128);
  if (f.eyeShadow) { g.fillStyle = f.eyeShadow; g.fillRect(14, 36, 100, 26); }
  for (const sx of [38, 90]) {
    g.fillStyle = '#f4efe6'; g.beginPath(); g.ellipse(sx, 54, 12, 6.5, 0, 0, 7); g.fill();
    g.fillStyle = f.eye || '#1b0f08'; g.beginPath(); g.arc(sx, 54, 5.2, 0, 7); g.fill();
    g.strokeStyle = f.kohl ? '#120a10' : 'rgba(20,10,8,.65)'; g.lineWidth = f.kohl ? 3.4 : 1.8;
    g.beginPath(); g.ellipse(sx, 54, 12.5, 6.8, 0, 0, 7); g.stroke();
    g.strokeStyle = f.brow || '#1a120c'; g.lineWidth = f.browW || 4;
    g.beginPath(); g.moveTo(sx - 15, 40 + (sx < 64 ? 2 : 0)); g.lineTo(sx + 15, 40 + (sx < 64 ? 0 : 2)); g.stroke();
  }
  g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2; g.beginPath(); g.moveTo(64, 56); g.lineTo(60, 80); g.lineTo(68, 80); g.stroke();
  g.fillStyle = f.lips || '#8a4a3a'; g.beginPath(); g.ellipse(64, 100, 13, 3.8, 0, 0, 7); g.fill();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
