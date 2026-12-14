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
    { id: 'rocket', name: 'Boom Rocket', tag: 'RKT', color: '#ff5c5c', ammo: 1, cooldown: 0.4 },
    { id: 'mg', name: 'Acorn Gatling', tag: 'MG', color: '#ffd447', ammo: 12, cooldown: 0.11 },
    { id: 'mine', name: 'Spore Mine', tag: 'MINE', color: '#b07cff', ammo: 2, cooldown: 0.45 },
    { id: 'bomb', name: 'Melon Bomb', tag: 'BOMB', color: '#6ee447', ammo: 1, cooldown: 0.4 },
    { id: 'shield', name: 'Leaf Dome', tag: 'SHD', color: '#7fe0d0', ammo: 1, cooldown: 0.3 },
    { id: 'boost', name: 'Nitro Surge', tag: 'NITRO', color: '#ff8a3d', ammo: 2, cooldown: 0.6 }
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
      halfW: 180,
      halfD: 120,
      cornerRadius: 34,
      deckY: 10,
      skyTop: '#26a9e0',
      skyBottom: '#c2f59e',
      fogColor: '#90dc8b',
      groundA: '#329e40',
      groundB: '#44b84e',
      deckColor: '#7be358',
      wallColor: '#2c6b3d',
      sideColor: '#569c65',
      bridgeColor: '#a87d47',
      trimColor: '#ffd447',
      scenery: 'trees',
      solids: [
        // Rounded Elevated Terraces & Tunnel Underpasses
        { x0: -148, x1: -68, z0: -64, z1: -16, y0: 0, y1: 10, kind: 'plateau', cornerR: 8 },
        { x0: -148, x1: -68, z0: 16, z1: 64, y0: 0, y1: 10, kind: 'plateau', cornerR: 8 },
        { x0: -148, x1: -68, z0: -16, z1: 16, y0: 8.0, y1: 10, kind: 'tunnel_roof', cornerR: 0 },
        { x0: 68, x1: 148, z0: -64, z1: -16, y0: 0, y1: 10, kind: 'plateau', cornerR: 8 },
        { x0: 68, x1: 148, z0: 16, z1: 64, y0: 0, y1: 10, kind: 'plateau', cornerR: 8 },
        { x0: 68, x1: 148, z0: -16, z1: 16, y0: 8.0, y1: 10, kind: 'tunnel_roof', cornerR: 0 },
        // Seamless Bridge Span (matches y0: 8.0, y1: 10 of tunnel roofs)
        { x0: -68, x1: 68, z0: -16, z1: 16, y0: 8.0, y1: 10, kind: 'bridge', cornerR: 0 },
        // R1-R4 Bridge Side Rails (soft rounded caps)
        { x0: -66, x1: -18, z0: -16, z1: -14.2, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: 18, x1: 66, z0: -16, z1: -14.2, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: -66, x1: -18, z0: 14.2, z1: 16, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: 18, x1: 66, z0: 14.2, z1: 16, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        // R5-R16 Terrace Edge Rails (trimmed cleanly clear of ramp openings & rounded corners)
        { x0: -142, x1: -126, z0: -64, z1: -62.2, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: -90, x1: -72, z0: -64, z1: -62.2, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: -142, x1: -126, z0: 62.2, z1: 64, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: -90, x1: -72, z0: 62.2, z1: 64, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: -148, x1: -146.2, z0: -56, z1: -20, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: -148, x1: -146.2, z0: 20, z1: 56, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: 72, x1: 90, z0: -64, z1: -62.2, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: 126, x1: 142, z0: -64, z1: -62.2, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: 72, x1: 90, z0: 62.2, z1: 64, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: 126, x1: 142, z0: 62.2, z1: 64, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: 146.2, x1: 148, z0: -56, z1: -20, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        { x0: 146.2, x1: 148, z0: 20, z1: 56, y0: 10, y1: 12.0, kind: 'rail', cornerR: 0.9 },
        // P1-P4 Smooth Round Support Columns under Bridge (gliding circular collision)
        { x0: -37, x1: -29, z0: -16, z1: -10, y0: 0, y1: 8.0, kind: 'pillar', cornerR: 3.0 },
        { x0: -37, x1: -29, z0: 10, z1: 16, y0: 0, y1: 8.0, kind: 'pillar', cornerR: 3.0 },
        { x0: 29, x1: 37, z0: -16, z1: -10, y0: 0, y1: 8.0, kind: 'pillar', cornerR: 3.0 },
        { x0: 29, x1: 37, z0: 10, z1: 16, y0: 0, y1: 8.0, kind: 'pillar', cornerR: 3.0 }
      ],
      ramps: [
        { x0: -126, x1: -90, z0: -110, z1: -64, dir: 'z+', yStart: 0, yEnd: 10, curve: 'skate' },
        { x0: -126, x1: -90, z0: 64, z1: 110, dir: 'z-', yStart: 0, yEnd: 10, curve: 'skate' },
        { x0: 90, x1: 126, z0: -110, z1: -64, dir: 'z+', yStart: 0, yEnd: 10, curve: 'skate' },
        { x0: 90, x1: 126, z0: 64, z1: 110, dir: 'z-', yStart: 0, yEnd: 10, curve: 'skate' }
      ],
      jumpPads: [
        { x: 0, y: 0, z: -56, r: 6.8, vy: 45, boostForward: 24 },
        { x: 0, y: 0, z: 56, r: 6.8, vy: 45, boostForward: 24 },
        { x: -164, y: 0, z: 0, r: 6.8, vy: 46, boostForward: 26 },
        { x: 164, y: 0, z: 0, r: 6.8, vy: 46, boostForward: 26 }
      ],
      boostPads: [
        { x: 0, y: 10, z: 0, r: 6.5 },
        { x: -108, y: 0, z: 0, r: 6.5 },
        { x: 108, y: 0, z: 0, r: 6.5 },
        { x: 0, y: 0, z: -96, r: 6.5 },
        { x: 0, y: 0, z: 96, r: 6.5 },
        { x: -108, y: 10, z: -38, r: 6.0 },
        { x: 108, y: 10, z: 38, r: 6.0 }
      ],
      zones: [],
      spawns: [
        { x: -22, y: 0, z: 76, yaw: 0 },
        { x: 22, y: 0, z: -76, yaw: Math.PI },
        { x: -108, y: 10, z: -40, yaw: -Math.PI / 2 },
        { x: 108, y: 10, z: 40, yaw: Math.PI / 2 },
        { x: 0, y: 10, z: 0, yaw: 0 }
      ],
      mysteryBoxes: [
        { x: -38, y: 10, z: 0 },
        { x: 38, y: 10, z: 0 },
        { x: -124, y: 10, z: -36 },
        { x: -92, y: 10, z: 36 },
        { x: 124, y: 10, z: 36 },
        { x: 92, y: 10, z: -36 },
        { x: -64, y: 0, z: -46 },
        { x: 64, y: 0, z: -46 },
        { x: -64, y: 0, z: 46 },
        { x: 64, y: 0, z: 46 },
        { x: 0, y: 0, z: -32 },
        { x: 0, y: 0, z: 32 }
      ]
    },

    ruins: {
      id: 'ruins',
      name: 'Temple Oasis',
      halfW: 180,
      halfD: 120,
      deckY: 10,
      skyTop: '#2494d8',
      skyBottom: '#f2e2b8',
      fogColor: '#d9c48c',
      groundA: '#bfa054',
      groundB: '#cfb164',
      deckColor: '#e5d194',
      wallColor: '#695534',
      trimColor: '#5ce6a0',
      scenery: 'obelisks',
      solids: [
        // North Temple Terrace (with North-South Temple Vault Tunnel at x=-18..18)
        { x0: -110, x1: -18, z0: -92, z1: -38, y0: 0, y1: 10, kind: 'plateau' },
        { x0: 18, x1: 110, z0: -92, z1: -38, y0: 0, y1: 10, kind: 'plateau' },
        { x0: -18, x1: 18, z0: -92, z1: -38, y0: 8.0, y1: 10, kind: 'tunnel_roof' },
        // South Temple Terrace (with South Vault Tunnel)
        { x0: -110, x1: -18, z0: 38, z1: 92, y0: 0, y1: 10, kind: 'plateau' },
        { x0: 18, x1: 110, z0: 38, z1: 92, y0: 0, y1: 10, kind: 'plateau' },
        { x0: -18, x1: 18, z0: 38, z1: 92, y0: 8.0, y1: 10, kind: 'tunnel_roof' },
        // Twin Parallel Bridges connecting North & South Terraces
        { x0: -76, x1: -44, z0: -38, z1: 38, y0: 8.2, y1: 10, kind: 'bridge' },
        { x0: 44, x1: 76, z0: -38, z1: 38, y0: 8.2, y1: 10, kind: 'bridge' },
        // Bridge Pillars
        { x0: -64, x1: -56, z0: -4, z1: 4, y0: 0, y1: 8.2, kind: 'pillar' },
        { x0: 56, x1: 64, z0: -4, z1: 4, y0: 0, y1: 8.2, kind: 'pillar' },
        // Temple Sandstone Pillars on ground flanks
        { x0: -102, x1: -90, z0: -26, z1: -14, y0: 0, y1: 10, kind: 'block' },
        { x0: 90, x1: 102, z0: -26, z1: -14, y0: 0, y1: 10, kind: 'block' },
        { x0: -102, x1: -90, z0: 14, z1: 26, y0: 0, y1: 10, kind: 'block' },
        { x0: 90, x1: 102, z0: 14, z1: 26, y0: 0, y1: 10, kind: 'block' }
      ],
      ramps: [
        { x0: -152, x1: -110, z0: -78, z1: -50, dir: 'x+', yStart: 0, yEnd: 10 },
        { x0: 110, x1: 152, z0: -78, z1: -50, dir: 'x-', yStart: 0, yEnd: 10 },
        { x0: -152, x1: -110, z0: 50, z1: 78, dir: 'x+', yStart: 0, yEnd: 10 },
        { x0: 110, x1: 152, z0: 50, z1: 78, dir: 'x-', yStart: 0, yEnd: 10 }
      ],
      jumpPads: [
        { x: -24, y: 0, z: 0, r: 6.8, vy: 45, boostForward: 24 },
        { x: 24, y: 0, z: 0, r: 6.8, vy: 45, boostForward: 24 },
        { x: -132, y: 0, z: -26, r: 6.8, vy: 46, boostForward: 22 },
        { x: 132, y: 0, z: 26, r: 6.8, vy: 46, boostForward: 22 }
      ],
      boostPads: [
        { x: 0, y: 0, z: -65, r: 6.2 },
        { x: 0, y: 0, z: 65, r: 6.2 },
        { x: -60, y: 10, z: 0, r: 6.2 },
        { x: 60, y: 10, z: 0, r: 6.2 }
      ],
      zones: [
        { type: 'heal', x: -132, y: 0, z: 0, r: 14 },
        { type: 'heal', x: 132, y: 0, z: 0, r: 14 }
      ],
      spawns: [
        { x: 0, y: 0, z: 18, yaw: 0 },
        { x: 0, y: 0, z: -18, yaw: Math.PI },
        { x: -84, y: 10, z: -64, yaw: -Math.PI / 2 },
        { x: 84, y: 10, z: 64, yaw: Math.PI / 2 },
        { x: -154, y: 0, z: 0, yaw: -Math.PI / 2 }
      ],
      mysteryBoxes: [
        { x: -60, y: 10, z: -20 },
        { x: 60, y: 10, z: 20 },
        { x: 0, y: 10, z: -64 },
        { x: 0, y: 10, z: 64 },
        { x: -94, y: 10, z: 64 },
        { x: 94, y: 10, z: -64 },
        { x: 0, y: 0, z: 0 },
        { x: -80, y: 0, z: 0 },
        { x: 80, y: 0, z: 0 },
        { x: -156, y: 0, z: -96 },
        { x: 156, y: 0, z: 96 },
        { x: 0, y: 0, z: -104 }
      ]
    },

    maze: {
      id: 'maze',
      name: 'Mushroom Hedge',
      halfW: 180,
      halfD: 120,
      deckY: 10,
      skyTop: '#2cb3e8',
      skyBottom: '#c9f7a8',
      fogColor: '#98e2a3',
      groundA: '#1d5d25',
      groundB: '#267330',
      deckColor: '#7be35c',
      wallColor: '#123617',
      trimColor: '#ff4d79',
      scenery: 'mushrooms',
      solids: [
        // Central Mushroom Mesa (East-West Hedge Tunnel z=-16..16)
        { x0: -60, x1: 60, z0: -48, z1: -16, y0: 0, y1: 10, kind: 'plateau' },
        { x0: -60, x1: 60, z0: 16, z1: 48, y0: 0, y1: 10, kind: 'plateau' },
        { x0: -60, x1: 60, z0: -16, z1: 16, y0: 8.0, y1: 10, kind: 'tunnel_roof' },
        // North & South Hedge Bridges
        { x0: -18, x1: 18, z0: -78, z1: -48, y0: 8.2, y1: 10, kind: 'bridge' },
        { x0: -18, x1: 18, z0: 48, z1: 78, y0: 8.2, y1: 10, kind: 'bridge' },
        // Hedge Maze Corridor Walls on Ground Level
        { x0: -124, x1: -108, z0: -74, z1: -22, y0: 0, y1: 8.5, kind: 'block' },
        { x0: -124, x1: -108, z0: 22, z1: 74, y0: 0, y1: 8.5, kind: 'block' },
        { x0: 108, x1: 124, z0: -74, z1: -22, y0: 0, y1: 8.5, kind: 'block' },
        { x0: 108, x1: 124, z0: 22, z1: 74, y0: 0, y1: 8.5, kind: 'block' },
        { x0: -92, x1: -48, z0: -88, z1: -74, y0: 0, y1: 8.5, kind: 'block' },
        { x0: 48, x1: 92, z0: -88, z1: -74, y0: 0, y1: 8.5, kind: 'block' },
        { x0: -92, x1: -48, z0: 74, z1: 88, y0: 0, y1: 8.5, kind: 'block' },
        { x0: 48, x1: 92, z0: 74, z1: 88, y0: 0, y1: 8.5, kind: 'block' }
      ],
      ramps: [
        { x0: -18, x1: 18, z0: -112, z1: -78, dir: 'z+', yStart: 0, yEnd: 10 },
        { x0: -18, x1: 18, z0: 78, z1: 112, dir: 'z-', yStart: 0, yEnd: 10 },
        { x0: -102, x1: -60, z0: -44, z1: -20, dir: 'x+', yStart: 0, yEnd: 10 },
        { x0: 60, x1: 102, z0: 20, z1: 44, dir: 'x-', yStart: 0, yEnd: 10 }
      ],
      jumpPads: [
        { x: -84, y: 0, z: 0, r: 6.8, vy: 45, boostForward: 22 },
        { x: 84, y: 0, z: 0, r: 6.8, vy: 45, boostForward: 22 },
        { x: -152, y: 0, z: -88, r: 6.8, vy: 45, boostForward: 20 },
        { x: 152, y: 0, z: 88, r: 6.8, vy: 45, boostForward: 20 }
      ],
      boostPads: [
        { x: 0, y: 0, z: 0, r: 6.2 },
        { x: -38, y: 10, z: -32, r: 6.0 },
        { x: 38, y: 10, z: 32, r: 6.0 },
        { x: 0, y: 0, z: -64, r: 6.0 },
        { x: 0, y: 0, z: 64, r: 6.0 }
      ],
      zones: [
        { type: 'portal', x: -156, y: 0, z: 0, r: 9.5, tx: 146, ty: 0, tz: 0 },
        { type: 'portal', x: 156, y: 0, z: 0, r: 9.5, tx: -146, ty: 0, tz: 0 },
        { type: 'portal', x: 0, y: 10, z: -34, r: 8.5, tx: 0, ty: 10, tz: 34 },
        { type: 'portal', x: 0, y: 10, z: 34, r: 8.5, tx: 0, ty: 10, tz: -34 }
      ],
      spawns: [
        { x: -142, y: 0, z: 42, yaw: 0 },
        { x: 142, y: 0, z: -42, yaw: Math.PI },
        { x: -42, y: 10, z: 0, yaw: -Math.PI / 2 },
        { x: 42, y: 10, z: 0, yaw: Math.PI / 2 },
        { x: -44, y: 0, z: -98, yaw: 0 }
      ],
      mysteryBoxes: [
        { x: -36, y: 10, z: 32 },
        { x: 36, y: 10, z: -32 },
        { x: 0, y: 10, z: -62 },
        { x: 0, y: 10, z: 62 },
        { x: -36, y: 0, z: 0 },
        { x: 36, y: 0, z: 0 },
        { x: -86, y: 0, z: -56 },
        { x: 86, y: 0, z: 56 },
        { x: -86, y: 0, z: 56 },
        { x: 86, y: 0, z: -56 },
        { x: -148, y: 0, z: -46 },
        { x: 148, y: 0, z: 46 }
      ]
    },

    swamp: {
      id: 'swamp',
      name: 'Toxic Bayou',
      halfW: 180,
      halfD: 120,
      deckY: 10,
      skyTop: '#24756f',
      skyBottom: '#a6e690',
      fogColor: '#69b073',
      groundA: '#1b4728',
      groundB: '#235933',
      deckColor: '#8c613b',
      wallColor: '#2a2117',
      trimColor: '#b2f74a',
      scenery: 'cypress',
      solids: [
        // Timber Bayou Docks with Log Tunnels underneath
        { x0: -144, x1: -72, z0: -56, z1: -16, y0: 0, y1: 10, kind: 'plateau' },
        { x0: -144, x1: -72, z0: 16, z1: 56, y0: 0, y1: 10, kind: 'plateau' },
        { x0: -144, x1: -72, z0: -16, z1: 16, y0: 8.0, y1: 10, kind: 'tunnel_roof' },
        { x0: 72, x1: 144, z0: -56, z1: -16, y0: 0, y1: 10, kind: 'plateau' },
        { x0: 72, x1: 144, z0: 16, z1: 56, y0: 0, y1: 10, kind: 'plateau' },
        { x0: 72, x1: 144, z0: -16, z1: 16, y0: 8.0, y1: 10, kind: 'tunnel_roof' },
        // Central Timber Boardwalk Bridge
        { x0: -72, x1: 72, z0: -16, z1: 16, y0: 8.2, y1: 10, kind: 'bridge' },
        // Bridge Pilings & Fallen Logs
        { x0: -32, x1: -24, z0: -16, z1: -10, y0: 0, y1: 8.2, kind: 'pillar' },
        { x0: 24, x1: 32, z0: 10, z1: 16, y0: 0, y1: 8.2, kind: 'pillar' },
        { x0: -16, x1: 16, z0: -98, z1: -88, y0: 0, y1: 5.5, kind: 'block' },
        { x0: -16, x1: 16, z0: 88, z1: 98, y0: 0, y1: 5.5, kind: 'block' }
      ],
      ramps: [
        { x0: -124, x1: -92, z0: -98, z1: -56, dir: 'z+', yStart: 0, yEnd: 10 },
        { x0: -124, x1: -92, z0: 56, z1: 98, dir: 'z-', yStart: 0, yEnd: 10 },
        { x0: 92, x1: 124, z0: -98, z1: -56, dir: 'z+', yStart: 0, yEnd: 10 },
        { x0: 92, x1: 124, z0: 56, z1: 98, dir: 'z-', yStart: 0, yEnd: 10 }
      ],
      jumpPads: [
        { x: 0, y: 0, z: -48, r: 6.8, vy: 45, boostForward: 22 },
        { x: 0, y: 0, z: 48, r: 6.8, vy: 45, boostForward: 22 },
        { x: -162, y: 0, z: 0, r: 6.8, vy: 45, boostForward: 24 },
        { x: 162, y: 0, z: 0, r: 6.8, vy: 45, boostForward: 24 }
      ],
      boostPads: [
        { x: 0, y: 10, z: 0, r: 6.5 },
        { x: -108, y: 0, z: 0, r: 6.2 },
        { x: 108, y: 0, z: 0, r: 6.2 }
      ],
      zones: [
        { type: 'hazard', sub: 'acid', x: -46, y: 0, z: -66, r: 16, dmg: 12, bounceVy: 8 },
        { type: 'hazard', sub: 'acid', x: 46, y: 0, z: 66, r: 16, dmg: 12, bounceVy: 8 },
        { type: 'hazard', sub: 'acid', x: -46, y: 0, z: 66, r: 16, dmg: 12, bounceVy: 8 },
        { type: 'hazard', sub: 'acid', x: 46, y: 0, z: -66, r: 16, dmg: 12, bounceVy: 8 }
      ],
      spawns: [
        { x: 0, y: 0, z: 72, yaw: 0 },
        { x: 0, y: 0, z: -72, yaw: Math.PI },
        { x: -108, y: 10, z: -36, yaw: -Math.PI / 2 },
        { x: 108, y: 10, z: 36, yaw: Math.PI / 2 },
        { x: 0, y: 10, z: 0, yaw: 0 }
      ],
      mysteryBoxes: [
        { x: -42, y: 10, z: 0 },
        { x: 42, y: 10, z: 0 },
        { x: -108, y: 10, z: 36 },
        { x: 108, y: 10, z: -36 },
        { x: 0, y: 0, z: -26 },
        { x: 0, y: 0, z: 26 },
        { x: -72, y: 0, z: -84 },
        { x: 72, y: 0, z: 84 },
        { x: -72, y: 0, z: 84 },
        { x: 72, y: 0, z: -84 },
        { x: -158, y: 0, z: -56 },
        { x: 158, y: 0, z: 56 }
      ]
    },

    cyber: {
      id: 'cyber',
      name: 'Neon Reactor',
      halfW: 180,
      halfD: 120,
      deckY: 10,
      skyTop: '#0d3b46',
      skyBottom: '#3ed49a',
      fogColor: '#1d7666',
      groundA: '#0b2924',
      groundB: '#123b34',
      deckColor: '#18c499',
      wallColor: '#0b221e',
      trimColor: '#7fe0d0',
      scenery: 'pylons',
      solids: [
        // Twin Reactor Wings with Neon Underpass Tunnels
        { x0: -140, x1: -64, z0: -64, z1: -18, y0: 0, y1: 10, kind: 'plateau' },
        { x0: -140, x1: -64, z0: 18, z1: 64, y0: 0, y1: 10, kind: 'plateau' },
        { x0: -140, x1: -64, z0: -18, z1: 18, y0: 8.0, y1: 10, kind: 'tunnel_roof' },
        { x0: 64, x1: 140, z0: -64, z1: -18, y0: 0, y1: 10, kind: 'plateau' },
        { x0: 64, x1: 140, z0: 18, z1: 64, y0: 0, y1: 10, kind: 'plateau' },
        { x0: 64, x1: 140, z0: -18, z1: 18, y0: 8.0, y1: 10, kind: 'tunnel_roof' },
        // Twin North & South Reactor Overpass Bridges
        { x0: -64, x1: 64, z0: -56, z1: -28, y0: 8.2, y1: 10, kind: 'bridge' },
        { x0: -64, x1: 64, z0: 28, z1: 56, y0: 8.2, y1: 10, kind: 'bridge' },
        // Core Reactor Pillar in center
        { x0: -10, x1: 10, z0: -10, z1: 10, y0: 0, y1: 11, kind: 'block' }
      ],
      ramps: [
        { x0: -118, x1: -86, z0: -104, z1: -64, dir: 'z+', yStart: 0, yEnd: 10 },
        { x0: -118, x1: -86, z0: 64, z1: 104, dir: 'z-', yStart: 0, yEnd: 10 },
        { x0: 86, x1: 118, z0: -104, z1: -64, dir: 'z+', yStart: 0, yEnd: 10 },
        { x0: 86, x1: 118, z0: 64, z1: 104, dir: 'z-', yStart: 0, yEnd: 10 }
      ],
      jumpPads: [
        { x: -32, y: 0, z: 0, r: 6.8, vy: 45, boostForward: 24 },
        { x: 32, y: 0, z: 0, r: 6.8, vy: 45, boostForward: 24 },
        { x: -158, y: 0, z: 0, r: 6.8, vy: 46, boostForward: 25 },
        { x: 158, y: 0, z: 0, r: 6.8, vy: 46, boostForward: 25 }
      ],
      boostPads: [
        { x: 0, y: 10, z: -42, r: 6.5 },
        { x: 0, y: 10, z: 42, r: 6.5 },
        { x: -102, y: 0, z: 0, r: 6.5 },
        { x: 102, y: 0, z: 0, r: 6.5 },
        { x: 0, y: 0, z: -72, r: 6.2 },
        { x: 0, y: 0, z: 72, r: 6.2 }
      ],
      zones: [
        { type: 'portal', x: 0, y: 0, z: -98, r: 9.5, tx: 0, ty: 0, tz: 88 },
        { type: 'portal', x: 0, y: 0, z: 98, r: 9.5, tx: 0, ty: 0, tz: -88 },
        { type: 'portal', x: -102, y: 10, z: 0, r: 8.5, tx: 102, ty: 10, tz: 0 },
        { type: 'portal', x: 102, y: 10, z: 0, r: 8.5, tx: -102, ty: 10, tz: 0 }
      ],
      spawns: [
        { x: -36, y: 0, z: 76, yaw: 0 },
        { x: 36, y: 0, z: -76, yaw: Math.PI },
        { x: -102, y: 10, z: -42, yaw: -Math.PI / 2 },
        { x: 102, y: 10, z: 42, yaw: Math.PI / 2 },
        { x: 0, y: 0, z: 24, yaw: 0 }
      ],
      mysteryBoxes: [
        { x: -36, y: 10, z: -42 },
        { x: 36, y: 10, z: 42 },
        { x: -124, y: 10, z: -40 },
        { x: 124, y: 10, z: 40 },
        { x: -36, y: 0, z: -42 },
        { x: 36, y: 0, z: 42 },
        { x: -36, y: 0, z: 42 },
        { x: 36, y: 0, z: -42 },
        { x: -158, y: 0, z: -64 },
        { x: 158, y: 0, z: 64 },
        { x: -64, y: 0, z: 0 },
        { x: 64, y: 0, z: 0 }
      ]
    },

    volcano: {
      id: 'volcano',
      name: 'Magma Crater',
      halfW: 180,
      halfD: 120,
      deckY: 10,
      skyTop: '#6e2830',
      skyBottom: '#ff9e59',
      fogColor: '#b35539',
      groundA: '#3d2527',
      groundB: '#523234',
      deckColor: '#875559',
      wallColor: '#291a1c',
      trimColor: '#ff7b3b',
      scenery: 'spires',
      solids: [
        // Obsidian Ridges with Basalt Lava-Tube Tunnels
        { x0: -146, x1: -66, z0: -62, z1: -16, y0: 0, y1: 10, kind: 'plateau' },
        { x0: -146, x1: -66, z0: 16, z1: 62, y0: 0, y1: 10, kind: 'plateau' },
        { x0: -146, x1: -66, z0: -16, z1: 16, y0: 8.0, y1: 10, kind: 'tunnel_roof' },
        { x0: 66, x1: 146, z0: -62, z1: -16, y0: 0, y1: 10, kind: 'plateau' },
        { x0: 66, x1: 146, z0: 16, z1: 62, y0: 0, y1: 10, kind: 'plateau' },
        { x0: 66, x1: 146, z0: -16, z1: 16, y0: 8.0, y1: 10, kind: 'tunnel_roof' },
        // Caldera Sky Bridge over Central Lava Pit
        { x0: -66, x1: 66, z0: -18, z1: 18, y0: 8.2, y1: 10, kind: 'bridge' },
        // Obsidian Pillars
        { x0: -48, x1: -34, z0: -92, z1: -78, y0: 0, y1: 9, kind: 'block' },
        { x0: 34, x1: 48, z0: 78, z1: 92, y0: 0, y1: 9, kind: 'block' }
      ],
      ramps: [
        { x0: -124, x1: -92, z0: -102, z1: -62, dir: 'z+', yStart: 0, yEnd: 10 },
        { x0: -124, x1: -92, z0: 62, z1: 102, dir: 'z-', yStart: 0, yEnd: 10 },
        { x0: 92, x1: 124, z0: -102, z1: -62, dir: 'z+', yStart: 0, yEnd: 10 },
        { x0: 92, x1: 124, z0: 62, z1: 102, dir: 'z-', yStart: 0, yEnd: 10 }
      ],
      jumpPads: [
        { x: 0, y: 0, z: -52, r: 6.8, vy: 46, boostForward: 24 },
        { x: 0, y: 0, z: 52, r: 6.8, vy: 46, boostForward: 24 },
        { x: -162, y: 0, z: 0, r: 6.8, vy: 46, boostForward: 25 },
        { x: 162, y: 0, z: 0, r: 6.8, vy: 46, boostForward: 25 }
      ],
      boostPads: [
        { x: 0, y: 10, z: 0, r: 6.5 },
        { x: -106, y: 0, z: 0, r: 6.2 },
        { x: 106, y: 0, z: 0, r: 6.2 }
      ],
      zones: [
        { type: 'hazard', sub: 'lava', x: 0, y: 0, z: 0, r: 17, dmg: 16, bounceVy: 24 },
        { type: 'hazard', sub: 'lava', x: -42, y: 0, z: 68, r: 15, dmg: 16, bounceVy: 22 },
        { type: 'hazard', sub: 'lava', x: 42, y: 0, z: -68, r: 15, dmg: 16, bounceVy: 22 },
        { type: 'heal', x: 0, y: 0, z: -88, r: 12 }
      ],
      spawns: [
        { x: -24, y: 0, z: 86, yaw: 0 },
        { x: 24, y: 0, z: -86, yaw: Math.PI },
        { x: -106, y: 10, z: -38, yaw: -Math.PI / 2 },
        { x: 106, y: 10, z: 38, yaw: Math.PI / 2 },
        { x: 0, y: 10, z: 0, yaw: 0 }
      ],
      mysteryBoxes: [
        { x: -40, y: 10, z: 0 },
        { x: 40, y: 10, z: 0 },
        { x: -106, y: 10, z: 38 },
        { x: 106, y: 10, z: -38 },
        { x: -44, y: 0, z: -34 },
        { x: 44, y: 0, z: 34 },
        { x: -44, y: 0, z: 34 },
        { x: 44, y: 0, z: -34 },
        { x: -158, y: 0, z: -56 },
        { x: 158, y: 0, z: 56 },
        { x: 0, y: 0, z: 88 },
        { x: 0, y: 0, z: -88 }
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

  function getSupportY(mapDef, x, y, z) {
    let supportY = 0;
    const pad = 0.6;
    for (const s of mapDef.solids) {
      if (x >= s.x0 - pad && x <= s.x1 + pad && z >= s.z0 - pad && z <= s.z1 + pad) {
        if (y >= s.y1 - 1.8 && s.y1 > supportY) supportY = s.y1;
      }
    }
    for (const r of mapDef.ramps) {
      if (x >= r.x0 - 0.3 && x <= r.x1 + 0.3 && z >= r.z0 - 0.3 && z <= r.z1 + 0.3) {
        const ry = getRampHeight(r, x, z);
        if (y >= ry - 2.0 && ry > supportY) supportY = ry;
      }
    }
    return supportY;
  }

  function isPointSolid3D(mapDef, x, y, z, pad = 0) {
    if (isPointOutsideArena(mapDef, x, z, pad)) return true;
    if (y < 0) return true;
    for (const s of mapDef.solids) {
      if (y < s.y0 - pad || y > s.y1 + pad) continue;
      const cr = Math.min(s.cornerR || 0, (s.x1 - s.x0) * 0.49, (s.z1 - s.z0) * 0.49);
      if (cr > 0.05) {
        const cx = clamp(x, s.x0 + cr, s.x1 - cr);
        const cz = clamp(z, s.z0 + cr, s.z1 - cr);
        const rTot = cr + pad;
        if ((x - cx) ** 2 + (z - cz) ** 2 <= rTot * rTot) return true;
      } else if (x >= s.x0 - pad && x <= s.x1 + pad && z >= s.z0 - pad && z <= s.z1 + pad) {
        return true;
      }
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

  function resolveArenaBoundary(kart, map) {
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
    const throttle = clamp(Number(input.throttle) || 0, -1, 1);
    const steerIn = clamp(Number(input.steer) || 0, -1, 1); // +1 left, -1 right
    const wantDrift = Boolean(input.drift);
    const wantJump = Boolean(input.jump);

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

    // Lateral tire grip (lower grip while drifting for sweet slide feel)
    const grip = kart.grounded
      ? (kart.driftDir !== 0 ? TUNING.driftGrip : TUNING.normalGrip)
      : 0.4;
    lateralSpeed *= Math.max(0, 1 - grip * dt);
    if (kart.driftDir !== 0) {
      lateralSpeed += kart.driftDir * -10 * dt;
    }

    kart.vx = nfx * forwardSpeed + nrx * lateralSpeed;
    kart.vz = nfz * forwardSpeed + nrz * lateralSpeed;

    // Integrate horizontal & vertical movement
    kart.x += kart.vx * dt;
    kart.z += kart.vz * dt;
    kart.vy -= GRAVITY * dt;
    kart.y += kart.vy * dt;

    // 1. Arena outer walls (curved rounded boundary if cornerRadius is set)
    resolveArenaBoundary(kart, map);

    // 2. Horizontal collisions against solids & ramp sidewalls (matching rounded corner SDF)
    for (const s of map.solids) {
      if (kart.y + 1.25 < s.y1 && kart.y + KART_HEIGHT > s.y0) {
        resolveBoxHorizontal(kart, s.x0, s.x1, s.z0, s.z1, KART_RADIUS, s.cornerR || 0);
      }
    }

    for (const r of map.ramps) {
      if (
        kart.x + KART_RADIUS > r.x0 && kart.x - KART_RADIUS < r.x1 &&
        kart.z + KART_RADIUS > r.z0 && kart.z - KART_RADIUS < r.z1
      ) {
        const ry = getRampHeight(r, kart.x, kart.z);
        if (kart.y < ry - 1.9) {
          resolveBoxHorizontal(kart, r.x0, r.x1, r.z0, r.z1, KART_RADIUS, r.curve === 'skate' ? 1.5 : 0);
        }
      }
    }

    // 3. Support floor & ceiling resolution (two height levels + ramps + tunnels)
    let supportY = 0;
    let targetPitch = 0;
    const pad = 0.65;

    for (const s of map.solids) {
      if (
        kart.x >= s.x0 - pad && kart.x <= s.x1 + pad &&
        kart.z >= s.z0 - pad && kart.z <= s.z1 + pad
      ) {
        // Upper deck floor
        if (kart.y >= s.y1 - 2.0 && s.y1 > supportY) {
          supportY = s.y1;
        }
        // Tunnel / bridge underside ceiling
        if (kart.y < s.y0 && kart.y + KART_HEIGHT > s.y0) {
          kart.y = s.y0 - KART_HEIGHT;
          if (kart.vy > 0) kart.vy = 0;
        }
      }
    }

    for (const r of map.ramps) {
      if (
        kart.x >= r.x0 - 0.3 && kart.x <= r.x1 + 0.3 &&
        kart.z >= r.z0 - 0.3 && kart.z <= r.z1 + 0.3
      ) {
        const ry = getRampHeight(r, kart.x, kart.z);
        if (kart.y >= ry - 2.2 && ry > supportY) {
          supportY = ry;
          targetPitch = getRampPitch(r, kart.x, kart.z, nfx, nfz);
        }
      }
    }

    if (kart.y <= supportY) {
      kart.y = supportY;
      if (kart.vy < 0) kart.vy = 0;
      kart.grounded = true;
      kart.airTime = 0;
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
    const targetRoll = (kart.driftDir !== 0 ? kart.driftDir * 0.14 : steerIn * 0.07) * speedRatio;
    kart.roll += (targetRoll - kart.roll) * Math.min(1, dt * 10);

    return { triggeredJumpPad, triggeredBoostPad };
  }

  return {
    KART_RADIUS,
    KART_HEIGHT,
    GRAVITY,
    TUNING,
    WEAPONS_3D,
    MAPS_3D,
    getMap,
    getRampHeight,
    getSupportY,
    isPointOutsideArena,
    isPointSolid3D,
    createKartState,
    stepKart
  };
});
