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
    ctx.strokeStyle = 'rgba(233, 249, 200, 0.22)';
    ctx.lineWidth = 14;
    ctx.setLineDash([28, 22]);
    ctx.strokeRect(86, 86, 852, 852);
    ctx.setLineDash([]);
    for (let i = 0; i < 160; i++) {
      const gx = ((i * 197) % 980) + 22;
      const gy = ((i * 313) % 980) + 22;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(134, 242, 87, 0.22)' : 'rgba(15, 58, 22, 0.18)';
      ctx.beginPath();
      ctx.arc(gx, gy, 5 + (i % 5), 0, Math.PI * 2);
      ctx.fill();
    }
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

  // Overhead nameplate for remote racers
  let nameplate = null;
  if (!isLocal && name) {
    nameplate = createNameplateSprite(name, color);
    root.add(nameplate);
  }

  return {
    root,
    body,
    steerWheel,
    wheelMeshes,
    frontPivots,
    flameCones,
    shadowDisc,
    shieldMesh,
    nameplate
  };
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
    this.projMeshes = new Map();
    this.mineMeshes = new Map();
    this.pickupJumpBags = [];
    this.stashAssets = null;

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
      if (child.geometry && (!child.geometry.userData || !child.geometry.userData._shared)) {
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
    this.bagPositions = [];
    if (this.bagDropIds) this.bagDropIds.clear();
  }

  buildArena(mapId) {
    this.clearWorld();
    this.mapId = mapId;
    const map = window.KartPhysics.getMap(mapId);
    this.mapDef = map;

    this.scene.fog = new THREE.Fog(map.fogColor, 170, 520);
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
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(map.halfW * 2, map.halfD * 2),
      floorMat
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    this.worldGroup.add(floorMesh);

    // Outer lawn/terrain skirt beyond boundary walls
    const outerFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(1100, 1100),
      new THREE.MeshLambertMaterial({ color: map.groundA })
    );
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.y = -0.15;
    this.worldGroup.add(outerFloor);

    // Outer Stadium Barrier Walls (smooth curved bowl corners if cornerRadius > 0)
    const wallH = 7;
    const wallT = 4;
    const barrierMat = new THREE.MeshStandardMaterial({ color: map.wallColor, roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: map.trimColor, roughness: 0.42 });

    if ((map.cornerRadius || 0) > 0) {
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
    const bridgeCol = map.bridgeColor || (map.id === 'cyber' ? '#18695b'
      : map.id === 'volcano' ? '#734448'
        : map.id === 'ruins' ? '#c2ab6d'
          : '#a87d47');
    const plateauSideMat = new THREE.MeshStandardMaterial({ color: plateauSideCol, roughness: 0.78 });
    const deckTopMat = new THREE.MeshStandardMaterial({ color: map.deckColor, roughness: 0.68 });
    const bridgeMat = new THREE.MeshStandardMaterial({ color: bridgeCol, roughness: 0.68 });
    const railMat = new THREE.MeshStandardMaterial({ color: '#edfcd9', roughness: 0.45 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: map.id === 'grove' ? '#9c7853' : '#4d3a2c', roughness: 0.74 });
    const crateMat = new THREE.MeshStandardMaterial({ color: map.id === 'maze' ? '#256b2e' : map.id === 'volcano' ? '#3d2a2d' : '#d98a38', roughness: 0.65 });

    for (const s of map.solids) {
      const w = s.x1 - s.x0;
      const h = s.y1 - s.y0;
      const d = s.z1 - s.z0;
      const cx = (s.x0 + s.x1) / 2;
      const cy = (s.y0 + s.y1) / 2;
      const cz = (s.z0 + s.z1) / 2;

      if (s.kind === 'plateau' || s.kind === 'tunnel_roof') {
        if ((s.cornerR || 0) > 0) {
          const bodyGeo = buildRoundedBoxGeometry(w, h - 0.5, d, s.cornerR, 7, false);
          const body = new THREE.Mesh(bodyGeo, plateauSideMat);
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
          const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plateauSideMat);
          body.position.set(cx, cy, cz);
          body.castShadow = true;
          body.receiveShadow = true;
          this.worldGroup.add(body);

          const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.7, d + 0.2), deckTopMat);
          cap.position.set(cx, s.y1 - 0.3, cz);
          cap.receiveShadow = true;
          this.worldGroup.add(cap);
        }

        // Glowing warm tunnel lantern bars inside the underpass ceiling
        if (s.kind === 'tunnel_roof') {
          for (const lx of [s.x0 + 16, cx, s.x1 - 16]) {
            const lamp = new THREE.Mesh(
              new THREE.BoxGeometry(5, 0.45, d * 0.65),
              new THREE.MeshBasicMaterial({ color: '#ffe57f' })
            );
            lamp.position.set(lx, s.y0 - 0.1, cz);
            this.worldGroup.add(lamp);
          }
        }
      } else if (s.kind === 'bridge') {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bridgeMat);
        deck.position.set(cx, cy, cz);
        deck.castShadow = true;
        deck.receiveShadow = true;
        this.worldGroup.add(deck);

        const topLane = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d - 1.8), deckTopMat);
        topLane.position.set(cx, s.y1 - 0.16, cz);
        topLane.receiveShadow = true;
        this.worldGroup.add(topLane);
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

    // Build exact 3D ramp meshes (smooth multi-segment skate-park curve if curve === 'skate')
    const rampTex = makeRampTexture();
    const rampMat = new THREE.MeshStandardMaterial({ map: rampTex, roughness: 0.66, side: THREE.DoubleSide });
    const rampSideMat = new THREE.MeshStandardMaterial({ color: plateauSideCol, roughness: 0.78, side: THREE.DoubleSide });
    for (const r of map.ramps) {
      const segs = r.curve === 'skate' ? 14 : 1;
      const posArr = [];
      const uvArr = [];
      const topVertCount = segs * 6;

      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        if (r.dir === 'z+' || r.dir === 'z-') {
          const zA = r.z0 + t0 * (r.z1 - r.z0);
          const zB = r.z0 + t1 * (r.z1 - r.z0);
          const yA = window.KartPhysics.getRampHeight(r, (r.x0 + r.x1) / 2, zA);
          const yB = window.KartPhysics.getRampHeight(r, (r.x0 + r.x1) / 2, zB);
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
          const yA = window.KartPhysics.getRampHeight(r, xA, (r.z0 + r.z1) / 2);
          const yB = window.KartPhysics.getRampHeight(r, xB, (r.z0 + r.z1) / 2);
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

      // Smooth curved side skirts down to y = 0 (match every segment edge!)
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        if (r.dir === 'z+' || r.dir === 'z-') {
          const zA = r.z0 + t0 * (r.z1 - r.z0);
          const zB = r.z0 + t1 * (r.z1 - r.z0);
          const yA = window.KartPhysics.getRampHeight(r, (r.x0 + r.x1) / 2, zA);
          const yB = window.KartPhysics.getRampHeight(r, (r.x0 + r.x1) / 2, zB);
          posArr.push(
            r.x0, 0, zA, r.x0, yA, zA, r.x0, yB, zB,
            r.x0, 0, zA, r.x0, yB, zB, r.x0, 0, zB,
            r.x1, 0, zA, r.x1, yB, zB, r.x1, yA, zA,
            r.x1, 0, zA, r.x1, 0, zB, r.x1, yB, zB
          );
        } else {
          const xA = r.x0 + t0 * (r.x1 - r.x0);
          const xB = r.x0 + t1 * (r.x1 - r.x0);
          const yA = window.KartPhysics.getRampHeight(r, xA, (r.z0 + r.z1) / 2);
          const yB = window.KartPhysics.getRampHeight(r, xB, (r.z0 + r.z1) / 2);
          posArr.push(
            xA, 0, r.z0, xB, yB, r.z0, xA, yA, r.z0,
            xA, 0, r.z0, xB, 0, r.z0, xB, yB, r.z0,
            xA, 0, r.z1, xA, yA, r.z1, xB, yB, r.z1,
            xA, 0, r.z1, xB, yB, r.z1, xB, 0, r.z1
          );
        }
        uvArr.push(
          0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0,
          0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1
        );
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(posArr), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvArr), 2));
      geo.addGroup(0, topVertCount, 0);
      geo.addGroup(topVertCount, segs * 12, 1);
      geo.computeVertexNormals();

      const rampMesh = new THREE.Mesh(geo, [rampMat, rampSideMat]);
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

    // Build Jump Pads
    for (let i = 0; i < map.jumpPads.length; i++) {
      const jp = map.jumpPads[i];
      const padGroup = new THREE.Group();
      padGroup.position.set(jp.x, jp.y + 0.15, jp.z);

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
    for (let x = -map.halfW - 18; x <= map.halfW + 18; x += 36) {
      coords.push([x, -map.halfD - 18], [x, map.halfD + 18]);
    }
    for (let z = -map.halfD + 18; z <= map.halfD - 18; z += 36) {
      coords.push([-map.halfW - 18, z], [map.halfW + 18, z]);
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
      budMats,
      leafMat,
      hairMat,
      haloRingMat,
      haloGlowMat,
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

  createStashBagMesh(includeHalo = true) {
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

    // Folded top flap + bright green zip strip + round hang hole
    const flap = new THREE.Mesh(a.flapGeo, a.flapMat);
    flap.position.set(0, 1.24, 0);
    bagSpin.add(flap);

    const zipStrip = new THREE.Mesh(a.zipGeo, a.zipMat);
    zipStrip.position.set(0, 0.99, 0);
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
      const ring = new THREE.Mesh(a.haloRingGeo, a.haloRingMat);
      ring.rotation.x = -Math.PI / 2;
      halo.add(ring);

      const disc = new THREE.Mesh(a.haloDiscGeo, a.haloGlowMat);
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

  spawnExplosion(x, y, z, radius = 12) {
    let slot = this.explosionPool.find((e) => !e.active);
    if (!slot) slot = this.explosionPool[0];
    slot.active = true;
    slot.radius = radius;
    slot.life = 0.48;
    slot.maxLife = 0.48;
    slot.group.position.set(x, y, z);
    slot.group.visible = true;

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
    for (const kart of kartList) {
      const fx = -Math.sin(kart.yaw);
      const fz = -Math.cos(kart.yaw);
      const rx = Math.cos(kart.yaw);
      const rz = -Math.sin(kart.yaw);

      // Drift tire smoke & sparks
      if (kart.driftDir !== 0 && kart.grounded) {
        const charged = kart.driftCharge >= window.KartPhysics.TUNING.driftChargeThreshold;
        const col = charged ? '#ffd447' : '#e6f5e4';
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
  }

  render(karts, localKartId, dt, nowSec, combat = null) {
    let localKart = null;
    const activeIds = new Set();

    if (combat && Array.isArray(combat.boxes)) {
      const liveBagIds = new Set();
      const positions = [];
      for (const entry of combat.boxes) {
        if (!Array.isArray(entry) || entry.length < 4) continue;
        const [bid, bx, by, bz] = entry;
        liveBagIds.add(bid);
        positions.push({ id: bid, x: bx, y: by, z: bz });
        let bv = this.bagVisuals.get(bid);
        if (!bv) {
          const bg = this.createStashBagMesh(true);
          const isDrop = this.bagDropIds.delete(bid);
          bg.position.set(bx, by + 1.95, bz);
          this.worldGroup.add(bg);
          bv = {
            group: bg,
            bagSpin: bg.userData.bagSpin,
            halo: bg.userData.halo,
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

    // Sync 3D Projectiles (Rocket, Machine Gun, Melon Bomb)
    const activeProjIds = new Set();
    if (combat && Array.isArray(combat.projectiles)) {
      for (const pr of combat.projectiles) {
        activeProjIds.add(pr.id);
        let mesh = this.projMeshes.get(pr.id);
        if (!mesh) {
          if (pr.kind === 0) {
            // Rocket
            mesh = new THREE.Group();
            const body = new THREE.Mesh(
              new THREE.CylinderGeometry(0.35, 0.35, 2.2, 8),
              new THREE.MeshStandardMaterial({ color: '#ff4d4d', roughness: 0.35 })
            );
            body.rotation.x = Math.PI / 2;
            const tip = new THREE.Mesh(
              new THREE.ConeGeometry(0.45, 0.9, 8),
              new THREE.MeshStandardMaterial({ color: '#ffd447', roughness: 0.3 })
            );
            tip.rotation.x = -Math.PI / 2;
            tip.position.z = -1.35;
            mesh.add(body);
            mesh.add(tip);
          } else if (pr.kind === 2) {
            // Melon Bomb
            mesh = new THREE.Group();
            const sph = new THREE.Mesh(
              new THREE.SphereGeometry(0.95, 10, 8),
              new THREE.MeshStandardMaterial({ color: '#38a832', roughness: 0.5 })
            );
            const band = new THREE.Mesh(
              new THREE.TorusGeometry(0.95, 0.14, 6, 12),
              new THREE.MeshBasicMaterial({ color: '#ffd447' })
            );
            mesh.add(sph);
            mesh.add(band);
          } else {
            // Acorn Gatling bullet
            mesh = new THREE.Mesh(
              new THREE.SphereGeometry(0.38, 6, 6),
              new THREE.MeshBasicMaterial({ color: '#ffe066' })
            );
          }
          this.scene.add(mesh);
          this.projMeshes.set(pr.id, mesh);
        }
        mesh.position.set(pr.x, pr.y, pr.z);
        mesh.rotation.y = pr.yaw || 0;
        if (pr.kind === 2) mesh.rotation.x += dt * 10;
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
          const disc = new THREE.Mesh(
            new THREE.CylinderGeometry(1.2, 1.45, 0.55, 10),
            new THREE.MeshStandardMaterial({ color: '#6b3fa0', roughness: 0.55 })
          );
          disc.position.y = 0.28;
          const beacon = new THREE.Mesh(
            new THREE.SphereGeometry(0.45, 8, 6),
            new THREE.MeshBasicMaterial({ color: '#ff3d7f' })
          );
          beacon.position.y = 0.65;
          mesh.add(disc);
          mesh.add(beacon);
          this.scene.add(mesh);
          this.mineMeshes.set(mn.id, mesh);
        }
        mesh.position.set(mn.x, mn.y, mn.z);
        const blink = mn.armed && Math.sin(nowSec * 14) > 0;
        mesh.children[1].material.color.set(blink ? '#ffd447' : '#ff3d7f');
      }
    }
    for (const [id, mesh] of this.mineMeshes.entries()) {
      if (!activeMineIds.has(id)) {
        this.scene.remove(mesh);
        this.disposeObject3D(mesh);
        this.mineMeshes.delete(id);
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

      vis.root.position.set(k.x, k.y, k.z);
      vis.root.rotation.y = k.yaw;
      vis.body.rotation.x = k.pitch || 0;
      vis.body.rotation.z = k.roll || 0;

      for (const fp of vis.frontPivots) {
        fp.rotation.y = k.steerAngle || 0;
      }
      for (const wm of vis.wheelMeshes) {
        wm.rotation.x = -(k.wheelSpin || 0);
      }
      vis.steerWheel.rotation.z = (k.steerAngle || 0) * 1.5;

      const boosting = (k.boostTimer || 0) > 0;
      for (const fc of vis.flameCones) {
        fc.visible = boosting;
        if (boosting) {
          fc.scale.set(1, 0.85 + Math.sin(nowSec * 36) * 0.28, 1);
        }
      }

      // Ground shadow under kart (tracks ground, ramps, upper decks & bridge)
      let shadowY = 0.06;
      for (const s of this.mapDef.solids) {
        if (k.x >= s.x0 && k.x <= s.x1 && k.z >= s.z0 && k.z <= s.z1 && k.y >= s.y1 - 1.5) {
          shadowY = Math.max(shadowY, s.y1 + 0.06);
        }
      }
      for (const r of this.mapDef.ramps) {
        if (k.x >= r.x0 && k.x <= r.x1 && k.z >= r.z0 && k.z <= r.z1) {
          const ry = window.KartPhysics.getRampHeight(r, k.x, k.z);
          if (k.y >= ry - 1.5) shadowY = Math.max(shadowY, ry + 0.06);
        }
      }
      vis.shadowDisc.position.set(k.x, shadowY, k.z);
      const heightAbove = Math.max(0, k.y - shadowY);
      const sScale = Math.max(0.45, 1 - heightAbove * 0.035);
      vis.shadowDisc.scale.setScalar(sScale);
      vis.shadowDisc.material.opacity = Math.max(0.14, 0.38 - heightAbove * 0.015);
    }

    // Remove visuals for disconnected/left players
    for (const [id, vis] of this.kartVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(vis.root);
        this.scene.remove(vis.shadowDisc);
        this.kartVisuals.delete(id);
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
    const toMx = (x) => ((x + map.halfW) / (map.halfW * 2)) * (mw - 12) + 6;
    const toMz = (z) => ((z + map.halfD) / (map.halfD * 2)) * (mh - 12) + 6;
    const scX = (mw - 12) / (map.halfW * 2);
    const scZ = (mh - 12) / (map.halfD * 2);

    ctx.clearRect(0, 0, mw, mh);
    ctx.fillStyle = map.wallColor || '#0e2813';
    ctx.fillRect(0, 0, mw, mh);

    // Lower arena footprint matching theme palette & rounded outer corners
    const mcr = (map.cornerRadius || 0) * scX;
    ctx.fillStyle = map.groundA || '#1f5a2a';
    if (mcr > 1) {
      ctx.beginPath();
      ctx.roundRect(6, 6, mw - 12, mh - 12, mcr);
      ctx.fill();
    } else {
      ctx.fillRect(6, 6, mw - 12, mh - 12);
    }

    // Upper plateaus, bridge & rounded pillars
    for (const s of map.solids) {
      if (s.kind === 'rail') continue;
      ctx.fillStyle = s.kind === 'bridge' || s.kind === 'tunnel_roof'
        ? (map.deckColor || '#5dc742')
        : s.kind === 'plateau'
          ? (map.groundB || '#43a339')
          : s.kind === 'pillar'
            ? (map.bridgeColor || '#9c7853')
            : (map.trimColor || '#d98a38');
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

    // Ramps
    ctx.fillStyle = '#ffd447';
    for (const r of map.ramps) {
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
        if (ch.geometry) ch.geometry.dispose();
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
