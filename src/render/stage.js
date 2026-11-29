// 3D Stage & Arena Environment (Monsoon Neon Overpass, Salt Mirror Flats, and fallback arena)

import * as THREE from 'three';
import { TUNING } from '../config/moves.js';
import { getMap } from '../config/maps.js';
import { createSkyDomeTexture, createArenaFloorMaps, createEnvironmentMap } from './textures.js';

function createSoftDotTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNeonSignTexture(text, accentHex) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#060a14';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 492, 140);
  ctx.font = '900 54px Orbitron, Rajdhani, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = accentHex;
  ctx.shadowBlur = 18;
  ctx.fillStyle = accentHex;
  ctx.fillText(text, 256, 82);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStage(scene, renderer, mapId = 'monsoon') {
  const mapDef = getMap(mapId);
  const pal = mapDef.palette || {};
  const stageX = TUNING.bounds.stageX;
  const stageZ = TUNING.bounds.stageZ;

  const root = new THREE.Group();
  root.name = `stage_${mapDef.id}`;
  scene.add(root);

  const disposables = [];
  const trackGeo = (g) => { disposables.push(g); return g; };
  const trackMat = (m) => { disposables.push(m); return m; };
  const trackTex = (t) => { disposables.push(t); return t; };

  // Environment reflection map + atmospheric fog
  const envTex = createEnvironmentMap(renderer, mapDef.id);
  scene.environment = envTex;
  scene.environmentIntensity = mapDef.id === 'saltflats' ? 0.65 : 0.45;
  scene.fog = new THREE.FogExp2(mapDef.fog?.color ?? 0x060913, mapDef.fog?.density ?? 0.02);

  // Sky dome
  const skyTex = trackTex(createSkyDomeTexture(
    pal.bgTop || '#040710',
    pal.bgHorizon || '#121d38',
    pal.bgBottom || '#060810',
    '#' + new THREE.Color(pal.accent1 ?? 0x22d3ee).getHexString(),
    '#' + new THREE.Color(pal.accent2 ?? 0xf43f5e).getHexString()
  ));
  const skyMesh = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(65, 32, 20)),
    trackMat(new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }))
  );
  root.add(skyMesh);

  // Lighting rig (key shadow caster + hemisphere + rim lights)
  const hemi = new THREE.HemisphereLight(pal.keyLight ?? 0xdbeafe, pal.fillLight ?? 0x1e3a5f, 0.95);
  root.add(hemi);

  const keyLight = new THREE.DirectionalLight(pal.keyLight ?? 0xffffff, 2.2);
  keyLight.position.set(6, 12, 8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 36;
  const d = 11;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.0005;
  root.add(keyLight);

  const rimLight1 = new THREE.DirectionalLight(pal.accent1 ?? 0x22d3ee, 1.35);
  rimLight1.position.set(-9, 5, -7);
  root.add(rimLight1);

  const rimLight2 = new THREE.DirectionalLight(pal.accent2 ?? 0xf43f5e, 1.15);
  rimLight2.position.set(9, 4, -7);
  root.add(rimLight2);

  // Main fighting floor
  const { map: floorMap, roughnessMap: floorRough } = createArenaFloorMaps(
    mapDef.id,
    pal.floor ?? 0x0f1622,
    '#' + new THREE.Color(pal.accent1 ?? 0x22d3ee).getHexString(),
    '#' + new THREE.Color(pal.accent2 ?? 0xf43f5e).getHexString()
  );
  trackTex(floorMap);
  trackTex(floorRough);

  const floorMat = trackMat(new THREE.MeshStandardMaterial({
    map: floorMap,
    roughnessMap: floorRough,
    roughness: pal.floorRoughness ?? 0.25,
    metalness: pal.floorMetalness ?? 0.35,
  }));
  const floorMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(stageX * 2 + 4, 0.6, stageZ * 2 + 4)), floorMat);
  floorMesh.position.set(0, -0.3, 0);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  // Trim border & shrinking Out-Of-Bounds ring marker
  const trimMat = trackMat(new THREE.MeshStandardMaterial({
    color: pal.trim ?? 0x22d3ee,
    emissive: pal.accent1 ?? 0x22d3ee,
    emissiveIntensity: 0.7,
    roughness: 0.3,
    metalness: 0.6,
  }));
  const trimBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(stageX * 2, 0.04, 0.08)), trimMat);
  trimBar.position.set(0, 0.02, stageZ);
  root.add(trimBar);

  const oobMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
  }));
  const leftWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(stageZ * 2.2, 2.4)), oobMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-stageX, 1.2, 0);
  root.add(leftWall);

  const rightWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(stageZ * 2.2, 2.4)), oobMat.clone());
  rightWall.material.transparent = true;
  rightWall.material.opacity = 0;
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(stageX, 1.2, 0);
  root.add(rightWall);

  // Stage-specific landmarks & rain/particles
  const animatedProps = [];
  if (mapDef.id === 'monsoon') {
    const pillarMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x161f30, roughness: 0.6, metalness: 0.4 }));
    for (const px of [-9.5, -4.5, 4.5, 9.5]) {
      const pil = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.5, 14, 10)), pillarMat);
      pil.position.set(px, 7, -stageZ - 2.2);
      root.add(pil);
    }
    const signTex1 = trackTex(createNeonSignTexture('VEILBREAK', '#' + new THREE.Color(pal.accent1 ?? 0x00e5ff).getHexString()));
    const signTex2 = trackTex(createNeonSignTexture('SECTOR 09', '#' + new THREE.Color(pal.accent2 ?? 0xff2a85).getHexString()));
    const signMat1 = trackMat(new THREE.MeshStandardMaterial({
      color: 0x080d18,
      map: signTex1,
      emissive: 0xffffff,
      emissiveMap: signTex1,
      emissiveIntensity: 0.9,
      roughness: 0.4,
      metalness: 0.5,
    }));
    const signMat2 = trackMat(new THREE.MeshStandardMaterial({
      color: 0x080d18,
      map: signTex2,
      emissive: 0xffffff,
      emissiveMap: signTex2,
      emissiveIntensity: 0.9,
      roughness: 0.4,
      metalness: 0.5,
    }));
    const s1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.9, 0.12)), signMat1);
    s1.position.set(-5.2, 5.4, -stageZ - 1.4);
    s1.rotation.y = 0.22;
    root.add(s1);
    const s2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 0.8, 0.12)), signMat2);
    s2.position.set(5.4, 6.2, -stageZ - 1.4);
    s2.rotation.y = -0.22;
    root.add(s2);

    // Rain / ambient glow dots
    const rainCount = 420;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = ((i * 37) % 28) - 14;
      rainPos[i * 3 + 1] = ((i * 53) % 14);
      rainPos[i * 3 + 2] = ((i * 71) % 16) - 8;
    }
    const rainGeo = trackGeo(new THREE.BufferGeometry());
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const dotTex = trackTex(createSoftDotTexture());
    const rainPoints = new THREE.Points(
      rainGeo,
      trackMat(new THREE.PointsMaterial({
        color: 0x7dd3fc,
        map: dotTex,
        size: 0.09,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }))
    );
    root.add(rainPoints);
    animatedProps.push((dt) => {
      const arr = rainGeo.attributes.position.array;
      for (let i = 0; i < rainCount; i++) {
        arr[i * 3 + 1] -= dt * 18;
        arr[i * 3] -= dt * 2.2;
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3 + 1] = 13.5;
          arr[i * 3] = ((i * 97 + Math.floor(arr[i * 3 + 2] * 10)) % 28) - 14;
        }
      }
      rainGeo.attributes.position.needsUpdate = true;
    });
  } else if (mapDef.id === 'saltflats') {
    const postMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 }));
    const lampMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    for (let i = -4; i <= 4; i++) {
      if (i === 0) continue;
      const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 4.5, 8)), postMat);
      pole.position.set(i * 2.4, 2.25, -stageZ - 2.6);
      root.add(pole);
      const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 10, 8)), lampMat);
      bulb.position.set(i * 2.4, 4.55, -stageZ - 2.6);
      root.add(bulb);
    }
  }

  let elapsed = 0;
  let lastLeftMargin = 0;
  let lastRightMargin = 0;
  let leftPulse = 0;
  let rightPulse = 0;

  function update(snapshot, dt = 1 / 60, beat = 0) {
    elapsed += dt;
    for (const fn of animatedProps) fn(dt, elapsed);

    const pulse = 0.65 + beat * 0.45;
    trimMat.emissiveIntensity = pulse;

    const marginL = snapshot?.boundMarginLeft ?? snapshot?.boundMargin ?? 0;
    const marginR = snapshot?.boundMarginRight ?? snapshot?.boundMargin ?? 0;
    if (marginL - lastLeftMargin > 0.08) leftPulse = 0.65;
    if (marginR - lastRightMargin > 0.08) rightPulse = 0.65;
    lastLeftMargin = marginL;
    lastRightMargin = marginR;
    if (leftPulse > 0) leftPulse = Math.max(0, leftPulse - dt);
    if (rightPulse > 0) rightPulse = Math.max(0, rightPulse - dt);

    const margin = Math.max(marginL, marginR);
    const activeOob = margin > 0.01 || (snapshot?.timer ?? 60) <= 20;
    const baseOpacity = activeOob ? Math.min(0.45, 0.14 + margin * 0.12 + Math.sin(elapsed * 8) * 0.06) : 0;
    oobMat.opacity = Math.min(0.75, baseOpacity + leftPulse * 0.85);
    rightWall.material.opacity = Math.min(0.75, baseOpacity + rightPulse * 0.85);

    leftWall.position.x = -Math.max(2.0, stageX - marginL);
    rightWall.position.x = Math.max(2.0, stageX - marginR);
  }

  function dispose() {
    scene.remove(root);
    if (scene.environment === envTex) scene.environment = null;
    envTex.dispose();
    for (const g of disposables) {
      if (typeof g.dispose === 'function') g.dispose();
    }
    disposables.length = 0;
  }

  return {
    root,
    id: mapDef.id,
    update,
    dispose,
  };
}