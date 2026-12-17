// Three.js 3D Kart Battle Arena Renderer for Puff & Pass.
// Bright low-poly cartoon style, gradient sky dome, soft shadows, fog,
// two-level 5x map (ramps, bridges, tunnels, jump pads, boost pads),
// stylized kart + driver, drift smoke, boost flames, camera shake, and minimap.

import * as THREE from '/vendor/three/three.module.js';

const PLAYER_COLORS = ['#7fe0d0', '#ff8a3d', '#b07cff', '#ffd166', '#ff3d7f', '#3d9cff'];
const PLAYER_DARK_COLORS = ['#1d5e55', '#993d0b', '#51288f', '#8f640d', '#8c123c', '#12468a'];
const KART_TRIM_COLORS = ['#ffd447', '#fff275', '#7fe0d0', '#ff7b3b', '#ffe6f0', '#96f759'];

export const KART_STYLES = [
  { id: 0, name: 'Mint Racer', color: '#7fe0d0', dark: '#1d5e55', trim: '#ffd447' },
  { id: 1, name: 'Flame Turbo', color: '#ff8a3d', dark: '#993d0b', trim: '#fff275' },
  { id: 2, name: 'Violet Rover', color: '#b07cff', dark: '#51288f', trim: '#7fe0d0' },
  { id: 3, name: 'Solar Buggy', color: '#ffd166', dark: '#8f640d', trim: '#ff7b3b' },
  { id: 4, name: 'Berry Drift', color: '#ff3d7f', dark: '#8c123c', trim: '#ffe6f0' },
  { id: 5, name: 'Cobalt Jet', color: '#3d9cff', dark: '#12468a', trim: '#96f759' }
];

function makeMapFloorTexture(map) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');
  const cx = 512;
  const cy = 512;

  ctx.fillStyle = map.groundA;
  ctx.fillRect(0, 0, 1024, 1024);

  if (map.id === 'ruins') {
    const step = 64;
    for (let y = 0; y < 1024; y += step) {
      for (let x = 0; x < 1024; x += step) {
        ctx.fillStyle = ((x / step + y / step) % 2 === 0) ? map.groundA : map.groundB;
        ctx.fillRect(x, y, step, step);
        ctx.strokeStyle = 'rgba(217, 195, 130, 0.16)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
      }
    }
    ctx.strokeStyle = 'rgba(127, 224, 208, 0.25)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, 180, 0, Math.PI * 2);
    ctx.stroke();
  } else if (map.id === 'maze') {
    const step = 64;
    for (let y = 0; y < 1024; y += step) {
      for (let x = 0; x < 1024; x += step) {
        ctx.fillStyle = ((x / step + y / step) % 2 === 0) ? map.groundA : map.groundB;
        ctx.fillRect(x, y, step, step);
      }
    }
  } else if (map.id === 'swamp') {
    for (let i = 0; i < 48; i++) {
      ctx.fillStyle = i % 2 === 0 ? map.groundB : 'rgba(138, 224, 42, 0.12)';
      ctx.beginPath();
      ctx.arc(((i * 223) % 940) + 42, ((i * 359) % 940) + 42, 26 + (i % 6) * 9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (map.id === 'cyber') {
    ctx.strokeStyle = 'rgba(127, 224, 208, 0.22)';
    ctx.lineWidth = 3;
    for (let p = 0; p <= 1024; p += 64) {
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 1024); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(1024, p); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(26, 209, 163, 0.4)';
    ctx.lineWidth = 10;
    ctx.strokeRect(120, 120, 784, 784);
  } else if (map.id === 'volcano') {
    ctx.strokeStyle = 'rgba(255, 110, 48, 0.34)';
    ctx.lineWidth = 6;
    for (let i = 0; i < 24; i++) {
      let vx = ((i * 193) % 920) + 52;
      let vy = ((i * 277) % 920) + 52;
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      for (let s = 0; s < 3; s++) {
        vx += (((i + s) % 2 === 0 ? 1 : -1) * 95);
        vy += (((i * s) % 2 === 0 ? -1 : 1) * 85);
        ctx.lineTo(vx, vy);
      }
      ctx.stroke();
    }
  } else {
    const rays = 24;
    for (let i = 0; i < rays; i++) {
      const a0 = (i / rays) * Math.PI * 2;
      const a1 = ((i + 1) / rays) * Math.PI * 2;
      ctx.fillStyle = i % 2 === 0 ? map.groundA : map.groundB;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, 800, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    if (map.shape === 'oval') {
      // Smooth painted Ring Road track + inner/outer lane dashes + curved shortcut lanes
      ctx.strokeStyle = 'rgba(225, 252, 180, 0.20)';
      ctx.lineWidth = 112;
      ctx.beginPath();
      ctx.arc(cx, cy, 385, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 232, 130, 0.35)';
      ctx.lineWidth = 6;
      ctx.setLineDash([28, 22]);
      ctx.beginPath();
      ctx.arc(cx, cy, 385, 0, Math.PI * 2);
      ctx.stroke();

      // Curved shortcut lane guides passing North/South of central dais
      ctx.strokeStyle = 'rgba(233, 249, 200, 0.22)';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, 250, 0.35, Math.PI - 0.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 250, Math.PI + 0.35, Math.PI * 2 - 0.35);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = 'rgba(233, 249, 200, 0.22)';
      ctx.lineWidth = 14;
      ctx.setLineDash([28, 22]);
      ctx.strokeRect(86, 86, 852, 852);
      ctx.setLineDash([]);
    }
    for (let i = 0; i < 160; i++) {
      const gx = ((i * 197) % 980) + 22;
      const gy = ((i * 313) % 980) + 22;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(134, 242, 87, 0.22)' : 'rgba(15, 58, 22, 0.18)';
      ctx.beginPath();
      ctx.arc(gx, gy, 5 + (i % 5), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Painted Oval Ring Road + Curved Shortcuts for all other 5 round maps too
  if (map.shape === 'oval' && map.id !== 'grove') {
    const laneCol = map.id === 'volcano' ? 'rgba(255, 160, 95, 0.18)'
      : map.id === 'cyber' ? 'rgba(127, 224, 208, 0.18)'
        : map.id === 'swamp' ? 'rgba(184, 255, 71, 0.15)'
          : 'rgba(255, 255, 255, 0.16)';
    const dashCol = map.trimColor || '#ffd447';
    ctx.strokeStyle = laneCol;
    ctx.lineWidth = 110;
    ctx.beginPath();
    ctx.arc(cx, cy, 385, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.strokeStyle = dashCol;
    ctx.lineWidth = 6;
    ctx.setLineDash([28, 22]);
    ctx.beginPath();
    ctx.arc(cx, cy, 385, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 10;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(cx, cy, 250, 0.35, Math.PI - 0.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 250, Math.PI + 0.35, Math.PI * 2 - 0.35);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeRampTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#a7cf51';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle alternating speed-ramp ribs (bright contrast against both ground & deck)
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = y % 64 === 0 ? '#b7dd5c' : '#9ac448';
    ctx.fillRect(0, y, 256, 29);
    ctx.fillStyle = '#739e35';
    ctx.fillRect(0, y + 29, 256, 3);
  }

  // Crisp bright chevron arrows pointing uphill
  ctx.strokeStyle = '#fff176';
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const cy of [68, 188]) {
    ctx.beginPath();
    ctx.moveTo(64, cy + 28);
    ctx.lineTo(128, cy - 22);
    ctx.lineTo(192, cy + 28);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createOvalShape(rx, rz) {
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, rx, rz, 0, Math.PI * 2, false, 0);
  return shape;
}

function createOvalPath(rx, rz) {
  const path = new THREE.Path();
  path.absellipse(0, 0, rx, rz, 0, Math.PI * 2, true, 0);
  return path;
}

function createRoundedRectShape(w, d, radius) {
  const hw = w / 2;
  const hd = d / 2;
  const r = Math.min(Math.max(0.05, radius), hw - 0.05, hd - 0.05);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return shape;
}

function createRoundedRectPath(w, d, radius) {
  const hw = w / 2;
  const hd = d / 2;
  const r = Math.min(Math.max(0.05, radius), hw - 0.05, hd - 0.05);
  const path = new THREE.Path();
  path.moveTo(-hw + r, -hd);
  path.lineTo(hw - r, -hd);
  path.quadraticCurveTo(hw, -hd, hw, -hd + r);
  path.lineTo(hw, hd - r);
  path.quadraticCurveTo(hw, hd, hw - r, hd);
  path.lineTo(-hw + r, hd);
  path.quadraticCurveTo(-hw, hd, -hw, hd - r);
  path.lineTo(-hw, -hd + r);
  path.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return path;
}

function buildRoundedBoxGeometry(w, h, d, radius, curveSegs = 6, bevel = false) {
  const shape = createRoundedRectShape(w, d, radius);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h,
    bevelEnabled: bevel,
    bevelThickness: bevel ? 0.35 : 0,
    bevelSize: bevel ? 0.35 : 0,
    bevelSegments: bevel ? 2 : 0,
    curveSegments: curveSegs
  });
  geo.rotateX(-Math.PI / 2); // +Z extrude becomes +Y height from y=0..h
  return geo;
}

function createSkyDome(topHex, bottomHex) {
  const geo = new THREE.SphereGeometry(620, 24, 14);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(topHex) },
      bottomColor: { value: new THREE.Color(bottomHex) }
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp((normalize(vWorldPos).y + 0.08) * 1.45, 0.0, 1.0);
        gl_FragColor = vec4(mix(bottomColor, topColor, pow(h, 0.72)), 1.0);
      }
    `
  });
  return new THREE.Mesh(geo, mat);
}

function createNameplateSprite(name, colorHex) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.font = "700 28px 'Fredoka', 'Plus Jakarta Sans', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(7, 18, 9, 0.95)';
  ctx.lineJoin = 'round';
  ctx.strokeText(name, 128, 32);
  ctx.fillStyle = colorHex;
  ctx.fillText(name, 128, 32);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(5.6, 1.4, 1);
  sprite.position.set(0, 3.6, 0);
  return sprite;
}

function createKartVisual(colorIndex, name, isLocal) {
  const idx = ((Number(colorIndex) || 0) % PLAYER_COLORS.length + PLAYER_COLORS.length) % PLAYER_COLORS.length;
  const color = PLAYER_COLORS[idx];
  const darkColor = PLAYER_DARK_COLORS[idx];
  const trimColor = KART_TRIM_COLORS[idx] || '#ffd447';
  const root = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.12 });
  const darkMat = new THREE.MeshStandardMaterial({ color: darkColor, roughness: 0.55 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.35, metalness: 0.25 });
  const darkInkMat = new THREE.MeshStandardMaterial({ color: '#172318', roughness: 0.8 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#1d2226', roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#e9f9c8', roughness: 0.35 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#c8d6d0', roughness: 0.25, metalness: 0.65 });

  // Tilt container for suspension pitch & drift roll
  const body = new THREE.Group();
  root.add(body);

  // Main chassis tub (kart faces -Z)
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.62, 3.6), bodyMat);
  hull.position.set(0, 0.72, 0);
  hull.castShadow = true;
  hull.receiveShadow = true;
  body.add(hull);

  // Nose cone sloped forward (-Z)
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.46, 1.0), bodyMat);
  nose.position.set(0, 0.66, -1.95);
  nose.rotation.x = 0.16;
  body.add(nose);

  // Front racing bumper
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.28, 0.36), trimMat);
  bumper.position.set(0, 0.5, -2.42);
  body.add(bumper);

  // Side pods
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 2.0), darkMat);
    pod.position.set(side * 1.15, 0.65, 0.1);
    body.add(pod);
  }

  // Rear engine block + twin exhaust pipes
  const engine = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.62, 0.9), darkInkMat);
  engine.position.set(0, 0.96, 1.5);
  body.add(engine);

  const flameCones = [];
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.85, 8), chromeMat);
    pipe.rotation.x = Math.PI * 0.42;
    pipe.position.set(side * 0.46, 1.12, 2.02);
    body.add(pipe);

    const flameMat = new THREE.MeshBasicMaterial({
      color: '#ff8a3d',
      transparent: true,
      opacity: 0.9
    });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.35, 7), flameMat);
    flame.rotation.x = Math.PI / 2;
    flame.position.set(side * 0.46, 1.16, 2.85);
    flame.visible = false;
    body.add(flame);
    flameCones.push(flame);
  }

  // Rear spoiler wing
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, 0.28), darkInkMat);
    strut.position.set(side * 0.65, 1.38, 1.72);
    body.add(strut);
  }
  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.16, 0.58), trimMat);
  wing.position.set(0, 1.74, 1.8);
  wing.rotation.x = -0.14;
  body.add(wing);

  // Driver seat + steering wheel + cute cartoon racer
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.72, 0.24), darkInkMat);
  seat.position.set(0, 1.18, 0.65);
  body.add(seat);

  const steerPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.65, 6), darkInkMat);
  steerPost.position.set(0, 1.15, -0.78);
  steerPost.rotation.x = -0.45;
  body.add(steerPost);

  const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.05, 6, 12), trimMat);
  steerWheel.position.set(0, 1.38, -0.62);
  steerWheel.rotation.x = -0.5;
  body.add(steerWheel);

  // Stylized cartoon driver
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.68, 8), darkMat);
  torso.position.set(0, 1.35, 0.18);
  body.add(torso);

  const helmetMat = new THREE.MeshStandardMaterial({ color: '#f3fae9', roughness: 0.35 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), helmetMat);
  head.position.set(0, 1.98, 0.12);
  body.add(head);

  // Helmet racing stripe & visor facing -Z
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.48, 0.92), bodyMat);
  stripe.position.set(0, 2.08, 0.12);
  body.add(stripe);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.24, 0.22),
    new THREE.MeshStandardMaterial({ color: '#1b3b22', roughness: 0.2, metalness: 0.4 })
  );
  visor.position.set(0, 1.98, -0.26);
  body.add(visor);

  // Cartoon black ink outlines (inverted BackSide silhouette on key chassis & driver parts)
  const outlineMat = new THREE.MeshBasicMaterial({ color: '#09150b', side: THREE.BackSide });
  const outlineMeshes = [];
  const addCartoonOutline = (srcMesh, sx = 1.07, sy = 1.12, sz = 1.06, parent = body) => {
    const om = new THREE.Mesh(srcMesh.geometry, outlineMat);
    om.position.copy(srcMesh.position);
    om.rotation.copy(srcMesh.rotation);
    om.scale.set(srcMesh.scale.x * sx, srcMesh.scale.y * sy, srcMesh.scale.z * sz);
    om.castShadow = false;
    om.receiveShadow = false;
    om.userData.skipGeoDispose = true;
    parent.add(om);
    outlineMeshes.push(om);
  };
  addCartoonOutline(hull, 1.055, 1.18, 1.045);
  addCartoonOutline(nose, 1.08, 1.18, 1.1);
  addCartoonOutline(wing, 1.05, 1.5, 1.18);
  addCartoonOutline(torso, 1.14, 1.08, 1.14);
  addCartoonOutline(head, 1.13, 1.13, 1.13);

  // Held "Puff Rocket" cone prop (visible when kart carries Puff Rocket, pops off on fire)
  const heldPuffCone = new THREE.Group();
  const puffCreamMat = new THREE.MeshStandardMaterial({ color: '#f6edd1', roughness: 0.55 });
  const puffEmberMat = new THREE.MeshBasicMaterial({ color: '#ff521b' });
  const puffWispMat = new THREE.MeshBasicMaterial({ color: '#e6ffe8', transparent: true, opacity: 0.92 });
  const conePaper = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.11, 2.2, 10), puffCreamMat);
  const conePaperInk = new THREE.Mesh(conePaper.geometry, outlineMat);
  conePaperInk.scale.set(1.2, 1.04, 1.2);
  conePaperInk.userData.skipGeoDispose = true;
  heldPuffCone.add(conePaper, conePaperInk);

  const seamMat = new THREE.MeshBasicMaterial({ color: '#0b180d' });
  for (const [sy, rad, rz] of [[0.2, 0.25, 0.28], [-0.48, 0.18, 0.24]]) {
    const seam = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.025, 5, 12), seamMat);
    seam.rotation.x = Math.PI / 2;
    seam.rotation.y = rz;
    seam.position.y = sy;
    heldPuffCone.add(seam);
  }
  const ember = new THREE.Mesh(new THREE.SphereGeometry(0.31, 8, 6), puffEmberMat);
  ember.scale.set(1.0, 0.72, 1.0);
  ember.position.y = 1.08;
  heldPuffCone.add(ember);

  const puffWispGroup = new THREE.Group();
  for (const [wx, wy, wz, wr] of [[0, 1.45, 0, 0.26], [0.1, 1.8, 0, 0.22], [-0.04, 2.1, 0, 0.19], [-0.22, 2.28, 0, 0.14]]) {
    const wp = new THREE.Mesh(new THREE.SphereGeometry(wr, 7, 6), puffWispMat);
    wp.position.set(wx, wy, wz);
    const wpInk = new THREE.Mesh(wp.geometry, outlineMat);
    wpInk.position.copy(wp.position);
    wpInk.scale.setScalar(1.22);
    wpInk.userData.skipGeoDispose = true;
    puffWispGroup.add(wp, wpInk);
  }
  heldPuffCone.add(puffWispGroup);
  heldPuffCone.position.set(1.22, 1.55, -0.05);
  heldPuffCone.rotation.set(-0.22, 0, -0.18);
  heldPuffCone.visible = false;
  heldPuffCone.userData.wisp = puffWispGroup;
  body.add(heldPuffCone);

  // 4 Wheels (front 2 inside steer pivots)
  const wheelGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.44, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.48, 8);
  rimGeo.rotateZ(Math.PI / 2);

  const wheelMeshes = [];
  const frontPivots = [];

  const wheelSpecs = [
    { x: -1.32, y: 0.56, z: -1.35, front: true },
    { x: 1.32, y: 0.56, z: -1.35, front: true },
    { x: -1.36, y: 0.6, z: 1.32, front: false },
    { x: 1.36, y: 0.6, z: 1.32, front: false }
  ];

  for (const ws of wheelSpecs) {
    const pivot = new THREE.Group();
    pivot.position.set(ws.x, ws.y, ws.z);

    const wGroup = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    wGroup.add(tire);
    wGroup.add(rim);
    addCartoonOutline(tire, 1.12, 1.12, 1.12, wGroup);

    pivot.add(wGroup);
    root.add(pivot);
    wheelMeshes.push(wGroup);
    if (ws.front) frontPivots.push(pivot);
  }

  // Soft blob shadow disc under kart (helps depth perception during jumps!)
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(2.1, 16),
    new THREE.MeshBasicMaterial({ color: '#051207', transparent: true, opacity: 0.38, depthWrite: false })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.06;

  // Leaf Dome / Spawn Shield bubble sphere
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.85, 16, 12),
    new THREE.MeshBasicMaterial({
      color: '#7fe0d0',
      transparent: true,
      opacity: 0.34,
      wireframe: false,
      depthWrite: false
    })
  );
  shieldMesh.position.set(0, 1.2, 0);
  shieldMesh.visible = false;
  root.add(shieldMesh);

  // Freeze Bubble trap shell
  const freezeMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.95, 16, 12),
    new THREE.MeshBasicMaterial({
      color: '#7ef9ff',
      transparent: true,
      opacity: 0.52,
      depthWrite: false
    })
  );
  freezeMesh.position.set(0, 1.3, 0);
  freezeMesh.visible = false;
  root.add(freezeMesh);

  // Thin front aim line + tip ring for the local player when holding a weapon
  let aimLine = null;
  let aimLineMat = null;
  if (isLocal) {
    aimLine = new THREE.Group();
    aimLineMat = new THREE.MeshBasicMaterial({
      color: '#fff8c8',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 34), aimLineMat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(0, 0.55, -20.2);
    const tip = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.78, 16), aimLineMat);
    tip.rotation.x = -Math.PI / 2;
    tip.position.set(0, 0.56, -37.2);
    aimLine.add(beam, tip);
    aimLine.visible = false;
    body.add(aimLine);
  }

  // Overhead nameplate for remote racers
  let nameplate = null;
  if (!isLocal && name) {
    nameplate = createNameplateSprite(name, color);
    root.add(nameplate);
  }

  return {
    root,
    body,
    bodyMat,
    darkMat,
    trimMat,
    steerWheel,
    heldPuffCone,
    aimLine,
    aimLineMat,
    wheelMeshes,
    frontPivots,
    flameCones,
    outlineMeshes,
    shadowDisc,
    shieldMesh,
    freezeMesh,
    nameplate,
    squashY: 1,
    squashVel: 0,
    stretchZ: 1,
    redFlashTimer: 0,
    wasGrounded: true,
    wasBoosting: false
  };
}

function makeComicBurstTexture(text, innerColor, outerColor) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  const cx = 256;
  const cy = 128;

  // Starburst spiky cartoon polygon
  const spikes = 16;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const ang = (i / (spikes * 2)) * Math.PI * 2;
    const rx = i % 2 === 0 ? 236 : 158;
    const ry = i % 2 === 0 ? 114 : 72;
    const px = cx + Math.cos(ang) * rx;
    const py = cy + Math.sin(ang) * ry;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 220);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(1, outerColor);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#09150b';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Comic bold text with heavy black outline + drop shadow
  ctx.font = "900 84px 'Fredoka', 'Arial Black', Impact, sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#09150b';
  ctx.fillText(text, cx + 5, cy + 7);
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#09150b';
  ctx.strokeText(text, cx, cy);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, cx, cy);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class KartRenderer3D {
  constructor(canvas, minimapCanvas) {
    this.canvas = canvas;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;

    this.lowGraphics = this.loadLowGraphicsPref();
    this.mapId = 'grove';
    this.mapDef = window.KartPhysics.getMap('grove');

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.5, 900);
    this.camPos = new THREE.Vector3(0, 12, 102);
    this.camLook = new THREE.Vector3(0, 2, 70);
    this.shakeMag = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.lowGraphics,
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = !this.lowGraphics;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.animatedProps = [];
    this.mysteryBoxMeshes = [];
    this.bagVisuals = new Map();
    this.bagPositions = [];
    this.bagDropIds = new Set();
    this.boxStates = [];
    this.kartVisuals = new Map();
    this.lastKartPos = new Map();
    this.projMeshes = new Map();
    this.mineMeshes = new Map();
    this.pickupJumpBags = [];
    this.stashAssets = null;
    this.combatAssets = null;
    this.driftStampTimer = 0;
    this._effectDummy = new THREE.Object3D();
    this.shiftHedgeMeshes = [];
    this.onFrogCroak = null;

    // Pooled Magma Crater erupting lava bomb telegraphs (3 reusable slots, zero allocations)
    this.lavaBombPool = [];
    const lbRingGeo = new THREE.RingGeometry(0.82, 1.0, 24);
    lbRingGeo.rotateX(-Math.PI / 2);
    const lbInnerGeo = new THREE.CircleGeometry(0.84, 20);
    lbInnerGeo.rotateX(-Math.PI / 2);
    const lbRockGeo = new THREE.DodecahedronGeometry(1.65, 0);
    for (let i = 0; i < 3; i++) {
      const grp = new THREE.Group();
      const outer = new THREE.Mesh(lbRingGeo, new THREE.MeshBasicMaterial({ color: '#ff3b1f', side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
      const inner = new THREE.Mesh(lbInnerGeo, new THREE.MeshBasicMaterial({ color: '#ff9436', side: THREE.DoubleSide, transparent: true, opacity: 0.34, depthWrite: false }));
      const meteor = new THREE.Mesh(lbRockGeo, new THREE.MeshBasicMaterial({ color: '#ff5a1f' }));
      grp.add(outer, inner, meteor);
      grp.visible = false;
      this.scene.add(grp);
      this.lavaBombPool.push({ group: grp, outer, inner, meteor });
    }

    // Instanced particle object pool (1 draw call total, zero GC)
    this.particleCapacity = 96;
    this.particleGeo = new THREE.SphereGeometry(0.48, 6, 5);
    this.particlePoolMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.particleInstanced = new THREE.InstancedMesh(this.particleGeo, this.particlePoolMat, this.particleCapacity);
    this.particleInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleInstanced.frustumCulled = false;
    this.particleInstanced.count = 0;
    this.scene.add(this.particleInstanced);
    this.particleDummy = new THREE.Object3D();
    this.particleColorTmp = new THREE.Color();
    this.particles = [];

    // Pooled Instanced Drift Ribbon Trails (1 draw call total, zero GC)
    this.driftTrailCapacity = 128;
    this.driftTrailGeo = new THREE.PlaneGeometry(0.56, 1.45);
    this.driftTrailGeo.rotateX(-Math.PI / 2);
    this.driftTrailMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });
    this.driftTrailInstanced = new THREE.InstancedMesh(this.driftTrailGeo, this.driftTrailMat, this.driftTrailCapacity);
    this.driftTrailInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.driftTrailInstanced.frustumCulled = false;
    this.driftTrailInstanced.count = 0;
    this.scene.add(this.driftTrailInstanced);
    this.driftTrails = [];

    // Pooled Instanced KO Confetti Burst (1 draw call total, zero GC)
    this.confettiCapacity = 144;
    this.confettiGeo = new THREE.PlaneGeometry(0.68, 0.38);
    this.confettiMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
    this.confettiInstanced = new THREE.InstancedMesh(this.confettiGeo, this.confettiMat, this.confettiCapacity);
    this.confettiInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.confettiInstanced.frustumCulled = false;
    this.confettiInstanced.count = 0;
    this.scene.add(this.confettiInstanced);
    this.confetti = [];

    // Pre-baked Comic Word Popups ("BOOM!", "ZAP!", "SMASH!", "POW!", "FREEZE!", "GOTCHA!") in a fixed 8-sprite pool
    this.comicTextures = {
      BOOM: makeComicBurstTexture('BOOM!', '#fff176', '#ff5722'),
      ZAP: makeComicBurstTexture('ZAP!', '#e0ffff', '#00bcd4'),
      SMASH: makeComicBurstTexture('SMASH!', '#ffe066', '#ff8a3d'),
      POW: makeComicBurstTexture('POW!', '#ffd6e0', '#ff3b5c'),
      FREEZE: makeComicBurstTexture('FREEZE!', '#ffffff', '#38bdf8'),
      GOTCHA: makeComicBurstTexture('GOTCHA!', '#ffd447', '#ff3d7f')
    };
    this.comicPopupPool = [];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.comicTextures.BOOM,
        transparent: true,
        depthWrite: false,
        depthTest: false
      });
      const spr = new THREE.Sprite(mat);
      spr.visible = false;
      spr.renderOrder = 10;
      this.scene.add(spr);
      this.comicPopupPool.push({ sprite: spr, active: false, life: 0, maxLife: 0.85, baseScale: 8.5, yStart: 0 });
    }

    // Pre-allocated explosion mesh pool (zero per-hit geometry/material allocation)
    this.expCoreGeo = new THREE.SphereGeometry(1, 10, 8);
    this.expOuterGeo = new THREE.SphereGeometry(1.15, 10, 8);
    this.expRingGeo = new THREE.TorusGeometry(1.1, 0.16, 6, 18);
    this.explosionPool = [];
    for (let i = 0; i < 6; i++) {
      const group = new THREE.Group();
      const core = new THREE.Mesh(this.expCoreGeo, new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.95 }));
      const outer = new THREE.Mesh(this.expOuterGeo, new THREE.MeshBasicMaterial({ color: '#ff6a2b', transparent: true, opacity: 0.65 }));
      const ring = new THREE.Mesh(this.expRingGeo, new THREE.MeshBasicMaterial({ color: '#ffd447', transparent: true, opacity: 0.85 }));
      ring.rotation.x = Math.PI / 2;
      group.add(core, outer, ring);
      group.visible = false;
      this.scene.add(group);
      this.explosionPool.push({ group, core, outer, ring, active: false, radius: 12, life: 0, maxLife: 0.48 });
    }

    this.sunLight = null;
    this.hemiLight = null;

    this.setupLighting();
    this.buildArena('grove');
    this.resize();
  }

  loadLowGraphicsPref() {
    try {
      return localStorage.getItem('puff_low_gfx') === '1';
    } catch (_) {
      return false;
    }
  }

  setLowGraphics(enabled) {
    this.lowGraphics = Boolean(enabled);
    try {
      localStorage.setItem('puff_low_gfx', this.lowGraphics ? '1' : '0');
    } catch (_) {}

    this.renderer.shadowMap.enabled = !this.lowGraphics;
    if (this.sunLight) {
      this.sunLight.castShadow = !this.lowGraphics;
    }
    if (this.animatedProps) {
      for (const p of this.animatedProps) {
        if (p.inst && typeof p.lowCount === 'number' && typeof p.highCount === 'number') {
          p.inst.count = this.lowGraphics ? p.lowCount : p.highCount;
        }
      }
    }
    this.resize();
  }

  setupLighting() {
    this.ambientLight = new THREE.AmbientLight('#ffffff', 0.36);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#f5fff8', '#6ec45e', 1.24);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff8dc', 1.22);
    this.sunLight.position.set(110, 165, 90);
    this.sunLight.castShadow = !this.lowGraphics;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 480;
    const d = 200;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0012;
    this.scene.add(this.sunLight);

    // Opposite fill directional light eliminates near-black shadow faces (High & Low GFX)
    const fillLight = new THREE.DirectionalLight('#dcffe6', 0.72);
    fillLight.position.set(-130, 95, -110);
    this.scene.add(fillLight);
  }

  disposeObject3D(obj) {
    if (!obj) return;
    obj.traverse((child) => {
      if (child.userData && child.userData.sharedStash) return;
      if (child.geometry && !(child.userData && child.userData.skipGeoDispose) && (!child.geometry.userData || !child.geometry.userData._shared)) {
        child.geometry.dispose();
      }
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) {
          if (!mat || (mat.userData && mat.userData._shared)) continue;
          if (mat.map && mat.map.dispose) mat.map.dispose();
          mat.dispose();
        }
      }
    });
  }

  clearWorld() {
    if (this.bagVisuals) {
      for (const bv of this.bagVisuals.values()) this.worldGroup.remove(bv.group);
      this.bagVisuals.clear();
    }
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      this.worldGroup.remove(child);
      this.disposeObject3D(child);
    }
    this.animatedProps = [];
    this.mysteryBoxMeshes = [];
    this.shiftHedgeMeshes = [];
    this.bagPositions = [];
    if (this.bagDropIds) this.bagDropIds.clear();
    if (this.lavaBombPool) {
      for (const lb of this.lavaBombPool) lb.group.visible = false;
    }
  }

  buildArena(mapId) {
    this.clearWorld();
    this.mapId = mapId;
    const baseMap = window.KartPhysics.getMap(mapId);
    const map = { ...baseMap, activeHedgeGroup: 0 };
    this.mapDef = map;

    const fogNear = map.id === 'swamp' ? 105 : 170;
    const fogFar = map.id === 'swamp' ? 350 : 520;
    this.scene.fog = new THREE.Fog(map.fogColor, fogNear, fogFar);
    if (this.hemiLight) {
      this.hemiLight.color.set(map.skyBottom || '#f2fff6');
      this.hemiLight.groundColor.set(map.groundB || '#56a352');
    }
    const sky = createSkyDome(map.skyTop, map.skyBottom);
    this.worldGroup.add(sky);

    // Base Themed Ground Floor
    const floorTex = makeMapFloorTexture(map);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.92,
      metalness: 0.02
    });
    const floorMesh = map.shape === 'oval'
      ? (() => {
        const g = new THREE.CircleGeometry(1, 56);
        g.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(g, floorMat);
        m.scale.set(map.halfW, 1, map.halfD);
        m.receiveShadow = true;
        return m;
      })()
      : (() => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(map.halfW * 2, map.halfD * 2), floorMat);
        m.rotation.x = -Math.PI / 2;
        m.receiveShadow = true;
        return m;
      })();
    this.worldGroup.add(floorMesh);

    // Central Oasis Water Pond (Temple Oasis) & Central Boiling Lava Lake (Magma Crater)
    if (map.pond) {
      const pr = map.pond.r || 68;
      const shore = new THREE.Mesh(
        new THREE.RingGeometry(pr - 1.5, pr + 5.5, 48),
        new THREE.MeshBasicMaterial({ color: '#f3e1a6', side: THREE.DoubleSide })
      );
      shore.rotation.x = -Math.PI / 2;
      shore.position.set(map.pond.x || 0, 0.04, map.pond.z || 0);
      this.worldGroup.add(shore);

      const pondDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(pr, pr, 0.24, 48),
        new THREE.MeshStandardMaterial({ color: '#1fb9d4', roughness: 0.25, metalness: 0.08, transparent: true, opacity: 0.86 })
      );
      pondDisc.position.set(map.pond.x || 0, 0.12, map.pond.z || 0);
      pondDisc.receiveShadow = true;
      this.worldGroup.add(pondDisc);

      const sheen = new THREE.Mesh(
        new THREE.RingGeometry(pr * 0.42, pr * 0.72, 48),
        new THREE.MeshBasicMaterial({ color: '#9cf6ff', transparent: true, opacity: 0.26, side: THREE.DoubleSide })
      );
      sheen.rotation.x = -Math.PI / 2;
      sheen.position.set(map.pond.x || 0, 0.26, map.pond.z || 0);
      this.worldGroup.add(sheen);
      this.animatedProps.push({ kind: 'boostRing', mesh: sheen, phase: 0.4 });
    }
    if (map.lavaLake) {
      const lr = map.lavaLake.r || 58;
      const rim = new THREE.Mesh(
        new THREE.RingGeometry(lr - 2, lr + 5.2, 48),
        new THREE.MeshBasicMaterial({ color: '#291a1c', side: THREE.DoubleSide })
      );
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(map.lavaLake.x || 0, 0.05, map.lavaLake.z || 0);
      this.worldGroup.add(rim);

      const lavaDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(lr, lr, 0.24, 48),
        new THREE.MeshBasicMaterial({ color: '#ff4818' })
      );
      lavaDisc.position.set(map.lavaLake.x || 0, 0.12, map.lavaLake.z || 0);
      this.worldGroup.add(lavaDisc);

      const magmaCore = new THREE.Mesh(
        new THREE.RingGeometry(lr * 0.26, lr * 0.74, 40),
        new THREE.MeshBasicMaterial({ color: '#ffb830', transparent: true, opacity: 0.55, side: THREE.DoubleSide })
      );
      magmaCore.rotation.x = -Math.PI / 2;
      magmaCore.position.set(map.lavaLake.x || 0, 0.26, map.lavaLake.z || 0);
      this.worldGroup.add(magmaCore);
      this.animatedProps.push({ kind: 'boostRing', mesh: magmaCore, phase: 0.8 });
    }

    // Outer lawn/terrain skirt beyond boundary walls
    const outerFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(1100, 1100),
      new THREE.MeshLambertMaterial({ color: map.groundA })
    );
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.y = -0.15;
    this.worldGroup.add(outerFloor);

    // Outer Stadium Barrier Walls (smooth oval bowl, rounded corners, or flat walls)
    const wallH = 7;
    const wallT = 4;
    const barrierMat = new THREE.MeshStandardMaterial({ color: map.wallColor, roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: map.trimColor, roughness: 0.42 });

    if (map.shape === 'oval') {
      const outerShape = createOvalShape(map.halfW + wallT, map.halfD + wallT);
      outerShape.holes.push(createOvalPath(map.halfW, map.halfD));
      const wallGeo = new THREE.ExtrudeGeometry(outerShape, {
        depth: wallH,
        bevelEnabled: false,
        curveSegments: 48
      });
      wallGeo.rotateX(-Math.PI / 2);
      const wallMesh = new THREE.Mesh(wallGeo, barrierMat);
      wallMesh.receiveShadow = true;
      this.worldGroup.add(wallMesh);

      const capOuter = createOvalShape(map.halfW + wallT + 0.4, map.halfD + wallT + 0.4);
      capOuter.holes.push(createOvalPath(map.halfW - 0.35, map.halfD - 0.35));
      const capGeo = new THREE.ExtrudeGeometry(capOuter, {
        depth: 0.9,
        bevelEnabled: true,
        bevelThickness: 0.2,
        bevelSize: 0.2,
        bevelSegments: 2,
        curveSegments: 48
      });
      capGeo.rotateX(-Math.PI / 2);
      const capMesh = new THREE.Mesh(capGeo, trimMat);
      capMesh.position.y = wallH - 0.1;
      this.worldGroup.add(capMesh);
    } else if ((map.cornerRadius || 0) > 0) {
      const cr = map.cornerRadius;
      const outerShape = createRoundedRectShape(map.halfW * 2 + wallT * 2, map.halfD * 2 + wallT * 2, cr + wallT);
      outerShape.holes.push(createRoundedRectPath(map.halfW * 2, map.halfD * 2, cr));
      const wallGeo = new THREE.ExtrudeGeometry(outerShape, {
        depth: wallH,
        bevelEnabled: false,
        curveSegments: 10
      });
      wallGeo.rotateX(-Math.PI / 2);
      const wallMesh = new THREE.Mesh(wallGeo, barrierMat);
      wallMesh.receiveShadow = true;
      this.worldGroup.add(wallMesh);

      const capOuter = createRoundedRectShape(map.halfW * 2 + wallT * 2 + 0.8, map.halfD * 2 + wallT * 2 + 0.8, cr + wallT + 0.4);
      capOuter.holes.push(createRoundedRectPath(map.halfW * 2 - 0.6, map.halfD * 2 - 0.6, Math.max(1, cr - 0.3)));
      const capGeo = new THREE.ExtrudeGeometry(capOuter, {
        depth: 0.9,
        bevelEnabled: true,
        bevelThickness: 0.2,
        bevelSize: 0.2,
        bevelSegments: 2,
        curveSegments: 10
      });
      capGeo.rotateX(-Math.PI / 2);
      const capMesh = new THREE.Mesh(capGeo, trimMat);
      capMesh.position.y = wallH - 0.1;
      this.worldGroup.add(capMesh);
    } else {
      const walls = [
        { x: 0, z: -map.halfD - wallT / 2, w: map.halfW * 2 + wallT * 2, d: wallT },
        { x: 0, z: map.halfD + wallT / 2, w: map.halfW * 2 + wallT * 2, d: wallT },
        { x: -map.halfW - wallT / 2, z: 0, w: wallT, d: map.halfD * 2 },
        { x: map.halfW + wallT / 2, z: 0, w: wallT, d: map.halfD * 2 }
      ];
      for (const w of walls) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w.w, wallH, w.d), barrierMat);
        m.position.set(w.x, wallH / 2, w.z);
        m.receiveShadow = true;
        this.worldGroup.add(m);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.4, 0.9, w.d + 0.4), trimMat);
        cap.position.set(w.x, wallH + 0.35, w.z);
        this.worldGroup.add(cap);
      }
    }

    // Build all solid structures (rounded plateaus, tunnel roofs, bridges, rounded rails & pillars)
    const plateauSideCol = map.sideColor || (map.id === 'ruins' ? '#9e8954'
      : map.id === 'swamp' ? '#5e432b'
        : map.id === 'cyber' ? '#145248'
          : map.id === 'volcano' ? '#5e383b'
            : '#569c65');
    const hillSlopeCol = map.id === 'grove' ? '#4ec94f'
      : map.id === 'maze' ? '#43a845'
        : map.id === 'swamp' ? '#417a3c'
          : map.id === 'ruins' ? '#bfa258'
            : map.id === 'cyber' ? '#137866'
              : '#61383c';
    const bridgeCol = map.bridgeColor || (map.id === 'cyber' ? '#18695b'
      : map.id === 'volcano' ? '#734448'
        : map.id === 'ruins' ? '#c2ab6d'
          : '#a87d47');
    const plateauSideMat = new THREE.MeshStandardMaterial({ color: plateauSideCol, roughness: 0.78 });
    const plateauSlopeMat = new THREE.MeshStandardMaterial({ color: hillSlopeCol, roughness: 0.84, side: THREE.DoubleSide });
    const deckTopMat = new THREE.MeshStandardMaterial({ color: map.deckColor, roughness: 0.68 });
    const bridgeMat = new THREE.MeshStandardMaterial({ color: bridgeCol, roughness: 0.68 });
    const railMat = new THREE.MeshStandardMaterial({ color: '#edfcd9', roughness: 0.45 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: map.id === 'grove' ? '#9c7853' : '#4d3a2c', roughness: 0.74 });
    const crateMat = new THREE.MeshStandardMaterial({ color: map.id === 'maze' ? '#256b2e' : map.id === 'volcano' ? '#3d2a2d' : '#d98a38', roughness: 0.65 });

    for (const s of map.solids) {
      if (s.shape === 'circle') {
        const h = s.y1 - s.y0;
        const cy = (s.y0 + s.y1) / 2;
        if (s.kind === 'landmark') {
          const basePed = new THREE.Mesh(
            new THREE.CylinderGeometry(s.r * 0.92, s.r * 1.02, 3.2, 24),
            plateauSideMat
          );
          basePed.position.set(s.cx, s.y0 + 1.6, s.cz);
          basePed.castShadow = true;
          basePed.receiveShadow = true;
          this.worldGroup.add(basePed);

          const totem = new THREE.Mesh(
            new THREE.CylinderGeometry(s.r * 0.45, s.r * 0.65, Math.max(4, h - 3), 16),
            trimMat
          );
          totem.position.set(s.cx, s.y0 + 3.2 + Math.max(2, (h - 3) / 2), s.cz);
          totem.castShadow = true;
          this.worldGroup.add(totem);

          const sunOrb = new THREE.Mesh(
            new THREE.OctahedronGeometry(s.r * 0.68, 0),
            new THREE.MeshStandardMaterial({ color: map.trimColor || '#fff176', emissive: map.trimColor || '#ff9e3d', emissiveIntensity: 0.35, roughness: 0.25 })
          );
          sunOrb.position.set(s.cx, s.y1 + 2.8, s.cz);
          this.worldGroup.add(sunOrb);
          this.animatedProps.push({ kind: 'portalSpin', mesh: sunOrb, phase: 0 });

          const haloRing = new THREE.Mesh(
            new THREE.TorusGeometry(s.r * 0.95, 0.48, 8, 24),
            new THREE.MeshBasicMaterial({ color: map.trimColor || '#ffd447' })
          );
          haloRing.position.set(s.cx, s.y1 + 2.8, s.cz);
          haloRing.rotation.x = Math.PI * 0.28;
          this.worldGroup.add(haloRing);
          this.animatedProps.push({ kind: 'portalSpin', mesh: haloRing, phase: 1.5 });
        } else if (s.kind === 'plateau') {
          // Smooth 360-degree drivable hill apron (rounded crest + curved toe, ~27-29 deg middle slope)
          const sw = s.skirtW || window.KartPhysics.HILL_SKIRT_W;
          const rings = 10;
          const segsTheta = 48;
          const skirtPos = [];
          for (let k = 0; k < rings; k++) {
            const u0 = k / rings;
            const u1 = (k + 1) / rings;
            const rad0 = s.r + u0 * sw;
            const rad1 = s.r + u1 * sw;
            const y0 = s.y0 + h * window.KartPhysics.getHillSlopeRatio(u0);
            const y1 = s.y0 + h * window.KartPhysics.getHillSlopeRatio(u1);
            for (let a = 0; a < segsTheta; a++) {
              const a0 = (a / segsTheta) * Math.PI * 2;
              const a1 = ((a + 1) / segsTheta) * Math.PI * 2;
              const c0 = Math.cos(a0), s0 = Math.sin(a0);
              const c1 = Math.cos(a1), s1 = Math.sin(a1);
              const x00 = s.cx + c0 * rad0, z00 = s.cz + s0 * rad0;
              const x01 = s.cx + c1 * rad0, z01 = s.cz + s1 * rad0;
              const x10 = s.cx + c0 * rad1, z10 = s.cz + s0 * rad1;
              const x11 = s.cx + c1 * rad1, z11 = s.cz + s1 * rad1;
              skirtPos.push(
                x00, y0, z00, x01, y0, z01, x11, y1, z11,
                x00, y0, z00, x11, y1, z11, x10, y1, z10
              );
            }
          }
          const skirtGeo = new THREE.BufferGeometry();
          skirtGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(skirtPos), 3));
          skirtGeo.computeVertexNormals();
          const hillMesh = new THREE.Mesh(skirtGeo, plateauSlopeMat);
          hillMesh.castShadow = true;
          hillMesh.receiveShadow = true;
          this.worldGroup.add(hillMesh);

          const cap = new THREE.Mesh(
            new THREE.CylinderGeometry(s.r + 0.08, s.r + 0.08, 0.36, 48),
            deckTopMat
          );
          cap.position.set(s.cx, s.y1 - 0.14, s.cz);
          cap.receiveShadow = true;
          this.worldGroup.add(cap);

          const ringStripe = new THREE.Mesh(
            new THREE.RingGeometry(s.r * 0.56, s.r * 0.72, 48),
            new THREE.MeshBasicMaterial({ color: map.trimColor, side: THREE.DoubleSide })
          );
          ringStripe.rotation.x = -Math.PI / 2;
          ringStripe.position.set(s.cx, s.y1 + 0.08, s.cz);
          this.worldGroup.add(ringStripe);
        } else {
          const body = new THREE.Mesh(
            new THREE.CylinderGeometry(s.r, s.r + 1.4, h, 36),
            plateauSideMat
          );
          body.position.set(s.cx, cy, s.cz);
          body.castShadow = true;
          body.receiveShadow = true;
          this.worldGroup.add(body);
        }
        continue;
      }

      const w = s.x1 - s.x0;
      const h = s.y1 - s.y0;
      const d = s.z1 - s.z0;
      const cx = (s.x0 + s.x1) / 2;
      const cy = (s.y0 + s.y1) / 2;
      const cz = (s.z0 + s.z1) / 2;

      if (s.kind === 'plateau' || s.kind === 'tunnel_roof') {
        const bodyMat = s.kind === 'tunnel_roof'
          ? new THREE.MeshStandardMaterial({ color: plateauSideCol, emissive: plateauSideCol, emissiveIntensity: 0.28, roughness: 0.72 })
          : plateauSideMat;
        if ((s.cornerR || 0) > 0) {
          const bodyGeo = buildRoundedBoxGeometry(w, h - 0.5, d, s.cornerR, 7, false);
          const body = new THREE.Mesh(bodyGeo, bodyMat);
          body.position.set(cx, s.y0, cz);
          body.castShadow = true;
          body.receiveShadow = true;
          this.worldGroup.add(body);

          const capGeo = buildRoundedBoxGeometry(w, 0.4, d, s.cornerR, 7, true);
          const cap = new THREE.Mesh(capGeo, deckTopMat);
          cap.position.set(cx, s.y1 - 0.55, cz);
          cap.receiveShadow = true;
          this.worldGroup.add(cap);
        } else {
          const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
          body.position.set(cx, cy, cz);
          body.castShadow = true;
          body.receiveShadow = true;
          this.worldGroup.add(body);

          const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.7, d + 0.2), deckTopMat);
          cap.position.set(cx, s.y1 - 0.3, cz);
          cap.receiveShadow = true;
          this.worldGroup.add(cap);
        }

        // Glowing warm tunnel lantern bars + open-arch entrance trim ribs spanning y=0..y0 under tunnel_roof
        if (s.kind === 'tunnel_roof') {
          for (const lx of [s.x0 + 16, cx, s.x1 - 16]) {
            const lamp = new THREE.Mesh(
              new THREE.BoxGeometry(6, 0.45, d * 0.65),
              new THREE.MeshBasicMaterial({ color: '#fff3a8' })
            );
            lamp.position.set(lx, s.y0 - 0.12, cz);
            this.worldGroup.add(lamp);
          }
          const archHalfSpan = Math.min(18, d * 0.42);
          for (const mx of [s.x0 + 1.2, s.x1 - 1.2]) {
            const mouthTrim = new THREE.Mesh(
              new THREE.TorusGeometry(archHalfSpan, 0.72, 6, 20, Math.PI),
              trimMat
            );
            mouthTrim.rotation.y = Math.PI / 2;
            mouthTrim.scale.set(1, (s.y0 - 0.1) / archHalfSpan, 1);
            mouthTrim.position.set(mx, 0, cz);
            this.worldGroup.add(mouthTrim);
          }
        }
      } else if (s.kind === 'bridge') {
        if ((s.cornerR || 0) > 0) {
          const deckGeo = buildRoundedBoxGeometry(w, h, d, s.cornerR, 5, false);
          const deck = new THREE.Mesh(deckGeo, bridgeMat);
          deck.position.set(cx, s.y0, cz);
          deck.castShadow = true;
          deck.receiveShadow = true;
          this.worldGroup.add(deck);

          const laneGeo = buildRoundedBoxGeometry(Math.max(2, w - 1.0), 0.38, Math.max(2, d - 2.0), Math.max(1, s.cornerR - 0.8), 5, true);
          const topLane = new THREE.Mesh(laneGeo, deckTopMat);
          topLane.position.set(cx, s.y1 - 0.36, cz);
          topLane.receiveShadow = true;
          this.worldGroup.add(topLane);
        } else {
          const deck = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bridgeMat);
          deck.position.set(cx, cy, cz);
          deck.castShadow = true;
          deck.receiveShadow = true;
          this.worldGroup.add(deck);

          const topLane = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d - 1.8), deckTopMat);
          topLane.position.set(cx, s.y1 - 0.16, cz);
          topLane.receiveShadow = true;
          this.worldGroup.add(topLane);
        }
      } else if (s.kind === 'rail') {
        if ((s.cornerR || 0) > 0) {
          const railGeo = buildRoundedBoxGeometry(w, h, d, s.cornerR, 4, true);
          const rail = new THREE.Mesh(railGeo, railMat);
          rail.position.set(cx, s.y0, cz);
          this.worldGroup.add(rail);
        } else {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), railMat);
          rail.position.set(cx, cy, cz);
          this.worldGroup.add(rail);
        }
      } else if (s.kind === 'hedge') {
        const hedgeGrp = new THREE.Group();
        const cr = Math.min(s.cornerR || 8, w * 0.48, d * 0.48);
        const hedgeMat = s.shiftGroup !== undefined
          ? new THREE.MeshStandardMaterial({ color: s.shiftGroup === 0 ? '#2fa849' : '#40bf5e', emissive: '#144d20', emissiveIntensity: 0.22, roughness: 0.75 })
          : new THREE.MeshStandardMaterial({ color: '#1f7a32', roughness: 0.82 });
        const leafCapMat = new THREE.MeshStandardMaterial({ color: s.shiftGroup !== undefined ? '#a7ff6b' : '#57cf4e', roughness: 0.72 });
        const bodyGeo = buildRoundedBoxGeometry(w, h - 0.5, d, cr, 6, false);
        const body = new THREE.Mesh(bodyGeo, hedgeMat);
        body.position.set(cx, s.y0, cz);
        body.castShadow = true;
        body.receiveShadow = true;
        hedgeGrp.add(body);

        const capGeo = buildRoundedBoxGeometry(Math.max(2, w - 1.2), 0.55, Math.max(2, d - 1.2), Math.max(1, cr - 0.6), 6, true);
        const cap = new THREE.Mesh(capGeo, leafCapMat);
        cap.position.set(cx, s.y1 - 0.5, cz);
        cap.receiveShadow = true;
        hedgeGrp.add(cap);

        if (s.shiftGroup !== undefined) {
          hedgeGrp.userData.shiftGroup = s.shiftGroup;
          hedgeGrp.userData.targetY = s.shiftGroup === 0 ? 0 : -6.9;
          hedgeGrp.position.y = hedgeGrp.userData.targetY;
          this.shiftHedgeMeshes.push(hedgeGrp);
        }
        this.worldGroup.add(hedgeGrp);
      } else if (s.kind === 'pillar') {
        if ((s.cornerR || 0) > 0) {
          const rad = Math.max(w, d) * 0.48;
          const p = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.94, rad * 1.04, h, 14), pillarMat);
          p.position.set(cx, cy, cz);
          p.castShadow = true;
          p.receiveShadow = true;
          this.worldGroup.add(p);
        } else {
          const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pillarMat);
          p.position.set(cx, cy, cz);
          p.castShadow = true;
          p.receiveShadow = true;
          this.worldGroup.add(p);
        }
      } else {
        const blk = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), crateMat);
        blk.position.set(cx, cy, cz);
        blk.castShadow = true;
        blk.receiveShadow = true;
        this.worldGroup.add(blk);

        const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.9, d + 0.3), trimMat);
        band.position.set(cx, s.y1 - 0.6, cz);
        this.worldGroup.add(band);
      }
    }

    // Build exact 3D ramp meshes with wide, smooth curved left & right grassy/themed side hills
    const rampTex = makeRampTexture();
    const rampMat = new THREE.MeshStandardMaterial({ map: rampTex, roughness: 0.66, side: THREE.DoubleSide });
    for (const r of map.ramps) {
      const segs = r.curve === 'skate' ? 14 : 8;
      const sideCols = 8;
      const sw = r.sideSkirtW || window.KartPhysics.HILL_SKIRT_W;
      const posArr = [];
      const uvArr = [];
      const topVertCount = segs * 6;

      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        if (r.dir === 'z+' || r.dir === 'z-') {
          const zA = r.z0 + t0 * (r.z1 - r.z0);
          const zB = r.z0 + t1 * (r.z1 - r.z0);
          const yA = window.KartPhysics.getRampHeight(r, (r.x0 + r.x1) / 2, zA) + 0.03;
          const yB = window.KartPhysics.getRampHeight(r, (r.x0 + r.x1) / 2, zB) + 0.03;
          const vA = r.dir === 'z+' ? t0 : 1 - t0;
          const vB = r.dir === 'z+' ? t1 : 1 - t1;
          posArr.push(
            r.x0, yA, zA, r.x1, yA, zA, r.x1, yB, zB,
            r.x0, yA, zA, r.x1, yB, zB, r.x0, yB, zB
          );
          uvArr.push(
            0, vA, 1, vA, 1, vB,
            0, vA, 1, vB, 0, vB
          );
        } else {
          const xA = r.x0 + t0 * (r.x1 - r.x0);
          const xB = r.x0 + t1 * (r.x1 - r.x0);
          const yA = window.KartPhysics.getRampHeight(r, xA, (r.z0 + r.z1) / 2) + 0.03;
          const yB = window.KartPhysics.getRampHeight(r, xB, (r.z0 + r.z1) / 2) + 0.03;
          const vA = r.dir === 'x+' ? t0 : 1 - t0;
          const vB = r.dir === 'x+' ? t1 : 1 - t1;
          posArr.push(
            xA, yA, r.z0, xA, yA, r.z1, xB, yB, r.z1,
            xA, yA, r.z0, xB, yB, r.z1, xB, yB, r.z0
          );
          uvArr.push(
            0, vA, 1, vA, 1, vB,
            0, vA, 1, vB, 0, vB
          );
        }
      }

      // Smooth rounded-crest / curved-toe sloped hills on BOTH left & right sides (matching KartPhysics exactly)
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        for (let c = 0; c < sideCols; c++) {
          const u0 = c / sideCols;
          const u1 = (c + 1) / sideCols;
          const f0 = window.KartPhysics.getHillSlopeRatio(u0);
          const f1 = window.KartPhysics.getHillSlopeRatio(u1);
          const w0 = u0 * sw;
          const w1 = u1 * sw;
          if (r.dir === 'z+' || r.dir === 'z-') {
            const zA = r.z0 + t0 * (r.z1 - r.z0);
            const zB = r.z0 + t1 * (r.z1 - r.z0);
            const hA = window.KartPhysics.getRampHeight(r, (r.x0 + r.x1) / 2, zA) - r.yStart;
            const hB = window.KartPhysics.getRampHeight(r, (r.x0 + r.x1) / 2, zB) - r.yStart;
            const yA0 = r.yStart + hA * f0;
            const yA1 = r.yStart + hA * f1;
            const yB0 = r.yStart + hB * f0;
            const yB1 = r.yStart + hB * f1;
            // Left wing (-X outward)
            posArr.push(
              r.x0 - w0, yA0, zA, r.x0 - w1, yA1, zA, r.x0 - w1, yB1, zB,
              r.x0 - w0, yA0, zA, r.x0 - w1, yB1, zB, r.x0 - w0, yB0, zB,
              // Right wing (+X outward)
              r.x1 + w0, yA0, zA, r.x1 + w1, yB1, zB, r.x1 + w1, yA1, zA,
              r.x1 + w0, yA0, zA, r.x1 + w0, yB0, zB, r.x1 + w1, yB1, zB
            );
          } else {
            const xA = r.x0 + t0 * (r.x1 - r.x0);
            const xB = r.x0 + t1 * (r.x1 - r.x0);
            const hA = window.KartPhysics.getRampHeight(r, xA, (r.z0 + r.z1) / 2) - r.yStart;
            const hB = window.KartPhysics.getRampHeight(r, xB, (r.z0 + r.z1) / 2) - r.yStart;
            const yA0 = r.yStart + hA * f0;
            const yA1 = r.yStart + hA * f1;
            const yB0 = r.yStart + hB * f0;
            const yB1 = r.yStart + hB * f1;
            // North wing (-Z outward)
            posArr.push(
              xA, yA0, r.z0 - w0, xB, yB1, r.z0 - w1, xA, yA1, r.z0 - w1,
              xA, yA0, r.z0 - w0, xB, yB0, r.z0 - w0, xB, yB1, r.z0 - w1,
              // South wing (+Z outward)
              xA, yA0, r.z1 + w0, xA, yA1, r.z1 + w1, xB, yB1, r.z1 + w1,
              xA, yA0, r.z1 + w0, xB, yB1, r.z1 + w1, xB, yB0, r.z1 + w0
            );
          }
          uvArr.push(
            u0, t0, u1, t0, u1, t1, u0, t0, u1, t1, u0, t1,
            u0, t0, u1, t1, u1, t0, u0, t0, u0, t1, u1, t1
          );
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(posArr), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvArr), 2));
      geo.addGroup(0, topVertCount, 0);
      geo.addGroup(topVertCount, segs * sideCols * 12, 1);
      geo.computeVertexNormals();

      const rampMesh = new THREE.Mesh(geo, [rampMat, plateauSlopeMat]);
      rampMesh.receiveShadow = true;
      this.worldGroup.add(rampMesh);
    }

    // Build Interactive 3D Map Zones (Healing Springs, Acid/Lava Hazards, Warp Portals)
    for (let i = 0; i < (map.zones || []).length; i++) {
      const z = map.zones[i];
      if (z.type === 'heal') {
        const pool = new THREE.Mesh(
          new THREE.CylinderGeometry(z.r, z.r, 0.35, 24),
          new THREE.MeshBasicMaterial({ color: '#5ce6a0', transparent: true, opacity: 0.72 })
        );
        pool.position.set(z.x, z.y + 0.18, z.z);
        this.worldGroup.add(pool);

        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(z.r * 0.72, 0.35, 6, 20),
          new THREE.MeshBasicMaterial({ color: '#e9fff8' })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(z.x, z.y + 1.1, z.z);
        this.worldGroup.add(ring);
        this.animatedProps.push({ kind: 'jumpRing', mesh: ring, baseY: z.y + 1.1, phase: i });
      } else if (z.type === 'hazard') {
        const isLava = z.sub === 'lava';
        const pool = new THREE.Mesh(
          new THREE.CylinderGeometry(z.r, z.r, 0.32, 24),
          new THREE.MeshBasicMaterial({ color: isLava ? '#ff5722' : '#9bf73e', transparent: true, opacity: 0.85 })
        );
        pool.position.set(z.x, z.y + 0.16, z.z);
        this.worldGroup.add(pool);

        const rim = new THREE.Mesh(
          new THREE.RingGeometry(z.r * 0.88, z.r + 0.8, 24),
          new THREE.MeshBasicMaterial({ color: isLava ? '#ffd447' : '#3a6e19', side: THREE.DoubleSide })
        );
        rim.rotation.x = -Math.PI / 2;
        rim.position.set(z.x, z.y + 0.35, z.z);
        this.worldGroup.add(rim);

        for (let b = 0; b < 3; b++) {
          const bub = new THREE.Mesh(
            new THREE.SphereGeometry(1.4, 8, 6),
            new THREE.MeshBasicMaterial({ color: isLava ? '#ffe066' : '#d8ff7a' })
          );
          bub.position.set(z.x + Math.cos(b * 2.1) * (z.r * 0.45), z.y + 0.5, z.z + Math.sin(b * 2.1) * (z.r * 0.45));
          this.worldGroup.add(bub);
          this.animatedProps.push({ kind: 'jumpRing', mesh: bub, baseY: z.y + 0.55, phase: i * 3 + b });
        }
      } else if (z.type === 'portal') {
        const disc = new THREE.Mesh(
          new THREE.CylinderGeometry(z.r, z.r, 0.32, 20),
          new THREE.MeshBasicMaterial({ color: '#a855f7', transparent: true, opacity: 0.65 })
        );
        disc.position.set(z.x, z.y + 0.16, z.z);
        this.worldGroup.add(disc);

        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(z.r * 0.78, 0.45, 8, 20),
          new THREE.MeshBasicMaterial({ color: '#e9d5ff' })
        );
        arch.position.set(z.x, z.y + 3.2, z.z);
        this.worldGroup.add(arch);
        this.animatedProps.push({ kind: 'portalSpin', mesh: arch, phase: i });
      }
    }

    // Build Jump Pads & Temple Oasis Launching Water Fountains
    for (let i = 0; i < map.jumpPads.length; i++) {
      const jp = map.jumpPads[i];
      const padGroup = new THREE.Group();
      padGroup.position.set(jp.x, jp.y + 0.15, jp.z);

      if (jp.sub === 'fountain') {
        const basinRing = new THREE.Mesh(
          new THREE.TorusGeometry(jp.r * 0.88, 0.55, 8, 22),
          new THREE.MeshBasicMaterial({ color: '#e6fcff' })
        );
        basinRing.rotation.x = Math.PI / 2;
        padGroup.add(basinRing);

        const jet = new THREE.Mesh(
          new THREE.CylinderGeometry(jp.r * 0.24, jp.r * 0.42, 7.2, 12, 1, true),
          new THREE.MeshBasicMaterial({ color: '#a8f8ff', transparent: true, opacity: 0.72, side: THREE.DoubleSide })
        );
        jet.position.y = 3.6;
        padGroup.add(jet);

        const splashRing = new THREE.Mesh(
          new THREE.TorusGeometry(jp.r * 0.52, 0.42, 6, 18),
          new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 })
        );
        splashRing.rotation.x = Math.PI / 2;
        splashRing.position.y = 5.4;
        padGroup.add(splashRing);

        this.worldGroup.add(padGroup);
        this.animatedProps.push({ kind: 'fountainJet', mesh: jet, ring: splashRing, baseY: 3.6, phase: i * 1.3 });
      } else if (jp.sub === 'mushroom') {
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(jp.r * 0.34, jp.r * 0.45, 2.2, 10),
          new THREE.MeshLambertMaterial({ color: '#fef3c7' })
        );
        stem.position.y = 1.1;
        const cap = new THREE.Mesh(
          new THREE.SphereGeometry(jp.r * 0.85, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
          new THREE.MeshStandardMaterial({ color: '#ff3d7f', emissive: '#991b4a', emissiveIntensity: 0.25, roughness: 0.5 })
        );
        cap.scale.y = 0.62;
        cap.position.y = 1.85;
        const spot = new THREE.Mesh(
          new THREE.RingGeometry(jp.r * 0.36, jp.r * 0.58, 12),
          new THREE.MeshBasicMaterial({ color: '#fff8d6', side: THREE.DoubleSide })
        );
        spot.rotation.x = -Math.PI / 2;
        spot.position.y = 2.95;
        padGroup.add(stem, cap, spot);
        this.worldGroup.add(padGroup);
        this.animatedProps.push({ kind: 'jumpRing', mesh: spot, baseY: 2.95, phase: i });
      } else {
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(jp.r, jp.r + 0.6, 0.55, 16),
          new THREE.MeshStandardMaterial({ color: '#1b3d24', roughness: 0.6 })
        );
        padGroup.add(base);

        const disc = new THREE.Mesh(
          new THREE.CylinderGeometry(jp.r * 0.78, jp.r * 0.78, 0.65, 16),
          new THREE.MeshBasicMaterial({ color: '#5ce6a0' })
        );
        padGroup.add(disc);

        const hoverRing = new THREE.Mesh(
          new THREE.TorusGeometry(jp.r * 0.68, 0.28, 6, 16),
          new THREE.MeshBasicMaterial({ color: '#e9f9c8' })
        );
        hoverRing.rotation.x = Math.PI / 2;
        hoverRing.position.y = 1.4;
        padGroup.add(hoverRing);

        this.worldGroup.add(padGroup);
        this.animatedProps.push({ kind: 'jumpRing', mesh: hoverRing, baseY: 1.4, phase: i });
      }
    }

    // Temple Oasis Unique Effects: Instanced Drifting Petals + Floating Temple Lanterns
    if (map.id === 'ruins') {
      const petalMax = 24;
      const petalLow = 10;
      const petalInst = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(1.15, 0.72),
        new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
        petalMax
      );
      const pCols = ['#ffb7d5', '#ffd6e7', '#ffe29a', '#ffc4e1'];
      const pcTmp = new THREE.Color();
      const petalData = [];
      for (let i = 0; i < petalMax; i++) {
        pcTmp.set(pCols[i % pCols.length]);
        petalInst.setColorAt(i, pcTmp);
        petalData.push({
          ang: (i / petalMax) * Math.PI * 2,
          rad: 22 + (i % 6) * 20,
          baseY: 5 + (i % 4) * 3.5,
          speed: 0.16 + (i % 5) * 0.04,
          phase: i * 1.1
        });
      }
      if (petalInst.instanceColor) petalInst.instanceColor.needsUpdate = true;
      petalInst.count = this.lowGraphics ? petalLow : petalMax;
      this.worldGroup.add(petalInst);
      this.animatedProps.push({ kind: 'petalSwirl', inst: petalInst, data: petalData, lowCount: petalLow, highCount: petalMax });

      const lanternCount = this.lowGraphics ? 4 : 10;
      const lanternBodyGeo = new THREE.CylinderGeometry(1.1, 0.95, 2.2, 6);
      const lanternBodyMat = new THREE.MeshBasicMaterial({ color: '#ffe57f' });
      const lanternCapGeo = new THREE.ConeGeometry(1.35, 0.8, 6);
      const lanternCapMat = new THREE.MeshLambertMaterial({ color: '#d97724' });
      for (let i = 0; i < lanternCount; i++) {
        const lg = new THREE.Group();
        const lb = new THREE.Mesh(lanternBodyGeo, lanternBodyMat);
        const lc = new THREE.Mesh(lanternCapGeo, lanternCapMat);
        lc.position.y = 1.4;
        lg.add(lb, lc);
        const a = (i / lanternCount) * Math.PI * 2;
        const lr = i % 2 === 0 ? 52 : 84;
        const bx = Math.cos(a) * lr;
        const bz = Math.sin(a) * lr;
        const by = 11 + (i % 3) * 3.2;
        lg.position.set(bx, by, bz);
        this.worldGroup.add(lg);
        this.animatedProps.push({ kind: 'lanternBob', mesh: lg, baseY: by, phase: i * 0.9 });
      }
    }

    // Mushroom Hedge Unique Effect: Floating Glowing Spores
    if (map.id === 'maze') {
      const sporeMax = 26;
      const sporeLow = 12;
      const sporeInst = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.65, 6, 5),
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.82 }),
        sporeMax
      );
      const sCols = ['#b8ff65', '#f472b6', '#d8b4fe', '#fde047'];
      const scTmp = new THREE.Color();
      const sporeData = [];
      for (let i = 0; i < sporeMax; i++) {
        scTmp.set(sCols[i % sCols.length]);
        sporeInst.setColorAt(i, scTmp);
        sporeData.push({
          bx: ((i * 53) % 280) - 140,
          bz: ((i * 41) % 200) - 100,
          baseY: 2.8 + (i % 5) * 1.9,
          phase: i * 0.85
        });
      }
      if (sporeInst.instanceColor) sporeInst.instanceColor.needsUpdate = true;
      sporeInst.count = this.lowGraphics ? sporeLow : sporeMax;
      this.worldGroup.add(sporeInst);
      this.animatedProps.push({ kind: 'sporeSwirl', inst: sporeInst, data: sporeData, lowCount: sporeLow, highCount: sporeMax });
    }

    // Toxic Bayou Unique Effects: Bayou Low Mist + Reactive Croaking Frogs
    if (map.id === 'swamp') {
      const mistCount = this.lowGraphics ? 4 : 8;
      const mistMat = new THREE.MeshBasicMaterial({ color: '#b7f5a3', transparent: true, opacity: 0.22, depthWrite: false });
      const mistGeo = new THREE.CircleGeometry(14, 16);
      mistGeo.rotateX(-Math.PI / 2);
      for (let i = 0; i < mistCount; i++) {
        const a = (i / mistCount) * Math.PI * 2;
        const mMesh = new THREE.Mesh(mistGeo, mistMat);
        mMesh.position.set(Math.cos(a) * 86, 1.4 + (i % 2) * 0.8, Math.sin(a) * 62);
        this.worldGroup.add(mMesh);
        this.animatedProps.push({ kind: 'boostRing', mesh: mMesh, phase: i * 0.6 });
      }

      const frogCount = this.lowGraphics ? 6 : 12;
      const frogBodyGeo = new THREE.SphereGeometry(0.95, 8, 6);
      const frogEyeGeo = new THREE.SphereGeometry(0.28, 6, 5);
      const frogMat = new THREE.MeshLambertMaterial({ color: '#78e838' });
      const frogEyeMat = new THREE.MeshBasicMaterial({ color: '#ffe066' });
      const spots = [
        [-98, -14], [-98, 14], [98, -14], [98, 14],
        [-32, -88], [32, -88], [-32, 88], [32, 88],
        [-128, -24], [128, 24], [-118, 62], [118, -62]
      ];
      for (let i = 0; i < frogCount; i++) {
        const [fx, fz] = spots[i % spots.length];
        const fg = new THREE.Group();
        const fBody = new THREE.Mesh(frogBodyGeo, frogMat);
        fBody.scale.set(1.1, 0.72, 1.25);
        fBody.position.y = 0.65;
        const eL = new THREE.Mesh(frogEyeGeo, frogEyeMat);
        eL.position.set(-0.42, 1.15, -0.58);
        const eR = new THREE.Mesh(frogEyeGeo, frogEyeMat);
        eR.position.set(0.42, 1.15, -0.58);
        fg.add(fBody, eL, eR);
        fg.position.set(fx, 0, fz);
        this.worldGroup.add(fg);
        this.animatedProps.push({
          kind: 'frogHop',
          mesh: fg,
          homeX: fx,
          homeZ: fz,
          hopTimer: 0,
          hopDx: 0,
          hopDz: 0,
          cooldown: 0,
          phase: i * 0.7
        });
      }
    }

    // Neon Reactor Unique Effects: Pulsing Light Strips + Speed Lane Strips + Electric Arcs between Towers
    if (map.id === 'cyber') {
      const stripMat = new THREE.MeshBasicMaterial({ color: '#42fff0', transparent: true, opacity: 0.78 });
      for (const lx of [-130, 130]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.14, 72), stripMat);
        strip.position.set(lx, 0.12, 0);
        this.worldGroup.add(strip);
      }
      const deckGlow = new THREE.Mesh(new THREE.BoxGeometry(92, 0.18, 4.5), stripMat);
      deckGlow.position.set(0, 12.1, 0);
      this.worldGroup.add(deckGlow);
      this.animatedProps.push({ kind: 'neonPulse', mat: stripMat });

      const towerCoords = [[-72, -46], [72, -46], [72, 46], [-72, 46]];
      const towerPairs = [[0, 1], [1, 2], [2, 3], [3, 0]];
      const conductorGeo = new THREE.CylinderGeometry(1.1, 1.6, 20, 8);
      const conductorMat = new THREE.MeshLambertMaterial({ color: '#145248' });
      const orbMat = new THREE.MeshBasicMaterial({ color: '#7fe0d0' });
      for (const [tx, tz] of towerCoords) {
        const tw = new THREE.Mesh(conductorGeo, conductorMat);
        tw.position.set(tx, 10, tz);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(2.1, 8, 6), orbMat);
        orb.position.set(tx, 21, tz);
        this.worldGroup.add(tw, orb);
      }
      const pairCount = this.lowGraphics ? 2 : 4;
      for (let i = 0; i < pairCount; i++) {
        const [aIdx, bIdx] = towerPairs[i];
        const a = towerCoords[aIdx];
        const b = towerCoords[bIdx];
        const pts = [];
        for (let s = 0; s <= 6; s++) {
          const t = s / 6;
          pts.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, 21, a[1] + (b[1] - a[1]) * t));
        }
        const arcGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const arcLine = new THREE.Line(arcGeo, new THREE.LineBasicMaterial({ color: '#a8fff5' }));
        this.worldGroup.add(arcLine);
        this.animatedProps.push({ kind: 'electricArc', line: arcLine, ax: a[0], az: a[1], bx: b[0], bz: b[1], phase: i * 1.1 });
      }
    }

    // Magma Crater Unique Effect: Falling Volcanic Ash
    if (map.id === 'volcano') {
      const ashMax = 32;
      const ashLow = 14;
      const ashInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.45, 0.45, 0.45),
        new THREE.MeshBasicMaterial({ color: '#ffffff' }),
        ashMax
      );
      const aCols = ['#ff8a3d', '#ff5722', '#2b1e21', '#543236'];
      const acTmp = new THREE.Color();
      const ashData = [];
      for (let i = 0; i < ashMax; i++) {
        acTmp.set(aCols[i % aCols.length]);
        ashInst.setColorAt(i, acTmp);
        ashData.push({
          x: ((i * 59) % 280) - 140,
          z: ((i * 43) % 280) - 140,
          yStart: 12 + (i % 6) * 8,
          speed: 4.5 + (i % 4) * 1.8,
          phase: i * 0.7
        });
      }
      if (ashInst.instanceColor) ashInst.instanceColor.needsUpdate = true;
      ashInst.count = this.lowGraphics ? ashLow : ashMax;
      this.worldGroup.add(ashInst);
      this.animatedProps.push({ kind: 'ashFall', inst: ashInst, data: ashData, lowCount: ashLow, highCount: ashMax });
    }

    // Build Boost Pads
    for (let i = 0; i < map.boostPads.length; i++) {
      const bp = map.boostPads[i];
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(bp.r, bp.r, 0.28, 16),
        new THREE.MeshBasicMaterial({ color: '#ffd447' })
      );
      pad.position.set(bp.x, bp.y + 0.14, bp.z);
      this.worldGroup.add(pad);

      const inner = new THREE.Mesh(
        new THREE.RingGeometry(bp.r * 0.45, bp.r * 0.78, 16),
        new THREE.MeshBasicMaterial({ color: '#86f257', side: THREE.DoubleSide })
      );
      inner.rotation.x = -Math.PI / 2;
      inner.position.set(bp.x, bp.y + 0.32, bp.z);
      this.worldGroup.add(inner);
      this.animatedProps.push({ kind: 'boostRing', mesh: inner, phase: i });
    }

    // Dynamic server-authoritative Stash Bags synced cleanly in render() via combat.boxes

    // Scenic low-poly trees around the outer perimeter & floating clouds
    this.addScenery(map);
  }

  addScenery(map) {
    const coords = [];
    if (map.shape === 'oval') {
      const count = 42;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        coords.push([Math.cos(ang) * (map.halfW + 17), Math.sin(ang) * (map.halfD + 17)]);
      }
    } else {
      for (let x = -map.halfW - 18; x <= map.halfW + 18; x += 36) {
        coords.push([x, -map.halfD - 18], [x, map.halfD + 18]);
      }
      for (let z = -map.halfD + 18; z <= map.halfD - 18; z += 36) {
        coords.push([-map.halfW - 18, z], [map.halfW + 18, z]);
      }
    }

    const n = coords.length;
    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();

    const addInstancedPart = (geo, mat, placements) => {
      const im = new THREE.InstancedMesh(geo, mat, placements.length);
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.ry || 0, 0);
        dummy.scale.setScalar(p.sc);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        if (p.col) {
          cTmp.set(p.col);
          im.setColorAt(i, cTmp);
        }
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      this.worldGroup.add(im);
    };

    if (map.scenery === 'obelisks') {
      const cols = [];
      const tips = [];
      coords.forEach(([tx, tz], idx) => {
        const sc = 0.9 + (idx % 3) * 0.25;
        cols.push({ x: tx, y: 8 * sc, z: tz, sc });
        tips.push({ x: tx, y: 18.2 * sc, z: tz, sc, ry: Math.PI / 4 });
      });
      addInstancedPart(new THREE.BoxGeometry(3.6, 16, 3.6), new THREE.MeshLambertMaterial({ color: '#c4b178' }), cols);
      addInstancedPart(new THREE.ConeGeometry(2.8, 4.5, 4), new THREE.MeshLambertMaterial({ color: '#ffd447' }), tips);
    } else if (map.scenery === 'mushrooms') {
      const stalks = [];
      const caps = [];
      coords.forEach(([tx, tz], idx) => {
        const sc = 0.9 + (idx % 3) * 0.25;
        stalks.push({ x: tx, y: 4 * sc, z: tz, sc });
        caps.push({ x: tx, y: 10.2 * sc, z: tz, sc, col: idx % 2 === 0 ? '#ff4d79' : '#b07cff' });
      });
      addInstancedPart(new THREE.CylinderGeometry(1.4, 2.0, 8, 8), new THREE.MeshLambertMaterial({ color: '#fef3c7' }), stalks);
      addInstancedPart(new THREE.ConeGeometry(6.2, 5.2, 10), new THREE.MeshLambertMaterial({ color: '#ffffff' }), caps);
    } else if (map.scenery === 'pylons') {
      const bodies = [];
      const bands = [];
      coords.forEach(([tx, tz], idx) => {
        const sc = 0.9 + (idx % 3) * 0.25;
        bodies.push({ x: tx, y: 9 * sc, z: tz, sc });
        bands.push({ x: tx, y: 15 * sc, z: tz, sc });
      });
      addInstancedPart(new THREE.BoxGeometry(3.2, 18, 3.2), new THREE.MeshLambertMaterial({ color: '#114a40' }), bodies);
      addInstancedPart(new THREE.BoxGeometry(3.6, 2.2, 3.6), new THREE.MeshBasicMaterial({ color: '#7fe0d0' }), bands);
    } else if (map.scenery === 'spires') {
      const spires = [];
      const glows = [];
      coords.forEach(([tx, tz], idx) => {
        const sc = 0.9 + (idx % 3) * 0.25;
        spires.push({ x: tx, y: 9.5 * sc, z: tz, sc });
        glows.push({ x: tx, y: 16.5 * sc, z: tz, sc });
      });
      addInstancedPart(new THREE.ConeGeometry(4.5, 19, 6), new THREE.MeshLambertMaterial({ color: '#2b1e21' }), spires);
      addInstancedPart(new THREE.ConeGeometry(2.2, 5.5, 6), new THREE.MeshBasicMaterial({ color: '#ff7b3b' }), glows);
    } else {
      const trunks = [];
      const crowns = [];
      const tops = [];
      coords.forEach(([tx, tz], idx) => {
        const sc = 0.9 + (idx % 3) * 0.25;
        trunks.push({ x: tx, y: 3.2 * sc, z: tz, sc });
        const cCol = map.scenery === 'cypress' ? '#45b842' : (idx % 2 === 0 ? '#45b842' : '#7ce854');
        crowns.push({ x: tx, y: 10.5 * sc, z: tz, sc, col: cCol });
        tops.push({ x: tx, y: 15.2 * sc, z: tz, sc });
      });
      addInstancedPart(new THREE.CylinderGeometry(1.1, 1.5, 6.5, 6), new THREE.MeshLambertMaterial({ color: '#6b4528' }), trunks);
      addInstancedPart(new THREE.ConeGeometry(5.5, 11, 7), new THREE.MeshLambertMaterial({ color: '#ffffff' }), crowns);
      addInstancedPart(new THREE.ConeGeometry(3.8, 7.5, 7), new THREE.MeshLambertMaterial({ color: '#7ce854' }), tops);
    }

    // Instanced low-poly cartoon sky clouds (1 draw call for all 30 cloud puffs)
    const cloudMat = new THREE.MeshLambertMaterial({ color: '#f4ffea' });
    const cloudGeo = new THREE.SphereGeometry(1, 7, 5);
    const cloudInst = new THREE.InstancedMesh(cloudGeo, cloudMat, 30);
    let ci = 0;
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const cx = Math.cos(ang) * 260;
      const cy = 72 + (i % 3) * 14;
      const cz = Math.sin(ang) * 200;
      for (const [ox, oy, oz, r] of [[-5, 0, 0, 5.5], [0, 2, 0, 7.2], [5.5, 0, 0, 5.2]]) {
        dummy.position.set(cx + ox, cy + oy, cz + oz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(r);
        dummy.updateMatrix();
        cloudInst.setMatrixAt(ci++, dummy.matrix);
      }
    }
    cloudInst.instanceMatrix.needsUpdate = true;
    this.worldGroup.add(cloudInst);

    // Moving Scenery 1: Floating Hot Air Balloons drifting around the sky (theme-matched)
    const balloonColors = map.id === 'volcano'
      ? [['#ff4d2e', '#ffe066'], ['#ff8a3d', '#543236'], ['#ffd447', '#ff3d7f'], ['#ff6a2b', '#fff176']]
      : map.id === 'cyber'
        ? [['#00e5ff', '#7fe0d0'], ['#b07cff', '#1ce0af'], ['#3d9cff', '#ffe066'], ['#ff3d7f', '#7fe0d0']]
        : map.id === 'swamp'
          ? [['#9bf73e', '#25633a'], ['#ffd447', '#6ee447'], ['#5ce6a0', '#b2f74a'], ['#7fe0d0', '#ffe066']]
          : map.id === 'ruins'
            ? [['#ffd447', '#2494d8'], ['#5ce6a0', '#f0dc9e'], ['#ff8a3d', '#ffe3a8'], ['#3d9cff', '#ffd447']]
            : [
                ['#ff4d79', '#ffd447'],
                ['#7fe0d0', '#ff8a3d'],
                ['#b07cff', '#86f257'],
                ['#3d9cff', '#fff176']
              ];
    for (let i = 0; i < balloonColors.length; i++) {
      const [cA, cB] = balloonColors[i];
      const bg = new THREE.Group();
      const env = new THREE.Mesh(
        new THREE.SphereGeometry(6.8, 12, 10),
        new THREE.MeshLambertMaterial({ color: cA })
      );
      env.scale.set(1, 1.18, 1);
      env.position.y = 6;
      const stripe = new THREE.Mesh(
        new THREE.CylinderGeometry(6.9, 6.4, 3.2, 12),
        new THREE.MeshLambertMaterial({ color: cB })
      );
      stripe.position.y = 5.6;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(4.2, 5.2, 10),
        new THREE.MeshLambertMaterial({ color: cA })
      );
      cone.rotation.x = Math.PI;
      cone.position.y = 0.6;
      const basket = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 2.2, 2.8),
        new THREE.MeshLambertMaterial({ color: '#8d5b32' })
      );
      basket.position.y = -4.2;
      bg.add(env, stripe, cone, basket);
      const ang = (i / balloonColors.length) * Math.PI * 2 + 0.3;
      const rx = map.halfW + 78 + (i % 2) * 28;
      const rz = map.halfD + 66 + (i % 2) * 24;
      const baseY = 46 + (i % 2) * 14;
      bg.position.set(Math.cos(ang) * rx, baseY, Math.sin(ang) * rz);
      this.worldGroup.add(bg);
      this.animatedProps.push({
        kind: 'balloonOrbit',
        mesh: bg,
        rx,
        rz,
        baseY,
        baseAng: ang,
        speed: 0.055 + i * 0.008,
        phase: i * 1.7
      });
    }

    // Moving Scenery 2: Spinning Low-Poly Cartoon Windmills outside the arena rim
    const windmillAngles = [0.68, 2.46, -1.55];
    const bladeGeo = new THREE.BoxGeometry(1.7, 14.5, 0.35);
    const windTowerMat = new THREE.MeshLambertMaterial({ color: map.id === 'volcano' ? '#523234' : map.id === 'cyber' ? '#13423b' : '#f4f8e8' });
    const windRoofMat = new THREE.MeshLambertMaterial({ color: map.trimColor || '#ffd447' });
    const windBladeMat = new THREE.MeshLambertMaterial({ color: map.id === 'cyber' ? '#7fe0d0' : map.id === 'swamp' ? '#b8ff47' : '#ff8a3d' });
    const windHubMat = new THREE.MeshLambertMaterial({ color: '#1b3d24' });
    for (let i = 0; i < windmillAngles.length; i++) {
      const ang = windmillAngles[i];
      const wx = Math.cos(ang) * (map.halfW + 38);
      const wz = Math.sin(ang) * (map.halfD + 38);
      const wg = new THREE.Group();
      wg.position.set(wx, 0, wz);
      wg.lookAt(0, 0, 0);

      const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 5.2, 20, 10), windTowerMat);
      tower.position.y = 10;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(4.4, 5.5, 10), windRoofMat);
      roof.position.y = 22.6;
      wg.add(tower, roof);

      const rotor = new THREE.Group();
      rotor.position.set(0, 17.8, 3.9);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 8), windHubMat);
      hub.rotation.x = Math.PI / 2;
      rotor.add(hub);
      for (let b = 0; b < 4; b++) {
        const arm = new THREE.Group();
        arm.rotation.z = (b / 4) * Math.PI * 2;
        const sail = new THREE.Mesh(bladeGeo, windBladeMat);
        sail.position.y = 7.6;
        arm.add(sail);
        rotor.add(arm);
      }
      wg.add(rotor);
      this.worldGroup.add(wg);
      this.animatedProps.push({ kind: 'windmillSpin', mesh: rotor, speed: 1.55 + i * 0.25, phase: i * 1.1 });
    }

    // Moving Scenery 3: Scenic Cliff Waterfalls / Cyber Falls / Lavafalls with cascading flow & mist foam
    const wfAngles = [-0.55, 3.68];
    const wfMainCol = map.id === 'volcano' ? '#ff5722' : map.id === 'swamp' ? '#4de867' : map.id === 'cyber' ? '#00e5ff' : '#38bdf8';
    const wfStreakA = map.id === 'volcano' ? '#ff9e3d' : map.id === 'swamp' ? '#b8ff47' : '#7fe9ff';
    const wfStreakB = map.id === 'volcano' ? '#ffe066' : '#ffffff';
    const rockMat = new THREE.MeshLambertMaterial({ color: map.sideColor || '#4d7c59' });
    const poolMat = new THREE.MeshBasicMaterial({ color: wfStreakA, transparent: true, opacity: 0.78 });
    const foamMat = new THREE.MeshBasicMaterial({ color: wfStreakB, transparent: true, opacity: 0.88 });
    for (let i = 0; i < wfAngles.length; i++) {
      const ang = wfAngles[i];
      const fx = Math.cos(ang) * (map.halfW + 25);
      const fz = Math.sin(ang) * (map.halfD + 25);
      const wfGroup = new THREE.Group();
      wfGroup.position.set(fx, 0, fz);
      wfGroup.lookAt(0, 0, 0);

      const cliff = new THREE.Mesh(new THREE.CylinderGeometry(14, 18, 44, 8), rockMat);
      cliff.position.set(0, 22, -6);
      wfGroup.add(cliff);

      // Animated water stream canvas texture
      const wc = document.createElement('canvas');
      wc.width = 128;
      wc.height = 128;
      const wctx = wc.getContext('2d');
      wctx.fillStyle = wfMainCol;
      wctx.fillRect(0, 0, 128, 128);
      for (let s = 0; s < 16; s++) {
        wctx.fillStyle = s % 2 === 0 ? wfStreakA : wfStreakB;
        wctx.fillRect(((s * 29) % 108) + 4, (s * 17) % 128, 8, 28);
      }
      const wfTex = new THREE.CanvasTexture(wc);
      wfTex.wrapS = THREE.RepeatWrapping;
      wfTex.wrapT = THREE.RepeatWrapping;
      wfTex.colorSpace = THREE.SRGBColorSpace;

      const stream = new THREE.Mesh(
        new THREE.PlaneGeometry(15.5, 41),
        new THREE.MeshBasicMaterial({ map: wfTex, transparent: true, opacity: 0.96, side: THREE.DoubleSide })
      );
      stream.position.set(0, 21.5, 11.2);
      stream.rotation.x = -0.11;
      wfGroup.add(stream);

      const basin = new THREE.Mesh(new THREE.CylinderGeometry(13, 14, 0.65, 14), poolMat);
      basin.position.set(0, 0.3, 14.8);
      wfGroup.add(basin);

      const foam = new THREE.Mesh(new THREE.RingGeometry(5.2, 10.5, 16), foamMat);
      foam.rotation.x = -Math.PI / 2;
      foam.position.set(0, 0.72, 14.8);
      wfGroup.add(foam);

      this.worldGroup.add(wfGroup);
      this.animatedProps.push({ kind: 'waterfallFlow', tex: wfTex, foam, phase: i * 1.4 });
    }
    void n;
  }

  ensureKartVisual(kart, isLocal) {
    let vis = this.kartVisuals.get(kart.id);
    const styleIdx = typeof kart.kartStyle === 'number' ? kart.kartStyle : kart.colorIndex;
    if (!vis || vis.styleIdx !== styleIdx) {
      if (vis) {
        this.scene.remove(vis.root);
        this.scene.remove(vis.shadowDisc);
        this.disposeObject3D(vis.root);
        this.disposeObject3D(vis.shadowDisc);
      }
      vis = createKartVisual(styleIdx, kart.name, isLocal);
      vis.styleIdx = styleIdx;
      this.scene.add(vis.root);
      this.scene.add(vis.shadowDisc);
      this.kartVisuals.set(kart.id, vis);
    }
    return vis;
  }

  clearKarts() {
    for (const vis of this.kartVisuals.values()) {
      this.scene.remove(vis.root);
      this.scene.remove(vis.shadowDisc);
      this.disposeObject3D(vis.root);
      this.disposeObject3D(vis.shadowDisc);
    }
    this.kartVisuals.clear();
    this.lastKartPos.clear();
    for (const m of this.projMeshes.values()) {
      this.scene.remove(m);
      this.disposeObject3D(m);
    }
    this.projMeshes.clear();
    for (const m of this.mineMeshes.values()) {
      this.scene.remove(m);
      this.disposeObject3D(m);
    }
    this.mineMeshes.clear();
    for (const ex of this.explosionPool) {
      ex.active = false;
      ex.group.visible = false;
    }
    for (const jb of this.pickupJumpBags) this.scene.remove(jb.group);
    this.pickupJumpBags = [];
    for (const bv of this.bagVisuals.values()) this.worldGroup.remove(bv.group);
    this.bagVisuals.clear();
    this.bagPositions = [];
    this.bagDropIds.clear();
    this.particles = [];
    if (this.particleInstanced) {
      this.particleInstanced.count = 0;
    }
    this.driftTrails = [];
    if (this.driftTrailInstanced) {
      this.driftTrailInstanced.count = 0;
    }
    this.confetti = [];
    if (this.confettiInstanced) {
      this.confettiInstanced.count = 0;
    }
    if (this.comicPopupPool) {
      for (const cp of this.comicPopupPool) {
        cp.active = false;
        cp.sprite.visible = false;
      }
    }
  }

  getCombatAssets() {
    if (this.combatAssets) return this.combatAssets;
    const tag = (res) => {
      res.userData._shared = true;
      return res;
    };
    const rInkMat = tag(new THREE.MeshBasicMaterial({ color: '#0b180d', side: THREE.BackSide }));
    this.combatAssets = {
      discoGeo: tag(new THREE.IcosahedronGeometry(1.05, 0)),
      discoMat: tag(new THREE.MeshStandardMaterial({ color: '#ff4de3', emissive: '#a820b8', emissiveIntensity: 0.4, roughness: 0.25, metalness: 0.5 })),
      discoRingGeo: tag(new THREE.TorusGeometry(1.3, 0.14, 6, 14)),
      discoRingMat: tag(new THREE.MeshBasicMaterial({ color: '#ffe066' })),
      beeGeo: tag(new THREE.SphereGeometry(0.42, 7, 6)),
      beeGoldMat: tag(new THREE.MeshBasicMaterial({ color: '#ffd447' })),
      beeDarkMat: tag(new THREE.MeshBasicMaterial({ color: '#262010' })),
      gloveFistGeo: tag(new THREE.SphereGeometry(1.35, 10, 8)),
      gloveFistMat: tag(new THREE.MeshStandardMaterial({ color: '#ff3b4e', roughness: 0.35 })),
      gloveCuffGeo: tag(new THREE.CylinderGeometry(0.8, 0.9, 0.9, 10)),
      gloveCuffMat: tag(new THREE.MeshStandardMaterial({ color: '#ffd447', roughness: 0.4 })),
      cloudMat: tag(new THREE.MeshLambertMaterial({ color: '#45546e' })),
      cloudPuffGeos: [
        tag(new THREE.SphereGeometry(1.35, 8, 6)),
        tag(new THREE.SphereGeometry(1.7, 8, 6)),
        tag(new THREE.SphereGeometry(1.3, 8, 6)),
        tag(new THREE.SphereGeometry(1.2, 8, 6))
      ],
      cloudBoltGeo: tag(new THREE.ConeGeometry(0.55, 2.2, 4)),
      cloudBoltMat: tag(new THREE.MeshBasicMaterial({ color: '#ffe066' })),
      cloudWarnGeo: tag(new THREE.RingGeometry(2.5, 3.3, 20)),
      cloudWarnMat: tag(new THREE.MeshBasicMaterial({ color: '#5ce1ff', side: THREE.DoubleSide, transparent: true, opacity: 0.78 })),
      rInkMat,
      rMetalMat: tag(new THREE.MeshStandardMaterial({ color: '#cfd9e3', roughness: 0.28, metalness: 0.58 })),
      rRedMat: tag(new THREE.MeshStandardMaterial({ color: '#ff334b', roughness: 0.35 })),
      rDarkNozMat: tag(new THREE.MeshStandardMaterial({ color: '#242c33', roughness: 0.6 })),
      rBodyGeo: tag(new THREE.CylinderGeometry(0.54, 0.54, 2.5, 10)),
      rNoseGeo: tag(new THREE.ConeGeometry(0.56, 1.45, 10)),
      rFinGeo: tag(new THREE.BoxGeometry(0.14, 0.85, 0.75)),
      rExhaustGeo: tag(new THREE.CylinderGeometry(0.42, 0.32, 0.45, 10)),
      rFlameGeo: tag(new THREE.ConeGeometry(0.36, 1.35, 8)),
      rFlameMat: tag(new THREE.MeshBasicMaterial({ color: '#ff8a24', transparent: true, opacity: 0.92 })),
      freezeCoreGeo: tag(new THREE.IcosahedronGeometry(0.65, 0)),
      freezeCoreMat: tag(new THREE.MeshBasicMaterial({ color: '#e6ffff' })),
      freezeShellGeo: tag(new THREE.SphereGeometry(1.25, 10, 8)),
      freezeShellMat: tag(new THREE.MeshBasicMaterial({ color: '#7ef9ff', transparent: true, opacity: 0.55 })),
      mineDiscGeo: tag(new THREE.CylinderGeometry(1.2, 1.45, 0.55, 10)),
      mineDiscMat: tag(new THREE.MeshStandardMaterial({ color: '#6b3fa0', roughness: 0.55 })),
      mineBeaconGeo: tag(new THREE.SphereGeometry(0.45, 8, 6)),
      mineBeaconOnMat: tag(new THREE.MeshBasicMaterial({ color: '#ffd447' })),
      mineBeaconOffMat: tag(new THREE.MeshBasicMaterial({ color: '#ff3d7f' }))
    };
    return this.combatAssets;
  }

  getStashBagAssets() {
    if (this.stashAssets) return this.stashAssets;

    // Shared geometries & materials for original low-poly cartoon Stash Bag
    const inkMat = new THREE.MeshBasicMaterial({ color: '#0b180d' });
    const backInkMat = new THREE.MeshBasicMaterial({ color: '#0b180d', side: THREE.BackSide });
    const clearPouchMat = new THREE.MeshPhongMaterial({
      color: '#f2fff5',
      emissive: '#35a624',
      emissiveIntensity: 0.16,
      transparent: true,
      opacity: 0.44,
      shininess: 120,
      specular: '#ffffff',
      depthWrite: false
    });
    const flapMat = new THREE.MeshPhongMaterial({
      color: '#ffffff',
      emissive: '#6ee447',
      emissiveIntensity: 0.14,
      transparent: true,
      opacity: 0.78,
      shininess: 100,
      specular: '#ffffff'
    });
    const glossMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.62,
      depthWrite: false
    });
    const zipMat = new THREE.MeshStandardMaterial({
      color: '#72e23b',
      emissive: '#3cb81d',
      emissiveIntensity: 0.55,
      roughness: 0.35
    });
    const trapZipMat = new THREE.MeshStandardMaterial({
      color: '#2e871f',
      emissive: '#14420e',
      emissiveIntensity: 0.35,
      roughness: 0.45
    });
    const budMats = [
      new THREE.MeshStandardMaterial({ color: '#64d93f', emissive: '#1e5c15', emissiveIntensity: 0.2, roughness: 0.72 }),
      new THREE.MeshStandardMaterial({ color: '#8ef261', emissive: '#2b731d', emissiveIntensity: 0.22, roughness: 0.7 }),
      new THREE.MeshStandardMaterial({ color: '#45a82c', emissive: '#174710', emissiveIntensity: 0.18, roughness: 0.75 })
    ];
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1f6123', roughness: 0.75 });
    const hairMat = new THREE.MeshBasicMaterial({ color: '#ff8a3d' });
    const haloRingMat = new THREE.MeshBasicMaterial({
      color: '#76ef48',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });
    const haloGlowMat = new THREE.MeshBasicMaterial({
      color: '#5ce65c',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.28,
      depthWrite: false
    });
    const trapHaloRingMat = new THREE.MeshBasicMaterial({
      color: '#2e7523',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.6,
      depthWrite: false
    });
    const trapHaloGlowMat = new THREE.MeshBasicMaterial({
      color: '#194d14',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.22,
      depthWrite: false
    });

    // Tapered pouch profile: Box-like 4-sided frustum rotated 45 deg looks chunky & clean with rounded feel
    const pouchGeo = new THREE.CylinderGeometry(1.18, 0.96, 2.35, 8, 1);
    const flapGeo = new THREE.BoxGeometry(2.14, 0.52, 0.42);
    const zipGeo = new THREE.BoxGeometry(2.18, 0.17, 0.46);
    const outlineGeo = new THREE.CylinderGeometry(1.25, 1.03, 2.44, 8, 1);
    const hangHoleGeo = new THREE.TorusGeometry(0.11, 0.036, 6, 12);
    const glossGeo = new THREE.BoxGeometry(0.18, 1.55, 0.04);
    const budGeo = new THREE.DodecahedronGeometry(0.4, 0);
    const budSmallGeo = new THREE.DodecahedronGeometry(0.28, 0);
    const leafGeo = new THREE.ConeGeometry(0.2, 0.46, 4);
    const hairGeo = new THREE.BoxGeometry(0.06, 0.22, 0.06);
    const haloRingGeo = new THREE.RingGeometry(1.35, 2.05, 20);
    const haloDiscGeo = new THREE.CircleGeometry(1.55, 18);

    this.stashAssets = {
      inkMat,
      backInkMat,
      clearPouchMat,
      flapMat,
      glossMat,
      zipMat,
      trapZipMat,
      budMats,
      leafMat,
      hairMat,
      haloRingMat,
      haloGlowMat,
      trapHaloRingMat,
      trapHaloGlowMat,
      pouchGeo,
      flapGeo,
      zipGeo,
      outlineGeo,
      hangHoleGeo,
      glossGeo,
      budGeo,
      budSmallGeo,
      leafGeo,
      hairGeo,
      haloRingGeo,
      haloDiscGeo
    };
    return this.stashAssets;
  }

  createStashBagMesh(includeHalo = true, isTrap = false) {
    const a = this.getStashBagAssets();
    const root = new THREE.Group();
    const bagSpin = new THREE.Group();

    // Inner chunky green bud stack filling the lower two-thirds + dark leaf tips + orange hairs
    const budSpecs = [
      { x: 0, y: -0.68, z: 0, s: 1.05, g: a.budGeo, m: 0 },
      { x: -0.34, y: -0.58, z: 0.08, s: 0.9, g: a.budGeo, m: 1 },
      { x: 0.34, y: -0.62, z: -0.06, s: 0.88, g: a.budGeo, m: 2 },
      { x: -0.14, y: -0.18, z: 0.04, s: 0.96, g: a.budGeo, m: 1 },
      { x: 0.24, y: -0.22, z: -0.03, s: 0.84, g: a.budSmallGeo, m: 0 },
      { x: 0.02, y: 0.18, z: 0.02, s: 0.82, g: a.budSmallGeo, m: 1 }
    ];
    for (let i = 0; i < budSpecs.length; i++) {
      const sp = budSpecs[i];
      const bud = new THREE.Mesh(sp.g, a.budMats[sp.m]);
      bud.position.set(sp.x, sp.y, sp.z);
      bud.scale.setScalar(sp.s);
      bud.rotation.set(i * 0.6, i * 1.1, i * 0.4);
      bagSpin.add(bud);
    }

    const leafSpecs = [
      { x: -0.5, y: -0.25, z: 0.06, rz: 0.72 },
      { x: 0.52, y: -0.36, z: -0.05, rz: -0.68 },
      { x: -0.18, y: 0.34, z: 0.04, rz: 0.38 },
      { x: 0.25, y: 0.16, z: -0.04, rz: -0.45 }
    ];
    for (const lf of leafSpecs) {
      const leaf = new THREE.Mesh(a.leafGeo, a.leafMat);
      leaf.position.set(lf.x, lf.y, lf.z);
      leaf.rotation.z = lf.rz;
      bagSpin.add(leaf);
    }

    const hairSpecs = [
      { x: -0.28, y: -0.45, z: 0.25, rz: 0.42 },
      { x: 0.26, y: -0.48, z: 0.24, rz: -0.5 },
      { x: 0.04, y: -0.12, z: 0.26, rz: 0.2 },
      { x: -0.18, y: 0.15, z: 0.22, rz: -0.35 },
      { x: 0.2, y: -0.72, z: -0.24, rz: 0.6 },
      { x: -0.1, y: -0.2, z: -0.25, rz: -0.4 }
    ];
    for (const hr of hairSpecs) {
      const hair = new THREE.Mesh(a.hairGeo, a.hairMat);
      hair.position.set(hr.x, hr.y, hr.z);
      hair.rotation.z = hr.rz;
      bagSpin.add(hair);
    }

    // Backside subtle dark comic silhouette + flattened tapered clear pouch
    const backInk = new THREE.Mesh(a.outlineGeo, a.backInkMat);
    backInk.scale.set(1.0, 1.0, 0.36);
    backInk.position.y = -0.12;
    bagSpin.add(backInk);

    const pouch = new THREE.Mesh(a.pouchGeo, a.clearPouchMat);
    pouch.scale.set(1.0, 1.0, 0.4);
    pouch.position.y = -0.12;
    pouch.castShadow = true;
    bagSpin.add(pouch);

    // Folded top flap + bright green zip strip + round hang hole (trap has darker crooked zip strip)
    const flap = new THREE.Mesh(a.flapGeo, a.flapMat);
    flap.position.set(0, 1.24, 0);
    if (isTrap) flap.rotation.z = 0.04;
    bagSpin.add(flap);

    const zipStrip = new THREE.Mesh(a.zipGeo, isTrap ? a.trapZipMat : a.zipMat);
    zipStrip.position.set(0, 0.99, 0);
    if (isTrap) zipStrip.rotation.z = 0.11;
    bagSpin.add(zipStrip);

    const hangRingFront = new THREE.Mesh(a.hangHoleGeo, a.inkMat);
    hangRingFront.position.set(0, 1.32, 0.22);
    bagSpin.add(hangRingFront);
    const hangRingBack = new THREE.Mesh(a.hangHoleGeo, a.inkMat);
    hangRingBack.position.set(0, 1.32, -0.22);
    bagSpin.add(hangRingBack);

    // Diagonal glossy sheen highlights (front & back)
    const glossF = new THREE.Mesh(a.glossGeo, a.glossMat);
    glossF.position.set(-0.24, -0.1, 0.44);
    glossF.rotation.z = -0.48;
    bagSpin.add(glossF);
    const glossB = new THREE.Mesh(a.glossGeo, a.glossMat);
    glossB.position.set(0.24, -0.1, -0.44);
    glossB.rotation.z = 0.48;
    bagSpin.add(glossB);

    bagSpin.scale.setScalar(1.08);
    root.add(bagSpin);
    root.userData.bagSpin = bagSpin;

    if (includeHalo) {
      const halo = new THREE.Group();
      const ring = new THREE.Mesh(a.haloRingGeo, isTrap ? a.trapHaloRingMat : a.haloRingMat);
      ring.rotation.x = -Math.PI / 2;
      halo.add(ring);

      const disc = new THREE.Mesh(a.haloDiscGeo, isTrap ? a.trapHaloGlowMat : a.haloGlowMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = -0.02;
      halo.add(disc);

      halo.position.y = -1.72;
      root.add(halo);
      root.userData.halo = halo;
    }

    return root;
  }

  spawnStashPuff(x, y, z, big = false) {
    const smokeCount = this.lowGraphics ? (big ? 5 : 3) : (big ? 8 : 4);
    const sparkCount = this.lowGraphics ? (big ? 4 : 2) : (big ? 6 : 3);
    const smokeColors = ['#6ee447', '#9df576', '#d8f9c8'];
    for (let i = 0; i < smokeCount; i++) {
      const ang = (i / smokeCount) * Math.PI * 2 + Math.random() * 0.5;
      const spd = (big ? 8 : 5) + Math.random() * 6;
      this.spawnParticle(
        x + (Math.random() - 0.5) * 1.1,
        y + (Math.random() - 0.3) * 0.8,
        z + (Math.random() - 0.5) * 1.1,
        Math.cos(ang) * spd,
        5 + Math.random() * 7,
        Math.sin(ang) * spd,
        smokeColors[i % smokeColors.length],
        (big ? 1.55 : 1.15) + Math.random() * 0.5,
        0.55
      );
    }
    for (let i = 0; i < sparkCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 7 + Math.random() * 9;
      this.spawnParticle(
        x,
        y + 0.5,
        z,
        Math.cos(ang) * spd,
        8 + Math.random() * 9,
        Math.sin(ang) * spd,
        i % 2 === 0 ? '#ffd447' : '#8aff66',
        0.72,
        0.44
      );
    }
  }

  triggerBagDrop(bagId, x, y, z) {
    this.bagDropIds.add(bagId);
    const bv = this.bagVisuals.get(bagId);
    if (bv) bv.dropTimer = 0.56;
    const sparkCount = this.lowGraphics ? 5 : 9;
    for (let i = 0; i < sparkCount; i++) {
      const ang = (i / sparkCount) * Math.PI * 2;
      const spd = 4.5 + Math.random() * 5;
      this.spawnParticle(
        x + Math.cos(ang) * 0.6,
        y + 1.8,
        z + Math.sin(ang) * 0.6,
        Math.cos(ang) * spd,
        4.5 + Math.random() * 6,
        Math.sin(ang) * spd,
        i % 2 === 0 ? '#76ef48' : '#ffd447',
        0.85,
        0.48
      );
    }
  }

  spawnPickupJumpBag(x, y, z) {
    this.spawnStashPuff(x, y, z, true);
    const group = this.createStashBagMesh(false);
    group.position.set(x, y, z);
    this.scene.add(group);
    this.pickupJumpBags.push({
      group,
      startX: x,
      startY: y,
      startZ: z,
      elapsed: 0,
      duration: 0.44
    });
  }

  spawnComicPopup(kind, x, y, z, scale = 9.2) {
    if (!this.comicPopupPool || !this.comicTextures) return;
    const tex = this.comicTextures[kind] || this.comicTextures.BOOM;
    let slot = this.comicPopupPool.find((c) => !c.active);
    if (!slot) slot = this.comicPopupPool[0];
    slot.active = true;
    slot.life = 0.85;
    slot.maxLife = 0.85;
    slot.baseScale = scale;
    slot.yStart = y + 4.4;
    slot.sprite.material.map = tex;
    slot.sprite.material.opacity = 1;
    slot.sprite.material.rotation = (Math.random() - 0.5) * 0.24;
    slot.sprite.position.set(x, slot.yStart, z);
    slot.sprite.scale.set(0.1, 0.05, 1);
    slot.sprite.visible = true;
  }

  spawnConfettiBurst(x, y, z) {
    if (!this.confettiInstanced) return;
    const palette = ['#ffd447', '#ff3d7f', '#7fe0d0', '#86f257', '#b07cff', '#ff8a3d', '#3d9cff'];
    const burstCount = this.lowGraphics ? 14 : 32;
    for (let i = 0; i < burstCount; i++) {
      if (this.confetti.length >= this.confettiCapacity) this.confetti.shift();
      const ang = (i / burstCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spd = 7 + Math.random() * 14;
      this.confetti.push({
        x: x + (Math.random() - 0.5) * 1.4,
        y: y + 1.8 + Math.random() * 1.2,
        z: z + (Math.random() - 0.5) * 1.4,
        vx: Math.cos(ang) * spd,
        vy: 14 + Math.random() * 14,
        vz: Math.sin(ang) * spd,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        spinX: (Math.random() - 0.5) * 14,
        spinY: (Math.random() - 0.5) * 14,
        color: palette[i % palette.length],
        life: 1.65 + Math.random() * 0.55,
        maxLife: 2.2
      });
    }
  }

  triggerKartSquash(kartId, sy = 0.72, stretchZ = 1.18) {
    const vis = this.kartVisuals.get(kartId);
    if (!vis) return;
    vis.squashY = sy;
    vis.stretchZ = stretchZ;
    vis.squashVel = (1 - sy) * 6.5;
  }

  stampDriftTrail(x, y, z, yaw, color) {
    if (!this.driftTrailInstanced) return;
    const cap = this.lowGraphics ? 48 : this.driftTrailCapacity;
    while (this.driftTrails.length >= cap) {
      this.driftTrails.shift();
    }
    this.driftTrails.push({
      x,
      y: y + 0.08,
      z,
      yaw,
      color,
      life: 0.55,
      maxLife: 0.55
    });
  }

  spawnGlovePow(x, y, z) {
    this.spawnExplosion(x, y, z, 7.5);
    this.spawnComicPopup('POW', x, y, z, 8.6);
  }

  spawnFreezePop(x, y, z) {
    for (let p = 0; p < (this.lowGraphics ? 7 : 12); p++) {
      this.spawnParticle(
        x, y, z,
        (Math.random() - 0.5) * 14,
        4 + Math.random() * 10,
        (Math.random() - 0.5) * 14,
        '#7ef9ff',
        1.15,
        0.45
      );
    }
    this.spawnComicPopup('FREEZE', x, y, z, 9.0);
  }

  spawnTrapGotcha(kartId, x, y, z) {
    this.spawnStashPuff(x, y + 1.5, z, true);
    this.spawnComicPopup('GOTCHA', x, y + 1.4, z, 10.0);
    this.triggerKartSquash(kartId, 0.7, 1.22);
    const vis = this.kartVisuals.get(kartId);
    if (vis) vis.redFlashTimer = 0.55;
  }

  spawnExplosion(x, y, z, radius = 12, comic = true) {
    let slot = this.explosionPool.find((e) => !e.active);
    if (!slot) slot = this.explosionPool[0];
    slot.active = true;
    slot.radius = radius;
    slot.life = 0.48;
    slot.maxLife = 0.48;
    slot.group.position.set(x, y, z);
    slot.group.visible = true;
    if (comic) {
      this.spawnComicPopup('BOOM', x, y, z, radius >= 14 ? 10.2 : 8.6);
    }

    const sparkCount = this.lowGraphics ? 8 : 16;
    for (let i = 0; i < sparkCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 10 + Math.random() * 22;
      this.spawnParticle(
        x, y + 0.5, z,
        Math.cos(ang) * spd,
        6 + Math.random() * 18,
        Math.sin(ang) * spd,
        i % 2 === 0 ? '#ff7b29' : '#ffe066',
        1.5,
        0.5
      );
    }
  }

  spawnZapBolt(x, y, z) {
    this.spawnExplosion(x, y + 0.6, z, 9.5, false);
    this.spawnComicPopup('ZAP', x, y + 1.2, z, 9.4);
    const sparkCount = this.lowGraphics ? 7 : 14;
    for (let i = 0; i < sparkCount; i++) {
      const h = y + (i / sparkCount) * 7.5;
      this.spawnParticle(
        x + (Math.random() - 0.5) * 1.1,
        h,
        z + (Math.random() - 0.5) * 1.1,
        (Math.random() - 0.5) * 6,
        3 + Math.random() * 5,
        (Math.random() - 0.5) * 6,
        i % 2 === 0 ? '#5ce1ff' : '#fff176',
        1.1,
        0.34
      );
    }
  }

  spawnHammerSmash(x, y, z, rad = 18.5) {
    this.spawnExplosion(x, y + 0.4, z, rad * 0.72, false);
    this.spawnComicPopup('SMASH', x, y + 0.8, z, 10.6);
    const count = this.lowGraphics ? 10 : 20;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const spd = 16 + Math.random() * 14;
      this.spawnParticle(
        x + Math.cos(ang) * 2.5,
        y + 0.5,
        z + Math.sin(ang) * 2.5,
        Math.cos(ang) * spd,
        5 + Math.random() * 8,
        Math.sin(ang) * spd,
        i % 2 === 0 ? '#ff9436' : '#ffe066',
        1.35,
        0.44
      );
    }
  }

  spawnFireworkShow(x, y, z) {
    // Festive KO firework bursts (using pooled particle instances, zero extra draw calls)
    const palette = ['#ffd447', '#ff4d79', '#5ce1ff', '#86f257', '#ff8a3d', '#c084fc'];
    const rockets = this.lowGraphics ? 2 : 3;
    const sparksPerBurst = this.lowGraphics ? 9 : 16;
    for (let r = 0; r < rockets; r++) {
      const ox = (r - 1) * 7.5;
      const oz = (r % 2 === 0 ? 4 : -4);
      const bx = x + ox;
      const by = y + 12 + r * 4.5;
      const bz = z + oz;
      const colA = palette[(r * 2) % palette.length];
      const colB = palette[(r * 2 + 1) % palette.length];
      for (let i = 0; i < sparksPerBurst; i++) {
        const phi = Math.random() * Math.PI * 2;
        const cosTheta = Math.random() * 2 - 1;
        const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
        const spd = 12 + Math.random() * 14;
        this.spawnParticle(
          bx, by, bz,
          Math.cos(phi) * sinTheta * spd,
          cosTheta * spd + 8,
          Math.sin(phi) * sinTheta * spd,
          i % 2 === 0 ? colA : colB,
          1.45,
          0.72
        );
      }
    }
  }

  spawnFountainSplash(x, y, z) {
    const count = this.lowGraphics ? 8 : 16;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const spd = 6 + Math.random() * 10;
      this.spawnParticle(
        x + Math.cos(ang) * 2.2,
        y + 1.2,
        z + Math.sin(ang) * 2.2,
        Math.cos(ang) * spd,
        14 + Math.random() * 14,
        Math.sin(ang) * spd,
        i % 2 === 0 ? '#a8f8ff' : '#ffffff',
        1.2,
        0.55
      );
    }
  }

  spawnParticle(x, y, z, vx, vy, vz, color, scale = 1, life = 0.45) {
    const cap = this.lowGraphics ? 35 : this.particleCapacity;
    if (this.particles.length >= cap) return;
    this.particles.push({ x, y, z, vx, vy, vz, color, life, maxLife: life, baseScale: scale });
  }

  addShake(amount) {
    this.shakeMag = Math.min(2.2, Math.max(this.shakeMag, amount));
  }

  updateEffects(dt, karts, nowSec) {
    if (this.shakeMag > 0) {
      this.shakeMag = Math.max(0, this.shakeMag - dt * 5.2);
    }

    for (const p of this.animatedProps) {
      if (p.kind === 'jumpRing') {
        p.mesh.position.y = p.baseY + Math.sin(nowSec * 5 + p.phase) * 0.45;
      } else if (p.kind === 'boostRing') {
        const sc = 0.85 + ((nowSec * 1.4 + p.phase * 0.2) % 0.45);
        p.mesh.scale.setScalar(sc);
      } else if (p.kind === 'portalSpin') {
        p.mesh.rotation.y = nowSec * 2.2 + p.phase;
      } else if (p.kind === 'balloonOrbit') {
        const a = p.baseAng + nowSec * p.speed;
        p.mesh.position.x = Math.cos(a) * p.rx;
        p.mesh.position.z = Math.sin(a) * p.rz;
        p.mesh.position.y = p.baseY + Math.sin(nowSec * 1.4 + p.phase) * 3.8;
        p.mesh.rotation.y = -a;
      } else if (p.kind === 'windmillSpin') {
        p.mesh.rotation.z = nowSec * p.speed + p.phase;
      } else if (p.kind === 'waterfallFlow') {
        if (p.tex) {
          p.tex.offset.y = -(nowSec * 1.9 + p.phase) % 1;
        }
        if (p.foam) {
          const fs = 0.88 + Math.sin(nowSec * 5.2 + p.phase) * 0.14;
          p.foam.scale.setScalar(fs);
        }
      } else if (p.kind === 'fountainJet') {
        const jetPulse = 0.88 + Math.sin(nowSec * 7.5 + p.phase) * 0.18;
        p.mesh.scale.set(1, jetPulse, 1);
        p.mesh.position.y = p.baseY * jetPulse;
        p.mesh.rotation.y = nowSec * 2.4;
        if (p.ring) {
          const rs = 0.85 + ((nowSec * 1.8 + p.phase) % 0.55);
          p.ring.scale.setScalar(rs);
          p.ring.position.y = 4.6 + Math.sin(nowSec * 6.5 + p.phase) * 0.9;
        }
      } else if (p.kind === 'petalSwirl' && p.inst && p.data) {
        const d = this._effectDummy;
        const n = p.inst.count || p.data.length;
        for (let pi = 0; pi < n; pi++) {
          const pd = p.data[pi];
          const a = pd.ang + nowSec * pd.speed;
          const x = Math.cos(a) * pd.rad + Math.sin(nowSec * 1.7 + pd.phase) * 4;
          const z = Math.sin(a) * pd.rad * 0.78 + Math.cos(nowSec * 1.5 + pd.phase) * 4;
          const y = pd.baseY + Math.sin(nowSec * 1.4 + pd.phase) * 2.4;
          d.position.set(x, y, z);
          d.rotation.set(nowSec * 1.8 + pd.phase, a, Math.sin(nowSec * 2.2 + pd.phase));
          d.scale.setScalar(1);
          d.updateMatrix();
          p.inst.setMatrixAt(pi, d.matrix);
        }
        p.inst.instanceMatrix.needsUpdate = true;
      } else if (p.kind === 'lanternBob') {
        p.mesh.position.y = p.baseY + Math.sin(nowSec * 1.6 + p.phase) * 1.25;
        p.mesh.rotation.y = nowSec * 0.45 + p.phase;
      } else if (p.kind === 'sporeSwirl' && p.inst && p.data) {
        const d = this._effectDummy;
        const n = p.inst.count || p.data.length;
        for (let si = 0; si < n; si++) {
          const sd = p.data[si];
          const x = sd.bx + Math.sin(nowSec * 0.65 + sd.phase) * 7;
          const z = sd.bz + Math.cos(nowSec * 0.55 + sd.phase) * 7;
          const y = sd.baseY + Math.sin(nowSec * 1.3 + sd.phase) * 1.8;
          d.position.set(x, y, z);
          d.rotation.set(0, 0, 0);
          d.scale.setScalar(0.85 + Math.sin(nowSec * 3.2 + sd.phase) * 0.25);
          d.updateMatrix();
          p.inst.setMatrixAt(si, d.matrix);
        }
        p.inst.instanceMatrix.needsUpdate = true;
      } else if (p.kind === 'frogHop') {
        if (p.cooldown > 0) p.cooldown = Math.max(0, p.cooldown - dt);
        if (p.hopTimer > 0) {
          p.hopTimer = Math.max(0, p.hopTimer - dt);
          const u = 1 - p.hopTimer / 0.68;
          p.mesh.position.x = p.homeX + p.hopDx * Math.sin(u * Math.PI) * 10;
          p.mesh.position.z = p.homeZ + p.hopDz * Math.sin(u * Math.PI) * 10;
          p.mesh.position.y = Math.sin(u * Math.PI) * 3.6;
          p.mesh.rotation.y = Math.atan2(-p.hopDx, -p.hopDz);
        } else {
          p.mesh.position.set(p.homeX, Math.abs(Math.sin(nowSec * 2.2 + p.phase)) * 0.25, p.homeZ);
          for (let ki = 0; ki < karts.length; ki++) {
            const k = karts[ki];
            const dx = p.homeX - k.x;
            const dz = p.homeZ - k.z;
            if (dx * dx + dz * dz < 19 * 19) {
              const len = Math.hypot(dx, dz) || 1;
              p.hopDx = dx / len;
              p.hopDz = dz / len;
              p.hopTimer = 0.68;
              if (p.cooldown <= 0 && this.onFrogCroak) {
                p.cooldown = 1.8;
                this.onFrogCroak(p.homeX, p.homeZ);
              }
              break;
            }
          }
        }
      } else if (p.kind === 'neonPulse' && p.mat) {
        p.mat.opacity = 0.52 + (Math.sin(nowSec * 5.2) * 0.5 + 0.5) * 0.42;
      } else if (p.kind === 'electricArc' && p.line) {
        const pos = p.line.geometry.attributes.position;
        for (let s = 1; s < 6; s++) {
          const t = s / 6;
          const jitX = Math.sin(nowSec * 38 + s * 2.1 + p.phase) * 3.2;
          const jitY = 21 + Math.cos(nowSec * 44 + s * 1.7 + p.phase) * 3.0;
          const jitZ = Math.sin(nowSec * 34 + s * 2.7 + p.phase) * 3.2;
          pos.setXYZ(s, p.ax + (p.bx - p.ax) * t + jitX, jitY, p.az + (p.bz - p.az) * t + jitZ);
        }
        pos.needsUpdate = true;
      } else if (p.kind === 'ashFall' && p.inst && p.data) {
        const d = this._effectDummy;
        const n = p.inst.count || p.data.length;
        for (let ai = 0; ai < n; ai++) {
          const ad = p.data[ai];
          const fallSpan = 48;
          const y = ((ad.yStart + 36 - (nowSec * ad.speed + ad.phase * 4)) % fallSpan + fallSpan) % fallSpan;
          d.position.set(ad.x + Math.sin(nowSec * 1.1 + ad.phase) * 4, y, ad.z + Math.cos(nowSec * 0.9 + ad.phase) * 4);
          d.rotation.set(nowSec * 1.8 + ad.phase, nowSec * 1.4, 0);
          d.scale.setScalar(1);
          d.updateMatrix();
          p.inst.setMatrixAt(ai, d.matrix);
        }
        p.inst.instanceMatrix.needsUpdate = true;
      }
    }

    // Smoothly animate Mushroom Hedge shifting hedges up/down when server toggles activeHedgeGroup
    if (this.shiftHedgeMeshes && this.shiftHedgeMeshes.length > 0 && this.mapDef) {
      const grp = typeof this.mapDef.activeHedgeGroup === 'number' ? this.mapDef.activeHedgeGroup : 0;
      for (let i = 0; i < this.shiftHedgeMeshes.length; i++) {
        const hm = this.shiftHedgeMeshes[i];
        const targetY = hm.userData.shiftGroup === grp ? 0 : -6.9;
        hm.position.y += (targetY - hm.position.y) * Math.min(1, dt * 4.5);
      }
    }

    for (const bv of this.bagVisuals.values()) {
      const bob = Math.sin(nowSec * 3.0 + bv.phase) * 0.36;
      let dropOffset = 0;
      let scaleY = 1;
      let scaleXZ = 1;
      if (bv.dropTimer > 0) {
        bv.dropTimer = Math.max(0, bv.dropTimer - dt);
        const p = 1 - bv.dropTimer / 0.56; // 0 -> 1
        if (p < 0.65) {
          const u = 1 - p / 0.65;
          dropOffset = u * u * 7.2;
        } else {
          const u = (p - 0.65) / 0.35;
          dropOffset = Math.sin(u * Math.PI) * 1.5;
          const squash = Math.sin(u * Math.PI) * 0.16;
          scaleY = 1 - squash * 0.5;
          scaleXZ = 1 + squash * 0.35;
        }
      }
      bv.group.position.set(bv.x, bv.baseY + bob + dropOffset, bv.z);
      bv.group.scale.set(scaleXZ, scaleY, scaleXZ);
      bv.bagSpin.rotation.y = nowSec * 1.15 + bv.phase;
      bv.bagSpin.rotation.z = Math.sin(nowSec * 1.9 + bv.phase) * 0.08;
      if (bv.isTrap) {
        bv.bagSpin.position.x = Math.sin(nowSec * 36 + bv.phase) * 0.085;
        bv.bagSpin.position.z = Math.cos(nowSec * 43 + bv.phase) * 0.06;
      } else {
        bv.bagSpin.position.x = 0;
        bv.bagSpin.position.z = 0;
      }
      if (bv.halo) {
        const pulse = 0.92 + Math.sin(nowSec * 3.8 + bv.phase) * 0.14;
        bv.halo.scale.setScalar(pulse);
        bv.halo.position.y = -1.72 - bob - dropOffset;
      }
    }

    for (let i = this.pickupJumpBags.length - 1; i >= 0; i--) {
      const jb = this.pickupJumpBags[i];
      jb.elapsed += dt;
      const t = Math.min(1, jb.elapsed / jb.duration);
      if (t >= 1) {
        this.scene.remove(jb.group);
        this.pickupJumpBags.splice(i, 1);
        continue;
      }
      // Leap upward & grow with bounce overshoot before handing off to top HUD card
      const arc = Math.sin(t * Math.PI * 0.85);
      const bounceScale = t < 0.55
        ? 1.0 + (t / 0.55) * 0.72
        : 1.72 - ((t - 0.55) / 0.45) * 0.22;
      jb.group.position.set(jb.startX, jb.startY + arc * 3.6, jb.startZ);
      jb.group.scale.setScalar(bounceScale);
      jb.group.rotation.y = t * Math.PI * 3.0;
      jb.group.rotation.z = Math.sin(t * 28) * 0.14;
      if (Math.random() < (this.lowGraphics ? 0.2 : 0.4)) {
        this.spawnParticle(
          jb.group.position.x + (Math.random() - 0.5) * 1.2,
          jb.group.position.y,
          jb.group.position.z + (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 5,
          3 + Math.random() * 5,
          (Math.random() - 0.5) * 5,
          Math.random() < 0.6 ? '#76ef48' : '#ffd447',
          0.95,
          0.32
        );
      }
    }

    for (let i = 0; i < this.explosionPool.length; i++) {
      const ex = this.explosionPool[i];
      if (!ex.active) continue;
      ex.life -= dt;
      if (ex.life <= 0) {
        ex.active = false;
        ex.group.visible = false;
        continue;
      }
      const t = 1 - ex.life / ex.maxLife;
      const sc = ex.radius * (0.25 + t * 0.75);
      ex.core.scale.setScalar(sc * 0.65);
      ex.outer.scale.setScalar(sc * 0.9);
      ex.ring.scale.setScalar(sc);
      ex.core.material.opacity = (1 - t) * 0.95;
      ex.outer.material.opacity = (1 - t) * 0.65;
      ex.ring.material.opacity = (1 - t) * 0.85;
    }

    const kartList = Array.isArray(karts) ? karts : (karts ? [karts] : []);
    this.driftStampTimer += dt;
    const shouldStampTrail = this.driftStampTimer >= 0.032;
    if (shouldStampTrail) this.driftStampTimer = 0;

    for (const kart of kartList) {
      if ((kart.respawnTimer || 0) > 0) continue;
      const fx = -Math.sin(kart.yaw);
      const fz = -Math.cos(kart.yaw);
      const rx = Math.cos(kart.yaw);
      const rz = -Math.sin(kart.yaw);

      // Drift tire smoke & sparks + ribbon drift trails
      if (kart.driftDir !== 0 && kart.grounded) {
        const charged = kart.driftCharge >= window.KartPhysics.TUNING.driftChargeThreshold;
        const col = charged ? '#ffd447' : '#e6f5e4';
        if (shouldStampTrail) {
          const trailCol = charged ? '#ffd447' : '#cdeec4';
          this.stampDriftTrail(kart.x - fx * 1.35 - rx * 1.25, kart.y, kart.z - fz * 1.35 - rz * 1.25, kart.yaw, trailCol);
          this.stampDriftTrail(kart.x - fx * 1.35 + rx * 1.25, kart.y, kart.z - fz * 1.35 + rz * 1.25, kart.yaw, trailCol);
        }
        if (Math.random() < (this.lowGraphics ? 0.3 : 0.72)) {
          const side = Math.random() < 0.5 ? -1.3 : 1.3;
          this.spawnParticle(
            kart.x - fx * 1.5 + rx * side,
            kart.y + 0.45,
            kart.z - fz * 1.5 + rz * side,
            (Math.random() - 0.5) * 4,
            2.5 + Math.random() * 2.5,
            (Math.random() - 0.5) * 4,
            col,
            charged ? 0.95 : 1.15,
            0.38
          );
        }
      } else if (kart.boostTimer > 0 && kart.grounded && shouldStampTrail) {
        this.stampDriftTrail(kart.x - fx * 1.45 - rx * 1.1, kart.y, kart.z - fz * 1.45 - rz * 1.1, kart.yaw, '#ff8a3d');
        this.stampDriftTrail(kart.x - fx * 1.45 + rx * 1.1, kart.y, kart.z - fz * 1.45 + rz * 1.1, kart.yaw, '#ff8a3d');
      }

      // Boost flame particles
      if (kart.boostTimer > 0 && Math.random() < (this.lowGraphics ? 0.35 : 0.8)) {
        this.spawnParticle(
          kart.x - fx * 2.3 + (Math.random() - 0.5) * 0.8,
          kart.y + 1.0,
          kart.z - fz * 2.3 + (Math.random() - 0.5) * 0.8,
          -fx * 8 + (Math.random() - 0.5) * 3,
          1.2 + Math.random() * 1.8,
          -fz * 8 + (Math.random() - 0.5) * 3,
          Math.random() < 0.5 ? '#ff7b29' : '#ffe066',
          1.05,
          0.26
        );
      }
    }

    const dummy = this.particleDummy;
    const cTmp = this.particleColorTmp;
    let activeIdx = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      const ratio = pt.life / pt.maxLife;
      const sc = pt.baseScale * (0.4 + (1 - ratio) * 1.1) * Math.min(1, ratio * 2.2);
      dummy.position.set(pt.x, pt.y, pt.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      this.particleInstanced.setMatrixAt(activeIdx, dummy.matrix);
      cTmp.set(pt.color);
      this.particleInstanced.setColorAt(activeIdx, cTmp);
      activeIdx += 1;
    }
    this.particleInstanced.count = activeIdx;
    if (activeIdx > 0) {
      this.particleInstanced.instanceMatrix.needsUpdate = true;
      if (this.particleInstanced.instanceColor) this.particleInstanced.instanceColor.needsUpdate = true;
    }

    // Update Drift Ribbon Trails (1 draw call)
    if (this.driftTrailInstanced) {
      let dIdx = 0;
      for (let i = this.driftTrails.length - 1; i >= 0; i--) {
        const tr = this.driftTrails[i];
        tr.life -= dt;
        if (tr.life <= 0) {
          this.driftTrails.splice(i, 1);
          continue;
        }
        const ratio = tr.life / tr.maxLife;
        dummy.position.set(tr.x, tr.y, tr.z);
        dummy.rotation.set(0, tr.yaw, 0);
        dummy.scale.set(0.55 + ratio * 0.65, 1, ratio * 0.95);
        dummy.updateMatrix();
        this.driftTrailInstanced.setMatrixAt(dIdx, dummy.matrix);
        cTmp.set(tr.color);
        this.driftTrailInstanced.setColorAt(dIdx, cTmp);
        dIdx += 1;
      }
      this.driftTrailInstanced.count = dIdx;
      if (dIdx > 0) {
        this.driftTrailInstanced.instanceMatrix.needsUpdate = true;
        if (this.driftTrailInstanced.instanceColor) this.driftTrailInstanced.instanceColor.needsUpdate = true;
      }
    }

    // Update KO Confetti Burst (1 draw call)
    if (this.confettiInstanced) {
      let cIdx = 0;
      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const cf = this.confetti[i];
        cf.life -= dt;
        if (cf.life <= 0) {
          this.confetti.splice(i, 1);
          continue;
        }
        cf.vy -= 20 * dt;
        cf.vx *= Math.max(0, 1 - 1.8 * dt);
        cf.vz *= Math.max(0, 1 - 1.8 * dt);
        cf.x += cf.vx * dt;
        cf.y += cf.vy * dt;
        cf.z += cf.vz * dt;
        if (cf.y < 0.25) {
          cf.y = 0.25;
          cf.vy = Math.abs(cf.vy) * 0.25;
        }
        cf.rx += cf.spinX * dt;
        cf.ry += cf.spinY * dt;
        const sc = Math.min(1, (cf.life / 0.45));
        dummy.position.set(cf.x, cf.y, cf.z);
        dummy.rotation.set(cf.rx, cf.ry, cf.rz);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        this.confettiInstanced.setMatrixAt(cIdx, dummy.matrix);
        cTmp.set(cf.color);
        this.confettiInstanced.setColorAt(cIdx, cTmp);
        cIdx += 1;
      }
      this.confettiInstanced.count = cIdx;
      if (cIdx > 0) {
        this.confettiInstanced.instanceMatrix.needsUpdate = true;
        if (this.confettiInstanced.instanceColor) this.confettiInstanced.instanceColor.needsUpdate = true;
      }
    }

    // Update Comic Word Popups ("BOOM!", "ZAP!", "SMASH!", "POW!", "FREEZE!")
    if (this.comicPopupPool) {
      for (let i = 0; i < this.comicPopupPool.length; i++) {
        const cp = this.comicPopupPool[i];
        if (!cp.active) continue;
        cp.life -= dt;
        if (cp.life <= 0) {
          cp.active = false;
          cp.sprite.visible = false;
          continue;
        }
        const t = 1 - cp.life / cp.maxLife;
        const pop = t < 0.18
          ? (t / 0.18) * 1.24
          : t < 0.34
            ? 1.24 - ((t - 0.18) / 0.16) * 0.24
            : 1.0;
        const w = cp.baseScale * pop;
        cp.sprite.scale.set(w, w * 0.5, 1);
        cp.sprite.position.y = cp.yStart + t * 3.8;
        cp.sprite.material.opacity = t > 0.72 ? Math.max(0, (1 - t) / 0.28) : 1;
      }
    }
  }

  render(karts, localKartId, dt, nowSec, combat = null) {
    let localKart = null;
    const activeIds = new Set();

    if (combat && Array.isArray(combat.boxes)) {
      const liveBagIds = new Set();
      const positions = [];
      for (const entry of combat.boxes) {
        if (!Array.isArray(entry) || entry.length < 4) continue;
        const [bid, bx, by, bz, isTrapRaw] = entry;
        const isTrap = Boolean(isTrapRaw);
        liveBagIds.add(bid);
        positions.push({ id: bid, x: bx, y: by, z: bz });
        let bv = this.bagVisuals.get(bid);
        if (bv && bv.isTrap !== isTrap) {
          this.worldGroup.remove(bv.group);
          this.bagVisuals.delete(bid);
          bv = null;
        }
        if (!bv) {
          const bg = this.createStashBagMesh(true, isTrap);
          const isDrop = this.bagDropIds.delete(bid);
          bg.position.set(bx, by + 1.95, bz);
          this.worldGroup.add(bg);
          bv = {
            group: bg,
            bagSpin: bg.userData.bagSpin,
            halo: bg.userData.halo,
            isTrap,
            x: bx,
            y: by,
            z: bz,
            baseY: by + 1.95,
            phase: bid * 0.9,
            dropTimer: isDrop ? 0.56 : 0
          };
          this.bagVisuals.set(bid, bv);
        }
      }
      for (const [bid, bv] of this.bagVisuals.entries()) {
        if (!liveBagIds.has(bid)) {
          this.worldGroup.remove(bv.group);
          this.bagVisuals.delete(bid);
        }
      }
      this.bagPositions = positions;
    }

    // Sync 3D Active Weapons (0: Disco Bomb, 1: Bee Swarm, 2: Boxing Glove, 3: Thunder Cloud, 4: Freeze Bubble, 5: Puff Rocket)
    const ca = this.getCombatAssets();
    const activeProjIds = new Set();
    if (combat && Array.isArray(combat.projectiles)) {
      for (const pr of combat.projectiles) {
        activeProjIds.add(pr.id);
        let mesh = this.projMeshes.get(pr.id);
        if (!mesh) {
          mesh = new THREE.Group();
          if (pr.kind === 0) {
            // Bouncy Disco Bomb
            const ball = new THREE.Mesh(ca.discoGeo, ca.discoMat);
            const ring = new THREE.Mesh(ca.discoRingGeo, ca.discoRingMat);
            ring.rotation.x = Math.PI * 0.35;
            mesh.add(ball, ring);
          } else if (pr.kind === 1) {
            // Bee Swarm (orbiting yellow/black bees)
            for (let b = 0; b < 5; b++) {
              const ang = (b / 5) * Math.PI * 2;
              const bee = new THREE.Mesh(ca.beeGeo, b % 2 === 0 ? ca.beeGoldMat : ca.beeDarkMat);
              bee.position.set(Math.cos(ang) * 1.15, ((b % 3) - 1) * 0.4, Math.sin(ang) * 1.15);
              mesh.add(bee);
            }
          } else if (pr.kind === 2) {
            // Giant Boxing Glove
            const fist = new THREE.Mesh(ca.gloveFistGeo, ca.gloveFistMat);
            fist.scale.set(1.1, 0.95, 1.35);
            const cuff = new THREE.Mesh(ca.gloveCuffGeo, ca.gloveCuffMat);
            cuff.rotation.x = Math.PI / 2;
            cuff.position.z = 1.35;
            mesh.add(fist, cuff);
          } else if (pr.kind === 3) {
            // Hovering Thunder Cloud + ground warning circle
            const puffPos = [[-1.5, 0, 0], [0, 0.45, 0], [1.5, 0, 0], [0, -0.1, 1.1]];
            for (let pi = 0; pi < puffPos.length; pi++) {
              const puff = new THREE.Mesh(ca.cloudPuffGeos[pi], ca.cloudMat);
              puff.position.set(puffPos[pi][0], puffPos[pi][1], puffPos[pi][2]);
              mesh.add(puff);
            }
            const bolt = new THREE.Mesh(ca.cloudBoltGeo, ca.cloudBoltMat);
            bolt.rotation.x = Math.PI;
            bolt.position.y = -1.7;
            mesh.add(bolt);
            const warnRing = new THREE.Mesh(ca.cloudWarnGeo, ca.cloudWarnMat);
            warnRing.rotation.x = -Math.PI / 2;
            warnRing.position.y = -6.4;
            mesh.add(warnRing);
          } else if (pr.kind === 5) {
            // Fired "Puff Rocket": metallic body, red nose cone, 4 tail fins, glowing exhaust & flickering flame
            const rocketSpin = new THREE.Group();

            const bodyTube = new THREE.Mesh(ca.rBodyGeo, ca.rMetalMat);
            bodyTube.rotation.x = Math.PI / 2;
            const bodyInk = new THREE.Mesh(ca.rBodyGeo, ca.rInkMat);
            bodyInk.rotation.copy(bodyTube.rotation);
            bodyInk.scale.set(1.16, 1.03, 1.16);

            const noseCone = new THREE.Mesh(ca.rNoseGeo, ca.rRedMat);
            noseCone.rotation.x = -Math.PI / 2;
            noseCone.position.z = -1.96;
            const noseInk = new THREE.Mesh(ca.rNoseGeo, ca.rInkMat);
            noseInk.rotation.copy(noseCone.rotation);
            noseInk.position.copy(noseCone.position);
            noseInk.scale.set(1.16, 1.08, 1.16);

            for (let f = 0; f < 4; f++) {
              const fin = new THREE.Mesh(ca.rFinGeo, ca.rRedMat);
              const ang = (f / 4) * Math.PI * 2;
              fin.position.set(Math.cos(ang) * 0.62, Math.sin(ang) * 0.62, 0.88);
              fin.rotation.z = ang + Math.PI / 2;
              rocketSpin.add(fin);
            }

            const exhaustNoz = new THREE.Mesh(ca.rExhaustGeo, ca.rDarkNozMat);
            exhaustNoz.rotation.x = Math.PI / 2;
            exhaustNoz.position.z = 1.42;

            const flameCone = new THREE.Mesh(ca.rFlameGeo, ca.rFlameMat);
            flameCone.rotation.x = Math.PI / 2;
            flameCone.position.z = 2.15;

            rocketSpin.add(bodyTube, bodyInk, noseCone, noseInk, exhaustNoz, flameCone);
            mesh.add(rocketSpin);
            mesh.userData.rocketSpin = rocketSpin;
            mesh.userData.flame = flameCone;
            mesh.userData.smokeAccum = 0;
          } else {
            // Freeze Bubble
            const core = new THREE.Mesh(ca.freezeCoreGeo, ca.freezeCoreMat);
            const shell = new THREE.Mesh(ca.freezeShellGeo, ca.freezeShellMat);
            mesh.add(core, shell);
          }
          this.scene.add(mesh);
          this.projMeshes.set(pr.id, mesh);
        }
        mesh.position.set(pr.x, pr.y, pr.z);
        if (pr.kind === 0) {
          mesh.rotation.y += dt * 7;
          mesh.rotation.x += dt * 4;
        } else if (pr.kind === 1) {
          mesh.rotation.y += dt * 16;
          mesh.position.y += Math.sin(nowSec * 14) * 0.25;
        } else if (pr.kind === 3) {
          mesh.rotation.y = nowSec * 1.8;
        } else if (pr.kind === 5) {
          mesh.rotation.y = pr.yaw || 0;
          if (mesh.userData.rocketSpin) mesh.userData.rocketSpin.rotation.z += dt * 11;
          if (mesh.userData.flame) {
            mesh.userData.flame.scale.set(1, 0.78 + Math.sin(nowSec * 44) * 0.28, 1);
          }
          mesh.userData.smokeAccum = (mesh.userData.smokeAccum || 0) + dt;
          const smokeStep = this.lowGraphics ? 0.065 : 0.036;
          if (mesh.userData.smokeAccum >= smokeStep) {
            mesh.userData.smokeAccum = 0;
            const bx = pr.x + Math.sin(pr.yaw || 0) * 1.9;
            const bz = pr.z + Math.cos(pr.yaw || 0) * 1.9;
            this.spawnParticle(
              bx + (Math.random() - 0.5) * 0.4,
              pr.y + (Math.random() - 0.5) * 0.3,
              bz + (Math.random() - 0.5) * 0.4,
              (Math.random() - 0.5) * 2.5,
              1.6 + Math.random() * 1.8,
              (Math.random() - 0.5) * 2.5,
              Math.random() < 0.78 ? '#dfe6ec' : '#ffb347',
              0.92,
              0.45
            );
          }
        } else {
          mesh.rotation.y = pr.yaw || 0;
        }
      }
    }
    for (const [id, mesh] of this.projMeshes.entries()) {
      if (!activeProjIds.has(id)) {
        this.scene.remove(mesh);
        this.disposeObject3D(mesh);
        this.projMeshes.delete(id);
      }
    }

    // Sync 3D Spore Mines
    const activeMineIds = new Set();
    if (combat && Array.isArray(combat.mines)) {
      for (const mn of combat.mines) {
        activeMineIds.add(mn.id);
        let mesh = this.mineMeshes.get(mn.id);
        if (!mesh) {
          mesh = new THREE.Group();
          const disc = new THREE.Mesh(ca.mineDiscGeo, ca.mineDiscMat);
          disc.position.y = 0.28;
          const beacon = new THREE.Mesh(ca.mineBeaconGeo, ca.mineBeaconOffMat);
          beacon.position.y = 0.65;
          mesh.add(disc);
          mesh.add(beacon);
          this.scene.add(mesh);
          this.mineMeshes.set(mn.id, mesh);
        }
        mesh.position.set(mn.x, mn.y, mn.z);
        const blink = mn.armed && Math.sin(nowSec * 14) > 0;
        mesh.children[1].material = blink ? ca.mineBeaconOnMat : ca.mineBeaconOffMat;
      }
    }
    for (const [id, mesh] of this.mineMeshes.entries()) {
      if (!activeMineIds.has(id)) {
        this.scene.remove(mesh);
        this.disposeObject3D(mesh);
        this.mineMeshes.delete(id);
      }
    }

    // Sync server-controlled Magma Crater Lava Bomb warning circles + falling magma meteors
    if (this.lavaBombPool) {
      const bombs = (combat && Array.isArray(combat.lavaBombs)) ? combat.lavaBombs : [];
      for (let i = 0; i < this.lavaBombPool.length; i++) {
        const slot = this.lavaBombPool[i];
        if (i < bombs.length) {
          const [, bx, by, bz, prog, rad] = bombs[i];
          const r = rad || 9.5;
          const u = Math.max(0, Math.min(1, prog || 0));
          slot.group.visible = true;
          slot.group.position.set(bx, by + 0.14, bz);
          const pulse = r * (0.94 + Math.sin(nowSec * 18) * 0.06);
          slot.outer.scale.setScalar(pulse);
          slot.inner.scale.setScalar(r * Math.max(0.12, u));
          slot.meteor.position.y = Math.max(1.2, (1 - u) * 34);
          slot.meteor.rotation.x = nowSec * 4.2;
          slot.meteor.rotation.z = nowSec * 3.1;
        } else {
          slot.group.visible = false;
        }
      }
    }

    for (const k of karts) {
      activeIds.add(k.id);
      const isLocal = k.id === localKartId;
      if (isLocal) localKart = k;
      const vis = this.ensureKartVisual(k, isLocal);

      if ((k.respawnTimer || 0) > 0) {
        vis.root.visible = false;
        vis.shadowDisc.visible = false;
        continue;
      }
      vis.root.visible = true;
      vis.shadowDisc.visible = true;

      if (vis.shieldMesh) {
        if (k.shieldOn) {
          vis.shieldMesh.visible = true;
          vis.shieldMesh.material.color.set('#7fe0d0');
          vis.shieldMesh.material.opacity = 0.34 + Math.sin(nowSec * 8) * 0.08;
        } else if (k.spawnInvuln) {
          vis.shieldMesh.visible = Math.sin(nowSec * 22) > 0;
          vis.shieldMesh.material.color.set('#ffd447');
          vis.shieldMesh.material.opacity = 0.24;
        } else {
          vis.shieldMesh.visible = false;
        }
      }
      if (vis.freezeMesh) {
        vis.freezeMesh.visible = Boolean(k.frozen);
        if (k.frozen) {
          vis.freezeMesh.rotation.y = nowSec * 3.5;
        }
      }
      if (vis.aimLine) {
        const hasWeapon = isLocal && (k.respawnTimer || 0) <= 0 && typeof k.weaponIdx === 'number' && k.weaponIdx >= 0;
        vis.aimLine.visible = hasWeapon;
        if (hasWeapon && vis.aimLineMat) {
          const wDef = window.KartPhysics && window.KartPhysics.WEAPONS_3D
            ? window.KartPhysics.WEAPONS_3D[k.weaponIdx]
            : null;
          vis.aimLineMat.color.set(wDef ? wDef.color : '#fff8c8');
          vis.aimLineMat.opacity = 0.52 + Math.sin(nowSec * 9) * 0.14;
        }
      }

      vis.root.position.set(k.x, k.y, k.z);
      vis.root.rotation.y = k.yaw;
      vis.body.rotation.x = k.pitch || 0;
      vis.body.rotation.z = k.roll || 0;

      if (vis.redFlashTimer > 0) {
        vis.redFlashTimer = Math.max(0, vis.redFlashTimer - dt);
        const on = vis.redFlashTimer > 0 && Math.sin(nowSec * 42) > -0.2;
        if (vis.bodyMat) {
          vis.bodyMat.emissive.set(on ? '#ff1f3d' : '#000000');
          vis.bodyMat.emissiveIntensity = on ? 0.85 : 0;
        }
        if (vis.darkMat) {
          vis.darkMat.emissive.set(on ? '#ff1f3d' : '#000000');
          vis.darkMat.emissiveIntensity = on ? 0.75 : 0;
        }
      }

      // Remember latest 3D coordinates for KO confetti & comic bursts
      this.lastKartPos.set(k.id, { x: k.x, y: k.y, z: k.z });

      // Springy cartoon Squash & Stretch on landing, jump launch, boost & drifting
      const groundedNow = k.grounded !== false;
      const boosting = (k.boostTimer || 0) > 0;
      if (!vis.wasGrounded && groundedNow) {
        vis.squashY = 0.72;
        vis.squashVel = 2.6;
        vis.stretchZ = 1.14;
      } else if (vis.wasGrounded && !groundedNow && (k.vy || 0) > 5) {
        vis.squashY = 1.24;
        vis.squashVel = -1.2;
      }
      if (!vis.wasBoosting && boosting) {
        vis.squashY = 0.84;
        vis.stretchZ = 1.22;
      }
      vis.wasGrounded = groundedNow;
      vis.wasBoosting = boosting;

      const targetSy = (k.driftDir || 0) !== 0 && groundedNow ? 0.93 : 1.0;
      const accel = (targetSy - vis.squashY) * 120 - vis.squashVel * 14;
      vis.squashVel += accel * Math.min(0.05, dt);
      vis.squashY = Math.max(0.65, Math.min(1.32, vis.squashY + vis.squashVel * Math.min(0.05, dt)));
      vis.stretchZ += (1.0 - vis.stretchZ) * Math.min(1, dt * 11);
      const sy = vis.squashY;
      const sx = 1 / Math.sqrt(sy);
      const sz = sx * vis.stretchZ;
      vis.body.scale.set(sx, sy, sz);

      for (const fp of vis.frontPivots) {
        fp.rotation.y = k.steerAngle || 0;
      }
      for (const wm of vis.wheelMeshes) {
        wm.rotation.x = -(k.wheelSpin || 0);
      }
      vis.steerWheel.rotation.z = (k.steerAngle || 0) * 1.5;

      for (const fc of vis.flameCones) {
        fc.visible = boosting;
        if (boosting) {
          fc.scale.set(1, 0.85 + Math.sin(nowSec * 36) * 0.28, 1);
        }
      }
      if (vis.heldPuffCone) {
        const hasPuff = (k.respawnTimer || 0) <= 0 && k.weaponIdx === 6;
        vis.heldPuffCone.visible = hasPuff;
        if (hasPuff) {
          vis.heldPuffCone.position.y = 1.55 + Math.sin(nowSec * 5.2) * 0.1;
          if (vis.heldPuffCone.userData.wisp) {
            vis.heldPuffCone.userData.wisp.position.y = Math.sin(nowSec * 6.5) * 0.08;
            vis.heldPuffCone.userData.wisp.rotation.z = Math.sin(nowSec * 4.5) * 0.09;
          }
        }
      }

      // Ground shadow under kart (tracks ground, hills, ramp wings, upper decks & bridge)
      const supportY = window.KartPhysics.getSupportY(this.mapDef, k.x, k.y + 1.5, k.z);
      const shadowY = Math.max(0.06, supportY + 0.06);
      vis.shadowDisc.position.set(k.x, shadowY, k.z);
      const heightAbove = Math.max(0, k.y - shadowY);
      const sScale = Math.max(0.45, 1 - heightAbove * 0.035);
      vis.shadowDisc.scale.setScalar(sScale);
      vis.shadowDisc.material.opacity = Math.max(0.14, 0.38 - heightAbove * 0.015);

      // Oasis shallow pond water splash particles while driving through the water
      if (this.mapDef.pond && k.y < 0.75 && Math.abs(k.speed || 0) > 12) {
        const pdx = k.x - (this.mapDef.pond.x || 0);
        const pdz = k.z - (this.mapDef.pond.z || 0);
        if (pdx * pdx + pdz * pdz < (this.mapDef.pond.r - 2) * (this.mapDef.pond.r - 2) && Math.random() < (this.lowGraphics ? 0.18 : 0.42)) {
          this.spawnParticle(
            k.x + (Math.random() - 0.5) * 2.4,
            0.4,
            k.z + (Math.random() - 0.5) * 2.4,
            (Math.random() - 0.5) * 6,
            5 + Math.random() * 5,
            (Math.random() - 0.5) * 6,
            '#bdf9ff',
            0.85,
            0.28
          );
        }
      }
    }

    // Remove visuals for disconnected/left players
    for (const [id, vis] of this.kartVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(vis.root);
        this.scene.remove(vis.shadowDisc);
        this.disposeObject3D(vis.root);
        this.disposeObject3D(vis.shadowDisc);
        this.kartVisuals.delete(id);
        this.lastKartPos.delete(id);
      }
    }

    // Smooth third-person chase camera behind local kart (with tunnel/bridge & wall clearance)
    if (localKart) {
      const fx = -Math.sin(localKart.yaw);
      const fz = -Math.cos(localKart.yaw);
      const boostExtra = localKart.boostTimer > 0 ? 2.2 : 0;
      let camDist = 15.5 + boostExtra;
      let camHeight = 7.6 + (localKart.grounded ? 0 : Math.min(2.2, localKart.airTime * 1.5));

      // Detect if kart or any point along the chase camera sits beneath a tunnel roof or bridge span
      let underCeiling = Infinity;
      for (const s of this.mapDef.solids) {
        if (localKart.y < s.y0) {
          for (let d = 0; d <= 14; d += 3.5) {
            const checkX = localKart.x - fx * d;
            const checkZ = localKart.z - fz * d;
            if (
              checkX >= s.x0 - 2 && checkX <= s.x1 + 2 &&
              checkZ >= s.z0 - 2 && checkZ <= s.z1 + 2
            ) {
              underCeiling = Math.min(underCeiling, s.y0);
              break;
            }
          }
        }
      }
      if (underCeiling < Infinity) {
        camHeight = Math.min(camHeight, Math.max(3.2, underCeiling - localKart.y - 3.6));
        camDist = Math.min(camDist, 10.5);
      }

      // Ray-march camera back from kart so camera doesn't clip inside arena outer walls or plateaus
      let safeDist = camDist;
      for (let d = 4; d <= camDist; d += 1.5) {
        const tx = localKart.x - fx * d;
        const ty = localKart.y + camHeight * (d / camDist);
        const tz = localKart.z - fz * d;
        if (window.KartPhysics.isPointOutsideArena(this.mapDef, tx, tz, 1.5)) {
          safeDist = d - 1.5;
          break;
        }
        let hitSolid = false;
        for (const s of this.mapDef.solids) {
          if (!window.KartPhysics.isSolidActive(s, this.mapDef)) continue;
          if (
            tx >= s.x0 - 0.8 && tx <= s.x1 + 0.8 &&
            tz >= s.z0 - 0.8 && tz <= s.z1 + 0.8 &&
            ty >= s.y0 - 0.6 && ty <= s.y1 + 0.6
          ) {
            hitSolid = true;
            break;
          }
        }
        if (hitSolid) {
          safeDist = d - 1.5;
          break;
        }
      }
      safeDist = Math.max(4.5, safeDist);

      const idealX = localKart.x - fx * safeDist;
      const idealY = localKart.y + camHeight;
      const idealZ = localKart.z - fz * safeDist;

      const camLerp = Math.min(1, dt * 8.5);
      this.camPos.x += (idealX - this.camPos.x) * camLerp;
      this.camPos.y += (idealY - this.camPos.y) * camLerp;
      this.camPos.z += (idealZ - this.camPos.z) * camLerp;

      const isPortrait = this.camera.aspect < 1.0;
      const lookX = localKart.x + fx * 10;
      const lookY = localKart.y + (isPortrait ? 0.3 : 2.2);
      const lookZ = localKart.z + fz * 10;
      const lookLerp = Math.min(1, dt * 12);
      this.camLook.x += (lookX - this.camLook.x) * lookLerp;
      this.camLook.y += (lookY - this.camLook.y) * lookLerp;
      this.camLook.z += (lookZ - this.camLook.z) * lookLerp;

      const targetFov = localKart.boostTimer > 0 ? 71 : 62;
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 7);
        this.camera.updateProjectionMatrix();
      }

      const sx = this.shakeMag > 0.05 ? (Math.random() - 0.5) * this.shakeMag : 0;
      const sy = this.shakeMag > 0.05 ? (Math.random() - 0.5) * this.shakeMag : 0;
      this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
      this.camera.lookAt(this.camLook);
    }

    this.renderer.render(this.scene, this.camera);
    this.lastRenderStats = {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures
    };
    this.renderMinimap(karts, localKartId, combat);
  }

  getDebugStats() {
    return this.lastRenderStats || { drawCalls: 0, triangles: 0, geometries: 0, textures: 0 };
  }

  renderMinimap(karts, localKartId, combat = null) {
    const ctx = this.minimapCtx;
    if (!ctx || !this.minimapCanvas) return;
    const mw = this.minimapCanvas.width;
    const mh = this.minimapCanvas.height;
    const map = this.mapDef;
    const sc = Math.min((mw - 12) / (map.halfW * 2), (mh - 12) / (map.halfD * 2));
    const scX = sc;
    const scZ = sc;
    const toMx = (x) => mw / 2 + x * sc;
    const toMz = (z) => mh / 2 + z * sc;

    ctx.clearRect(0, 0, mw, mh);
    ctx.fillStyle = map.wallColor || '#0e2813';
    ctx.fillRect(0, 0, mw, mh);

    // Lower arena footprint matching true shape & theme palette
    const rxPx = map.halfW * sc;
    const rzPx = map.halfD * sc;
    const mcr = (map.cornerRadius || 0) * sc;
    ctx.fillStyle = map.groundA || '#1f5a2a';
    if (map.shape === 'oval') {
      ctx.beginPath();
      ctx.ellipse(mw / 2, mh / 2, rxPx, rzPx, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(225, 252, 180, 0.24)';
      ctx.lineWidth = Math.max(3, rxPx * 0.14);
      ctx.beginPath();
      ctx.ellipse(mw / 2, mh / 2, rxPx * 0.78, rzPx * 0.78, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (mcr > 1) {
      ctx.beginPath();
      ctx.roundRect(mw / 2 - rxPx, mh / 2 - rzPx, rxPx * 2, rzPx * 2, mcr);
      ctx.fill();
    } else {
      ctx.fillRect(mw / 2 - rxPx, mh / 2 - rzPx, rxPx * 2, rzPx * 2);
    }

    // Central Oasis Pond / Central Lava Lake on minimap
    if (map.pond) {
      ctx.fillStyle = '#1fb9d4';
      ctx.beginPath();
      ctx.arc(toMx(map.pond.x || 0), toMz(map.pond.z || 0), map.pond.r * sc, 0, Math.PI * 2);
      ctx.fill();
    }
    if (map.lavaLake) {
      ctx.fillStyle = '#ff4818';
      ctx.beginPath();
      ctx.arc(toMx(map.lavaLake.x || 0), toMz(map.lavaLake.z || 0), map.lavaLake.r * sc, 0, Math.PI * 2);
      ctx.fill();
    }

    // Upper plateaus, circular plazas (with outer hill apron), active hedges, landmarks & bridge
    for (const s of map.solids) {
      if (s.kind === 'rail') continue;
      if (s.shiftGroup !== undefined && !window.KartPhysics.isSolidActive(s, map)) continue;
      if (s.shape === 'circle' && s.kind === 'plateau') {
        const sw = s.skirtW || window.KartPhysics.HILL_SKIRT_W;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.beginPath();
        ctx.ellipse(toMx(s.cx), toMz(s.cz), (s.r + sw) * scX, (s.r + sw) * scZ, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = s.kind === 'bridge' || s.kind === 'tunnel_roof'
        ? (map.deckColor || '#5dc742')
        : s.kind === 'hedge'
          ? (s.shiftGroup !== undefined ? '#74ec44' : '#2a8f3d')
          : s.kind === 'plateau'
            ? (map.groundB || '#43a339')
            : s.kind === 'landmark'
              ? (map.trimColor || '#ffd447')
              : s.kind === 'pillar'
                ? (map.bridgeColor || '#9c7853')
                : (map.trimColor || '#d98a38');
      if (s.shape === 'circle') {
        ctx.beginPath();
        ctx.ellipse(toMx(s.cx), toMz(s.cz), s.r * scX, s.r * scZ, 0, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const sx0 = toMx(s.x0);
      const sz0 = toMz(s.z0);
      const sw = (s.x1 - s.x0) * scX;
      const sh = (s.z1 - s.z0) * scZ;
      const scr = (s.cornerR || 0) * scX;
      if (scr > 0.5) {
        ctx.beginPath();
        ctx.roundRect(sx0, sz0, sw, sh, scr);
        ctx.fill();
      } else {
        ctx.fillRect(sx0, sz0, sw, sh);
      }
    }

    // Ramps & their side hill wings
    for (const r of map.ramps) {
      const rsw = r.sideSkirtW || window.KartPhysics.HILL_SKIRT_W;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      if (r.dir === 'z+' || r.dir === 'z-') {
        ctx.fillRect(toMx(r.x0 - rsw), toMz(r.z0), ((r.x1 - r.x0) + rsw * 2) * scX, (r.z1 - r.z0) * scZ);
      } else {
        ctx.fillRect(toMx(r.x0), toMz(r.z0 - rsw), (r.x1 - r.x0) * scX, ((r.z1 - r.z0) + rsw * 2) * scZ);
      }
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(toMx(r.x0), toMz(r.z0), (r.x1 - r.x0) * scX, (r.z1 - r.z0) * scZ);
    }

    // Jump pads
    ctx.fillStyle = '#5ce6a0';
    for (const jp of map.jumpPads) {
      ctx.beginPath();
      ctx.arc(toMx(jp.x), toMz(jp.z), 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Interactive Zones (Heal, Hazard, Portal)
    for (const z of (map.zones || [])) {
      ctx.fillStyle = z.type === 'heal'
        ? '#5ce6a0'
        : z.type === 'portal'
          ? '#c084fc'
          : (z.sub === 'lava' ? '#ff5722' : '#9bf73e');
      ctx.beginPath();
      ctx.arc(toMx(z.x), toMz(z.z), Math.max(3, z.r * scX), 0, Math.PI * 2);
      ctx.fill();
    }

    // Active Stash Bags as green dots
    if (this.bagPositions && this.bagPositions.length > 0) {
      for (const b of this.bagPositions) {
        ctx.beginPath();
        ctx.arc(toMx(b.x), toMz(b.z), 3.3, 0, Math.PI * 2);
        ctx.fillStyle = '#74ec44';
        ctx.fill();
        ctx.strokeStyle = '#08140a';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Mines
    if (combat && Array.isArray(combat.mines)) {
      ctx.fillStyle = '#ff4d79';
      for (const mn of combat.mines) {
        ctx.beginPath();
        ctx.arc(toMx(mn.x), toMz(mn.z), 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Karts
    for (const k of karts) {
      if ((k.respawnTimer || 0) > 0) continue;
      const mx = toMx(k.x);
      const mz = toMz(k.z);
      const col = PLAYER_COLORS[k.colorIndex] || PLAYER_COLORS[0];
      ctx.save();
      ctx.translate(mx, mz);
      ctx.rotate(-k.yaw);
      ctx.fillStyle = col;
      ctx.strokeStyle = '#08140a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (k.id === localKartId) {
        ctx.moveTo(0, -6);
        ctx.lineTo(4.5, 4.5);
        ctx.lineTo(0, 2);
        ctx.lineTo(-4.5, 4.5);
      } else {
        ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  resize() {
    const stage = this.canvas.parentElement;
    const w = Math.max(1, stage ? stage.clientWidth : window.innerWidth);
    const h = Math.max(1, stage ? stage.clientHeight : window.innerHeight);

    const dpr = this.lowGraphics ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}

export class HomeKartPreview {
  constructor(canvas) {
    this.canvas = canvas;
    this.active = Boolean(canvas);
    this.styleIdx = 0;
    this.kartVis = null;
    if (!canvas) return;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, canvas.width / Math.max(1, canvas.height), 0.2, 50);
    this.camera.position.set(3.2, 2.35, 5.2);
    this.camera.lookAt(0, 0.95, 0);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(canvas.width, canvas.height, false);

    const hemi = new THREE.HemisphereLight('#ffffff', '#2d7bf4', 1.35);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff7db', 1.55);
    sun.position.set(4, 7, 5);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight('#7fe0d0', 0.55);
    rim.position.set(-5, 3, -4);
    this.scene.add(rim);

    this.setStyle(0);
  }

  setStyle(styleIdx) {
    this.styleIdx = Number.isInteger(styleIdx) ? styleIdx : 0;
    if (!this.scene) return;
    if (this.kartVis) {
      this.scene.remove(this.kartVis.root);
      this.scene.remove(this.kartVis.shadowDisc);
      this.kartVis.root.traverse((ch) => {
        if (ch.geometry && !(ch.userData && ch.userData.skipGeoDispose)) ch.geometry.dispose();
        if (ch.material) {
          const ms = Array.isArray(ch.material) ? ch.material : [ch.material];
          ms.forEach((m) => m && m.dispose());
        }
      });
      if (this.kartVis.shadowDisc.geometry) this.kartVis.shadowDisc.geometry.dispose();
      if (this.kartVis.shadowDisc.material) this.kartVis.shadowDisc.material.dispose();
    }
    this.kartVis = createKartVisual(this.styleIdx, '', false);
    this.kartVis.shadowDisc.position.y = 0.02;
    this.kartVis.shadowDisc.material.opacity = 0.28;
    this.scene.add(this.kartVis.root);
    this.scene.add(this.kartVis.shadowDisc);
  }

  render(nowSec) {
    if (!this.active || !this.kartVis || !this.renderer) return;
    const bounce = Math.abs(Math.sin(nowSec * 3.1)) * 0.28;
    const squash = bounce < 0.05 ? 0.94 : 1.0;
    this.kartVis.root.position.y = bounce;
    this.kartVis.root.scale.set(1 + (1 - squash) * 0.5, squash, 1 + (1 - squash) * 0.5);
    this.kartVis.root.rotation.y = Math.PI * 0.78 + Math.sin(nowSec * 1.1) * 0.48;
    this.kartVis.body.rotation.z = Math.sin(nowSec * 2.2) * 0.04;
    this.kartVis.shadowDisc.scale.setScalar(Math.max(0.75, 1.02 - bounce * 0.45));
    this.renderer.render(this.scene, this.camera);
  }
}

window.KartRenderer3D = KartRenderer3D;
