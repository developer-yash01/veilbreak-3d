// Deterministic 3D VFX system for Veilbreak 3D (hit sparks, slash arcs, shockwaves, Veil aura, floating callouts)

import * as THREE from 'three';

const MAX_PARTICLES = 180;
const MAX_SLASHES = 10;
const MAX_SHOCKWAVES = 10;

function makeCalloutSprite(text, colorHex = '#fde047') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 128);

  ctx.font = '900 54px Orbitron, Rajdhani, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(5, 8, 16, 0.9)';
  ctx.strokeText(text, 256, 64);
  ctx.fillStyle = colorHex;
  ctx.fillText(text, 256, 64);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 0.6, 1);
  return { sprite, tex, mat };
}

export function createVfx(scene) {
  const root = new THREE.Group();
  root.name = 'vfx_root';
  scene.add(root);

  const disposables = [];
  const track = (obj) => { disposables.push(obj); return obj; };

  // 1. Pooled spark particle system
  const pPos = new Float32Array(MAX_PARTICLES * 3);
  const pCol = new Float32Array(MAX_PARTICLES * 3);
  const pGeo = track(new THREE.BufferGeometry());
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));

  const dotCanvas = document.createElement('canvas');
  dotCanvas.width = 64;
  dotCanvas.height = 64;
  const dotCtx = dotCanvas.getContext('2d');
  const dotGrad = dotCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  dotGrad.addColorStop(0, 'rgba(255,255,255,1)');
  dotGrad.addColorStop(0.4, 'rgba(255,255,255,0.8)');
  dotGrad.addColorStop(1, 'rgba(255,255,255,0)');
  dotCtx.fillStyle = dotGrad;
  dotCtx.fillRect(0, 0, 64, 64);
  const pDotTex = track(new THREE.CanvasTexture(dotCanvas));
  pDotTex.colorSpace = THREE.SRGBColorSpace;

  const pMat = track(new THREE.PointsMaterial({
    size: 0.16,
    map: pDotTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  root.add(points);

  const particles = Array.from({ length: MAX_PARTICLES }, () => ({
    active: false,
    age: 0,
    life: 0.25,
    pos: new THREE.Vector3(0, -50, 0),
    vel: new THREE.Vector3(),
    color: new THREE.Color(0xffffff),
  }));
  let pCursor = 0;

  // 2. Pooled slash arcs
  const slashGeo = track(new THREE.RingGeometry(0.45, 0.85, 20, 1, -Math.PI * 0.4, Math.PI * 0.8));
  const slashes = Array.from({ length: MAX_SLASHES }, () => {
    const mat = track(new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    const mesh = new THREE.Mesh(slashGeo, mat);
    mesh.visible = false;
    root.add(mesh);
    return { active: false, age: 0, life: 0.16, mesh, mat };
  });
  let sCursor = 0;

  // 3. Pooled ground shockwaves
  const waveGeo = track(new THREE.RingGeometry(0.18, 0.34, 28));
  waveGeo.rotateX(-Math.PI / 2);
  const waves = Array.from({ length: MAX_SHOCKWAVES }, () => {
    const mat = track(new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    const mesh = new THREE.Mesh(waveGeo, mat);
    mesh.visible = false;
    root.add(mesh);
    return { active: false, age: 0, life: 0.32, maxScale: 4.5, mesh, mat };
  });
  let wCursor = 0;

  // 4. Veil aura rings per fighter side
  const veilRingGeo = track(new THREE.TorusGeometry(0.68, 0.025, 10, 32));
  veilRingGeo.rotateX(Math.PI / 2);
  const veilAuras = [0, 1].map((side) => {
    const mat = track(new THREE.MeshBasicMaterial({
      color: side === 0 ? 0x22d3ee : 0xf43f5e,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    const mesh = new THREE.Mesh(veilRingGeo, mat);
    mesh.visible = false;
    root.add(mesh);
    return { mesh, mat, active: false };
  });

  // 5. Fault Line crack decals on the floor (max 2 active)
  const crackCanvas = document.createElement('canvas');
  crackCanvas.width = 256;
  crackCanvas.height = 256;
  const cCtx = crackCanvas.getContext('2d');
  const cGrad = cCtx.createRadialGradient(128, 128, 12, 128, 128, 124);
  cGrad.addColorStop(0, 'rgba(251,191,36,0.55)');
  cGrad.addColorStop(0.55, 'rgba(244,63,94,0.35)');
  cGrad.addColorStop(0.85, 'rgba(34,211,238,0.65)');
  cGrad.addColorStop(1, 'rgba(0,0,0,0)');
  cCtx.fillStyle = cGrad;
  cCtx.fillRect(0, 0, 256, 256);
  cCtx.strokeStyle = 'rgba(253,224,71,0.95)';
  cCtx.lineWidth = 4;
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * Math.PI * 2 + 0.3;
    cCtx.beginPath();
    cCtx.moveTo(128, 128);
    cCtx.lineTo(128 + Math.cos(a) * 62 + Math.sin(b) * 10, 128 + Math.sin(a) * 62);
    cCtx.lineTo(128 + Math.cos(a + 0.14) * 116, 128 + Math.sin(a + 0.14) * 116);
    cCtx.stroke();
  }
  cCtx.beginPath();
  cCtx.arc(128, 128, 108, 0, Math.PI * 2);
  cCtx.lineWidth = 3;
  cCtx.strokeStyle = 'rgba(34,211,238,0.85)';
  cCtx.stroke();
  const crackTex = track(new THREE.CanvasTexture(crackCanvas));
  crackTex.colorSpace = THREE.SRGBColorSpace;
  const faultDecalGeo = track(new THREE.PlaneGeometry(2.0, 2.0));
  faultDecalGeo.rotateX(-Math.PI / 2);
  const faultDecals = [0, 1].map(() => {
    const mat = track(new THREE.MeshBasicMaterial({
      map: crackTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }));
    const mesh = new THREE.Mesh(faultDecalGeo, mat);
    mesh.visible = false;
    root.add(mesh);
    return { mesh, mat };
  });

  // 6. Floating world callouts
  const activeCallouts = [];

  function spawnSpark(pos, vel, colorHex, life = 0.24) {
    const p = particles[pCursor];
    pCursor = (pCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.age = 0;
    p.life = life;
    p.pos.set(pos.x ?? 0, pos.y ?? 1.1, pos.z ?? 0);
    p.vel.set(vel.x ?? 0, vel.y ?? 2, vel.z ?? 0);
    p.color.set(colorHex);
  }

  function burstSparks(pos, count, colorHex, speed = 4.5, life = 0.26) {
    for (let i = 0; i < count; i++) {
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (i % 3) * 0.25;
      const spd = speed * (0.55 + ((i * 7) % 10) / 14);
      spawnSpark(
        pos,
        {
          x: Math.cos(ang) * spd,
          y: Math.abs(Math.sin(ang)) * spd * 0.9 + 1.2,
          z: Math.sin(ang) * spd * 0.65,
        },
        colorHex,
        life
      );
    }
  }

  function spawnSlash(pos, colorHex = 0x67e8f9, facing = 1) {
    const s = slashes[sCursor];
    sCursor = (sCursor + 1) % MAX_SLASHES;
    s.active = true;
    s.age = 0;
    s.life = 0.16;
    s.mat.color.set(colorHex);
    s.mat.opacity = 0.9;
    s.mesh.position.set(pos.x ?? 0, (pos.y ?? 1.2), pos.z ?? 0);
    s.mesh.rotation.set(0.2, facing > 0 ? 0 : Math.PI, -0.35);
    s.mesh.scale.setScalar(0.8);
    s.mesh.visible = true;
  }

  function spawnShockwave(pos, colorHex = 0x22d3ee, maxScale = 4.5, life = 0.32) {
    const w = waves[wCursor];
    wCursor = (wCursor + 1) % MAX_SHOCKWAVES;
    w.active = true;
    w.age = 0;
    w.life = life;
    w.maxScale = maxScale;
    w.mat.color.set(colorHex);
    w.mat.opacity = 0.85;
    w.mesh.position.set(pos.x ?? 0, 0.04, pos.z ?? 0);
    w.mesh.scale.setScalar(0.4);
    w.mesh.visible = true;
  }

  function spawnCallout(pos, text, colorHex = '#fde047') {
    const { sprite, tex, mat } = makeCalloutSprite(text, colorHex);
    sprite.position.set(pos.x ?? 0, (pos.y ?? 2.15), pos.z ?? 0);
    root.add(sprite);
    activeCallouts.push({ sprite, tex, mat, age: 0, life: 0.78 });
  }

  function onEvent(ev) {
    if (!ev || !ev.type) return;
    const pos = ev.pos || { x: 0, y: 1.2, z: 0 };
    const strength = ev.strength || 'light';

    switch (ev.type) {
      case 'hit':
      case 'counterHit': {
        const isCounter = ev.type === 'counterHit';
        const count = strength === 'launch' ? 24 : strength === 'heavy' ? 16 : 10;
        const col = isCounter ? 0xfde047 : strength === 'heavy' ? 0xf97316 : 0x67e8f9;
        burstSparks(pos, count, col, strength === 'heavy' ? 6.5 : 4.2, 0.25);
        spawnSlash(pos, col, ev.facing ?? 1);
        if (strength === 'heavy' || strength === 'launch' || isCounter) {
          spawnShockwave(pos, col, strength === 'launch' ? 5.2 : 3.2, 0.28);
        }
        if (isCounter) spawnCallout(pos, 'COUNTER!', '#fde047');
        break;
      }
      case 'block':
        burstSparks(pos, 8, 0x38bdf8, 3.2, 0.18);
        spawnSlash(pos, 0x38bdf8, ev.facing ?? 1);
        break;
      case 'dodge':
        burstSparks({ x: pos.x, y: 0.25, z: pos.z }, 7, 0x94a3b8, 2.8, 0.2);
        break;
      case 'perfectDodge':
        burstSparks(pos, 22, 0x67e8f9, 6.2, 0.36);
        spawnShockwave(pos, 0x67e8f9, 4.6, 0.35);
        spawnCallout(pos, 'PERFECT DODGE', '#67e8f9');
        break;
      case 'read':
        burstSparks(pos, 14, 0xfb923c, 5.0, 0.28);
        spawnCallout(pos, 'READ!', '#fb923c');
        break;
      case 'burst':
        burstSparks(pos, 28, 0x38bdf8, 7.5, 0.38);
        spawnShockwave(pos, 0x38bdf8, 6.5, 0.38);
        spawnCallout(pos, 'BURST!', '#38bdf8');
        break;
      case 'launch':
        burstSparks(pos, 24, 0xfbbf24, 7.2, 0.34);
        spawnShockwave(pos, 0xfbbf24, 5.0, 0.32);
        break;
      case 'wallSplat':
        burstSparks(pos, 26, 0xf43f5e, 7.8, 0.36);
        spawnShockwave(pos, 0xf43f5e, 5.5, 0.34);
        spawnCallout(pos, 'WALL SPLAT!', '#fb7185');
        break;
      case 'veilOn':
        if (ev.side === 0 || ev.side === 1) veilAuras[ev.side].active = true;
        spawnShockwave(pos, 0xf43f5e, 5.8, 0.42);
        break;
      case 'veilOff':
        if (ev.side === 0 || ev.side === 1) veilAuras[ev.side].active = false;
        break;
      case 'special':
        burstSparks(pos, 16, 0xc084fc, 5.5, 0.28);
        spawnSlash(pos, 0xc084fc, ev.facing ?? 1);
        break;
      case 'domino':
        if (ev.step === 'erupt') {
          burstSparks(pos, 32, 0xfbbf24, 8.2, 0.4);
          spawnShockwave(pos, 0xfbbf24, 6.2, 0.36);
        } else if (ev.step === 'edge') {
          burstSparks(pos, 22, 0xf43f5e, 6.5, 0.32);
          spawnShockwave(pos, 0xf43f5e, 4.8, 0.32);
        } else if (ev.chain) {
          spawnCallout(pos, `DOMINO x${ev.depth || ev.chain.length}`, '#fbbf24');
        }
        break;
      case 'ko':
        burstSparks(pos, 36, 0xf43f5e, 8.5, 0.48);
        spawnShockwave(pos, 0xf43f5e, 7.5, 0.48);
        break;
      default:
        break;
    }
  }

  function update(snapshot, dt = 1 / 60, beat = 0) {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) {
        pPos[i * 3 + 1] = -50;
        pCol[i * 3] = 0; pCol[i * 3 + 1] = 0; pCol[i * 3 + 2] = 0;
        continue;
      }
      p.age += safeDt;
      if (p.age >= p.life) {
        p.active = false;
        pPos[i * 3 + 1] = -50;
        continue;
      }
      p.vel.y -= 14.5 * safeDt;
      p.pos.addScaledVector(p.vel, safeDt);
      if (p.pos.y < 0.04) {
        p.pos.y = 0.04;
        p.vel.y *= -0.35;
      }
      const fade = 1 - p.age / p.life;
      pPos[i * 3] = p.pos.x;
      pPos[i * 3 + 1] = p.pos.y;
      pPos[i * 3 + 2] = p.pos.z;
      pCol[i * 3] = p.color.r * fade;
      pCol[i * 3 + 1] = p.color.g * fade;
      pCol[i * 3 + 2] = p.color.b * fade;
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;

    for (const s of slashes) {
      if (!s.active) continue;
      s.age += safeDt;
      const t = s.age / s.life;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.mesh.scale.setScalar(0.8 + t * 1.1);
      s.mat.opacity = (1 - t) * 0.9;
    }

    for (const w of waves) {
      if (!w.active) continue;
      w.age += safeDt;
      const t = w.age / w.life;
      if (t >= 1) {
        w.active = false;
        w.mesh.visible = false;
        continue;
      }
      w.mesh.scale.setScalar(0.4 + t * w.maxScale);
      w.mat.opacity = (1 - t) * 0.8;
    }

    const fighters = snapshot?.fighters || [];
    for (let s = 0; s < 2; s++) {
      const f = fighters[s];
      const aura = veilAuras[s];
      const show = Boolean(f?.veil || aura.active);
      aura.mesh.visible = show;
      if (show && f?.pos) {
        aura.mesh.position.set(f.pos.x, 0.06, f.pos.z);
        aura.mesh.rotation.z += safeDt * 2.5;
        aura.mesh.scale.setScalar(1.0 + beat * 0.14);
        aura.mat.opacity = 0.45 + beat * 0.3;
      }
    }

    const faults = snapshot?.hazards?.faults || [];
    for (let i = 0; i < faultDecals.length; i++) {
      const fd = faultDecals[i];
      const ft = faults[i];
      if (!ft) {
        fd.mesh.visible = false;
        continue;
      }
      fd.mesh.visible = true;
      fd.mesh.position.set(ft.x, 0.03, ft.z);
      const r = ft.radius ?? 1.0;
      fd.mesh.scale.setScalar(r);
      const ttlRatio = Math.max(0, Math.min(1, (ft.ttl ?? 1) / 360));
      fd.mat.opacity = Math.min(1, ttlRatio * 1.4) * (0.72 + beat * 0.25);
    }

    for (let i = activeCallouts.length - 1; i >= 0; i--) {
      const c = activeCallouts[i];
      c.age += safeDt;
      const t = c.age / c.life;
      if (t >= 1) {
        root.remove(c.sprite);
        c.tex.dispose();
        c.mat.dispose();
        activeCallouts.splice(i, 1);
        continue;
      }
      c.sprite.position.y += safeDt * 0.9;
      c.mat.opacity = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
    }
  }

  function dispose() {
    scene.remove(root);
    for (const c of activeCallouts) {
      c.tex.dispose();
      c.mat.dispose();
    }
    activeCallouts.length = 0;
    for (const d of disposables) {
      if (typeof d.dispose === 'function') d.dispose();
    }
    disposables.length = 0;
  }

  return {
    root,
    onEvent,
    update,
    dispose,
  };
}