// Authoritative 3D Kart Battle Arena Simulation for Puff & Pass (Phase 3).
// Runs at fixed 30Hz ticks: kart movement, mystery boxes, 6 weapons, explosions, and 3s respawn.

const config = require('./config');
const KartPhysics = require('../client/kartPhysics');

const PROJ_KIND_CODE = { rocket: 0, mg: 1, bomb: 2 };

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

    this.mapDef = KartPhysics.getMap(mapId);
    this.mapId = this.mapDef.id;

    this.nextEntityId = 1;
    this.nextBagId = 1;
    this.players = new Map();
    this.projectiles = [];
    this.mines = [];
    this.events = [];

    this.boxes = [];
    this.pendingBagSpawns = [];
    this.snapSeq = 0;
    this.forceFullNext = true;
    this.lastKartSnap = new Map();
    this.lastBoxesSig = '';
    this.lastMetaSnap = { ph: null, mp: null, cd: null, tl: null, hadPr: false, hadMn: false };
    this.botSolids = (this.mapDef.solids || []).filter((s) => s.kind !== 'rail');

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
      kart.spawnInvuln = 1.4;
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

    // Exclude obstacles, pillars, rails, and drop-off edges of blocks/plateaus
    for (const s of map.solids) {
      if (s.kind === 'block' || s.kind === 'pillar' || s.kind === 'rail') {
        if (x >= s.x0 - 4.5 && x <= s.x1 + 4.5 && z >= s.z0 - 4.5 && z <= s.z1 + 4.5) {
          return false;
        }
      } else if (s.kind === 'plateau' && y < 1.0) {
        // Cannot sit on ground overlapping plateau wall/interior
        if (x >= s.x0 - 4.8 && x <= s.x1 + 4.8 && z >= s.z0 - 4.8 && z <= s.z1 + 4.8) {
          return false;
        }
      }
    }

    // Never under a ramp or along a ramp side drop-off: if overlapping a ramp footprint,
    // it must lie cleanly on the ramp's top driving surface (never underneath at ground y=0).
    for (const r of map.ramps) {
      if (x >= r.x0 - 4.0 && x <= r.x1 + 4.0 && z >= r.z0 - 4.0 && z <= r.z1 + 4.0) {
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
            if (x >= s.x0 + 3.2 && x <= s.x1 - 3.2 && z >= s.z0 + 3.2 && z <= s.z1 - 3.2 && Math.abs(s.y1 - y) < 1.2) {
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
        const x = (s.x0 + 4) + Math.random() * Math.max(1, (s.x1 - s.x0) - 8);
        const z = (s.z0 + 4) + Math.random() * Math.max(1, (s.z1 - s.z0) - 8);
        return { x, y: s.y1, z };
      }
    }

    // Sample across ground level (including drive-through underpasses/tunnels)
    const x = -(map.halfW - 12) + Math.random() * ((map.halfW - 12) * 2);
    const z = -(map.halfD - 12) + Math.random() * ((map.halfD - 12) * 2);
    return { x, y: 0, z };
  }

  findSafeStashSpot(avoidSpot = null, minBagGap = config.STASH_RESPAWN_MIN_GAP, minPlayerGap = config.STASH_PLAYER_CLEARANCE) {
    const avoidGap = config.STASH_AVOID_PREV_SPOT_DIST || 24;
    const activeKarts = Array.from(this.players.values()).filter((p) => p.connected && p.respawnTimer <= 0);
    let bestFallback = null;
    let bestFallbackScore = -1;

    const passesConstraints = (cand, bagGap, playerGap) => {
      if (avoidSpot) {
        const dPrev2 = (cand.x - avoidSpot.x) ** 2 + (cand.z - avoidSpot.z) ** 2;
        if (dPrev2 < avoidGap * avoidGap) return false;
      }
      for (const b of this.boxes) {
        const d2 = (cand.x - b.x) ** 2 + (cand.z - b.z) ** 2;
        if (d2 < bagGap * bagGap) return false;
      }
      for (const k of activeKarts) {
        const d2 = (cand.x - k.x) ** 2 + (cand.z - k.z) ** 2;
        if (d2 < playerGap * playerGap) return false;
      }
      return true;
    };

    const minDistToAll = (cand) => {
      let minD = Infinity;
      for (const b of this.boxes) {
        minD = Math.min(minD, Math.hypot(cand.x - b.x, cand.z - b.z));
      }
      for (const k of activeKarts) {
        minD = Math.min(minD, Math.hypot(cand.x - k.x, cand.z - k.z));
      }
      if (avoidSpot) {
        minD = Math.min(minD, Math.hypot(cand.x - avoidSpot.x, cand.z - avoidSpot.z));
      }
      return minD;
    };

    const bagTiers = [minBagGap, Math.max(20, minBagGap * 0.72), Math.max(14, minBagGap * 0.45)];
    for (const gap of bagTiers) {
      for (let attempt = 0; attempt < 95; attempt++) {
        const cand = this.sampleCandidateBagSpot();
        if (!this.isSafeStashSpot(cand.x, cand.y, cand.z)) continue;
        const score = minDistToAll(cand);
        if (score > bestFallbackScore) {
          bestFallbackScore = score;
          bestFallback = cand;
        }
        if (passesConstraints(cand, gap, minPlayerGap)) {
          return cand;
        }
      }
    }

    if (bestFallback) return bestFallback;
    const sp = this.mapDef.spawns[0] || { x: 0, y: 0, z: 0 };
    return { x: sp.x, y: sp.y || 0, z: sp.z };
  }

  spawnInitialBags() {
    this.boxes = [];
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
      this.boxes.push({
        id: this.nextBagId++,
        x: round2(spot.x),
        y: round2(spot.y),
        z: round2(spot.z)
      });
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

    const fx = -Math.sin(k.yaw);
    const fz = -Math.cos(k.yaw);

    if (wDef.id === 'rocket') {
      this.projectiles.push({
        id: this.nextEntityId++,
        ownerId: k.id,
        colorIndex: k.colorIndex,
        kind: 'rocket',
        x: k.x + fx * 3.2,
        y: k.y + 1.25,
        z: k.z + fz * 3.2,
        vx: fx * 118,
        vy: 0,
        vz: fz * 118,
        yaw: k.yaw,
        life: 2.8,
        bounces: 0
      });
      this.events.push(['fire', k.id, 0]);
    } else if (wDef.id === 'mg') {
      const spread = (Math.random() - 0.5) * 0.07;
      const a = k.yaw + spread;
      const bfx = -Math.sin(a);
      const bfz = -Math.cos(a);
      this.projectiles.push({
        id: this.nextEntityId++,
        ownerId: k.id,
        colorIndex: k.colorIndex,
        kind: 'mg',
        x: k.x + bfx * 3.0,
        y: k.y + 1.2,
        z: k.z + bfz * 3.0,
        vx: bfx * 145,
        vy: 0,
        vz: bfz * 145,
        yaw: a,
        life: 1.3,
        bounces: 0
      });
      this.events.push(['fire', k.id, 1]);
    } else if (wDef.id === 'mine') {
      const mx = k.x - fx * 3.2;
      const mz = k.z - fz * 3.2;
      const my = KartPhysics.getSupportY(this.mapDef, mx, k.y, mz);
      this.mines.push({
        id: this.nextEntityId++,
        ownerId: k.id,
        colorIndex: k.colorIndex,
        x: mx,
        y: my,
        z: mz,
        armTimer: 0.55,
        life: 24
      });
      this.events.push(['fire', k.id, 2]);
    } else if (wDef.id === 'bomb') {
      this.projectiles.push({
        id: this.nextEntityId++,
        ownerId: k.id,
        colorIndex: k.colorIndex,
        kind: 'bomb',
        x: k.x + fx * 2.8,
        y: k.y + 1.8,
        z: k.z + fz * 2.8,
        vx: fx * 62 + k.vx * 0.35,
        vy: 26,
        vz: fz * 62 + k.vz * 0.35,
        yaw: k.yaw,
        life: 1.65,
        bounces: 1
      });
      this.events.push(['fire', k.id, 3]);
    } else if (wDef.id === 'shield') {
      k.shieldTimer = 6.5;
      k.shieldHp = 2;
      this.events.push(['fire', k.id, 4]);
    } else if (wDef.id === 'boost') {
      k.boostTimer = Math.max(k.boostTimer, 2.2);
      k.vx += fx * 26;
      k.vz += fz * 26;
      this.events.push(['fire', k.id, 5]);
    }

    if (k.weaponAmmo <= 0) {
      k.weaponId = null;
      k.weaponAmmo = 0;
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
    k.spawnInvuln = 1.6;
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

      if (attacker && attacker.id !== victim.id) {
        attacker.kills += 1;
        this.teamKills += 1;
      }

      this.events.push(['exp', round2(victim.x), round2(victim.y + 1.2), round2(victim.z), 12]);
      this.events.push(['kill', attacker ? attacker.id : '', victim.id, weaponIdx >= 0 ? weaponIdx : -1]);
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
      if (y < s.y0 || y >= s.y1) continue;
      if (x + radius > s.x0 && x - radius < s.x1 && z + radius > s.z0 && z - radius < s.z1) {
        return true;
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

    if (Math.abs(bot.speed) < 7) {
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
      if (d2 < nearestRivalD2) {
        nearestRivalD2 = d2;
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
        tx = nearestRival.x;
        tz = nearestRival.z;
        hasGoal = true;
      }

      const goalY = (!bot.weaponId && bestBox) ? bestBox.y : (nearestRival ? nearestRival.y : 0);
      if (hasGoal && Math.abs(bot.y) < 3 && goalY > 7) {
        let bestRampD2 = Infinity;
        for (const r of this.mapDef.ramps) {
          const midX = (r.x0 + r.x1) / 2;
          const midZ = (r.z0 + r.z1) / 2;
          const inLaneX = bot.x >= r.x0 + 2 && bot.x <= r.x1 - 2;
          const inLaneZ = bot.z >= r.z0 + 2 && bot.z <= r.z1 - 2;
          let rcx = midX;
          let rcz = midZ;
          if (r.dir === 'z+' || r.dir === 'z-') {
            rcz = inLaneX ? (r.dir === 'z+' ? r.z1 + 4 : r.z0 - 4) : (r.dir === 'z+' ? r.z0 - 7 : r.z1 + 7);
          } else {
            rcx = inLaneZ ? (r.dir === 'x+' ? r.x1 + 4 : r.x0 - 4) : (r.dir === 'x+' ? r.x0 - 7 : r.x1 + 7);
          }
          const d2 = (rcx - bot.x) ** 2 + (rcz - bot.z) ** 2;
          if (d2 < bestRampD2) {
            bestRampD2 = d2;
            tx = rcx;
            tz = rcz;
          }
        }
      }

      const dx = tx - bot.x;
      const dz = tz - bot.z;
      const dist = Math.hypot(dx, dz) || 1;
      const rightDot = (rx * dx + rz * dz) / dist;
      let steer = clamp(-rightDot * 2.1, -1, 1);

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
      bot.aiCachedDrift = Math.abs(rightDot) > 0.65 && bot.speed > 26;
    }

    bot.input.throttle = 1;
    bot.input.steer = bot.aiCachedSteer;
    bot.input.drift = bot.aiCachedDrift;
    bot.input.jump = false;
    bot.input.fire = false;

    // Smart weapon usage
    if (bot.weaponId && bot.weaponAmmo > 0 && bot.equipLockTimer <= 0 && nearestRival) {
      const rDist = Math.sqrt(nearestRivalD2);
      const rdx = nearestRival.x - bot.x;
      const rdz = nearestRival.z - bot.z;
      const rForward = (fx * rdx + fz * rdz) / (rDist || 1);
      const sameHeight = Math.abs(nearestRival.y - bot.y) < 5.5;

      if (bot.weaponId === 'shield' && rDist < 48) {
        bot.input.fire = true;
      } else if (bot.weaponId === 'boost' && rDist > 22) {
        bot.input.fire = true;
      } else if (bot.weaponId === 'mine' && (rDist < 22 || Math.abs(bot.z) < 22)) {
        bot.input.fire = true;
      } else if ((bot.weaponId === 'rocket' || bot.weaponId === 'mg' || bot.weaponId === 'bomb') && sameHeight && rDist < 62 && rForward > 0.85) {
        bot.input.fire = true;
      }
    }
  }

  step(dt) {
    this.elapsed += dt;
    if (this.phase !== 'playing') return;

    // Require at least one connected human player (keep bots paused if solo human drops briefly)
    let hasConnectedHuman = false;
    const connectedKarts = [];
    for (const k of this.players.values()) {
      if (k.connected) {
        connectedKarts.push(k);
        if (!k.isBot) hasConnectedHuman = true;
      }
    }
    if (!hasConnectedHuman && connectedKarts.length === 0) return;
    if (!hasConnectedHuman) {
      const anyHumanExists = Array.from(this.players.values()).some((k) => !k.isBot);
      if (anyHumanExists) return;
    }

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
    const aliveKarts = [];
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

      if (k.isBot) {
        this.updateBotInput(k, dt);
      }

      aliveKarts.push(k);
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
          if (a.boostTimer > 0.1 && b.boostTimer <= 0 && -vn > 34) {
            this.applyDamage(b, 22, a.id, 5, nx * 28, nz * 28);
          } else if (b.boostTimer > 0.1 && a.boostTimer <= 0 && -vn > 34) {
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
          const bag = {
            id: this.nextBagId++,
            x: round2(spot.x),
            y: round2(spot.y),
            z: round2(spot.z)
          };
          this.boxes.push(bag);
          this.events.push(['bag_drop', bag.id, bag.x, bag.y, bag.z]);
        }
      }
    }

    const boxTouchR2 = (KartPhysics.KART_RADIUS + 2.4) * (KartPhysics.KART_RADIUS + 2.4);
    for (let bi = this.boxes.length - 1; bi >= 0; bi--) {
      const box = this.boxes[bi];
      for (const k of aliveKarts) {
        if (k.weaponId) continue; // Already holding a weapon: drive right through without collecting
        if (Math.abs((k.y + 1.0) - (box.y + 1.4)) > 2.8) continue;
        const dx = k.x - box.x;
        const dz = k.z - box.z;
        if (dx * dx + dz * dz <= boxTouchR2) {
          const wIdx = Math.floor(Math.random() * KartPhysics.WEAPONS_3D.length);
          const wDef = KartPhysics.WEAPONS_3D[wIdx];
          k.weaponId = wDef.id;
          k.weaponAmmo = wDef.ammo;
          k.fireCooldown = 0;
          k.equipLockTimer = 1.45;

          const bx = round2(box.x);
          const by = round2(box.y);
          const bz = round2(box.z);
          this.boxes.splice(bi, 1);
          this.events.push(['box', k.id, bx, by, bz, wIdx]);

          if (this.boxes.length + this.pendingBagSpawns.length < maxBags) {
            const delay = minDelay + Math.random() * Math.max(0, maxDelay - minDelay);
            this.pendingBagSpawns.push({
              timer: delay,
              avoidSpot: { x: bx, y: by, z: bz }
            });
          }
          break;
        }
      }
    }

    // 4. Projectiles (Rocket, Machine Gun, Lobbed Bomb)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.kind === 'bomb') {
        p.vy -= 60 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.kind === 'bomb') {
        const floorY = KartPhysics.getSupportY(this.mapDef, p.x, p.y, p.z) + 0.7;
        if (p.y <= floorY) {
          p.y = floorY;
          if (p.bounces > 0 && Math.abs(p.vy) > 6) {
            p.vy = Math.abs(p.vy) * 0.55;
            p.bounces -= 1;
          } else {
            p.life = 0;
          }
        }
      }

      // Direct kart hit check
      let hitKart = null;
      for (const k of aliveKarts) {
        if (k.id === p.ownerId) continue;
        const hitR = KartPhysics.KART_RADIUS + (p.kind === 'mg' ? 0.6 : 1.0);
        const dx = k.x - p.x;
        const dy = (k.y + 1.1) - p.y;
        const dz = k.z - p.z;
        if (dx * dx + dz * dz <= hitR * hitR && Math.abs(dy) < 2.3) {
          hitKart = k;
          break;
        }
      }

      if (hitKart) {
        if (p.kind === 'rocket') {
          this.detonateExplosion(p.x, p.y, p.z, 12, 55, p.ownerId, 0);
        } else if (p.kind === 'bomb') {
          this.detonateExplosion(p.x, p.y, p.z, 15, 62, p.ownerId, 3);
        } else {
          const spd = Math.hypot(p.vx, p.vz) || 1;
          this.applyDamage(hitKart, 15, p.ownerId, 1, (p.vx / spd) * 8, (p.vz / spd) * 8);
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      // Wall / solid / expiry check
      const hitWall = KartPhysics.isPointSolid3D(this.mapDef, p.x, p.y, p.z, 0.45);
      if (p.life <= 0 || hitWall) {
        if (p.kind === 'rocket') {
          this.detonateExplosion(p.x, p.y, p.z, 12, 55, p.ownerId, 0);
        } else if (p.kind === 'bomb') {
          if (hitWall && p.bounces > 0) {
            p.vx *= -0.5;
            p.vz *= -0.5;
            p.bounces = 0;
            continue;
          }
          this.detonateExplosion(p.x, p.y, p.z, 15, 62, p.ownerId, 3);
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
        for (const key of Object.keys(fullKart)) {
          if (key === 'i') continue;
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

    const boxesArr = this.boxes.map((b) => [b.id, round2(b.x), round2(b.y), round2(b.z)]);
    const boxesSig = boxesArr.map((b) => b[0]).join(',');
    const sendBoxes = isFull || boxesSig !== this.lastBoxesSig;
    this.lastBoxesSig = boxesSig;

    const projArr = this.projectiles.map((p) => [
      p.id,
      PROJ_KIND_CODE[p.kind] || 0,
      round2(p.x),
      round2(p.y),
      round2(p.z),
      round2(p.yaw)
    ]);
    const minesArr = this.mines.map((m) => [
      m.id,
      round2(m.x),
      round2(m.y),
      round2(m.z),
      m.armTimer <= 0 ? 1 : 0,
      m.colorIndex
    ]);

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
      snap.k = kartsArr;
      snap.bx = boxesArr;
      snap.pr = projArr;
      snap.mn = minesArr;
      snap.ev = ev;
    } else {
      snap.d = 1;
      if (this.phase !== this.lastMetaSnap.ph) snap.ph = this.phase;
      if (this.mapId !== this.lastMetaSnap.mp) snap.mp = this.mapId;
      if (cdVal !== this.lastMetaSnap.cd) snap.cd = cdVal;
      if (tlVal !== this.lastMetaSnap.tl) snap.tl = tlVal;
      if (kartsArr.length > 0) snap.k = kartsArr;
      if (sendBoxes) snap.bx = boxesArr;
      if (projArr.length > 0 || this.lastMetaSnap.hadPr) snap.pr = projArr;
      if (minesArr.length > 0 || this.lastMetaSnap.hadMn) snap.mn = minesArr;
      if (ev.length > 0) snap.ev = ev;
    }

    this.lastMetaSnap.ph = this.phase;
    this.lastMetaSnap.mp = this.mapId;
    this.lastMetaSnap.cd = cdVal;
    this.lastMetaSnap.tl = tlVal;
    this.lastMetaSnap.hadPr = projArr.length > 0;
    this.lastMetaSnap.hadMn = minesArr.length > 0;

    return snap;
  }
}

module.exports = { GameSimulation };
