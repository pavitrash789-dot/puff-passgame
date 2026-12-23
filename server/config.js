// Central configuration and tuning numbers for Puff & Pass.
// All server simulation, networking, enemy, and upgrade constants live here.

module.exports = {
  // Server & Networking
  PORT: Number(process.env.PORT) || 3001,
  TICK_RATE: 30,
  TICK_MS: 1000 / 30,
  SNAPSHOT_RATE: 20,
  SNAPSHOT_MS: 1000 / 20,
  MAX_DT: 0.1, // Clamp frame delta time to prevent physics spikes

  // Security & Limits
  MAX_PLAYERS_PER_ROOM: 5,
  MAX_CONNECTIONS_PER_IP: 5,
  MAX_MESSAGE_BYTES: 1024, // 1 KB max inbound WebSocket frame
  RATE_LIMIT_WINDOW_MS: 1000,
  RATE_LIMIT_MAX_MSGS: 60, // Covers 30Hz input + pings + lobby actions
  MAX_VIOLATIONS: 8,
  NAME_MAX_LEN: 14,
  CHAT_MAX_LEN: 120,
  CHAT_COOLDOWN_MS: 1000,

  // Room IDs & Lifecycle
  ROOM_ID_LEN: 6,
  ROOM_ID_ALPHABET: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  ROOM_INACTIVITY_MS: 10 * 60 * 1000, // 10 minutes
  RECONNECT_GRACE_MS: 30 * 1000, // 30 seconds mid-game reconnect window
  ALLOWED_GAME_TIMES_MIN: [1, 3, 6, 10, 15, 20],
  DEFAULT_GAME_TIME_MIN: 6,

  // Player Visual Identity (unique per slot)
  PLAYER_COLORS: [
    { name: 'teal', hex: '#7fe0d0' },
    { name: 'orange', hex: '#ff8a3d' },
    { name: 'violet', hex: '#b07cff' },
    { name: 'yellow', hex: '#ffd166' },
    { name: 'pink', hex: '#ff3d7f' }
  ],

  // Arena Geometry & Selectable Maps (logical units, 16:9)
  ARENA_W: 1600,
  ARENA_H: 900,
  WALL_MARGIN: 38,
  DEFAULT_MAP_ID: 'grove',
  MAPS: [
    {
      id: 'grove',
      name: 'Emerald Sunburst',
      desc: '4 Wind Boost Pads',
      obstacles: [],
      zones: [
        { type: 'boost', x: 420, y: 260, r: 44 },
        { type: 'boost', x: 1180, y: 260, r: 44 },
        { type: 'boost', x: 420, y: 640, r: 44 },
        { type: 'boost', x: 1180, y: 640, r: 44 }
      ]
    },
    {
      id: 'ruins',
      name: 'Temple Oasis',
      desc: 'Healing Springs + Pillars',
      obstacles: [
        { x: 340, y: 210, w: 110, h: 110 },
        { x: 1150, y: 210, w: 110, h: 110 },
        { x: 340, y: 580, w: 110, h: 110 },
        { x: 1150, y: 580, w: 110, h: 110 }
      ],
      zones: [
        { type: 'heal', x: 800, y: 185, r: 58 },
        { type: 'heal', x: 800, y: 715, r: 58 }
      ]
    },
    {
      id: 'maze',
      name: 'Mushroom Hedge',
      desc: 'Warp Portals + Hedges',
      obstacles: [
        { x: 470, y: 170, w: 220, h: 46 },
        { x: 910, y: 170, w: 220, h: 46 },
        { x: 470, y: 684, w: 220, h: 46 },
        { x: 910, y: 684, w: 220, h: 46 },
        { x: 260, y: 340, w: 48, h: 220 },
        { x: 1292, y: 340, w: 48, h: 220 }
      ],
      zones: [
        { type: 'portal', x: 140, y: 450, r: 36, tx: 1460, ty: 450 },
        { type: 'portal', x: 1460, y: 450, r: 36, tx: 140, ty: 450 }
      ]
    },
    {
      id: 'swamp',
      name: 'Toxic Bayou',
      desc: 'Acid Pits + Fallen Logs',
      obstacles: [
        { x: 520, y: 265, w: 170, h: 46 },
        { x: 910, y: 589, w: 170, h: 46 }
      ],
      zones: [
        { type: 'hazard', x: 430, y: 610, r: 66 },
        { type: 'hazard', x: 1170, y: 290, r: 66 },
        { type: 'boost', x: 800, y: 165, r: 42 },
        { type: 'boost', x: 800, y: 735, r: 42 }
      ]
    },
    {
      id: 'cyber',
      name: 'Neon Reactor',
      desc: 'Teleporters + Boosts',
      obstacles: [
        { x: 390, y: 335, w: 56, h: 230 },
        { x: 1154, y: 335, w: 56, h: 230 },
        { x: 670, y: 210, w: 260, h: 42 },
        { x: 670, y: 648, w: 260, h: 42 }
      ],
      zones: [
        { type: 'portal', x: 800, y: 115, r: 34, tx: 800, ty: 785 },
        { type: 'portal', x: 800, y: 785, r: 34, tx: 800, ty: 115 },
        { type: 'boost', x: 250, y: 450, r: 42 },
        { type: 'boost', x: 1350, y: 450, r: 42 }
      ]
    },
    {
      id: 'volcano',
      name: 'Magma Crater',
      desc: 'Lava Pits + Obsidian',
      obstacles: [
        { x: 350, y: 195, w: 96, h: 96 },
        { x: 1154, y: 195, w: 96, h: 96 },
        { x: 350, y: 609, w: 96, h: 96 },
        { x: 1154, y: 609, w: 96, h: 96 }
      ],
      zones: [
        { type: 'hazard', x: 430, y: 450, r: 64 },
        { type: 'hazard', x: 1170, y: 450, r: 64 },
        { type: 'heal', x: 800, y: 165, r: 48 }
      ]
    }
  ],

  // Player Base Stats
  PLAYER_RADIUS: 18,
  PLAYER_BASE_HP: 100,
  PLAYER_BASE_SPEED: 250,
  PLAYER_DOWNED_SPEED: 88,
  PLAYER_BASE_DAMAGE: 22,
  PLAYER_BASE_FIRE_RATE: 2.3, // shots per second
  PLAYER_BASE_RANGE: 440,
  PLAYER_BULLET_SPEED: 680,
  PLAYER_BULLET_RADIUS: 6,
  PLAYER_BULLET_LIFE: 1.2,
  PLAYER_PICKUP_RANGE: 48,
  PLAYER_HIT_INVULN: 0.45, // brief i-frames on damage
  PVP_SPAWN_GRACE: 1.5, // seconds at wave start before PvP hits apply

  // Battlefield Weapon Drops
  WEAPON_DROP_RADIUS: 20,
  WEAPON_DROP_MAX: 4,
  WEAPON_DROP_INITIAL: 2,
  WEAPON_DROP_INTERVAL: 7.0,
  WEAPON_DROP_LIFETIME: 28,

  // Collect-on-Field Attacking Weapons (PvP & PvE)
  WEAPONS: [
    {
      id: 'smoke',
      name: 'Smoke Bomb',
      desc: 'Throws thick smoke around you that blinds other players.',
      color: '#8ef066',
      cooldown: 5.0,
      radius: 230,
      duration: 4.5,
      damage: 18,
      dps: 8
    },
    {
      id: 'freeze',
      name: 'Frost Nova',
      desc: 'Freezes nearby players\' controls for 3 seconds.',
      color: '#7ae8ff',
      cooldown: 5.5,
      radius: 210,
      freezeDuration: 3.0,
      damage: 24
    },
    {
      id: 'shotgun',
      name: 'Scatter Blaster',
      desc: 'Fires a 6-pellet spread that shreds rivals and monsters.',
      color: '#ffd447',
      cooldown: 1.6,
      pellets: 6,
      spread: 0.52,
      speed: 740,
      damage: 22,
      life: 0.65
    },
    {
      id: 'sniper',
      name: 'Rail Lance',
      desc: 'Fires a high-velocity piercing bolt for heavy damage.',
      color: '#ff4d79',
      cooldown: 2.2,
      speed: 1050,
      damage: 55,
      life: 1.1
    },
    {
      id: 'shockwave',
      name: 'Shock Ring',
      desc: 'Detonates a radial blast damaging all nearby players & foes.',
      color: '#ff9f43',
      cooldown: 2.8,
      radius: 175,
      damage: 38
    },
    {
      id: 'flamethrower',
      name: 'Dragon Breath',
      desc: 'Sprays a wide cone of scorching fireballs.',
      color: '#ff6b35',
      cooldown: 2.0,
      pellets: 7,
      spread: 0.78,
      speed: 520,
      damage: 17,
      life: 0.5
    },
    {
      id: 'boomerang',
      name: 'Sawblade',
      desc: 'Launches a spinning blade that pierces out and back.',
      color: '#d8b4fe',
      cooldown: 2.4,
      speed: 580,
      damage: 36,
      life: 1.45
    },
    {
      id: 'lightning',
      name: 'Storm Strike',
      desc: 'Zaps up to 3 nearby players or enemies with lightning.',
      color: '#fef08a',
      cooldown: 3.2,
      radius: 270,
      maxTargets: 3,
      damage: 42,
      stunDuration: 1.0
    }
  ],

  // Revive & Wave Clear
  REVIVE_RADIUS: 74,
  REVIVE_DURATION: 3.0, // seconds to revive a downed teammate
  REVIVE_HP_RATIO: 0.40,
  WAVE_CLEAR_HEAL_RATIO: 0.25,
  WAVE_CLEAR_REVIVE_HP_RATIO: 0.50,

  // Upgrade Phase
  UPGRADE_TIMEOUT_MS: 15000,
  UPGRADE_CHOICES: 3,
  RARITIES: {
    common: { id: 'common', label: 'Common', mult: 1.0, color: '#9aa0b4' },
    rare: { id: 'rare', label: 'Rare', mult: 1.6, color: '#4da6ff' },
    legendary: { id: 'legendary', label: 'Legendary', mult: 2.5, color: '#ffae33' }
  },
  RARITY_WEIGHTS_NORMAL: { common: 68, rare: 25, legendary: 7 },
  RARITY_WEIGHTS_BOSS: { common: 30, rare: 45, legendary: 25 },

  // Pickups (Hearts)
  HEART_HEAL: 14,
  HEART_RADIUS: 13,
  HEART_DROP_CHANCE: 0.16,
  HEART_LIFETIME: 22,

  // Stash Bag Spawning & Pickup (3D Kart Arena — Easy-to-Tune Constants)
  PICKUP_EXTRA_RADIUS: 3.6, // Extra pickup reach beyond KART_RADIUS (~half kart width beyond outer side)
  STASH_MAX_BAGS: 8,
  STASH_SPAWN_MIN_DELAY_S: 3,
  STASH_SPAWN_MAX_DELAY_S: 5,
  STASH_START_MIN_GAP: 66,
  STASH_RESPAWN_MIN_GAP: 26,
  STASH_PLAYER_CLEARANCE: 18,
  STASH_AVOID_PREV_SPOT_DIST: 24,
  TRAP_BAG_CHANCE: 1 / 6, // ~1 fake trap bag for every 5 real ones
  TRAP_BAG_MIN_GAP: 55, // Never spawn two trap bags next to each other
  TRAP_BAG_DAMAGE: 25,
  TRAP_BAG_MIN_HP: 1, // Can bring health down to 1, never kills
  TRAP_BAG_LOW_HP_THRESHOLD: 30, // Under 30 HP deals 0 dmg (funny effect only)
  BOT_TRAP_PICKUP_CHANCE: 0.5, // Bots fall for traps ~50% of the time
  PUFF_ROCKET_DROP_RATE: 0.22, // Common drop rate in Stash Bag weapon pool
  PUFF_ROCKET_DIRECT_DMG: 55,
  PUFF_ROCKET_SPLASH_DMG: 28,
  PUFF_ROCKET_BLAST_RADIUS: 11.5,
  PUFF_ROCKET_LIFETIME_S: 4.0,

  // Wave Spawning & Scaling
  SPAWN_INTERVAL_BASE: 1.15, // seconds at wave 1
  SPAWN_INTERVAL_DECAY: 0.055, // shrinks each wave
  SPAWN_INTERVAL_MIN: 0.28,
  WAVE_BANNER_DURATION: 2.2,

  // Enemy Definitions
  ENEMIES: {
    slime: {
      type: 'slime',
      minWave: 1,
      weight: 45,
      hp: 42,
      speed: 108,
      damage: 12,
      radius: 17,
      attackCooldown: 0.85,
      score: 10
    },
    bat: {
      type: 'bat',
      minWave: 3,
      weight: 30,
      hp: 26,
      speed: 185,
      damage: 10,
      radius: 14,
      zigzagAmp: 125,
      zigzagFreq: 5.2,
      attackCooldown: 0.75,
      score: 12
    },
    archer: {
      type: 'archer',
      minWave: 5,
      weight: 25,
      hp: 52,
      speed: 98,
      damage: 14,
      radius: 17,
      preferredDist: 310,
      shootInterval: 2.1,
      bulletSpeed: 320,
      bulletRadius: 6,
      score: 18
    },
    orc: {
      type: 'orc',
      minWave: 7,
      weight: 20,
      hp: 160,
      speed: 78,
      damage: 22,
      radius: 25,
      attackCooldown: 1.0,
      score: 28
    },
    boss: {
      type: 'boss',
      minWave: 5,
      hp: 950,
      speed: 74,
      damage: 26,
      radius: 44,
      attackCooldown: 0.9,
      ringInterval: 2.6,
      ringBullets: 14,
      bulletSpeed: 270,
      bulletRadius: 8,
      heartDrops: 4,
      score: 150
    }
  }
};
