// Authoritative 3D Kart Battle Arena Simulation for Puff & Pass (Phase 3).
// Runs at fixed 30Hz ticks: kart movement, mystery boxes, 6 weapons, explosions, and 3s respawn.

const config = require('./config');
const KartPhysics = require('../client/kartPhysics');

const PROJ_KIND_CODE = { disco: 0, bees: 1, glove: 2, cloud: 3, freeze: 4, puff_rocket: 5 };
const KART_SNAP_KEYS = [
  'n', 'c', 'ks', 'x', 'y', 'z', 'yw', 'pt', 'rl', 'vx', 'vy', 'vz',
  'sp', 'st', 'dr', 'dc', 'bt', 'jc', 'hc', 'gr', 'hp', 'sc', 'dt',
  'rt', 'wi', 'wa', 'sh', 'si', 'fz', 'lk', 'hs', 'cn', 'bo', 'sq'
];
const SAFE_SPOT_POOL_CACHE = new Map(); // mapId -> Array<{x,y,z}>
const EMPTY_SNAP_ARR = [];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

function weaponIndexOf(id) {
  if (!id) return -1;
  return KartPhysics.WEAPONS_3D.findIndex((w) => w.id === id);
}

const BOT_NAMES = ['Bot Sprout', 'Bot Blaze', 'Bot Volt', 'Bot Pebble', 'Bot Clover'];

class GameSimulation {
  constructor(roomPlayers, onPhaseChange, gameTimeMinutes = config.DEFAULT_GAME_TIME_MIN, mapId = config.DEFAULT_MAP_ID, opts = {}) {
    this.onPhaseChange = onPhaseChange;
    this.phase = 'playing'; // 'playing' | 'gameover'
    this.endReason = 'time_up';
    this.wave = 1;
    this.teamKills = 0;
    this.elapsed = 0;
    this.timeRemaining = Math.max(60, gameTimeMinutes * 60);

    this.mapDef = { ...KartPhysics.getMap(mapId), activeHedgeGroup: 0 };
    this.mapId = this.mapDef.id;

    this.nextEntityId = 1;
    this.nextBagId = 1;
    this.players = new Map();
    this.projectiles = [];
    this.mines = [];
    this.lavaBombs = [];
    this.lavaBombTimer = 1.6;
    this.events = [];

    this.boxes = [];
    this.boxesDirty = true;
    this._cachedBoxesArr = EMPTY_SNAP_ARR;
    this.pendingBagSpawns = [];
    this.snapSeq = 0;
    this.forceFullNext = true;
    this.lastKartSnap = new Map();
    this.lastBoxesSig = '';
    this.lastMetaSnap = { ph: null, mp: null, cd: null, tl: null, hs: 0, hadPr: false, hadMn: false, hadLb: false };
    this.botSolids = (this.mapDef.solids || []).filter((s) => s.kind !== 'rail');
    this._connectedKarts = [];
    this._aliveKarts = [];
    this._activeKarts = [];
    this._safeSpotPool = this.getSafeSpotPool();

    const spawns = this.mapDef.spawns;
    const usedColors = new Set();
    const initKart = (id, name, colorIndex, idx, connected, isBot, kartStyle = null) => {
      const sp = spawns[idx % spawns.length];
      const kart = KartPhysics.createKartState(id, name, colorIndex, sp);
      kart.kartStyle = Number.isInteger(kartStyle) && kartStyle >= 0 && kartStyle < 6 ? kartStyle : (colorIndex % 6);
      kart.hp = 100;
      kart.maxHp = 100;
      kart.weaponId = null;
      kart.weaponAmmo = 0;
      kart.fireCooldown = 0;
      kart.equipLockTimer = 0;
      kart.shieldTimer = 0;
      kart.shieldHp = 0;
      kart.respawnTimer = 0;
      kart.spawnInvuln = 3.0;
      kart.freezeTimer = 0;
      kart.lockTargetId = '';
      kart.kills = 0;
      kart.deaths = 0;
      kart.damageDealt = 0;
      kart.revives = 0;
      kart.connected = Boolean(connected);
      kart.isBot = Boolean(isBot);
      kart.lastAckSeq = 0;
      kart.input = { throttle: 0, steer: 0, drift: false, jump: false, fire: false };
      kart.aiTurnBias = idx % 2 === 0 ? 1 : -1;
      kart.aiStuckTimer = 0;
      kart.aiReverseTimer = 0;
      kart.aiRetargetTimer = 0;
      kart.aiTickToggle = idx % 2;
      kart.aiCachedSteer = 0;
      kart.aiCachedDrift = false;
      this.players.set(id, kart);
    };

    this.countdownTimer = opts.countdown === true ? 3.5 : 0;

    roomPlayers.forEach((rp, idx) => {
      usedColors.add(rp.colorIndex);
      initKart(rp.id, rp.name, rp.colorIndex, idx, rp.connected, false, rp.kartStyle);
    });

    // Only fill with 4 bots when explicitly enabled (Solo PLAY quick match)
    const fillBots = opts.fillBots === true;
    if (fillBots) {
      let slot = roomPlayers.length;
      let botNum = 0;
      while (slot < config.MAX_PLAYERS_PER_ROOM) {
        let colorIdx = 0;
        for (let c = 0; c < config.PLAYER_COLORS.length; c++) {
          if (!usedColors.has(c)) {
            colorIdx = c;
            usedColors.add(c);
            break;
          }
        }
        const botName = BOT_NAMES[botNum % BOT_NAMES.length];
        const botStyle = (colorIdx + botNum) % 6;
        initKart(`bot_${slot}`, botName, colorIdx, slot, true, true, botStyle);
        slot += 1;
        botNum += 1;
      }
    }

    this.spawnInitialBags();
  }

  isSafeStashSpot(x, y, z) {
    const map = this.mapDef;
    const margin = 11;
    if (KartPhysics.isPointOutsideArena(map, x, z, margin)) return false;
    if (y < -0.1 || y > (map.deckY || 10) + 1.5) return false;

    // Exclude obstacles, pillars, rails, landmarks, and hill aprons when placing ground-level bags
    for (const s of map.solids) {
      if (s.shape === 'circle') {
        const d = Math.hypot(x - s.cx, z - s.cz);
        if (s.kind === 'landmark') {
          if (y + 1.5 >= s.y0 && d <= s.r + 4.8) return false;
        } else if (s.kind === 'plateau' && y < 1.0) {
          const sw = s.skirtW || KartPhysics.HILL_SKIRT_W;
          if (d <= s.r + sw + 2.5) return false;
        }
        continue;
      }
      if (s.kind === 'block' || s.kind === 'pillar' || s.kind === 'rail' || s.kind === 'hedge') {
        if (x >= s.x0 - 4.5 && x <= s.x1 + 4.5 && z >= s.z0 - 4.5 && z <= s.z1 + 4.5) {
          return false;
        }
      } else if (s.kind === 'plateau' && y < 1.0) {
        const sw = s.skirtW || KartPhysics.HILL_SKIRT_W;
        if (x >= s.x0 - sw - 2.5 && x <= s.x1 + sw + 2.5 && z >= s.z0 - sw - 2.5 && z <= s.z1 + sw + 2.5) {
          return false;
        }
      }
    }

    // Ramp bags must sit cleanly on the ramp driving surface (or clear outside its side hill wings)
    for (const r of map.ramps) {
      const rsw = r.sideSkirtW || KartPhysics.HILL_SKIRT_W;
      const inWing = (r.dir === 'z+' || r.dir === 'z-')
        ? (x >= r.x0 - rsw - 2.5 && x <= r.x1 + rsw + 2.5 && z >= r.z0 - 3.5 && z <= r.z1 + 3.5)
        : (x >= r.x0 - 3.5 && x <= r.x1 + 3.5 && z >= r.z0 - rsw - 2.5 && z <= r.z1 + rsw + 2.5);
      if (inWing) {
        const onRampSurface = x >= r.x0 + 2.2 && x <= r.x1 - 2.2 && z >= r.z0 + 2.2 && z <= r.z1 - 2.2;
        if (!onRampSurface) return false;
        const rampY = KartPhysics.getRampHeight(r, x, z);
        if (rampY === null || Math.abs(y - rampY) > 0.9) return false;
      }
    }

    // Double-check KartPhysics support and solid clearance
    const supportY = KartPhysics.getSupportY(map, x, y + 1.5, z);
    if (Math.abs(supportY - y) > 0.85) return false;
    if (KartPhysics.isPointSolid3D(map, x, y + 1.6, z, 3.0)) return false;

    // If elevated on plateau/bridge/tunnel_roof, ensure clean margin from exposed drop-off edges
    if (y > 4.0) {
      const onRamp = map.ramps.some((r) => x >= r.x0 + 2.5 && x <= r.x1 - 2.5 && z >= r.z0 + 2.5 && z <= r.z1 - 2.5);
      if (!onRamp) {
        let insetOk = false;
        for (const s of map.solids) {
          if (s.kind === 'plateau' || s.kind === 'bridge' || s.kind === 'tunnel_roof') {
            if (Math.abs(s.y1 - y) >= 1.2) continue;
            if (s.shape === 'circle') {
              if (Math.hypot(x - s.cx, z - s.cz) <= s.r - 3.6) {
                insetOk = true;
                break;
              }
            } else if (x >= s.x0 + 3.2 && x <= s.x1 - 3.2 && z >= s.z0 + 3.2 && z <= s.z1 - 3.2) {
              insetOk = true;
              break;
            }
          }
        }
        if (!insetOk) return false;
      }
    }

    // Never inside water, acid, lava, portals, heal pools, or directly on launch/boost pads
    for (const zn of (map.zones || [])) {
      const pad = zn.r + 5.0;
      if ((x - zn.x) * (x - zn.x) + (z - zn.z) * (z - zn.z) <= pad * pad) return false;
    }
    for (const jp of (map.jumpPads || [])) {
      const pad = jp.r + 4.0;
      if ((x - jp.x) * (x - jp.x) + (z - jp.z) * (z - jp.z) <= pad * pad) return false;
    }
    for (const bp of (map.boostPads || [])) {
      const pad = bp.r + 3.5;
      if ((x - bp.x) * (x - bp.x) + (z - bp.z) * (z - bp.z) <= pad * pad) return false;
    }

    return true;
  }

  sampleCandidateBagSpot() {
    const map = this.mapDef;
    const roll = Math.random();

    if (roll < 0.16 && map.ramps.length > 0) {
      // Sample on a reachable ramp
      const r = map.ramps[Math.floor(Math.random() * map.ramps.length)];
      const x = (r.x0 + 4) + Math.random() * Math.max(1, (r.x1 - r.x0) - 8);
      const z = (r.z0 + 4) + Math.random() * Math.max(1, (r.z1 - r.z0) - 8);
      const y = KartPhysics.getRampHeight(r, x, z);
      return { x, y, z };
    }

    if (roll < 0.38) {
      // Sample on an elevated plateau, bridge, or overpass deck
      const decks = map.solids.filter((s) => s.kind === 'plateau' || s.kind === 'bridge' || s.kind === 'tunnel_roof');
      if (decks.length > 0) {
        const s = decks[Math.floor(Math.random() * decks.length)];
        if (s.shape === 'circle') {
          const ang = Math.random() * Math.PI * 2;
          const rad = 11 + Math.random() * Math.max(2, s.r - 15);
          return { x: s.cx + Math.cos(ang) * rad, y: s.y1, z: s.cz + Math.sin(ang) * rad };
        }
        const x = (s.x0 + 4) + Math.random() * Math.max(1, (s.x1 - s.x0) - 8);
        const z = (s.z0 + 4) + Math.random() * Math.max(1, (s.z1 - s.z0) - 8);
        return { x, y: s.y1, z };
      }
    }

    // Sample across ground level (respecting oval footprint when shape === 'oval')
    if (map.shape === 'oval') {
      const ang = Math.random() * Math.PI * 2;
      const radScale = Math.sqrt(Math.random()) * 0.92;
      return {
        x: Math.cos(ang) * (map.halfW - 12) * radScale,
        y: 0,
        z: Math.sin(ang) * (map.halfD - 12) * radScale
      };
    }
    const x = -(map.halfW - 12) + Math.random() * ((map.halfW - 12) * 2);
    const z = -(map.halfD - 12) + Math.random() * ((map.halfD - 12) * 2);
    return { x, y: 0, z };
  }

  getSafeSpotPool() {
    let pool = SAFE_SPOT_POOL_CACHE.get(this.mapId);
    if (pool) return pool;
    pool = [];
    for (let i = 0; i < 800 && pool.length < 160; i++) {
      const cand = this.sampleCandidateBagSpot();
      if (this.isSafeStashSpot(cand.x, cand.y, cand.z)) {
        pool.push({ x: round2(cand.x), y: round2(cand.y), z: round2(cand.z) });
      }
    }
    SAFE_SPOT_POOL_CACHE.set(this.mapId, pool);
    return pool;
  }

  findSafeStashSpot(avoidSpot = null, minBagGap = config.STASH_RESPAWN_MIN_GAP, minPlayerGap = config.STASH_PLAYER_CLEARANCE) {
    const avoidGap = config.STASH_AVOID_PREV_SPOT_DIST || 24;
    const avoidGap2 = avoidGap * avoidGap;
    const playerGap2 = minPlayerGap * minPlayerGap;
    const activeKarts = this._activeKarts;
    activeKarts.length = 0;
    for (const p of this.players.values()) {
      if (p.connected && p.respawnTimer <= 0) activeKarts.push(p);
    }

    let bestFallback = null;
    let bestFallbackScore = -1;

    const passesConstraints = (cand, bagGap2) => {
      if (avoidSpot) {
        const dPrev2 = (cand.x - avoidSpot.x) ** 2 + (cand.z - avoidSpot.z) ** 2;
        if (dPrev2 < avoidGap2) return false;
      }
      for (let i = 0; i < this.boxes.length; i++) {
        const b = this.boxes[i];
        const d2 = (cand.x - b.x) ** 2 + (cand.z - b.z) ** 2;
        if (d2 < bagGap2) return false;
      }
      for (let i = 0; i < activeKarts.length; i++) {
        const k = activeKarts[i];
        const d2 = (cand.x - k.x) ** 2 + (cand.z - k.z) ** 2;
        if (d2 < playerGap2) return false;
      }
      return true;
    };

    const minDist2ToAll = (cand) => {
      let minD2 = Infinity;
      for (let i = 0; i < this.boxes.length; i++) {
        const b = this.boxes[i];
        const d2 = (cand.x - b.x) ** 2 + (cand.z - b.z) ** 2;
        if (d2 < minD2) minD2 = d2;
      }
      for (let i = 0; i < activeKarts.length; i++) {
        const k = activeKarts[i];
        const d2 = (cand.x - k.x) ** 2 + (cand.z - k.z) ** 2;
        if (d2 < minD2) minD2 = d2;
      }
      if (avoidSpot) {
        const d2 = (cand.x - avoidSpot.x) ** 2 + (cand.z - avoidSpot.z) ** 2;
        if (d2 < minD2) minD2 = d2;
      }
      return minD2;
    };

    const pool = this._safeSpotPool;
    const bagTiers = [minBagGap, Math.max(20, minBagGap * 0.72), Math.max(14, minBagGap * 0.45)];
    if (pool && pool.length > 0) {
      for (const gap of bagTiers) {
        const gap2 = gap * gap;
        for (let attempt = 0; attempt < 64; attempt++) {
          const cand = pool[Math.floor(Math.random() * pool.length)];
          const score = minDist2ToAll(cand);
          if (score > bestFallbackScore) {
            bestFallbackScore = score;
            bestFallback = cand;
          }
          if (passesConstraints(cand, gap2)) {
            return cand;
          }
        }
      }
    }

    if (bestFallback) return bestFallback;
    const sp = this.mapDef.spawns[0] || { x: 0, y: 0, z: 0 };
    return { x: sp.x, y: sp.y || 0, z: sp.z };
  }

  botFallsForTrap(botId, bagId) {
    // Deterministic 50/50 per-(bot, bag) roll so bots commit cleanly instead of jittering
    const str = String(botId || '');
    let h = (bagId * 2654435761) >>> 0;
    for (let i = 0; i < str.length; i++) {
      h = ((h ^ str.charCodeAt(i)) * 16777619) >>> 0;
    }
    return (h % 1000) / 1000 < (Number(config.BOT_TRAP_PICKUP_CHANCE) ?? 0.5);
  }

  canPlaceTrapAt(x, z) {
    const minTrapGap = Number(config.TRAP_BAG_MIN_GAP) || 55;
    const minGap2 = minTrapGap * minTrapGap;
    for (const b of this.boxes) {
      if (!b.isTrap) continue;
      const dx = b.x - x;
      const dz = b.z - z;
      if (dx * dx + dz * dz < minGap2) return false;
    }
    return true;
  }

  rollTrapFlag(x, z) {
    const chance = Number(config.TRAP_BAG_CHANCE) || (1 / 6);
    if (Math.random() >= chance) return false;
    return this.canPlaceTrapAt(x, z);
  }

  spawnInitialBags() {
    this.boxes = [];
    this.boxesDirty = true;
    this.pendingBagSpawns = [];
    this.snapSeq = 0;
    this.forceFullNext = true;
    this.lastKartSnap = new Map();
    this.lastBoxesSig = '';
    this.lastMetaSnap = { ph: null, mp: null, cd: null, tl: null, hadPr: false, hadMn: false };
    this.botSolids = (this.mapDef.solids || []).filter((s) => s.kind !== 'rail');
    const maxBags = config.STASH_MAX_BAGS || 8;
    for (let i = 0; i < maxBags; i++) {
      const spot = this.findSafeStashSpot(null, config.STASH_START_MIN_GAP || 66, 14);
      const sx = round2(spot.x);
      const sz = round2(spot.z);
      this.boxes.push({
        id: this.nextBagId++,
        x: sx,
        y: round2(spot.y),
        z: sz,
        isTrap: this.rollTrapFlag(sx, sz)
      });
    }
    // Guarantee ~1 trap bag mixes into a full 8-bag start if random roll produced 0 traps
    if (maxBags >= 6 && !this.boxes.some((b) => b.isTrap) && this.boxes.length > 0) {
      const last = this.boxes[this.boxes.length - 1];
      if (this.canPlaceTrapAt(last.x, last.z)) last.isTrap = true;
    }
  }

  setPlayerConnected(playerId, connected) {
    const k = this.players.get(playerId);
    if (k) k.connected = Boolean(connected);
  }

  removePlayer(playerId) {
    this.players.delete(playerId);
  }

  setPlayerInput(playerId, inputObj, seq) {
    const k = this.players.get(playerId);
    if (!k) return;

    if (typeof seq === 'number' && Number.isFinite(seq) && seq >= k.lastAckSeq) {
      k.lastAckSeq = seq;
    }

    if (inputObj && typeof inputObj === 'object') {
      k.input.throttle = clamp(Number(inputObj.throttle) || 0, -1, 1);
      k.input.steer = clamp(Number(inputObj.steer) || 0, -1, 1);
      k.input.drift = Boolean(inputObj.drift);
      k.input.fire = Boolean(inputObj.fire);
      if (inputObj.jump) {
        k.input.jump = true;
      }
    }
  }

  triggerPlayerAttack(playerId) {
    if (this.phase !== 'playing' || this.countdownTimer > 0) return false;
    const k = this.players.get(playerId);
    if (!k || !k.connected || k.respawnTimer > 0) return false;
    return this.fireKartWeapon(k);
  }

  fireKartWeapon(k) {
    if (!k.weaponId || k.weaponAmmo <= 0 || k.fireCooldown > 0 || k.equipLockTimer > 0) return false;
    const wDef = KartPhysics.WEAPONS_3D.find((w) => w.id === k.weaponId);
    if (!wDef) return false;

    k.fireCooldown = wDef.cooldown;
    k.weaponAmmo -= 1;

    // Front-only firing strictly along kart facing yaw (bots add small aim noise so they can miss)
    let aimYaw = k.yaw;
    if (k.isBot) {
      aimYaw += (Math.random() - 0.5) * 0.2;
    }
    const fx = -Math.sin(aimYaw);
    const fz = -Math.cos(aimYaw);
    const pitchSin = Math.sin(k.pitch || 0);

    if (wDef.id === 'disco') {
      // Short forward arc bomb bounce (no target seeking)
      this.projectiles.push({
        id: this.nextEntityId++,
        ownerId: k.id,
        colorIndex: k.colorIndex,
        kind: 'disco',
        x: k.x + fx * 3.2,
        y: k.y + 1.5,
        z: k.z + fz * 3.2,
        vx: fx * 54,
        vy: 16 + pitchSin * 20,
        vz: fz * 54,
        yaw: aimYaw,
        life: 2.6,
        bounces: 3,
        targetId: null
      });
      this.events.push(['fire', k.id, 0]);
    } else if (wDef.id === 'bees') {
      // Straight-flying swarm bolt out the front
      this.projectiles.push({
        id: this.nextEntityId++,
        ownerId: k.id,
        colorIndex: k.colorIndex,
        kind: 'bees',
        x: k.x + fx * 3.2,
        y: k.y + 1.55,
        z: k.z + fz * 3.2,
        vx: fx * 72,
        vy: pitchSin * 72,
        vz: fz * 72,
        yaw: aimYaw,
        life: 2.2,
        bounces: 0,
        targetId: null
      });
      this.events.push(['fire', k.id, 1]);
    } else if (wDef.id === 'glove') {
      // Straight high-speed spring punch out the front
      this.projectiles.push({
        id: this.nextEntityId++,
        ownerId: k.id,
        colorIndex: k.colorIndex,
        kind: 'glove',
        x: k.x + fx * 3.4,
        y: k.y + 1.4,
        z: k.z + fz * 3.4,
        vx: fx * 94,
        vy: pitchSin * 94,
        vz: fz * 94,
        yaw: aimYaw,
        life: 0.62,
        bounces: 0,
        targetId: null
      });
      this.events.push(['fire', k.id, 2]);
    } else if (wDef.id === 'cloud') {
      // Drifts straight ahead out of the front and zaps below after ~0.95s
      this.projectiles.push({
        id: this.nextEntityId++,
        ownerId: k.id,
        colorIndex: k.colorIndex,
        kind: 'cloud',
        x: k.x + fx * 6.0,
        y: k.y + 6.8,
        z: k.z + fz * 6.0,
        vx: fx * 42,
        vy: 0,
        vz: fz * 42,
        yaw: aimYaw,
        life: 0.95,
        bounces: 0,
        targetId: null
      });
      this.events.push(['fire', k.id, 3]);
    } else if (wDef.id === 'freeze') {
      // Straight ice orb shot out the front
      this.projectiles.push({
        id: this.nextEntityId++,
        ownerId: k.id,
        colorIndex: k.colorIndex,
        kind: 'freeze',
        x: k.x + fx * 3.2,
        y: k.y + 1.45,
        z: k.z + fz * 3.2,
        vx: fx * 76,
        vy: pitchSin * 76,
        vz: fz * 76,
        yaw: aimYaw,
        life: 2.2,
        bounces: 0,
        targetId: null
      });
      this.events.push(['fire', k.id, 4]);
    } else if (wDef.id === 'hammer') {
      // Front-biased melee slam
      const smashCx = k.x + fx * 6.5;
      const smashCz = k.z + fz * 6.5;
      const smashRad = 15.5;
      const r2 = smashRad * smashRad;
      this.events.push(['fire', k.id, 5]);
      this.events.push(['hammer', round2(smashCx), round2(k.y + 1.0), round2(smashCz), smashRad]);
      for (const victim of this.players.values()) {
        if (victim.id === k.id || !victim.connected || victim.respawnTimer > 0) continue;
        const dx = victim.x - smashCx;
        const dy = victim.y - k.y;
        const dz = victim.z - smashCz;
        const d2 = dx * dx + dz * dz;
        if (d2 <= r2 && Math.abs(dy) < 6.5) {
          const d = Math.hypot(victim.x - k.x, victim.z - k.z) || 1;
          const kx = (victim.x - k.x) / d;
          const kz = (victim.z - k.z) / d;
          this.applyDamage(victim, 100, k.id, 5, kx * 50, kz * 50);
          victim.vy = Math.max(victim.vy, 24);
        }
      }
    } else if (wDef.id === 'puff_rocket') {
      const launchY = k.y + 1.65;
      const initSpeed = 50;
      this.projectiles.push({
        id: this.nextEntityId++,
        ownerId: k.id,
        colorIndex: k.colorIndex,
        kind: 'puff_rocket',
        x: k.x + fx * 3.4,
        y: launchY,
        z: k.z + fz * 3.4,
        vx: fx * initSpeed,
        vy: pitchSin * initSpeed,
        vz: fz * initSpeed,
        dirX: fx,
        dirY: pitchSin,
        dirZ: fz,
        speed: initSpeed,
        yaw: aimYaw,
        life: Number(config.PUFF_ROCKET_LIFETIME_S) || 4.0,
        bounces: 0,
        targetId: null
      });
      this.events.push(['fire', k.id, 6]);
    } else if (wDef.id === 'mine') {
      // Drop behind the kart
      this.mines.push({
        id: this.nextEntityId++,
        ownerId: k.id,
        colorIndex: k.colorIndex,
        x: k.x - fx * 3.6,
        y: k.y,
        z: k.z - fz * 3.6,
        armTimer: 0.45,
        life: 24
      });
      this.events.push(['fire', k.id, 7]);
    }

    if (k.weaponAmmo <= 0) {
      k.weaponId = null;
      k.weaponAmmo = 0;
      k.lockTargetId = '';
    }
    return true;
  }

  pickSafestSpawn() {
    const spawns = this.mapDef.spawns;
    let best = spawns[0];
    let bestMinD2 = -1;
    for (const sp of spawns) {
      let minD2 = Infinity;
      for (const k of this.players.values()) {
        if (!k.connected || k.respawnTimer > 0) continue;
        const dx = k.x - sp.x;
        const dz = k.z - sp.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD2) minD2 = d2;
      }
      if (minD2 > bestMinD2) {
        bestMinD2 = minD2;
        best = sp;
      }
    }
    return best;
  }

  respawnKart(k) {
    const sp = this.pickSafestSpawn();
    k.x = sp.x;
    k.y = sp.y;
    k.z = sp.z;
    k.yaw = sp.yaw || 0;
    k.vx = 0;
    k.vy = 0;
    k.vz = 0;
    k.speed = 0;
    k.driftDir = 0;
    k.driftCharge = 0;
    k.boostTimer = 0;
    k.hp = k.maxHp;
    k.respawnTimer = 0;
    k.spawnInvuln = 3.0;
    k.freezeTimer = 0;
    k.lockTargetId = '';
    k.weaponId = null;
    k.weaponAmmo = 0;
    k.equipLockTimer = 0;
    this.events.push(['resp', k.id]);
  }

  applyDamage(victim, amount, attackerId, weaponIdx, knockX = 0, knockZ = 0) {
    if (!victim || !victim.connected || victim.respawnTimer > 0 || victim.spawnInvuln > 0) return;

    if (victim.shieldHp > 0 && victim.shieldTimer > 0) {
      victim.shieldHp -= 1;
      if (victim.shieldHp <= 0) victim.shieldTimer = 0;
      victim.vx += knockX * 0.45;
      victim.vz += knockZ * 0.45;
      this.events.push(['shd', victim.id]);
      return;
    }

    const dmg = Math.max(1, Math.round(amount));
    victim.hp = Math.max(0, victim.hp - dmg);
    victim.vx += knockX;
    victim.vz += knockZ;
    victim.vy = Math.max(victim.vy, Math.min(18, Math.hypot(knockX, knockZ) * 0.35));

    const attacker = attackerId ? this.players.get(attackerId) : null;
    if (attacker && attacker.id !== victim.id) {
      attacker.damageDealt += dmg;
      this.events.push(['hit', attacker.id, victim.id, dmg]);
    }
    this.events.push(['hurt', victim.id, dmg]);

    if (victim.hp <= 0) {
      victim.respawnTimer = 3.0;
      victim.deaths += 1;
      victim.weaponId = null;
      victim.weaponAmmo = 0;
      victim.equipLockTimer = 0;
      victim.shieldTimer = 0;
      victim.shieldHp = 0;
      victim.boostTimer = 0;
      victim.freezeTimer = 0;
      victim.lockTargetId = '';

      if (attacker && attacker.id !== victim.id) {
        attacker.kills += 1;
        this.teamKills += 1;
      }

      this.events.push(['exp', round2(victim.x), round2(victim.y + 1.2), round2(victim.z), 12]);
      this.events.push(['kill', attacker ? attacker.id : '', victim.id, weaponIdx >= 0 ? weaponIdx : -1]);
    }
  }

  detonatePuffRocket(x, y, z, attackerId, directVictim = null) {
    const blastRad = Number(config.PUFF_ROCKET_BLAST_RADIUS) || 11.5;
    const directDmg = Number(config.PUFF_ROCKET_DIRECT_DMG) || 50;
    const splashDmg = Number(config.PUFF_ROCKET_SPLASH_DMG) || 25;
    this.events.push(['exp', round2(x), round2(y), round2(z), blastRad]);

    if (directVictim && directVictim.id !== attackerId && directVictim.connected && directVictim.respawnTimer <= 0) {
      const dx = directVictim.x - x;
      const dz = directVictim.z - z;
      const horiz = Math.hypot(dx, dz) || 1;
      this.applyDamage(directVictim, directDmg, attackerId, 6, (dx / horiz) * 28, (dz / horiz) * 28);
    }

    const r2 = blastRad * blastRad;
    for (const k of this.players.values()) {
      if (!k.connected || k.respawnTimer > 0 || k.id === attackerId) continue;
      if (directVictim && k.id === directVictim.id) continue;
      const dx = k.x - x;
      const dy = (k.y + 1.0) - y;
      const dz = k.z - z;
      if (dx * dx + dy * dy + dz * dz <= r2) {
        const horiz = Math.hypot(dx, dz) || 1;
        this.applyDamage(k, splashDmg, attackerId, 6, (dx / horiz) * 18, (dz / horiz) * 18);
      }
    }
  }

  detonateExplosion(x, y, z, radius, maxDmg, attackerId, weaponIdx) {
    this.events.push(['exp', round2(x), round2(y), round2(z), radius]);
    const r2 = radius * radius;
    for (const k of this.players.values()) {
      if (!k.connected || k.respawnTimer > 0) continue;
      const dx = k.x - x;
      const dy = (k.y + 1.0) - y;
      const dz = k.z - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 <= r2) {
        const d = Math.sqrt(d2) || 0.01;
        const falloff = d <= 3.5 ? 1 : 1 - ((d - 3.5) / Math.max(1, radius - 3.5)) * 0.65;
        const dmg = maxDmg * falloff;
        const knock = 34 * falloff;
        const horiz = Math.hypot(dx, dz) || 1;
        this.applyDamage(k, dmg, attackerId, weaponIdx, (dx / horiz) * knock, (dz / horiz) * knock);
      }
    }
  }

  isBotPointBlocked(x, y, z, radius) {
    const map = this.mapDef;
    if (KartPhysics.isPointOutsideArena(map, x, z, radius)) return true;
    for (let i = 0; i < this.botSolids.length; i++) {
      const s = this.botSolids[i];
      if (s.kind === 'plateau') continue; // Smooth 360-degree drivable hills are climbable from any angle
      if (s.shiftGroup !== undefined && s.shiftGroup !== this.mapDef.activeHedgeGroup) continue;
      if (y < s.y0 || y >= s.y1) continue;
      if (s.shape === 'circle') {
        const r = s.r + radius;
        const dx = x - s.cx;
        const dz = z - s.cz;
        if (dx * dx + dz * dz <= r * r) return true;
      } else if (x + radius > s.x0 && x - radius < s.x1 && z + radius > s.z0 && z - radius < s.z1) {
        return true;
      }
    }
    if (y < 2.2 && Array.isArray(map.zones)) {
      for (let i = 0; i < map.zones.length; i++) {
        const z = map.zones[i];
        if (z.type !== 'hazard') continue;
        const hr = z.r + radius + 2.5;
        const dx = x - z.x;
        const dz = z - z.z;
        if (dx * dx + dz * dz <= hr * hr) return true;
      }
    }
    return false;
  }

  updateBotInput(bot, dt) {
    const fx = -Math.sin(bot.yaw);
    const fz = -Math.cos(bot.yaw);
    const rx = Math.cos(bot.yaw);
    const rz = -Math.sin(bot.yaw);

    // Stuck recovery
    if (bot.aiReverseTimer > 0) {
      bot.aiReverseTimer = Math.max(0, bot.aiReverseTimer - dt);
      bot.input.throttle = -1;
      bot.input.steer = bot.aiTurnBias;
      bot.input.drift = false;
      bot.input.fire = false;
      return;
    }

    if (Math.abs(bot.speed) < 7 * (KartPhysics.KART_SPEED_MULTIPLIER || 1)) {
      bot.aiStuckTimer += dt;
      if (bot.aiStuckTimer > 0.75) {
        bot.aiStuckTimer = 0;
        bot.aiReverseTimer = 0.65;
        bot.aiTurnBias = -bot.aiTurnBias;
        return;
      }
    } else {
      bot.aiStuckTimer = 0;
    }

    // Run full target search + obstacle check at 15Hz (every 2nd tick) to save server CPU
    bot.aiTickToggle = (bot.aiTickToggle + 1) & 1;
    let nearestRival = null;
    let nearestRivalD2 = Infinity;
    for (const other of this.players.values()) {
      if (other.id === bot.id || !other.connected || other.respawnTimer > 0) continue;
      const dx = other.x - bot.x;
      const dz = other.z - bot.z;
      const d2 = dx * dx + dz * dz;
      const invulnPenalty = other.spawnInvuln > 0 ? 18000 : 0;
      if (d2 + invulnPenalty < nearestRivalD2) {
        nearestRivalD2 = d2 + invulnPenalty;
        nearestRival = other;
      }
    }

    if (bot.aiTickToggle === 0) {
      let tx = 0;
      let tz = 0;
      let hasGoal = false;
      let bestBox = null;

      if (!bot.weaponId) {
        let bestScore = Infinity;
        for (const b of this.boxes) {
          if (b.isTrap && !this.botFallsForTrap(bot.id, b.id)) continue;
          const dx = b.x - bot.x;
          const dz = b.z - bot.z;
          const dyPenalty = Math.abs(b.y - bot.y) > 4 ? 5500 : 0;
          const sc = dx * dx + dz * dz + dyPenalty;
          if (sc < bestScore) {
            bestScore = sc;
            bestBox = b;
          }
        }
        if (bestBox) {
          tx = bestBox.x;
          tz = bestBox.z;
          hasGoal = true;
        }
      }

      if (!hasGoal && nearestRival) {
        // Steer directly toward rival (with slight lead) so bots manually line up front shots
        tx = nearestRival.x + (nearestRival.vx || 0) * 0.25;
        tz = nearestRival.z + (nearestRival.vz || 0) * 0.25;
        hasGoal = true;
      }

      const dx = tx - bot.x;
      const dz = tz - bot.z;
      const dist = Math.hypot(dx, dz) || 1;
      const rightDot = (rx * dx + rz * dz) / dist;
      let steer = clamp(-rightDot * 2.2, -1, 1);

      const probeX = bot.x + fx * 11;
      const probeZ = bot.z + fz * 11;
      if (this.isBotPointBlocked(probeX, bot.y + 1.0, probeZ, 1.6)) {
        const leftOpen = !this.isBotPointBlocked(bot.x + (fx - rx * 0.55) * 11, bot.y + 1.0, bot.z + (fz - rz * 0.55) * 11, 1.4);
        const rightOpen = !this.isBotPointBlocked(bot.x + (fx + rx * 0.55) * 11, bot.y + 1.0, bot.z + (fz + rz * 0.55) * 11, 1.4);
        if (leftOpen && !rightOpen) steer = 1;
        else if (rightOpen && !leftOpen) steer = -1;
        else steer = bot.aiTurnBias;
      }

      bot.aiCachedSteer = steer;
      bot.aiCachedDrift = Math.abs(rightDot) > 0.65 && bot.speed > 26 * (KartPhysics.KART_SPEED_MULTIPLIER || 1);
    }

    bot.input.throttle = 1;
    bot.input.steer = bot.aiCachedSteer;
    bot.input.drift = bot.aiCachedDrift;
    bot.input.jump = false;
    bot.input.fire = false;

    // Manual front-aim weapon firing: only shoot when bot nose points closely at rival
    if (bot.weaponId && bot.weaponAmmo > 0 && bot.equipLockTimer <= 0 && nearestRival && nearestRival.spawnInvuln <= 0) {
      const rdx = nearestRival.x - bot.x;
      const rdz = nearestRival.z - bot.z;
      const rDist = Math.hypot(rdx, rdz) || 1;
      const fwdDot = (fx * rdx + fz * rdz) / rDist;
      const sameHeight = Math.abs(nearestRival.y - bot.y) < 6.0;

      if (bot.weaponId === 'hammer') {
        if (sameHeight && rDist < 17.5 && fwdDot > 0.25) bot.input.fire = true;
      } else if (bot.weaponId === 'glove') {
        if (sameHeight && rDist < 42 && fwdDot > 0.88) bot.input.fire = true;
      } else if (bot.weaponId === 'cloud' || bot.weaponId === 'disco') {
        if (rDist < 54 && fwdDot > 0.86) bot.input.fire = true;
      } else if (rDist < 88 && fwdDot > 0.90) {
        bot.input.fire = true;
      }
    }
  }

  step(dt) {
    this.elapsed += dt;
    if (this.phase !== 'playing') return;

    // Require at least one connected human player (keep bots paused if solo human drops briefly)
    let hasConnectedHuman = false;
    let anyHumanExists = false;
    const connectedKarts = this._connectedKarts;
    connectedKarts.length = 0;
    for (const k of this.players.values()) {
      if (!k.isBot) anyHumanExists = true;
      if (k.connected) {
        connectedKarts.push(k);
        if (!k.isBot) hasConnectedHuman = true;
      }
    }
    if (!hasConnectedHuman && (connectedKarts.length === 0 || anyHumanExists)) return;

    // 3-2-1-GO countdown freeze before driving, bots, and match clock start
    if (this.countdownTimer > 0) {
      this.countdownTimer = Math.max(0, this.countdownTimer - dt);
      for (const k of connectedKarts) {
        k.vx = 0;
        k.vy = 0;
        k.vz = 0;
        k.speed = 0;
        k.input.jump = false;
      }
      return;
    }

    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    if (this.timeRemaining <= 0) {
      this.endReason = 'time_up';
      this.phase = 'gameover';
      this.projectiles = [];
      this.mines = [];
      if (this.onPhaseChange) this.onPhaseChange('gameover', this.wave);
      return;
    }

    // 1. Update kart timers, respawns, AI bot steering, physics, and hold-fire weapons
    const aliveKarts = this._aliveKarts;
    aliveKarts.length = 0;
    for (const k of connectedKarts) {
      if (k.fireCooldown > 0) k.fireCooldown = Math.max(0, k.fireCooldown - dt);
      if (k.equipLockTimer > 0) k.equipLockTimer = Math.max(0, k.equipLockTimer - dt);
      if (k.spawnInvuln > 0) k.spawnInvuln = Math.max(0, k.spawnInvuln - dt);
      if (k.shieldTimer > 0) {
        k.shieldTimer = Math.max(0, k.shieldTimer - dt);
        if (k.shieldTimer <= 0) k.shieldHp = 0;
      }

      if (k.respawnTimer > 0) {
        k.respawnTimer = Math.max(0, k.respawnTimer - dt);
        k.input.jump = false;
        if (k.respawnTimer <= 0) {
          this.respawnKart(k);
        } else {
          continue;
        }
      }

      k.lockTargetId = '';

      if (k.isBot) {
        this.updateBotInput(k, dt);
      }

      aliveKarts.push(k);
      k._prevX = k.x;
      k._prevY = k.y;
      k._prevZ = k.z;
      const ev = KartPhysics.stepKart(k, k.input, dt, this.mapDef);
      k.input.jump = false;
      if (ev.triggeredJumpPad) this.events.push(['jpad', k.id]);
      if (ev.triggeredBoostPad) this.events.push(['bpad', k.id]);

      if (k.input.fire && k.weaponId) {
        this.fireKartWeapon(k);
      }

      // Interactive Map Zones (Healing Springs, Acid/Lava Hazards, Warp Portals)
      for (const z of (this.mapDef.zones || [])) {
        if (Math.abs(k.y - z.y) > 3.2) continue;
        const dx = k.x - z.x;
        const dz = k.z - z.z;
        if (dx * dx + dz * dz <= z.r * z.r) {
          if (z.type === 'heal') {
            k.zoneHealFrac += 10 * dt;
            if (k.zoneHealFrac >= 1) {
              const whole = Math.floor(k.zoneHealFrac);
              k.zoneHealFrac -= whole;
              if (k.hp < k.maxHp) {
                k.hp = Math.min(k.maxHp, k.hp + whole);
              }
            }
          } else if (z.type === 'hazard') {
            k.hazardSlowTimer = 0.25;
            if (k.hazardCooldown <= 0) {
              k.hazardCooldown = 0.8;
              k.vy = Math.max(k.vy, z.bounceVy || 10);
              this.applyDamage(k, z.dmg || 14, null, -1, 0, 0);
            }
          } else if (z.type === 'portal' && k.portalCooldown <= 0) {
            k.portalCooldown = 2.8;
            this.events.push(['portal', k.id, round2(k.x), round2(k.y), round2(k.z), z.tx, z.ty, z.tz]);
            k.x = z.tx;
            k.y = z.ty;
            k.z = z.tz;
            k.vy = Math.max(k.vy, 6);
          }
        }
      }
    }

    // 2. Kart-to-kart 3D bump collisions + Turbo Ramming damage
    const minDist = KartPhysics.KART_RADIUS * 2;
    const minDistSq = minDist * minDist;
    for (let i = 0; i < aliveKarts.length; i++) {
      for (let j = i + 1; j < aliveKarts.length; j++) {
        const a = aliveKarts[i];
        const b = aliveKarts[j];
        if (Math.abs(a.y - b.y) >= KartPhysics.KART_HEIGHT) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= minDistSq) continue;

        const d = Math.sqrt(d2) || 0.001;
        const nx = dx / d;
        const nz = dz / d;
        const overlap = (minDist - d) * 0.5;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;

        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const vn = rvx * nx + rvz * nz;
        if (vn < 0) {
          const impulse = -vn * 0.72;
          a.vx -= nx * impulse;
          a.vz -= nz * impulse;
          b.vx += nx * impulse;
          b.vz += nz * impulse;

          // Nitro boost ram damage
          const ramThreshold = 34 * (KartPhysics.KART_SPEED_MULTIPLIER || 1);
          if (a.boostTimer > 0.1 && b.boostTimer <= 0 && -vn > ramThreshold) {
            this.applyDamage(b, 22, a.id, 5, nx * 28, nz * 28);
          } else if (b.boostTimer > 0.1 && a.boostTimer <= 0 && -vn > ramThreshold) {
            this.applyDamage(a, 22, b.id, 5, -nx * 28, -nz * 28);
          }
        }
      }
    }

    // 3. Stash Bags (individual 3-5s replacement timers, max 8 active bags, unarmed pickup only)
    const minDelay = Number(config.STASH_SPAWN_MIN_DELAY_S) || 3;
    const maxDelay = Number(config.STASH_SPAWN_MAX_DELAY_S) || 5;
    const maxBags = Number(config.STASH_MAX_BAGS) || 8;

    for (let ti = this.pendingBagSpawns.length - 1; ti >= 0; ti--) {
      const pending = this.pendingBagSpawns[ti];
      pending.timer -= dt;
      if (pending.timer <= 0) {
        this.pendingBagSpawns.splice(ti, 1);
        if (this.boxes.length < maxBags) {
          const spot = this.findSafeStashSpot(pending.avoidSpot);
          const bx = round2(spot.x);
          const bz = round2(spot.z);
          const bag = {
            id: this.nextBagId++,
            x: bx,
            y: round2(spot.y),
            z: bz,
            isTrap: this.rollTrapFlag(bx, bz)
          };
          this.boxes.push(bag);
          this.boxesDirty = true;
          this.events.push(['bag_drop', bag.id, bag.x, bag.y, bag.z, bag.isTrap ? 1 : 0]);
        }
      }
    }

    const pickupExtra = Number(config.PICKUP_EXTRA_RADIUS);
    const pickupR = KartPhysics.KART_RADIUS + (Number.isFinite(pickupExtra) ? pickupExtra : 3.6);
    const boxTouchR2 = pickupR * pickupR;

    const canKartReachBag = (kx, ky, kz, box) => {
      // Block pickup from different elevation levels (e.g. under a bridge or up on deck)
      if (Math.abs((ky + 1.0) - (box.y + 1.4)) > 2.6) return false;
      // Block pickup through walls, hedges, landmarks, or hillside solids
      for (let s = 1; s <= 4; s++) {
        const u = s / 5;
        const sx = kx + (box.x - kx) * u;
        const sy = ky + (box.y - ky) * u + 1.25;
        const sz = kz + (box.z - kz) * u;
        if (KartPhysics.isPointSolid3D(this.mapDef, sx, sy, sz, 0.35)) {
          return false;
        }
      }
      return true;
    };

    for (let bi = this.boxes.length - 1; bi >= 0; bi--) {
      const box = this.boxes[bi];
      let bestKart = null;
      let bestDist2 = Infinity;

      for (const k of aliveKarts) {
        if (k.weaponId) continue; // Already holding a weapon: drive right through without collecting
        if (box.isTrap && k.isBot && !this.botFallsForTrap(k.id, box.id)) continue; // Bots avoid ~half of traps

        // Closest point on the kart's swept path segment (prev -> current) so boosting never skips a pickup
        const px = typeof k._prevX === 'number' ? k._prevX : k.x;
        const py = typeof k._prevY === 'number' ? k._prevY : k.y;
        const pz = typeof k._prevZ === 'number' ? k._prevZ : k.z;
        const segDx = k.x - px;
        const segDz = k.z - pz;
        const segLen2 = segDx * segDx + segDz * segDz;
        const t = segLen2 > 0.0001
          ? clamp(((box.x - px) * segDx + (box.z - pz) * segDz) / segLen2, 0, 1)
          : 1;
        const cx = px + segDx * t;
        const cy = py + (k.y - py) * t;
        const cz = pz + segDz * t;

        const dx = cx - box.x;
        const dz = cz - box.z;
        const d2 = dx * dx + dz * dz;
        if (d2 <= boxTouchR2 && d2 < bestDist2 && canKartReachBag(cx, cy, cz, box)) {
          bestDist2 = d2;
          bestKart = k;
        }
      }

      if (bestKart) {
        const k = bestKart;
        const bx = round2(box.x);
        const by = round2(box.y);
        const bz = round2(box.z);
        this.boxes.splice(bi, 1);
        this.boxesDirty = true;

        if (box.isTrap) {
          // Fake weapon bag (trap bag): weapon slot stays empty, knockback + 25 dmg (down to 1 HP max, 0 under 30 HP / shield / spawnInvuln)
          const immune = k.spawnInvuln > 0 || (k.shieldTimer > 0 && k.shieldHp > 0);
          const lowHpSafe = k.hp < (Number(config.TRAP_BAG_LOW_HP_THRESHOLD) || 30);
          let dmg = 0;
          if (!immune && !lowHpSafe) {
            const rawDmg = Number(config.TRAP_BAG_DAMAGE) || 25;
            const minHp = Number(config.TRAP_BAG_MIN_HP) || 1;
            dmg = Math.min(rawDmg, Math.max(0, k.hp - minHp));
            k.hp = Math.max(minHp, k.hp - dmg);
          }
          const kx = k.x - bx;
          const kz = k.z - bz;
          const kLen = Math.hypot(kx, kz) || 1;
          const rx = kLen > 0.05 ? kx / kLen : Math.sin(k.yaw);
          const rz = kLen > 0.05 ? kz / kLen : Math.cos(k.yaw);
          k.vx = rx * 28;
          k.vz = rz * 28;
          k.vy = Math.max(k.vy, 10);
          k.grounded = false;
          this.events.push(['trap', k.id, bx, by, bz, round2(dmg)]);
        } else {
          const puffIdx = weaponIndexOf('puff_rocket');
          const puffRate = Number(config.PUFF_ROCKET_DROP_RATE) || 0.22;
          let wIdx = 0;
          if (puffIdx >= 0 && Math.random() < puffRate) {
            wIdx = puffIdx;
          } else {
            const others = [];
            for (let wi = 0; wi < KartPhysics.WEAPONS_3D.length; wi++) {
              if (wi !== puffIdx) others.push(wi);
            }
            wIdx = others[Math.floor(Math.random() * others.length)] || 0;
          }
          const wDef = KartPhysics.WEAPONS_3D[wIdx];
          k.weaponId = wDef.id;
          k.weaponAmmo = wDef.ammo;
          k.fireCooldown = 0;
          k.equipLockTimer = 1.45;
          this.events.push(['box', k.id, bx, by, bz, wIdx]);
        }

        if (this.boxes.length + this.pendingBagSpawns.length < maxBags) {
          const delay = minDelay + Math.random() * Math.max(0, maxDelay - minDelay);
          this.pendingBagSpawns.push({
            timer: delay,
            avoidSpot: { x: bx, y: by, z: bz }
          });
        }
      }
    }

    // 4. Projectiles & Active Weapon Effects (Disco Bomb, Bee Swarm, Boxing Glove, Thunder Cloud, Freeze Bubble)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;

      if (p.kind === 'cloud') {
        // Drifts straight ahead out the front inside the arena boundary and zaps below after ~0.95s
        const nx = p.x + (p.vx || 0) * dt;
        const nz = p.z + (p.vz || 0) * dt;
        if (!KartPhysics.isPointOutsideArena(this.mapDef, nx, nz, 4.0)) {
          p.x = nx;
          p.z = nz;
        }
        p.yaw += dt * 3;
        if (p.life <= 0) {
          const strikeY = KartPhysics.getSupportY(this.mapDef, p.x, p.y, p.z);
          this.events.push(['zap', round2(p.x), round2(strikeY), round2(p.z)]);
          this.detonateExplosion(p.x, strikeY + 1.0, p.z, 10.5, 55, p.ownerId, 3);
          this.projectiles.splice(i, 1);
        }
        continue;
      }

      if (p.kind === 'puff_rocket') {
        // Accelerates strictly straight ahead (zero homing)
        p.speed = Math.min(98, (p.speed || 50) + 34 * dt);
        if (typeof p.dirX === 'number' && typeof p.dirZ === 'number') {
          p.vx = p.dirX * p.speed;
          p.vy = (p.dirY || 0) * p.speed;
          p.vz = p.dirZ * p.speed;
        } else {
          const curMag = Math.hypot(p.vx, p.vy || 0, p.vz) || 1;
          p.vx = (p.vx / curMag) * p.speed;
          p.vy = ((p.vy || 0) / curMag) * p.speed;
          p.vz = (p.vz / curMag) * p.speed;
        }
        p.yaw = Math.atan2(-p.vx, -p.vz);
      } else if (p.kind === 'disco') {
        // Short parabolic arc gravity (zero homing)
        p.vy -= 48 * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.kind === 'disco') {
        p.yaw += dt * 7;
        const floorY = KartPhysics.getSupportY(this.mapDef, p.x, p.y, p.z) + 1.1;
        if (p.y <= floorY) {
          p.y = floorY;
          if (p.bounces > 0) {
            p.vy = Math.max(11, Math.abs(p.vy) * 0.54);
            p.bounces -= 1;
          } else {
            p.life = 0;
          }
        }
        if (KartPhysics.isPointSolid3D(this.mapDef, p.x, p.y, p.z, 0.7)) {
          if (p.bounces > 0) {
            p.bounces -= 1;
            p.vx = -p.vx * 0.85;
            p.vz = -p.vz * 0.85;
            p.x += p.vx * dt * 2;
            p.z += p.vz * dt * 2;
          } else {
            p.life = 0;
          }
        }
      }

      // Direct kart hit check
      let hitKart = null;
      const hitPad = p.kind === 'glove' ? 2.2 : p.kind === 'bees' ? 1.5 : 1.35;
      for (const k of aliveKarts) {
        if (k.id === p.ownerId) continue;
        const hitR = KartPhysics.KART_RADIUS + hitPad;
        const dx = k.x - p.x;
        const dy = (k.y + 1.1) - p.y;
        const dz = k.z - p.z;
        if (dx * dx + dz * dz <= hitR * hitR && Math.abs(dy) < 2.8) {
          hitKart = k;
          break;
        }
      }

      if (hitKart) {
        const spd = Math.hypot(p.vx, p.vz) || 1;
        if (p.kind === 'disco') {
          this.detonateExplosion(p.x, p.y, p.z, 10.5, 55, p.ownerId, 0);
        } else if (p.kind === 'bees') {
          this.applyDamage(hitKart, 55, p.ownerId, 1, (p.vx / spd) * 22, (p.vz / spd) * 22);
          this.events.push(['exp', round2(p.x), round2(p.y), round2(p.z), 6.5]);
        } else if (p.kind === 'glove') {
          this.applyDamage(hitKart, 58, p.ownerId, 2, (p.vx / spd) * 70, (p.vz / spd) * 70);
          if (hitKart.spawnInvuln <= 0) hitKart.vy = Math.max(hitKart.vy, 26);
          this.events.push(['glove', round2(p.x), round2(p.y), round2(p.z)]);
        } else if (p.kind === 'freeze') {
          this.applyDamage(hitKart, 52, p.ownerId, 4, (p.vx / spd) * 14, (p.vz / spd) * 14);
          if (hitKart.respawnTimer <= 0 && hitKart.spawnInvuln <= 0 && hitKart.shieldHp <= 0) {
            hitKart.freezeTimer = 2.2;
            hitKart.boostTimer = 0;
            this.events.push(['freeze', hitKart.id, round2(hitKart.x), round2(hitKart.y + 1.2), round2(hitKart.z)]);
          }
        } else if (p.kind === 'puff_rocket') {
          this.detonatePuffRocket(p.x, p.y, p.z, p.ownerId, hitKart);
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      // Wall / ramp / ground / solid / expiry check
      const groundH = p.kind === 'puff_rocket' ? KartPhysics.getSupportY(this.mapDef, p.x, p.y + 0.6, p.z) : -99;
      const hitGroundOrRamp = p.kind === 'puff_rocket' && p.y <= groundH + 0.35;
      const hitWall = p.kind !== 'disco' && (hitGroundOrRamp || KartPhysics.isPointSolid3D(this.mapDef, p.x, p.y, p.z, 0.55));
      if (p.life <= 0 || hitWall) {
        if (p.kind === 'disco') {
          this.detonateExplosion(p.x, p.y, p.z, 10.5, 55, p.ownerId, 0);
        } else if (hitWall && (p.kind === 'bees' || p.kind === 'glove')) {
          this.events.push(['exp', round2(p.x), round2(p.y), round2(p.z), 4.5]);
        } else if (p.kind === 'freeze') {
          this.events.push(['freeze', '', round2(p.x), round2(p.y), round2(p.z)]);
        } else if (p.kind === 'puff_rocket') {
          this.detonatePuffRocket(p.x, p.y, p.z, p.ownerId, null);
        }
        this.projectiles.splice(i, 1);
      }
    }

    // 5. Armed Spore Mines
    const mineTriggerR2 = 4.3 * 4.3;
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.life -= dt;
      if (m.life <= 0) {
        this.mines.splice(i, 1);
        continue;
      }
      if (m.armTimer > 0) {
        m.armTimer = Math.max(0, m.armTimer - dt);
        continue;
      }
      for (const k of aliveKarts) {
        if (k.id === m.ownerId) continue;
        if (Math.abs(k.y - m.y) > 2.5) continue;
        const dx = k.x - m.x;
        const dz = k.z - m.z;
        if (dx * dx + dz * dz <= mineTriggerR2) {
          this.detonateExplosion(m.x, m.y + 0.8, m.z, 11.5, 52, m.ownerId, 2);
          this.mines.splice(i, 1);
          break;
        }
      }
    }

    // 6. Map-specific server hazards & events
    // Mushroom Hedge: hedges shift cleanly every 60 seconds
    if (this.mapId === 'maze') {
      const wantGroup = Math.floor(this.elapsed / 60) % 2;
      if (wantGroup !== this.mapDef.activeHedgeGroup) {
        this.mapDef.activeHedgeGroup = wantGroup;
        this.events.push(['hedge_shift', wantGroup]);
      }
    }

    // Magma Crater: erupting lava bombs with clear 1.45s ground warning circles
    if (this.mapId === 'volcano') {
      for (let i = this.lavaBombs.length - 1; i >= 0; i--) {
        const b = this.lavaBombs[i];
        b.timer -= dt;
        if (b.timer <= 0) {
          this.detonateExplosion(b.x, b.y + 0.6, b.z, b.r, 24, null, -1);
          this.lavaBombs.splice(i, 1);
        }
      }
      this.lavaBombTimer -= dt;
      if (this.lavaBombTimer <= 0 && this.lavaBombs.length < 2) {
        this.lavaBombTimer = 2.6 + Math.random() * 1.1;
        const ang = Math.random() * Math.PI * 2;
        const rad = 76 + Math.random() * 64;
        const bx = round2(Math.cos(ang) * rad);
        const bz = round2(Math.sin(ang) * rad);
        const by = round2(KartPhysics.getSupportY(this.mapDef, bx, 10, bz));
        const safeFromHeal = !(Math.hypot(bx, bz + 126) < 20);
        if (!KartPhysics.isPointOutsideArena(this.mapDef, bx, bz, 12) && safeFromHeal) {
          this.lavaBombs.push({
            id: this.nextEntityId++,
            x: bx,
            y: by,
            z: bz,
            timer: 1.45,
            maxTimer: 1.45,
            r: 9.5
          });
        }
      }
    }
  }

  forceNextFullSnapshot() {
    this.forceFullNext = true;
  }

  buildSnapshot(forceFull = false) {
    const isFull = Boolean(forceFull || this.forceFullNext || this.snapSeq === 0 || (this.snapSeq % 40) === 0);
    this.forceFullNext = false;
    this.snapSeq += 1;

    const kartsArr = [];
    for (const k of this.players.values()) {
      const fullKart = {
        i: k.id,
        n: k.name,
        c: k.colorIndex,
        ks: k.kartStyle,
        x: round2(k.x),
        y: round2(k.y),
        z: round2(k.z),
        yw: round3(k.yaw),
        pt: round2(k.pitch),
        rl: round2(k.roll),
        vx: round2(k.vx),
        vy: round2(k.vy),
        vz: round2(k.vz),
        sp: round2(k.speed),
        st: round2(k.steerAngle),
        dr: k.driftDir,
        dc: round2(k.driftCharge),
        bt: round2(k.boostTimer),
        jc: round2(k.jumpPadCooldown),
        hc: round2(k.hopCooldown),
        gr: k.grounded ? 1 : 0,
        hp: Math.ceil(k.hp),
        sc: k.kills,
        dt: k.deaths,
        rt: round2(k.respawnTimer),
        wi: weaponIndexOf(k.weaponId),
        wa: k.weaponAmmo,
        sh: k.shieldTimer > 0 && k.shieldHp > 0 ? 1 : 0,
        si: k.spawnInvuln > 0 ? 1 : 0,
        fz: k.freezeTimer > 0 ? 1 : 0,
        lk: k.lockTargetId || '',
        hs: k.hazardSlowTimer > 0 ? 1 : 0,
        cn: k.connected ? 1 : 0,
        bo: k.isBot ? 1 : 0,
        sq: k.lastAckSeq
      };

      const prev = this.lastKartSnap.get(k.id);
      if (isFull || !prev) {
        kartsArr.push(fullKart);
      } else {
        const delta = { i: k.id };
        let changed = false;
        for (let ki = 0; ki < KART_SNAP_KEYS.length; ki++) {
          const key = KART_SNAP_KEYS[ki];
          if (fullKart[key] !== prev[key]) {
            delta[key] = fullKart[key];
            changed = true;
          }
        }
        if (changed) kartsArr.push(delta);
      }
      this.lastKartSnap.set(k.id, fullKart);
    }

    // Prune disconnected/removed karts from delta cache
    for (const id of this.lastKartSnap.keys()) {
      if (!this.players.has(id)) this.lastKartSnap.delete(id);
    }

    const sendBoxes = isFull || this.boxesDirty;
    if (this.boxesDirty || this._cachedBoxesArr === EMPTY_SNAP_ARR) {
      this._cachedBoxesArr = this.boxes.map((b) => [b.id, round2(b.x), round2(b.y), round2(b.z), b.isTrap ? 1 : 0]);
      this.boxesDirty = false;
    }
    const boxesArr = this._cachedBoxesArr;

    const projArr = this.projectiles.length > 0
      ? this.projectiles.map((p) => {
        const code = PROJ_KIND_CODE[p.kind] || 0;
        const base = [p.id, code, round2(p.x), round2(p.y), round2(p.z), round2(p.yaw)];
        if (p.kind === 'puff_rocket') {
          base.push(p.ownerId || '', p.targetId || '');
        }
        return base;
      })
      : EMPTY_SNAP_ARR;
    const minesArr = this.mines.length > 0
      ? this.mines.map((m) => [
        m.id,
        round2(m.x),
        round2(m.y),
        round2(m.z),
        m.armTimer <= 0 ? 1 : 0,
        m.colorIndex
      ])
      : EMPTY_SNAP_ARR;

    const lavaBombsArr = this.lavaBombs.length > 0
      ? this.lavaBombs.map((b) => [
        b.id,
        b.x,
        b.y,
        b.z,
        round2(1 - b.timer / b.maxTimer),
        b.r
      ])
      : EMPTY_SNAP_ARR;
    const hedgeState = this.mapDef.activeHedgeGroup || 0;

    const ev = this.events;
    this.events = [];

    const tlVal = Math.max(0, Math.ceil(this.timeRemaining));
    const cdVal = round2(this.countdownTimer);
    const snap = {
      t: 's',
      ts: Date.now()
    };

    if (isFull) {
      snap.f = 1;
      snap.ph = this.phase;
      snap.mp = this.mapId;
      snap.cd = cdVal;
      snap.tl = tlVal;
      snap.hs = hedgeState;
      snap.k = kartsArr;
      snap.bx = boxesArr;
      snap.pr = projArr;
      snap.mn = minesArr;
      if (lavaBombsArr.length > 0) snap.lb = lavaBombsArr;
      snap.ev = ev;
    } else {
      snap.d = 1;
      if (this.phase !== this.lastMetaSnap.ph) snap.ph = this.phase;
      if (this.mapId !== this.lastMetaSnap.mp) snap.mp = this.mapId;
      if (cdVal !== this.lastMetaSnap.cd) snap.cd = cdVal;
      if (tlVal !== this.lastMetaSnap.tl) snap.tl = tlVal;
      if (hedgeState !== this.lastMetaSnap.hs) snap.hs = hedgeState;
      if (kartsArr.length > 0) snap.k = kartsArr;
      if (sendBoxes) snap.bx = boxesArr;
      if (projArr.length > 0 || this.lastMetaSnap.hadPr) snap.pr = projArr;
      if (minesArr.length > 0 || this.lastMetaSnap.hadMn) snap.mn = minesArr;
      if (lavaBombsArr.length > 0 || this.lastMetaSnap.hadLb) snap.lb = lavaBombsArr;
      if (ev.length > 0) snap.ev = ev;
    }

    this.lastMetaSnap.ph = this.phase;
    this.lastMetaSnap.mp = this.mapId;
    this.lastMetaSnap.cd = cdVal;
    this.lastMetaSnap.tl = tlVal;
    this.lastMetaSnap.hs = hedgeState;
    this.lastMetaSnap.hadPr = projArr.length > 0;
    this.lastMetaSnap.hadMn = minesArr.length > 0;
    this.lastMetaSnap.hadLb = lavaBombsArr.length > 0;

    return snap;
  }
}

module.exports = { GameSimulation };
