// Procedural canvas textures & HDRI-style environment maps for stages and fighters

import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function createSkyDomeTexture(bgTop, bgHorizon, bgBottom, accent1, accent2) {
  const c = makeCanvas(1024, 512);
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, bgTop);
  grad.addColorStop(0.52, bgHorizon);
  grad.addColorStop(0.62, bgHorizon);
  grad.addColorStop(1.0, bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle horizon glow band
  const glow = ctx.createLinearGradient(0, 220, 0, 310);
  glow.addColorStop(0, 'rgba(255,255,255,0)');
  glow.addColorStop(0.5, accent1 + '38');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 220, 1024, 90);

  // Distant atmospheric stars / bokeh
  for (let i = 0; i < 110; i++) {
    const x = ((i * 197) % 1024);
    const y = ((i * 73) % 210);
    const r = (i % 3) * 0.7 + 0.6;
    ctx.fillStyle = i % 5 === 0 ? accent2 + '88' : 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createArenaFloorMaps(mapId, baseHex, accent1Hex, accent2Hex) {
  const size = 512;
  const diffCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);
  const dctx = diffCanvas.getContext('2d');
  const rctx = roughCanvas.getContext('2d');

  const baseColor = '#' + new THREE.Color(baseHex).getHexString();
  dctx.fillStyle = baseColor;
  dctx.fillRect(0, 0, size, size);

  rctx.fillStyle = '#808080';
  rctx.fillRect(0, 0, size, size);

  if (mapId === 'monsoon') {
    // Rain-slicked asphalt tiles + wet puddles + subtle lane markings
    for (let y = 0; y < size; y += 64) {
      dctx.strokeStyle = 'rgba(255,255,255,0.06)';
      dctx.lineWidth = 2;
      dctx.beginPath();
      dctx.moveTo(0, y);
      dctx.lineTo(size, y);
      dctx.stroke();

      rctx.strokeStyle = '#b0b0b0';
      rctx.beginPath();
      rctx.moveTo(0, y);
      rctx.lineTo(size, y);
      rctx.stroke();
    }
    for (let i = 0; i < 28; i++) {
      const px = (i * 89) % size;
      const py = (i * 137) % size;
      const rx = 28 + (i % 5) * 16;
      const ry = 14 + (i % 3) * 8;
      const rg = dctx.createRadialGradient(px, py, 2, px, py, rx);
      rg.addColorStop(0, accent1Hex + '22');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      dctx.fillStyle = rg;
      dctx.beginPath();
      dctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      dctx.fill();

      // Mirror-smooth wet patch in roughness map
      rctx.fillStyle = 'rgba(22, 22, 22, 0.55)';
      rctx.beginPath();
      rctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      rctx.fill();
    }
  } else if (mapId === 'saltflats') {
    // Hexagonal/geometric salt crust + mirror sheen
    dctx.strokeStyle = 'rgba(15, 23, 42, 0.11)';
    dctx.lineWidth = 1.5;
    for (let gx = 0; gx < size; gx += 32) {
      for (let gy = 0; gy < size; gy += 32) {
        dctx.strokeRect(gx + 2, gy + 2, 28, 28);
      }
    }
    rctx.fillStyle = 'rgba(30, 30, 30, 0.45)';
    for (let i = 0; i < 18; i++) {
      rctx.fillRect((i * 71) % size, (i * 53) % size, 64, 36);
    }
  } else {
    // High-contrast arena grid
    dctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    dctx.lineWidth = 2;
    for (let i = 0; i <= size; i += 64) {
      dctx.beginPath(); dctx.moveTo(i, 0); dctx.lineTo(i, size); dctx.stroke();
      dctx.beginPath(); dctx.moveTo(0, i); dctx.lineTo(size, i); dctx.stroke();
    }
  }

  for (let i = 0; i < 900; i++) {
    const nx = (i * 173) % size;
    const ny = (i * 293) % size;
    dctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    dctx.fillRect(nx, ny, 2, 2);
  }

  void accent2Hex;
  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 2.5);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 2.5);

  return { map, roughnessMap };
}

export function createEnvironmentMap(renderer, mapId = 'monsoon') {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const isSalt = mapId === 'saltflats';
  envScene.background = new THREE.Color(isSalt ? 0x2c4a5e : 0x0b1326);

  const addPanel = (color, intensity, x, y, z, sx, sy) => {
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
    });
    mat.color.multiplyScalar(intensity);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), mat);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 1, 0);
    envScene.add(mesh);
  };

  if (isSalt) {
    addPanel(0xfff1d0, 3.2, 0, 12, -8, 26, 8);
    addPanel(0x7dd3fc, 2.0, -12, 7, 6, 12, 6);
    addPanel(0xfbbf24, 2.2, 12, 6, 6, 12, 6);
  } else {
    addPanel(0x38bdf8, 3.4, -10, 8, -7, 14, 5);
    addPanel(0xf43f5e, 3.0, 10, 7, -7, 14, 5);
    addPanel(0xe2e8f0, 2.4, 0, 14, 4, 18, 6);
  }

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

export function createToonGradientMap() {
  const c = makeCanvas(4, 1);
  const ctx = c.getContext('2d');
  const shades = ['#5a5a5a', '#969696', '#d2d2d2', '#ffffff'];
  shades.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(i, 0, 1, 1);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

export function createFighterPortrait(fighterCfg, visualCfg) {
  const c = makeCanvas(160, 160);
  const ctx = c.getContext('2d');
  const accent = fighterCfg?.color || visualCfg?.accent || '#22d3ee';
  const skin = visualCfg?.skinTone || '#b5835a';
  const hairCol = visualCfg?.hair?.color || visualCfg?.outfit?.[0]?.color || '#1e293b';

  const bg = ctx.createLinearGradient(0, 0, 160, 160);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(1, '#1e293b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 160, 160);

  // Accent ring behind fighter
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(80, 84, 54, 0, Math.PI * 2);
  ctx.stroke();

  // Shoulders / torso silhouette
  ctx.fillStyle = visualCfg?.slots?.chest || accent;
  ctx.beginPath();
  ctx.ellipse(80, 146, 52, 30, 0, Math.PI, 0);
  ctx.fill();

  // Neck
  ctx.fillStyle = skin;
  ctx.fillRect(68, 96, 24, 24);

  // Head
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(80, 74, 27, 32, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hair / hood
  ctx.fillStyle = hairCol;
  ctx.beginPath();
  ctx.arc(80, 62, 29, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fill();

  // Visor / eyes
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(63, 71, 11, 5);
  ctx.fillRect(86, 71, 11, 5);
  ctx.fillStyle = accent;
  ctx.fillRect(65, 72, 7, 3);
  ctx.fillRect(88, 72, 7, 3);

  return c.toDataURL('image/png');
}