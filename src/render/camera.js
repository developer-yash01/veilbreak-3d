// Fighting-game camera rig (framing both fighters, hitstop micro-shake, slow-mo/KO zoom, intro/VS pan)

import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function createCameraRig(camera) {
  const shakeOffset = new THREE.Vector3();
  const shakeEuler = new THREE.Euler();
  const curPos = new THREE.Vector3(0, 2.35, 7.6);
  const curLook = new THREE.Vector3(0, 1.15, 0);

  let shakeIntensity = 0;
  let shakeTimer = 0;
  let zoomPulse = 0;
  let koFocusSide = null;
  let koFocusPos = null;
  let elapsed = 0;

  function triggerShake(intensity = 0.14, duration = 0.14) {
    shakeIntensity = Math.max(shakeIntensity, intensity);
    shakeTimer = Math.max(shakeTimer, duration);
  }

  function onEvent(ev) {
    if (!ev || !ev.type) return;
    switch (ev.type) {
      case 'hit':
        triggerShake(ev.strength === 'launch' ? 0.24 : ev.strength === 'heavy' ? 0.16 : 0.07, 0.12);
        if (ev.strength === 'heavy' || ev.strength === 'launch') zoomPulse = Math.max(zoomPulse, 0.35);
        break;
      case 'counterHit':
        triggerShake(0.24, 0.18);
        zoomPulse = Math.max(zoomPulse, 0.55);
        break;
      case 'block':
        triggerShake(0.06, 0.08);
        break;
      case 'perfectDodge':
        zoomPulse = Math.max(zoomPulse, 0.65);
        break;
      case 'burst':
      case 'wallSplat':
        triggerShake(0.28, 0.22);
        zoomPulse = Math.max(zoomPulse, 0.6);
        break;
      case 'ko':
        triggerShake(0.38, 0.35);
        zoomPulse = 0.85;
        koFocusSide = ev.side ?? 1;
        if (ev.pos) koFocusPos = { ...ev.pos };
        break;
      case 'roundStart':
        koFocusSide = null;
        koFocusPos = null;
        zoomPulse = 0;
        break;
      default:
        break;
    }
  }

  function reset() {
    shakeIntensity = 0;
    shakeTimer = 0;
    zoomPulse = 0;
    koFocusSide = null;
    koFocusPos = null;
    curPos.set(0, 2.35, 7.6);
    curLook.set(0, 1.15, 0);
  }

  function update(snapshot, dt = 1 / 60, menuScreen = 'none') {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    elapsed += safeDt;

    if (shakeTimer > 0) {
      shakeTimer = Math.max(0, shakeTimer - safeDt);
      if (shakeTimer === 0) shakeIntensity = 0;
    }
    if (zoomPulse > 0) {
      zoomPulse = Math.max(0, zoomPulse - safeDt * 1.6);
    }

    let desiredPos = new THREE.Vector3(0, 2.35, 7.6);
    let desiredLook = new THREE.Vector3(0, 1.15, 0);

    if (menuScreen !== 'none' && menuScreen !== 'vs') {
      const ang = elapsed * 0.22;
      desiredPos.set(Math.sin(ang) * 4.5, 2.5, 7.8);
      desiredLook.set(0, 1.25, 0);
    } else if (snapshot && snapshot.fighters && snapshot.fighters.length >= 2) {
      const f0 = snapshot.fighters[0];
      const f1 = snapshot.fighters[1];
      const p0 = f0?.pos || { x: -1.8, y: 0, z: 0 };
      const p1 = f1?.pos || { x: 1.8, y: 0, z: 0 };

      const midX = clamp((p0.x + p1.x) * 0.5, -4.5, 4.5);
      const midZ = clamp((p0.z + p1.z) * 0.5, -2.2, 2.2);
      const maxY = Math.max(p0.y || 0, p1.y || 0);
      const spanX = Math.abs(p1.x - p0.x);
      const spanZ = Math.abs(p1.z - p0.z);
      const spread = Math.hypot(spanX, spanZ * 1.4);

      const baseDist = clamp(5.6 + spread * 0.56 + Math.max(0, maxY) * 0.35, 5.2, 10.2);
      const zoomIn = zoomPulse * 1.35 + (snapshot.timeScale < 1 ? 0.75 : 0);
      const dist = clamp(baseDist - zoomIn, 4.0, 10.5);

      desiredPos.set(midX * 0.72, 2.15 + Math.max(0, maxY) * 0.25 + spread * 0.06, midZ * 0.45 + dist);
      desiredLook.set(midX * 0.85, 1.12 + Math.max(0, maxY) * 0.3, midZ * 0.5);

      if (snapshot.phase === 'ko' || snapshot.phase === 'roundEnd' || snapshot.phase === 'matchEnd') {
        const focusFighter = koFocusSide === 0 ? f0 : koFocusSide === 1 ? f1 : null;
        const fp = koFocusPos || focusFighter?.pos || { x: midX, y: 0.8, z: midZ };
        desiredPos.set(fp.x + 1.4, 1.65, (fp.z || 0) + 3.6);
        desiredLook.set(fp.x, Math.max(0.65, (fp.y || 0) + 0.85), fp.z || 0);
      }
    }

    const smooth = 1 - Math.exp(-safeDt * 11);
    curPos.lerp(desiredPos, smooth);
    curLook.lerp(desiredLook, smooth);

    if (shakeIntensity > 0) {
      const s = shakeIntensity * (shakeTimer / 0.16);
      shakeOffset.set(
        Math.sin(elapsed * 97) * s,
        Math.cos(elapsed * 113) * s * 0.8,
        Math.sin(elapsed * 83) * s * 0.5
      );
      shakeEuler.set(0, 0, Math.sin(elapsed * 101) * s * 0.04);
    } else {
      shakeOffset.set(0, 0, 0);
      shakeEuler.set(0, 0, 0);
    }

    camera.position.copy(curPos).add(shakeOffset);
    camera.lookAt(curLook);
    camera.rotation.z += shakeEuler.z;
  }

  return {
    update,
    onEvent,
    triggerShake,
    reset,
  };
}