// src/render/fighter3d.js — Agent G (replaces Agent B; same Fighter3D interface as docs/02 §7)
// Procedural toon fighter: key poses + 2-bone IK, LOCKED to the sim's frame data (startup/active/recovery),
// reactive (hit flash + spring lean, dodge afterimages, limb trails, Veil glow). Purely reads snapshot + events.
import * as THREE_NS from 'three';
import { ProceduralRig } from './rig_procedural.js';
import * as P from './poses.js';
import { CHARACTERS_VISUAL, DEFAULT_VISUAL_ID } from '../config/characters_visual.js';

const T = THREE_NS;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (x) => x * x * (3 - 2 * x);
const SNAP = new Set(['attack', 'throw', 'dodge', 'thrown', 'hitstun', 'blockstun', 'launched', 'down', 'ko', 'win']);
const GROUND = new Set(['idle', 'walk', 'crouch', 'guard']);
const MAX_GHOSTS = 4;
const TRAIL = { handL: ['LeftHand', 'LeftForeArm'], handR: ['RightHand', 'RightForeArm'], footL: ['LeftFoot', 'LeftLeg'], footR: ['RightFoot', 'RightLeg'] };

const warned = new Set(), warnings = [];
function warn(msg) { if (warned.has(msg)) return; warned.add(msg); warnings.push(msg); console.warn('[Fighter3D] ' + msg); }
export const getWarnings = () => warnings.slice();
/** nothing to download in procedural mode; kept for interface compatibility */
export async function preloadAll(fighterIds = []) { for (const id of fighterIds) if (!CHARACTERS_VISUAL[id]) warn(`no visual config for "${id}"`); return getWarnings(); }

/* ---------- limb trail: pooled additive ribbon between two bones ---------- */
class LimbTrail {
  constructor(color) {
    const n = (this.n = 10);
    this.pos = new Float32Array(n * 6); this.col = new Float32Array(n * 6);
    const g = (this.geo = new T.BufferGeometry());
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3)); g.setAttribute('color', new T.BufferAttribute(this.col, 3));
    const idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    this.mesh = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.color = new T.Color(color).lerp(new T.Color(0xffffff), 0.45);
    this.count = 0; this.fade = 0; this.live = false; this._a = new T.Vector3(); this._b = new T.Vector3();
  }
  push(A, B) {
    if (!this.live) { this.count = 0; this.live = true; }
    A.getWorldPosition(this._a); B.getWorldPosition(this._b);
    this.pos.copyWithin(6, 0, (this.n - 1) * 6); this._a.toArray(this.pos, 0); this._b.toArray(this.pos, 3);
    this.count = Math.min(this.count + 1, this.n); this.geo.attributes.position.needsUpdate = true;
  }
  tick(dt, on) {
    if (on) this.fade = 1; else { this.fade = Math.max(0, this.fade - dt * 7); this.live = false; }
    this.mesh.visible = this.fade > 0 && this.count > 1;
    if (!this.mesh.visible) return;
    for (let i = 0; i < this.n; i++) {
      const f = i < this.count ? Math.pow(1 - i / this.n, 1.5) * this.fade : 0;
      for (let k = 0; k < 2; k++) { const o = i * 6 + k * 3; this.col[o] = this.color.r * f; this.col[o + 1] = this.color.g * f; this.col[o + 2] = this.color.b * f; }
    }
    this.geo.attributes.color.needsUpdate = true;
  }
  dispose() { this.mesh.parent && this.mesh.parent.remove(this.mesh); this.geo.dispose(); this.mesh.material.dispose(); }
}

let portraitGL = null;

export class Fighter3D {
  static async load(THREE, fighterDef, side) { return new Fighter3D(fighterDef, side); }

  constructor(def, side) {
    this.def = def; this.side = side;
    let vis = CHARACTERS_VISUAL[def.id];
    if (!vis) { warn(`no visual config for "${def.id}" → using ${DEFAULT_VISUAL_ID}`); vis = CHARACTERS_VISUAL[DEFAULT_VISUAL_ID]; }
    this.vis = def.color ? { ...vis, accent: def.color } : vis;
    this.group = new T.Group(); this.group.name = `Fighter3D:${def.id}:${side}`;
    this.rig = new ProceduralRig(def.id, this.vis); this.group.add(this.rig.root);
    this.pack = P.buildPosePack(this.vis, def.id);
    this.accent = new T.Color(this.vis.accent);
    this.afterimages = true; this.trailsEnabled = true; this.veil = false;
    this._cur = P.newPose(); this._from = P.newPose(); this._fin = P.newPose(); this._out = P.newPose();
    this._key = null; this._kind = 'default'; this._clock = 0; this._t = 0; this._newKey = false; this._restart = false; this._hasFin = false;
    this._blendTicks = 3; this._blendLeft = 0; this._blendTotal = 1;
    this._state = null; this._yaw = null; this._dz = 0; this._walkDir = 1; this._phase = 0; this._speed = 0; this._px = 0; this._pz = 0; this._hasPos = false;
    this._getup = 0; this._intro = 0; this._modAmt = 0; this._modT = 0; this._reachSpec = null; this._reachW = 0; this._anim = null; this._lastDodgeFrame = -1;
    this._flash = 0; this._flashOn = false; this._glowF = 1; this._pulse = 0;
    this._spring = { x: 0, v: 0, z: 0, vz: 0 }; this._ghosts = []; this._trail = null; this._portrait = null; this._inv = new T.Matrix4();
    this.rig.apply(this.pack.base);
  }

  /* ---------- state helpers ---------- */
  _enter(key, kind) {
    if (key !== this._key || this._restart) { this._key = key; this._kind = kind; this._clock = 0; this._restart = false; this._newKey = true; this._blendTicks = P.BLEND[kind] ?? P.BLEND.default; }
  }
  _hold(key, kind, pose, mod = 0) { this._enter(key, kind); copyP(this._cur, pose); this._modT = mod; }

  _move(sf, adv, A, isThrow) {
    const mv = P.resolveMove(sf.moveId || (isThrow ? 'grab' : ''), this.def.id, this.pack);
    this._anim = mv; this._enter(`mv:${mv.key}`, 'attack');
    let d = sf.moveDur, f;
    if (!d || !(d.startup + d.active + d.recovery > 0)) { d = { startup: 10, active: 3, recovery: 16 }; this._clock += adv; f = this._clock * 60; }   // no frame data: natural timing
    else {
      const off = P.CONTRACT.MOVEFRAME_CUMULATIVE ? 0 : sf.phase === 'active' ? d.startup : sf.phase === 'recovery' ? d.startup + d.active : 0;
      f = clamp((sf.moveFrame || 0) + off + A, 0, d.startup + d.active + d.recovery);
    }
    this._reachW = P.evalMove(this._cur, this.pack, mv, f, d); this._reachSpec = mv.reach; this._modT = 0;
  }

  _dodge(sf, A, dz) {
    const kind = sf.dodgeKind || 'side', d = P.DODGE[kind] || P.DODGE.side;
    this._enter('dodge:' + kind, 'dodge');
    if (this._newKey) this._dz = 0;
    if (!this._dz) this._dz = Math.abs(sf.vel?.z || 0) > 0.01 ? Math.sign(sf.vel.z) : Math.abs(dz) > 1e-4 ? Math.sign(dz) : 0;   // +Z near / -Z far
    const local = this._dz * (sf.facing || 1);                                                                                     // +1 = character's right
    const name = kind === 'back' ? 'dodge_back' : kind === 'slip' ? 'slip' : local < 0 ? 'dodge_side_L' : 'dodge_side_R';
    P.evalDodge(this._cur, this.pack, name, d, (sf.dodgeFrame || 0) + A); this._modT = 0;
  }

  _eval(sf, adv, ctx, dz) {
    const st = sf.state, k = this.pack, C = this._cur, A = ctx.alpha && !ctx.hitStop ? ctx.alpha : 0;
    this._modT = 0; this._reachSpec = null; this._reachW = 0;
    if (this._getup > 0 && GROUND.has(st)) {
      this._enter('getup', 'hit'); this._clock += adv; this._getup -= adv * 60;
      const p = Math.min(1, (this._clock * 60) / P.GETUP_TICKS);
      if (p < 0.5) P.lerpPose(C, k.down, k.kneel, sm(p * 2)); else P.lerpPose(C, k.kneel, k.base, sm(p * 2 - 1));
      return;
    }
    switch (st) {
      case 'attack': return this._move(sf, adv, A, false);
      case 'throw': return this._move(sf, adv, A, true);
      case 'dodge': return this._dodge(sf, A, dz);
      case 'walk': {
        if (this._speed > 0.15) this._walkDir = 1; else if (this._speed < -0.15) this._walkDir = -1;
        this._enter('walk' + this._walkDir, 'loop'); this._clock += adv;
        this._phase += adv * Math.max(Math.abs(this._speed) * 5.9, 2.5);
        P.walkPose(C, k, this._phase, this._walkDir); this._modT = 0.4; return;
      }
      case 'crouch': return this._hold('crouch', 'loop', k.crouch, 0.5);
      case 'guard': return this._hold(sf.crouch ? 'guardC' : 'guard', 'loop', sf.crouch ? k.guardC : k.guard, 0.3);
      case 'blockstun': return this._hold('block', 'block', k.blockhit);
      case 'hitstun': { const h = sf.hitKind === 'heavy' || sf.hitKind === 'launch'; return this._hold(h ? 'hitH' : 'hitL', 'hit', h ? k.hit_heavy : k.hit_light); }
      case 'launched': return this._hold('launched', 'hit', k.launched);
      case 'thrown': return this._hold('thrown', 'hit', k.thrown);
      case 'down': this._enter('down', 'hit'); this._clock += adv; return void P.lerpPose(C, k.launched, k.down, sm(clamp(this._clock / 0.18, 0, 1)));
      case 'ko': this._enter('ko', 'hit'); this._clock += adv; return void P.lerpPose(C, k.hit_heavy, k.ko, sm(clamp(this._clock / 0.5, 0, 1)));
      case 'win': return this._hold('win', 'loop', k.win, 0.6);
      default:
        if (this._intro > 0 || ctx.phase === 'intro') {
          this._intro -= adv; this._enter('intro', 'default'); this._clock += adv;
          return void P.lerpPose(C, k.introA, k.base, sm(clamp(this._clock / 1.0, 0, 1)));
        }
        return this._hold('idle', 'loop', k.base, 1);
    }
  }

  /** aim the striking limb at the opponent (clamped by IK reach) so every hit visibly connects */
  _applyReach(out, spec, w, ctx) {
    const o = ctx.opponent && ctx.opponent.pos; if (!o || w <= 0.001) return;
    const yaw = this.group.rotation.y, gp = this.group.position, rx = o.x - gp.x, rz = o.z - gp.z;
    const lx = rx * Math.cos(yaw) - rz * Math.sin(yaw), lz = rx * Math.sin(yaw) + rz * Math.cos(yaw);   // opponent in my local frame
    const e = out[spec.eff], foot = spec.eff[0] === 'f', a = 0.85 * w;
    const tz = clamp(lz - (foot ? 0.3 : 0.24), 0.3, spec.max), tx = clamp(lx * 0.6, -0.3, 0.3);
    if (foot) {
      const left = spec.eff === 'fL';
      e[2] = lerp(e[2], tz - (left ? 0.18 : -0.18), a); e[1] = lerp(e[1], spec.y - 0.08, a * 0.7); e[0] = lerp(e[0], tx - (left ? 1 : -1) * this.vis.stanceWidth, a * 0.5);
    } else { e[2] = lerp(e[2], tz, a); e[1] = lerp(e[1], spec.y, a * 0.6); e[0] = lerp(e[0], tx, a * 0.5); }
  }

  /* ---------- per-frame update ---------- */
  update(sf, dt, timeScale = 1, ctx = {}) {
    if (!sf) return;
    const adv = ctx.hitStop ? 0 : dt * timeScale, p = sf.pos, face = sf.facing || 1, st = sf.state;
    let dz = 0;
    if (this._hasPos) {
      dz = p.z - this._pz;
      if (dt > 1e-4) this._speed += (clamp(((p.x - this._px) * face) / dt, -8, 8) - this._speed) * (1 - Math.exp(-dt * 20));
    }
    this._hasPos = true; this._px = p.x; this._pz = p.z;
    this.group.position.set(p.x, p.y, p.z);

    let want = face > 0 ? Math.PI / 2 : -Math.PI / 2;
    const o = ctx.opponent && ctx.opponent.pos;
    if (ctx.yaw !== undefined) want = ctx.yaw; else if (o && (o.x - p.x) * face > 0.05) want = Math.atan2(o.x - p.x, o.z - p.z);
    if (this._yaw === null || SNAP.has(st) || ctx.yaw !== undefined) this._yaw = want;
    else { const d = Math.atan2(Math.sin(want - this._yaw), Math.cos(want - this._yaw)); this._yaw += d * (1 - Math.exp(-dt * 30)); }   // ~6-tick ease
    this.group.rotation.y = this._yaw;

    if (st !== this._state) {
      if (this._state === 'down' && GROUND.has(st)) this._getup = P.GETUP_TICKS;
      if (!GROUND.has(st)) this._getup = 0;
      this._state = st;
    }
    this._anim = null;
    this._eval(sf, adv, ctx, dz);

    /* crossfade (1–4 ticks, manual) */
    if (this._newKey) {
      this._newKey = false; P.copyPose(this._from, this._fin);
      this._blendLeft = this._blendTotal = this._hasFin && this._blendTicks > 0 ? this._blendTicks : 0;
    }
    let w = 1;
    if (this._blendLeft > 0) { this._blendLeft = Math.max(0, this._blendLeft - adv * 60); w = sm(1 - this._blendLeft / this._blendTotal); }
    P.lerpPose(this._fin, this._from, this._cur, w); this._hasFin = true;

    /* additive layers on a copy: idle personality, hit spring, reach */
    const out = P.copyPose(this._out, this._fin);
    this._modAmt += (this._modT - this._modAmt) * (1 - Math.exp(-dt * 8)); this._t += adv;
    P.modulate(out, this.vis, this._t, this._modAmt);
    this._stepSpring(dt); const sp = this._spring;
    out.sp += sp.x * P.SPRING_SIGN; out.sz += sp.z; out.dp += sp.x * 0.8 * P.SPRING_SIGN;
    if (this._reachSpec) this._applyReach(out, this._reachSpec, this._reachW, ctx);
    this.rig.apply(out);

    /* accessories (spring chains, gears, wheels, orbiters) simulate in world space after posing */
    this.group.updateMatrixWorld(true);
    this._inv.copy(this.rig.root.matrixWorld).invert();
    this.rig.tick({ dt: adv, time: this._t, speed: Math.abs(this._speed), inv: this._inv });

    /* flash + glow */
    this._flash = Math.max(0, this._flash - dt); this._pulse = Math.max(0, this._pulse - dt * 3);
    const fl = this._flash > 0 || (sf.hitFlash || 0) > 0;
    if (fl !== this._flashOn) { this._flashOn = fl; this.rig.flash(fl); }
    const gf = (this.veil ? 1.8 : 1) + this._pulse * 2.5;
    if (Math.abs(gf - this._glowF) > 0.01 && !fl) { this._glowF = gf; this.rig.glow(gf); }

    /* dodge afterimages: every 2 ticks during i-frames */
    if (st === 'dodge' && this.afterimages) {
      const d = P.DODGE[sf.dodgeKind || 'side'] || P.DODGE.side, fr = sf.dodgeFrame | 0;
      if (fr !== this._lastDodgeFrame && fr >= d.iStart && fr <= d.iEnd && (fr - d.iStart) % 2 === 0) this.spawnGhost(0);
      this._lastDodgeFrame = fr;
    } else this._lastDodgeFrame = -1;
    this._updateGhosts(adv);
    this._updateTrail(sf, dt);
  }

  _stepSpring(dt) {
    const s = this._spring, K = 120, C = 9; let r = Math.min(dt, 0.05);
    while (r > 0) {
      const h = Math.min(r, 1 / 120); r -= h;
      s.v += (-K * s.x - C * s.v) * h; s.x = clamp(s.x + s.v * h, -0.7, 0.4);
      s.vz += (-K * s.z - C * s.vz) * h; s.z = clamp(s.z + s.vz * h, -0.4, 0.4);
    }
  }

  /* ---------- events (reactive only) ---------- */
  onEvent(ev) {
    const victim = P.CONTRACT.EVENT_SIDE_IS_VICTIM ? ev.side : 1 - ev.side, hurt = victim === this.side;
    switch (ev.type) {
      case 'hit': case 'counterHit': if (hurt) { this._impulse(ev.strength || 'light', ev.type === 'counterHit' ? 1.3 : 1); this._flash = 0.045; this._restart = true; } break;
      case 'block': if (hurt) { this._impulse('light', 0.4); this._restart = true; } break;
      case 'launch': case 'wallSplat': if (hurt) { this._impulse('launch', 1); this._flash = 0.06; } break;
      case 'perfectDodge': if (ev.side === this.side && this.afterimages) this.spawnGhost(0, { life: 0.3, opacity: 0.7 }); break;
      case 'special': if (ev.side === this.side) this._pulse = 1; break;
      case 'veilOn': if (ev.side === this.side) this.veil = true; break;
      case 'veilOff': if (ev.side === this.side) this.veil = false; break;
      case 'roundStart': this._intro = 1.05; this._restart = false; break;
      default: break;
    }
  }
  _impulse(strength, mult) { const k = (P.HIT_SPRING[strength] ?? 2.5) * mult; this._spring.v -= k; this._spring.vz += (Math.random() - 0.5) * k * 0.5; }

  /* ---------- afterimages: pooled clones of the whole rig (shared geometry) ---------- */
  _makeGhost() {
    const root = new T.Group(), rig = this.rig.root.clone(true); root.add(rig);
    const src = [], dst = []; this.rig.root.traverse((o) => src.push(o)); rig.traverse((o) => dst.push(o));
    const mat = new T.MeshBasicMaterial({ color: 0x33ddff, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending });
    rig.traverse((o) => { if (o.isMesh) { if (o.userData.shell) o.visible = false; else { o.material = mat; o.castShadow = false; } } });
    root.visible = false;
    return { root, src, dst, mat, on: false, age: 0, delay: 0, life: 8 / 60, peak: 0.55 };
  }
  _ghostSlot() {
    let g = this._ghosts.find((x) => !x.on);
    if (g) return g;
    if (this._ghosts.length < MAX_GHOSTS) { g = this._makeGhost(); this._ghosts.push(g); return g; }
    return this._ghosts.reduce((a, b) => (a.age > b.age ? a : b));
  }
  /** captures the CURRENT pose into a pooled ghost, revealed after delayTicks (hook for Arjun's delayed echo) */
  spawnGhost(delayTicks = 0, opts = {}) {
    const parent = this.group.parent; if (!parent) return null;
    const g = this._ghostSlot();
    g.root.position.copy(this.group.position); g.root.rotation.y = this.group.rotation.y;
    for (let i = 1; i < g.dst.length; i++) { const s = g.src[i], d = g.dst[i]; d.position.copy(s.position); d.quaternion.copy(s.quaternion); d.scale.copy(s.scale); }
    g.on = true; g.age = 0; g.delay = delayTicks / 60; g.life = opts.life ?? 8 / 60; g.peak = opts.opacity ?? 0.55;
    g.mat.color.set(opts.color ?? new T.Color(0x33ddff).lerp(this.accent, 0.35));
    g.root.visible = g.delay <= 0; g.mat.opacity = g.root.visible ? g.peak : 0;
    if (g.root.parent !== parent) parent.add(g.root);
    return g;
  }
  _updateGhosts(dt) {
    for (const g of this._ghosts) {
      if (!g.on) continue;
      if (g.delay > 0) { g.delay -= dt; if (g.delay > 0) continue; g.root.visible = true; }
      g.age += dt; const k = 1 - g.age / g.life;
      if (k <= 0) { g.on = false; g.root.visible = false; } else g.mat.opacity = g.peak * k;
    }
  }

  _updateTrail(sf, dt) {
    const parent = this.group.parent;
    if (!parent || !this.trailsEnabled) { if (this._trail) this._trail.mesh.visible = false; return; }
    if (!this._trail) this._trail = new LimbTrail(this.accent);
    if (this._trail.mesh.parent !== parent) parent.add(this._trail.mesh);
    const limb = this._anim && this._anim.trail, on = sf.state === 'attack' && sf.phase === 'active' && !!limb;
    if (on) { const [a, b] = TRAIL[limb].map((n) => this.getBone(n)); if (a && b) this._trail.push(a, b); }
    this._trail.tick(dt, on);
  }

  /* ---------- queries ---------- */
  getBone(name) { return this.rig.getBone(name); }
  getAccentColor() { return this.accent.clone(); }
  get orbiters() { return this.rig.orbiters; }              // orbiting shards/cranes = VFX anchors
  setOutline(on) { this.rig.setOutline(on); }

  /** head-and-shoulders dataURL (HUD / select fallback), cached per size */
  renderPortrait(size = 128) {
    if (this._portrait && this._portrait.size === size) return this._portrait.url;
    try {
      this.rig.apply(this.pack.base);
      const scene = new T.Scene(), rig = this.rig.root.clone(true); scene.add(rig);
      scene.add(new T.HemisphereLight(0xffffff, 0x445566, 1.6));
      const key = new T.DirectionalLight(0xffffff, 2.2); key.position.set(1, 1.5, 2.5); scene.add(key);
      const rim = new T.DirectionalLight(this.accent, 2.6); rim.position.set(-2, 1, -1.5); scene.add(rim);
      scene.updateMatrixWorld(true);
      const head = rig.getObjectByName('Head'), v = new T.Vector3(); head.getWorldPosition(v);
      const cam = new T.PerspectiveCamera(24, 1, 0.05, 10); cam.position.set(v.x, v.y + 0.1 * this.rig.k, v.z + 1.45); cam.lookAt(v.x, v.y + 0.1 * this.rig.k, v.z);
      if (!portraitGL) { portraitGL = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); portraitGL.setPixelRatio(1); portraitGL.setClearColor(0x000000, 0); }
      portraitGL.setSize(size, size, false); portraitGL.render(scene, cam);
      this._portrait = { size, url: portraitGL.domElement.toDataURL('image/png') };
      return this._portrait.url;
    } catch (e) { warn('renderPortrait failed: ' + e.message); return ''; }
  }

  dispose() {
    for (const g of this._ghosts) { g.root.parent && g.root.parent.remove(g.root); g.mat.dispose(); }
    if (this._trail) this._trail.dispose();
    this.rig.dispose(); this.group.parent && this.group.parent.remove(this.group);
    this._ghosts = []; this._trail = null;
  }
}
const copyP = (o, a) => P.copyPose(o, a);
