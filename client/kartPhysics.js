// Shared 3D Arena Map Definitions & Deterministic Arcade Kart Physics
// Used by both the browser client (prediction/Phase 1 solo) and Node server (Phase 2+).

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KartPhysics = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const KART_RADIUS = 2.0;
  const KART_HEIGHT = 2.4;
  const GRAVITY = 68;

  const WEAPONS_3D = [
    { id: 'disco', name: 'Disco Bomb', tag: 'DISCO', color: '#ff4de3', ammo: 1, cooldown: 0.45 },
    { id: 'bees', name: 'Bee Swarm', tag: 'BEES', color: '#ffd447', ammo: 1, cooldown: 0.45 },
    { id: 'glove', name: 'Boxing Glove', tag: 'GLOVE', color: '#ff4757', ammo: 1, cooldown: 0.45 },
    { id: 'cloud', name: 'Thunder Cloud', tag: 'ZAP', color: '#5ce1ff', ammo: 1, cooldown: 0.45 },
    { id: 'freeze', name: 'Freeze Bubble', tag: 'FREEZE', color: '#7ef9ff', ammo: 1, cooldown: 0.45 },
    { id: 'hammer', name: 'Mega Hammer', tag: 'SMASH', color: '#ff9436', ammo: 1, cooldown: 0.5 },
    { id: 'puff_rocket', name: 'Puff Rocket', tag: 'PUFF', color: '#f4e9be', ammo: 1, cooldown: 0.45 }
  ];

  const TUNING = {
    maxSpeed: 54,
    reverseMaxSpeed: 22,
    boostSpeedBonus: 26,
    accel: 64,
    brakeAccel: 78,
    reverseAccel: 44,
    drag: 2.2,
    airDrag: 0.45,
    turnRate: 2.35,
    driftTurnMult: 1.48,
    driftGrip: 0.92,
    normalGrip: 7.5,
    hopVy: 18,
    jumpPadVy: 44,
    boostDuration: 1.5,
    miniBoostDuration: 1.05,
    driftChargeThreshold: 0.75
  };

  // All 6 3D Battle Arena Maps (~360 x 240 units => ~5x area of original 1600x900)
  // Every map has two height levels (y=0, y=10), ramps, bridges, tunnels, jump pads, boost pads,
  // 12 mystery boxes, solid 3D collisions, and signature zones/hazards.
  const MAPS_3D = {
    grove: {
      id: 'grove',
      name: 'Emerald Sunburst',
      shape: 'oval',
      halfW: 175,
      halfD: 128,
      cornerRadius: 0,
      deckY: 7.5,
      skyTop: '#26a9e0',
      skyBottom: '#c2f59e',
      fogColor: '#90dc8b',
      groundA: '#2f993c',
      groundB: '#44b84e',
      ringRoadColor: '#3aa845',
      deckColor: '#7be358',
      wallColor: '#255c34',
      sideColor: '#569c65',
      bridgeColor: '#a87d47',
      trimColor: '#ffd447',
      scenery: 'trees',
      solids: [
        // Elevated Circular Central Sunburst Plaza (smooth 360-degree disc, no corners or dead ends)
        { shape: 'circle', cx: 0, cz: 0, r: 44, y0: 0, y1: 7.5, kind: 'plateau' },
        // Fun Centre Landmark: Emerald Sunburst Golden Totem (smooth round column on plaza)
        { shape: 'circle', cx: 0, cz: 0, r: 7.5, y0: 7.5, y1: 21, kind: 'landmark' }
      ],
      ramps: [
        // Wide smooth skate-park ramps climbing from West & East ring road up onto the Central Plaza
        { x0: -82, x1: -40, z0: -14, z1: 14, dir: 'x+', yStart: 0, yEnd: 7.5, curve: 'skate' },
        { x0: 40, x1: 82, z0: -14, z1: 14, dir: 'x-', yStart: 0, yEnd: 7.5, curve: 'skate' }
      ],
      jumpPads: [
        // North & South launch pads clear of the smooth 18-unit plaza hill toe
        { x: 0, y: 0, z: -71, r: 7.0, vy: 43, boostForward: 24 },
        { x: 0, y: 0, z: 71, r: 7.0, vy: 43, boostForward: 24 }
      ],
      boostPads: [
        // Fast Ring Road pads + 2 curved shortcut speed pads
        { x: 0, y: 0, z: -102, r: 6.8 },
        { x: 0, y: 0, z: 102, r: 6.8 },
        { x: -138, y: 0, z: 0, r: 6.8 },
        { x: 138, y: 0, z: 0, r: 6.8 },
        { x: -72, y: 0, z: -62, r: 6.2 },
        { x: 72, y: 0, z: 62, r: 6.2 },
        { x: -24, y: 7.5, z: 0, r: 6.0 },
        { x: 24, y: 7.5, z: 0, r: 6.0 }
      ],
      zones: [],
      spawns: [
        { x: 0, y: 0, z: 92, yaw: 0 },
        { x: 0, y: 0, z: -92, yaw: Math.PI },
        { x: -124, y: 0, z: 0, yaw: -Math.PI / 2 },
        { x: 124, y: 0, z: 0, yaw: Math.PI / 2 },
        { x: 0, y: 7.5, z: 24, yaw: 0 }
      ],
      mysteryBoxes: [
        { x: -24, y: 7.5, z: -16 },
        { x: 24, y: 7.5, z: 16 },
        { x: 0, y: 7.5, z: -26 },
        { x: 0, y: 7.5, z: 26 },
        { x: -104, y: 0, z: -56 },
        { x: 104, y: 0, z: -56 },
        { x: -104, y: 0, z: 56 },
        { x: 104, y: 0, z: 56 },
        { x: -140, y: 0, z: -32 },
        { x: 140, y: 0, z: 32 },
        { x: -58, y: 0, z: 86 },
        { x: 58, y: 0, z: -86 }
      ]
    },

    ruins: {
      id: 'ruins',
      name: 'Temple Oasis',
      shape: 'oval',
      halfW: 178,
      halfD: 126,
      cornerRadius: 0,
      deckY: 8.0,
      skyTop: '#1f9de0',
      skyBottom: '#ffe3a8',
      fogColor: '#ebd094',
      groundA: '#c7a659',
      groundB: '#d6b86e',
      ringRoadColor: '#d1b062',
      deckColor: '#f0dc9e',
      wallColor: '#695534',
      sideColor: '#9e854c',
      trimColor: '#5ce6a0',
      scenery: 'obelisks',
      solids: [
        // Elevated Circular Sun-Temple Plaza
        { shape: 'circle', cx: 0, cz: 0, r: 44, y0: 0, y1: 8.0, kind: 'plateau' },
        // Center Oasis Sun Obelisk Landmark
        { shape: 'circle', cx: 0, cz: 0, r: 8.0, y0: 8.0, y1: 23, kind: 'landmark' }
      ],
      ramps: [
        // Smooth skate-park ramps climbing North & South onto the Sun Plaza
        { x0: -15, x1: 15, z0: -84, z1: -40, dir: 'z+', yStart: 0, yEnd: 8.0, curve: 'skate' },
        { x0: -15, x1: 15, z0: 40, z1: 84, dir: 'z-', yStart: 0, yEnd: 8.0, curve: 'skate' }
      ],
      jumpPads: [
        { x: -71, y: 0, z: 0, r: 7.0, vy: 44, boostForward: 24 },
        { x: 71, y: 0, z: 0, r: 7.0, vy: 44, boostForward: 24 }
      ],
      boostPads: [
        { x: 0, y: 0, z: -102, r: 6.8 },
        { x: 0, y: 0, z: 102, r: 6.8 },
        { x: -140, y: 0, z: 0, r: 6.8 },
        { x: 140, y: 0, z: 0, r: 6.8 },
        { x: -24, y: 8.0, z: 0, r: 6.2 },
        { x: 24, y: 8.0, z: 0, r: 6.2 }
      ],
      zones: [
        { type: 'heal', x: -116, y: 0, z: 0, r: 14 },
        { type: 'heal', x: 116, y: 0, z: 0, r: 14 }
      ],
      spawns: [
        { x: 0, y: 0, z: 94, yaw: 0 },
        { x: 0, y: 0, z: -94, yaw: Math.PI },
        { x: -124, y: 0, z: 36, yaw: -Math.PI / 2 },
        { x: 124, y: 0, z: -36, yaw: Math.PI / 2 },
        { x: 0, y: 8.0, z: 24, yaw: 0 }
      ],
      mysteryBoxes: [
        { x: -24, y: 8.0, z: -16 },
        { x: 24, y: 8.0, z: 16 },
        { x: -102, y: 0, z: -56 },
        { x: 102, y: 0, z: -56 },
        { x: -102, y: 0, z: 56 },
        { x: 102, y: 0, z: 56 },
        { x: -140, y: 0, z: 32 },
        { x: 140, y: 0, z: -32 }
      ]
    },

    maze: {
      id: 'maze',
      name: 'Mushroom Hedge',
      shape: 'oval',
      halfW: 175,
      halfD: 128,
      cornerRadius: 0,
      deckY: 8.0,
      skyTop: '#2cb3e8',
      skyBottom: '#d4ffba',
      fogColor: '#9ce6a6',
      groundA: '#206329',
      groundB: '#2b7d36',
      ringRoadColor: '#25702f',
      deckColor: '#85eb63',
      wallColor: '#133b19',
      sideColor: '#368742',
      trimColor: '#ff4d79',
      scenery: 'mushrooms',
      solids: [
        // Circular Central Mushroom Fairy Ring Plateau
        { shape: 'circle', cx: 0, cz: 0, r: 44, y0: 0, y1: 8.0, kind: 'plateau' },
        // Giant Toadstool Spire Center Landmark
        { shape: 'circle', cx: 0, cz: 0, r: 8.0, y0: 8.0, y1: 23, kind: 'landmark' }
      ],
      ramps: [
        // Wide smooth skate-park ramps climbing from West & East onto the Fairy Plaza
        { x0: -84, x1: -40, z0: -15, z1: 15, dir: 'x+', yStart: 0, yEnd: 8.0, curve: 'skate' },
        { x0: 40, x1: 84, z0: -15, z1: 15, dir: 'x-', yStart: 0, yEnd: 8.0, curve: 'skate' }
      ],
      jumpPads: [
        { x: 0, y: 0, z: -71, r: 7.0, vy: 44, boostForward: 24 },
        { x: 0, y: 0, z: 71, r: 7.0, vy: 44, boostForward: 24 }
      ],
      boostPads: [
        { x: 0, y: 0, z: -102, r: 6.8 },
        { x: 0, y: 0, z: 102, r: 6.8 },
        { x: 0, y: 8.0, z: -24, r: 6.0 },
        { x: 0, y: 8.0, z: 24, r: 6.0 },
        { x: -72, y: 0, z: -62, r: 6.2 },
        { x: 72, y: 0, z: 62, r: 6.2 }
      ],
      zones: [
        { type: 'portal', x: -146, y: 0, z: 0, r: 9.5, tx: 132, ty: 0, tz: 0 },
        { type: 'portal', x: 146, y: 0, z: 0, r: 9.5, tx: -132, ty: 0, tz: 0 }
      ],
      spawns: [
        { x: 0, y: 0, z: 92, yaw: 0 },
        { x: 0, y: 0, z: -92, yaw: Math.PI },
        { x: -116, y: 0, z: 42, yaw: -Math.PI / 2 },
        { x: 116, y: 0, z: -42, yaw: Math.PI / 2 },
        { x: 24, y: 8.0, z: 0, yaw: Math.PI / 2 }
      ],
      mysteryBoxes: [
        { x: -24, y: 8.0, z: -16 },
        { x: 24, y: 8.0, z: 16 },
        { x: -104, y: 0, z: -56 },
        { x: 104, y: 0, z: -56 },
        { x: -104, y: 0, z: 56 },
        { x: 104, y: 0, z: 56 },
        { x: -58, y: 0, z: 88 },
        { x: 58, y: 0, z: -88 }
      ]
    },

    swamp: {
      id: 'swamp',
      name: 'Toxic Bayou',
      shape: 'oval',
      halfW: 176,
      halfD: 126,
      cornerRadius: 0,
      deckY: 7.5,
      skyTop: '#1e6e75',
      skyBottom: '#b2ed93',
      fogColor: '#6db577',
      groundA: '#1c4f2e',
      groundB: '#25633a',
      ringRoadColor: '#215934',
      deckColor: '#966a42',
      wallColor: '#2a2117',
      sideColor: '#5e432b',
      trimColor: '#b8ff47',
      scenery: 'cypress',
      solids: [
        // Central Bayou Timber Raft Deck
        { shape: 'circle', cx: 0, cz: 0, r: 44, y0: 0, y1: 7.5, kind: 'plateau' },
        // Center Bayou Cauldron Landmark
        { shape: 'circle', cx: 0, cz: 0, r: 7.8, y0: 7.5, y1: 21, kind: 'landmark' }
      ],
      ramps: [
        { x0: -15, x1: 15, z0: -82, z1: -40, dir: 'z+', yStart: 0, yEnd: 7.5, curve: 'skate' },
        { x0: -15, x1: 15, z0: 40, z1: 82, dir: 'z-', yStart: 0, yEnd: 7.5, curve: 'skate' }
      ],
      jumpPads: [
        { x: -71, y: 0, z: 0, r: 7.0, vy: 44, boostForward: 24 },
        { x: 71, y: 0, z: 0, r: 7.0, vy: 44, boostForward: 24 }
      ],
      boostPads: [
        { x: 0, y: 0, z: -102, r: 6.8 },
        { x: 0, y: 0, z: 102, r: 6.8 },
        { x: -138, y: 0, z: 0, r: 6.8 },
        { x: 138, y: 0, z: 0, r: 6.8 },
        { x: -24, y: 7.5, z: 0, r: 6.0 },
        { x: 24, y: 7.5, z: 0, r: 6.0 }
      ],
      zones: [
        { type: 'hazard', sub: 'acid', x: -64, y: 0, z: -58, r: 14, dmg: 12, bounceVy: 8 },
        { type: 'hazard', sub: 'acid', x: 64, y: 0, z: 58, r: 14, dmg: 12, bounceVy: 8 },
        { type: 'hazard', sub: 'acid', x: -64, y: 0, z: 58, r: 14, dmg: 12, bounceVy: 8 },
        { type: 'hazard', sub: 'acid', x: 64, y: 0, z: -58, r: 14, dmg: 12, bounceVy: 8 }
      ],
      spawns: [
        { x: 0, y: 0, z: 94, yaw: 0 },
        { x: 0, y: 0, z: -94, yaw: Math.PI },
        { x: -124, y: 0, z: 0, yaw: -Math.PI / 2 },
        { x: 124, y: 0, z: 0, yaw: Math.PI / 2 },
        { x: 0, y: 7.5, z: 24, yaw: 0 }
      ],
      mysteryBoxes: [
        { x: -24, y: 7.5, z: -16 },
        { x: 24, y: 7.5, z: 16 },
        { x: -104, y: 0, z: 0 },
        { x: 104, y: 0, z: 0 },
        { x: -34, y: 0, z: -90 },
        { x: 34, y: 0, z: 90 },
        { x: -140, y: 0, z: -32 },
        { x: 140, y: 0, z: 32 }
      ]
    },

    cyber: {
      id: 'cyber',
      name: 'Neon Reactor',
      shape: 'oval',
      halfW: 178,
      halfD: 128,
      cornerRadius: 0,
      deckY: 8.0,
      skyTop: '#0d354f',
      skyBottom: '#42f5b3',
      fogColor: '#1b7a6b',
      groundA: '#0c2e29',
      groundB: '#13423b',
      ringRoadColor: '#113a34',
      deckColor: '#1ce0af',
      wallColor: '#0a211e',
      sideColor: '#145248',
      trimColor: '#7fe0d0',
      scenery: 'pylons',
      solids: [
        // Central Circular Neon Reactor Disc
        { shape: 'circle', cx: 0, cz: 0, r: 45, y0: 0, y1: 8.0, kind: 'plateau' },
        // Center Core Reactor Beacon Landmark
        { shape: 'circle', cx: 0, cz: 0, r: 8.2, y0: 8.0, y1: 23, kind: 'landmark' }
      ],
      ramps: [
        { x0: -86, x1: -41, z0: -15, z1: 15, dir: 'x+', yStart: 0, yEnd: 8.0, curve: 'skate' },
        { x0: 41, x1: 86, z0: -15, z1: 15, dir: 'x-', yStart: 0, yEnd: 8.0, curve: 'skate' }
      ],
      jumpPads: [
        { x: 0, y: 0, z: -72, r: 7.0, vy: 45, boostForward: 25 },
        { x: 0, y: 0, z: 72, r: 7.0, vy: 45, boostForward: 25 }
      ],
      boostPads: [
        { x: -140, y: 0, z: 0, r: 6.8 },
        { x: 140, y: 0, z: 0, r: 6.8 },
        { x: -72, y: 0, z: -62, r: 6.4 },
        { x: 72, y: 0, z: 62, r: 6.4 },
        { x: -24, y: 8.0, z: 0, r: 6.2 },
        { x: 24, y: 8.0, z: 0, r: 6.2 }
      ],
      zones: [
        { type: 'portal', x: 0, y: 0, z: -102, r: 9.5, tx: 0, ty: 0, tz: 88 },
        { type: 'portal', x: 0, y: 0, z: 102, r: 9.5, tx: 0, ty: 0, tz: -88 }
      ],
      spawns: [
        { x: -38, y: 0, z: 88, yaw: 0 },
        { x: 38, y: 0, z: -88, yaw: Math.PI },
        { x: -124, y: 0, z: 0, yaw: -Math.PI / 2 },
        { x: 124, y: 0, z: 0, yaw: Math.PI / 2 },
        { x: 0, y: 8.0, z: 24, yaw: 0 }
      ],
      mysteryBoxes: [
        { x: -24, y: 8.0, z: -16 },
        { x: 24, y: 8.0, z: 16 },
        { x: -104, y: 0, z: -56 },
        { x: 104, y: 0, z: -56 },
        { x: -104, y: 0, z: 56 },
        { x: 104, y: 0, z: 56 },
        { x: -140, y: 0, z: -34 },
        { x: 140, y: 0, z: 34 }
      ]
    },

    volcano: {
      id: 'volcano',
      name: 'Magma Crater',
      shape: 'oval',
      halfW: 176,
      halfD: 128,
      cornerRadius: 0,
      deckY: 8.0,
      skyTop: '#691f2e',
      skyBottom: '#ffa154',
      fogColor: '#b8573c',
      groundA: '#402528',
      groundB: '#543236',
      ringRoadColor: '#4a2b2f',
      deckColor: '#965b5f',
      wallColor: '#291a1c',
      sideColor: '#663c40',
      trimColor: '#ff7b3b',
      scenery: 'spires',
      solids: [
        // Central Circular Caldera Rim Plateau
        { shape: 'circle', cx: 0, cz: 0, r: 44, y0: 0, y1: 8.0, kind: 'plateau' },
        // Center Volcanic Crystal Spire Landmark
        { shape: 'circle', cx: 0, cz: 0, r: 8.0, y0: 8.0, y1: 23, kind: 'landmark' }
      ],
      ramps: [
        { x0: -84, x1: -40, z0: -15, z1: 15, dir: 'x+', yStart: 0, yEnd: 8.0, curve: 'skate' },
        { x0: 40, x1: 84, z0: -15, z1: 15, dir: 'x-', yStart: 0, yEnd: 8.0, curve: 'skate' }
      ],
      jumpPads: [
        { x: 0, y: 0, z: -71, r: 7.0, vy: 45, boostForward: 24 },
        { x: 0, y: 0, z: 71, r: 7.0, vy: 45, boostForward: 24 }
      ],
      boostPads: [
        { x: 0, y: 0, z: 102, r: 6.8 },
        { x: -138, y: 0, z: 0, r: 6.8 },
        { x: 138, y: 0, z: 0, r: 6.8 },
        { x: -24, y: 8.0, z: 0, r: 6.2 },
        { x: 24, y: 8.0, z: 0, r: 6.2 }
      ],
      zones: [
        { type: 'hazard', sub: 'lava', x: -62, y: 0, z: 62, r: 15, dmg: 16, bounceVy: 24 },
        { type: 'hazard', sub: 'lava', x: 62, y: 0, z: -62, r: 15, dmg: 16, bounceVy: 24 },
        { type: 'heal', x: 0, y: 0, z: -96, r: 12 }
      ],
      spawns: [
        { x: 0, y: 0, z: 92, yaw: 0 },
        { x: 34, y: 0, z: -92, yaw: Math.PI },
        { x: -124, y: 0, z: 0, yaw: -Math.PI / 2 },
        { x: 124, y: 0, z: 0, yaw: Math.PI / 2 },
        { x: 0, y: 8.0, z: 24, yaw: 0 }
      ],
      mysteryBoxes: [
        { x: -24, y: 8.0, z: -16 },
        { x: 24, y: 8.0, z: 16 },
        { x: -104, y: 0, z: -56 },
        { x: 104, y: 0, z: 56 },
        { x: -140, y: 0, z: 32 },
        { x: 140, y: 0, z: -32 },
        { x: -58, y: 0, z: -86 },
        { x: 58, y: 0, z: 86 }
      ]
    }
  };

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function normalizeAngle(a) {
    let res = a % (Math.PI * 2);
    if (res > Math.PI) res -= Math.PI * 2;
    if (res < -Math.PI) res += Math.PI * 2;
    return res;
  }

  const HILL_SKIRT_W = 18.0;

  function getHillSlopeRatio(u) {
    if (u <= 0) return 1;
    if (u >= 1) return 0;
    const fCut = 0.22;
    const denom = 1 - fCut;
    if (u <= fCut) {
      return 1 - (u * u) / (2 * fCut * denom);
    }
    if (u >= 1 - fCut) {
      const v = 1 - u;
      return (v * v) / (2 * fCut * denom);
    }
    return 1 - (u - 0.5 * fCut) / denom;
  }

  function getRampParam(ramp, x, z) {
    if (ramp.dir === 'z+') return clamp((z - ramp.z0) / (ramp.z1 - ramp.z0), 0, 1);
    if (ramp.dir === 'z-') return clamp((ramp.z1 - z) / (ramp.z1 - ramp.z0), 0, 1);
    if (ramp.dir === 'x+') return clamp((x - ramp.x0) / (ramp.x1 - ramp.x0), 0, 1);
    return clamp((ramp.x1 - x) / (ramp.x1 - ramp.x0), 0, 1);
  }

  function getRampHeight(ramp, x, z) {
    const t = getRampParam(ramp, x, z);
    const shaped = ramp.curve === 'skate' ? (t * t * (3 - 2 * t)) : t;
    return ramp.yStart + shaped * (ramp.yEnd - ramp.yStart);
  }

  function getRampSlopedHeight(ramp, x, z) {
    const sw = ramp.sideSkirtW || HILL_SKIRT_W;
    if (ramp.dir === 'z+' || ramp.dir === 'z-') {
      if (z < ramp.z0 - 0.3 || z > ramp.z1 + 0.3) return null;
      const sideDist = x < ramp.x0 ? ramp.x0 - x : x > ramp.x1 ? x - ramp.x1 : 0;
      if (sideDist > sw) return null;
      const hTop = getRampHeight(ramp, x, z);
      return ramp.yStart + (hTop - ramp.yStart) * getHillSlopeRatio(sideDist / sw);
    }
    if (x < ramp.x0 - 0.3 || x > ramp.x1 + 0.3) return null;
    const sideDist = z < ramp.z0 ? ramp.z0 - z : z > ramp.z1 ? z - ramp.z1 : 0;
    if (sideDist > sw) return null;
    const hTop = getRampHeight(ramp, x, z);
    return ramp.yStart + (hTop - ramp.yStart) * getHillSlopeRatio(sideDist / sw);
  }

  function getPlateauSlopedHeight(s, x, z) {
    if (s.kind !== 'plateau') return null;
    const sw = s.skirtW || HILL_SKIRT_W;
    if (s.shape === 'circle') {
      const d = Math.hypot(x - s.cx, z - s.cz);
      if (d <= s.r) return s.y1;
      if (d <= s.r + sw) {
        return s.y0 + (s.y1 - s.y0) * getHillSlopeRatio((d - s.r) / sw);
      }
      return null;
    }
    const dx = x < s.x0 ? s.x0 - x : x > s.x1 ? x - s.x1 : 0;
    const dz = z < s.z0 ? s.z0 - z : z > s.z1 ? z - s.z1 : 0;
    const dist = Math.hypot(dx, dz);
    if (dist <= sw) {
      return s.y0 + (s.y1 - s.y0) * getHillSlopeRatio(dist / sw);
    }
    return null;
  }

  function getRampPitch(ramp, x, z, nfx, nfz) {
    const t = getRampParam(ramp, x, z);
    const dCurveDt = ramp.curve === 'skate' ? (6 * t * (1 - t)) : 1;
    const spanY = ramp.yEnd - ramp.yStart;
    const slopeX = ramp.dir === 'x+'
      ? (spanY * dCurveDt) / (ramp.x1 - ramp.x0)
      : ramp.dir === 'x-'
        ? -(spanY * dCurveDt) / (ramp.x1 - ramp.x0)
        : 0;
    const slopeZ = ramp.dir === 'z+'
      ? (spanY * dCurveDt) / (ramp.z1 - ramp.z0)
      : ramp.dir === 'z-'
        ? -(spanY * dCurveDt) / (ramp.z1 - ramp.z0)
        : 0;
    return Math.atan(nfx * slopeX + nfz * slopeZ);
  }

  function getMap(mapId) {
    return MAPS_3D[mapId] || MAPS_3D.grove;
  }

  function isPointOutsideArena(mapDef, x, z, pad = 0) {
    if (mapDef.shape === 'oval') {
      const rx = Math.max(1, mapDef.halfW - pad);
      const rz = Math.max(1, mapDef.halfD - pad);
      return (x * x) / (rx * rx) + (z * z) / (rz * rz) > 1;
    }
    const cornerR = mapDef.cornerRadius || 0;
    if (cornerR <= 0) {
      return x < -mapDef.halfW + pad || x > mapDef.halfW - pad || z < -mapDef.halfD + pad || z > mapDef.halfD - pad;
    }
    const maxCornerR = Math.max(0.5, cornerR - pad);
    const ix = mapDef.halfW - cornerR;
    const iz = mapDef.halfD - cornerR;
    const ax = Math.abs(x);
    const az = Math.abs(z);
    if (ax <= ix) return az > mapDef.halfD - pad;
    if (az <= iz) return ax > mapDef.halfW - pad;
    const dx = ax - ix;
    const dz = az - iz;
    return (dx * dx + dz * dz) > (maxCornerR * maxCornerR);
  }

  function isPointInSolidFootprint(s, x, z, pad = 0) {
    if (s.shape === 'circle') {
      const r = s.r + pad;
      const dx = x - s.cx;
      const dz = z - s.cz;
      return dx * dx + dz * dz <= r * r;
    }
    const cr = Math.min(s.cornerR || 0, (s.x1 - s.x0) * 0.49, (s.z1 - s.z0) * 0.49);
    if (cr > 0.05) {
      const cx = clamp(x, s.x0 + cr, s.x1 - cr);
      const cz = clamp(z, s.z0 + cr, s.z1 - cr);
      const rTot = cr + pad;
      return (x - cx) ** 2 + (z - cz) ** 2 <= rTot * rTot;
    }
    return x >= s.x0 - pad && x <= s.x1 + pad && z >= s.z0 - pad && z <= s.z1 + pad;
  }

  function getSupportY(mapDef, x, y, z) {
    let supportY = 0;
    const pad = 0.6;
    for (const s of mapDef.solids) {
      if (s.kind === 'plateau') {
        const py = getPlateauSlopedHeight(s, x, z);
        if (py !== null && y >= py - 2.6 && py > supportY) {
          supportY = py;
        }
      } else if (isPointInSolidFootprint(s, x, z, pad)) {
        if (y >= s.y1 - 1.8 && s.y1 > supportY) supportY = s.y1;
      }
    }
    for (const r of mapDef.ramps) {
      const ry = getRampSlopedHeight(r, x, z);
      if (ry !== null && y >= ry - 2.6 && ry > supportY) {
        supportY = ry;
      }
    }
    return supportY;
  }

  function isPointSolid3D(mapDef, x, y, z, pad = 0) {
    if (isPointOutsideArena(mapDef, x, z, pad)) return true;
    if (y < 0) return true;
    for (const s of mapDef.solids) {
      if (s.kind === 'plateau') {
        const py = getPlateauSlopedHeight(s, x, z);
        if (py !== null && y >= s.y0 - pad && y < py - 0.35) return true;
        continue;
      }
      if (y < s.y0 - pad || y > s.y1 + pad) continue;
      if (isPointInSolidFootprint(s, x, z, pad)) return true;
    }
    return false;
  }

  function createKartState(id, name, colorIndex, spawn) {
    const sp = spawn || { x: 0, y: 0, z: 82, yaw: 0 };
    return {
      id,
      name,
      colorIndex,
      x: sp.x,
      y: sp.y,
      z: sp.z,
      yaw: sp.yaw || 0,
      vx: 0,
      vz: 0,
      vy: 0,
      speed: 0,
      steerAngle: 0,
      driftDir: 0, // -1 right, 0 none, +1 left
      driftCharge: 0,
      boostTimer: 0,
      jumpPadCooldown: 0,
      hopCooldown: 0,
      portalCooldown: 0,
      hazardCooldown: 0,
      hazardSlowTimer: 0,
      freezeTimer: 0,
      zoneHealFrac: 0,
      grounded: true,
      airTime: 0,
      wheelSpin: 0,
      pitch: 0,
      roll: 0
    };
  }

  function resolveBoxHorizontal(kart, x0, x1, z0, z1, radius, cornerR = 0) {
    const cr = Math.min(cornerR || 0, (x1 - x0) * 0.49, (z1 - z0) * 0.49);
    const effX0 = x0 + cr;
    const effX1 = x1 - cr;
    const effZ0 = z0 + cr;
    const effZ1 = z1 - cr;
    const effR = radius + cr;

    const cx = clamp(kart.x, effX0, effX1);
    const cz = clamp(kart.z, effZ0, effZ1);
    const dx = kart.x - cx;
    const dz = kart.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= effR * effR) return false;

    let nx = 0;
    let nz = 0;
    if (d2 > 0.00001) {
      const d = Math.sqrt(d2);
      nx = dx / d;
      nz = dz / d;
      kart.x = cx + nx * effR;
      kart.z = cz + nz * effR;
    } else {
      const left = kart.x - effX0;
      const right = effX1 - kart.x;
      const top = kart.z - effZ0;
      const bot = effZ1 - kart.z;
      const m = Math.min(left, right, top, bot);
      if (m === left) {
        kart.x = effX0 - effR;
        nx = -1;
      } else if (m === right) {
        kart.x = effX1 + effR;
        nx = 1;
      } else if (m === top) {
        kart.z = effZ0 - effR;
        nz = -1;
      } else {
        kart.z = effZ1 + effR;
        nz = 1;
      }
    }

    // Slide velocity smoothly along obstacle face / curved wall
    const vn = kart.vx * nx + kart.vz * nz;
    if (vn < 0) {
      kart.vx -= vn * nx * 1.06;
      kart.vz -= vn * nz * 1.06;
    }
    return true;
  }

  function resolveCircleHorizontal(kart, cx, cz, r, kartRadius) {
    const effR = r + kartRadius;
    const dx = kart.x - cx;
    const dz = kart.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= effR * effR) return false;
    let nx = 1;
    let nz = 0;
    if (d2 > 0.00001) {
      const d = Math.sqrt(d2);
      nx = dx / d;
      nz = dz / d;
    }
    kart.x = cx + nx * effR;
    kart.z = cz + nz * effR;
    const vn = kart.vx * nx + kart.vz * nz;
    if (vn < 0) {
      kart.vx -= vn * nx * 1.05;
      kart.vz -= vn * nz * 1.05;
    }
    return true;
  }

  function resolveArenaBoundary(kart, map) {
    if (map.shape === 'oval') {
      const rx = Math.max(4, map.halfW - KART_RADIUS);
      const rz = Math.max(4, map.halfD - KART_RADIUS);
      const nxq = kart.x / rx;
      const nzq = kart.z / rz;
      const s = nxq * nxq + nzq * nzq;
      if (s > 1) {
        const inv = 1 / Math.sqrt(s);
        kart.x *= inv;
        kart.z *= inv;
        // Outward unit normal of ellipse at boundary point
        const gx = kart.x / (rx * rx);
        const gz = kart.z / (rz * rz);
        const glen = Math.hypot(gx, gz) || 1;
        const nx = gx / glen;
        const nz = gz / glen;
        const vn = kart.vx * nx + kart.vz * nz;
        if (vn > 0) {
          kart.vx -= vn * nx * 1.04;
          kart.vz -= vn * nz * 1.04;
        }
      }
      return;
    }
    const cornerR = map.cornerRadius || 0;
    if (cornerR <= 0) {
      const limX = map.halfW - KART_RADIUS;
      const limZ = map.halfD - KART_RADIUS;
      if (kart.x < -limX) {
        kart.x = -limX;
        if (kart.vx < 0) kart.vx *= -0.25;
      } else if (kart.x > limX) {
        kart.x = limX;
        if (kart.vx > 0) kart.vx *= -0.25;
      }
      if (kart.z < -limZ) {
        kart.z = -limZ;
        if (kart.vz < 0) kart.vz *= -0.25;
      } else if (kart.z > limZ) {
        kart.z = limZ;
        if (kart.vz > 0) kart.vz *= -0.25;
      }
      return;
    }

    const ix = map.halfW - cornerR;
    const iz = map.halfD - cornerR;
    const maxR = Math.max(1, cornerR - KART_RADIUS);
    const sx = kart.x >= 0 ? 1 : -1;
    const sz = kart.z >= 0 ? 1 : -1;
    const ax = Math.abs(kart.x);
    const az = Math.abs(kart.z);

    if (ax > ix && az > iz) {
      const cX = sx * ix;
      const cZ = sz * iz;
      const dx = kart.x - cX;
      const dz = kart.z - cZ;
      const d = Math.hypot(dx, dz);
      if (d > maxR && d > 0.0001) {
        const nx = dx / d;
        const nz = dz / d;
        kart.x = cX + nx * maxR;
        kart.z = cZ + nz * maxR;
        const vn = kart.vx * nx + kart.vz * nz;
        if (vn > 0) {
          kart.vx -= vn * nx * 1.04;
          kart.vz -= vn * nz * 1.04;
        }
      }
    } else {
      const limX = map.halfW - KART_RADIUS;
      const limZ = map.halfD - KART_RADIUS;
      if (kart.x < -limX) {
        kart.x = -limX;
        if (kart.vx < 0) kart.vx *= 0.08;
      } else if (kart.x > limX) {
        kart.x = limX;
        if (kart.vx > 0) kart.vx *= 0.08;
      }
      if (kart.z < -limZ) {
        kart.z = -limZ;
        if (kart.vz < 0) kart.vz *= 0.08;
      } else if (kart.z > limZ) {
        kart.z = limZ;
        if (kart.vz > 0) kart.vz *= 0.08;
      }
    }
  }

  function stepKart(kart, input, dt, mapDef) {
    const map = mapDef || MAPS_3D.grove;
    if (kart.freezeTimer > 0) kart.freezeTimer = Math.max(0, kart.freezeTimer - dt);
    const isFrozen = kart.freezeTimer > 0;
    const throttle = isFrozen ? 0 : clamp(Number(input.throttle) || 0, -1, 1);
    const steerIn = isFrozen ? 0.35 : clamp(Number(input.steer) || 0, -1, 1); // +1 left, -1 right
    const wantDrift = isFrozen ? false : Boolean(input.drift);
    const wantJump = isFrozen ? false : Boolean(input.jump);
    if (isFrozen) kart.boostTimer = 0;

    if (kart.boostTimer > 0) kart.boostTimer = Math.max(0, kart.boostTimer - dt);
    if (kart.jumpPadCooldown > 0) kart.jumpPadCooldown = Math.max(0, kart.jumpPadCooldown - dt);
    if (kart.hopCooldown > 0) kart.hopCooldown = Math.max(0, kart.hopCooldown - dt);
    if (kart.portalCooldown > 0) kart.portalCooldown = Math.max(0, kart.portalCooldown - dt);
    if (kart.hazardCooldown > 0) kart.hazardCooldown = Math.max(0, kart.hazardCooldown - dt);
    if (kart.hazardSlowTimer > 0) kart.hazardSlowTimer = Math.max(0, kart.hazardSlowTimer - dt);

    // Forward unit vector: yaw=0 faces North (-Z), +yaw turns Left (-X)
    const fx = -Math.sin(kart.yaw);
    const fz = -Math.cos(kart.yaw);
    const rx = Math.cos(kart.yaw);
    const rz = -Math.sin(kart.yaw);

    let forwardSpeed = kart.vx * fx + kart.vz * fz;
    let lateralSpeed = kart.vx * rx + kart.vz * rz;

    // Hop / jump on Space when grounded
    if (wantJump && kart.grounded && kart.hopCooldown <= 0) {
      kart.vy = TUNING.hopVy;
      kart.grounded = false;
      kart.hopCooldown = 0.5;
    }

    // Drift activation & mini-turbo charge
    const speedMag = Math.abs(forwardSpeed);
    if (wantDrift && kart.grounded && speedMag > 16) {
      if (kart.driftDir === 0 && Math.abs(steerIn) > 0.15) {
        kart.driftDir = steerIn > 0 ? 1 : -1;
        kart.driftCharge = 0;
        // Tiny visual hop feel
        if (kart.hopCooldown <= 0) {
          kart.vy = Math.max(kart.vy, 7.5);
          kart.grounded = false;
          kart.hopCooldown = 0.35;
        }
      }
      if (kart.driftDir !== 0) {
        kart.driftCharge = Math.min(2.0, kart.driftCharge + dt);
      }
    } else {
      if (kart.driftDir !== 0 && kart.driftCharge >= TUNING.driftChargeThreshold) {
        kart.boostTimer = Math.max(kart.boostTimer, TUNING.miniBoostDuration);
        forwardSpeed = Math.max(forwardSpeed, TUNING.maxSpeed + 16);
      }
      kart.driftDir = 0;
      kart.driftCharge = 0;
    }

    // Steering response
    const speedRatio = clamp(speedMag / 14, 0, 1);
    const revSign = forwardSpeed >= -2 ? 1 : -1;
    let effectiveSteer = steerIn;
    let turnRate = TUNING.turnRate;
    if (kart.driftDir !== 0) {
      effectiveSteer = kart.driftDir * 0.65 + steerIn * 0.6;
      turnRate *= TUNING.driftTurnMult;
    }
    const targetSteerAngle = steerIn * 0.45;
    kart.steerAngle += (targetSteerAngle - kart.steerAngle) * Math.min(1, dt * 14);
    kart.yaw = normalizeAngle(kart.yaw + effectiveSteer * turnRate * speedRatio * revSign * dt);

    // Recompute basis after yaw update
    const nfx = -Math.sin(kart.yaw);
    const nfz = -Math.cos(kart.yaw);
    const nrx = Math.cos(kart.yaw);
    const nrz = -Math.sin(kart.yaw);

    // Acceleration / braking / boost
    const slowMult = kart.hazardSlowTimer > 0 ? 0.68 : 1.0;
    const topSpeed = (TUNING.maxSpeed + (kart.boostTimer > 0 ? TUNING.boostSpeedBonus : 0)) * slowMult;
    if (kart.boostTimer > 0) {
      forwardSpeed += (topSpeed - forwardSpeed) * Math.min(1, dt * 4.5);
    } else if (throttle > 0.05) {
      if (forwardSpeed < 0) {
        forwardSpeed += throttle * TUNING.brakeAccel * dt;
      } else {
        forwardSpeed += throttle * TUNING.accel * dt;
      }
      forwardSpeed = Math.min(topSpeed, forwardSpeed);
    } else if (throttle < -0.05) {
      if (forwardSpeed > 2) {
        forwardSpeed += throttle * TUNING.brakeAccel * dt;
      } else {
        forwardSpeed += throttle * TUNING.reverseAccel * dt;
      }
      forwardSpeed = Math.max(-TUNING.reverseMaxSpeed, forwardSpeed);
    } else {
      const drag = kart.grounded ? TUNING.drag : TUNING.airDrag;
      forwardSpeed *= Math.max(0, 1 - drag * dt);
    }

    // Lateral tire grip (lower grip while drifting or frozen inside ice bubble)
    const grip = isFrozen
      ? 1.1
      : kart.grounded
        ? (kart.driftDir !== 0 ? TUNING.driftGrip : TUNING.normalGrip)
        : 0.4;
    lateralSpeed *= Math.max(0, 1 - grip * dt);
    if (kart.driftDir !== 0) {
      lateralSpeed += kart.driftDir * -10 * dt;
    }

    kart.vx = nfx * forwardSpeed + nrx * lateralSpeed;
    kart.vz = nfz * forwardSpeed + nrz * lateralSpeed;

    const wasGrounded = kart.grounded;

    // Integrate horizontal & vertical movement
    kart.x += kart.vx * dt;
    kart.z += kart.vz * dt;
    kart.vy -= GRAVITY * dt;
    kart.y += kart.vy * dt;

    // 1. Arena outer walls (curved rounded boundary if cornerRadius is set)
    resolveArenaBoundary(kart, map);

    // 2. Horizontal collisions ONLY against true vertical obstacles (landmarks, pillars, rails, blocks)
    //    Drivable ramps & raised plateau hill skirts have NO side walls so karts climb from any angle!
    for (const s of map.solids) {
      if (s.kind === 'plateau') continue;
      if (kart.y + 1.25 < s.y1 && kart.y + KART_HEIGHT > s.y0) {
        if (s.shape === 'circle') {
          resolveCircleHorizontal(kart, s.cx, s.cz, s.r, KART_RADIUS);
        } else {
          resolveBoxHorizontal(kart, s.x0, s.x1, s.z0, s.z1, KART_RADIUS, s.cornerR || 0);
        }
      }
    }

    // 3. Support floor & ceiling resolution (hills, ramps, side slopes, upper decks & open underpasses)
    let supportY = 0;
    const pad = 0.65;

    for (const s of map.solids) {
      if (s.kind === 'plateau') {
        const py = getPlateauSlopedHeight(s, kart.x, kart.z);
        if (py !== null && kart.y >= py - 2.8 && py > supportY) {
          supportY = py;
        }
      } else if (isPointInSolidFootprint(s, kart.x, kart.z, pad)) {
        // Upper deck floor
        if (kart.y >= s.y1 - 2.0 && s.y1 > supportY) {
          supportY = s.y1;
        }
        // Tunnel / bridge underside ceiling (keeps tunnels & under-bridge paths open!)
        if (kart.y < s.y0 && kart.y + KART_HEIGHT > s.y0) {
          kart.y = s.y0 - KART_HEIGHT;
          if (kart.vy > 0) kart.vy = 0;
        }
      }
    }

    for (const r of map.ramps) {
      const ry = getRampSlopedHeight(r, kart.x, kart.z);
      if (ry !== null && kart.y >= ry - 2.8 && ry > supportY) {
        supportY = ry;
      }
    }

    // Smooth crest & downhill slope hugging (prevents bouncing on rounded crests & side hills)
    let targetPitch = 0;
    let targetSlopeRoll = 0;
    const canHugSlope = wasGrounded && !wantJump && kart.vy <= 2.2 && kart.jumpPadCooldown <= 0.45 && kart.y > supportY && (kart.y - supportY) <= 1.25;
    if (kart.y <= supportY || canHugSlope) {
      kart.y = supportY;
      if (kart.vy < 0 || canHugSlope) kart.vy = 0;
      kart.grounded = true;
      kart.airTime = 0;

      if (supportY > 0.02) {
        const eps = 1.1;
        const hF = getSupportY(map, kart.x + nfx * eps, kart.y + 1.6, kart.z + nfz * eps);
        const hB = getSupportY(map, kart.x - nfx * eps, kart.y + 1.6, kart.z - nfz * eps);
        const hR = getSupportY(map, kart.x + nrx * eps, kart.y + 1.6, kart.z + nrz * eps);
        const hL = getSupportY(map, kart.x - nrx * eps, kart.y + 1.6, kart.z - nrz * eps);
        if (Math.abs(hF - hB) < 2.4) {
          targetPitch = clamp(Math.atan((hF - hB) / (2 * eps)), -0.58, 0.58);
        }
        if (Math.abs(hR - hL) < 2.4) {
          targetSlopeRoll = clamp(Math.atan((hR - hL) / (2 * eps)), -0.58, 0.58);
        }
      }
    } else {
      kart.grounded = false;
      kart.airTime += dt;
      targetPitch = clamp(kart.vy * 0.012, -0.35, 0.35);
    }

    // 4. Jump Pads & Boost Pads
    let triggeredJumpPad = false;
    if (kart.jumpPadCooldown <= 0) {
      for (const jp of map.jumpPads) {
        const dy = Math.abs(kart.y - jp.y);
        const dx = kart.x - jp.x;
        const dz = kart.z - jp.z;
        if (dy < 2.5 && dx * dx + dz * dz <= (jp.r + 1.0) * (jp.r + 1.0)) {
          kart.vy = jp.vy;
          kart.grounded = false;
          kart.jumpPadCooldown = 0.6;
          kart.vx += nfx * jp.boostForward;
          kart.vz += nfz * jp.boostForward;
          triggeredJumpPad = true;
          break;
        }
      }
    }

    let triggeredBoostPad = false;
    for (const bp of map.boostPads) {
      const dy = Math.abs(kart.y - bp.y);
      const dx = kart.x - bp.x;
      const dz = kart.z - bp.z;
      if (dy < 2.2 && dx * dx + dz * dz <= (bp.r + 1.0) * (bp.r + 1.0)) {
        if (kart.boostTimer < 0.8) triggeredBoostPad = true;
        kart.boostTimer = Math.max(kart.boostTimer, TUNING.boostDuration);
        break;
      }
    }

    kart.speed = kart.vx * nfx + kart.vz * nfz;
    kart.wheelSpin += kart.speed * dt * 1.4;
    kart.pitch += (targetPitch - kart.pitch) * Math.min(1, dt * 14);
    const leanRoll = (kart.driftDir !== 0 ? kart.driftDir * 0.14 : steerIn * 0.07) * speedRatio;
    const targetRoll = clamp(targetSlopeRoll + leanRoll, -0.62, 0.62);
    kart.roll += (targetRoll - kart.roll) * Math.min(1, dt * 12);

    return { triggeredJumpPad, triggeredBoostPad };
  }

  return {
    KART_RADIUS,
    KART_HEIGHT,
    GRAVITY,
    HILL_SKIRT_W,
    TUNING,
    WEAPONS_3D,
    MAPS_3D,
    getMap,
    getHillSlopeRatio,
    getRampHeight,
    getRampSlopedHeight,
    getPlateauSlopedHeight,
    getSupportY,
    isPointOutsideArena,
    isPointSolid3D,
    createKartState,
    stepKart
  };
});
