// Authoritative game simulation for Puff & Pass.
// Runs at fixed 30Hz ticks on the server; clients only send movement inputs and upgrade picks.

const config = require('./config');

const ENEMY_TYPE_TO_CODE = {
  slime: 0,
  bat: 1,
  archer: 2,
  orc: 3,
  boss: 4
};

// Upgrade catalog. Effects scale by rarity multiplier (1, 1.6, 2.5).
const UPGRADE_DEFS = [
  {
    id: 'sharpened_edge',
    name: 'Sharpened Edge',
    coopOnly: false,
    formatDesc: (m) => `+${Math.round(22 * m)}% weapon damage`,
    apply: (p, m) => { p.damageMult += 0.22 * m; }
  },
  {
    id: 'rapid_fire',
    name: 'Rapid Fire',
    coopOnly: false,
    formatDesc: (m) => `+${Math.round(18 * m)}% attack speed`,
    apply: (p, m) => { p.fireRateMult += 0.18 * m; }
  },
  {
    id: 'swift_boots',
    name: 'Swift Boots',
    coopOnly: false,
    formatDesc: (m) => `+${Math.round(14 * m)}% move speed`,
    apply: (p, m) => { p.speedMult += 0.14 * m; }
  },
  {
    id: 'aegis',
    name: 'Aegis',
    coopOnly: false,
    formatDesc: (m) => `Absorb next ${Math.round(2 * m)} hits`,
    apply: (p, m) => { p.shieldPips += Math.round(2 * m); }
  },
  {
    id: 'vampire',
    name: 'Vampire',
    coopOnly: false,
    formatDesc: (m) => `Heal ${Math.round(3 * m)} HP per kill`,
    apply: (p, m) => { p.vampireHeal += Math.round(3 * m); }
  },
  {
    id: 'multi_shot',
    name: 'Multi-shot',
    coopOnly: false,
    formatDesc: (m) => {
      const n = m >= 2.4 ? 3 : m >= 1.5 ? 2 : 1;
      return `+${n} extra projectile${n > 1 ? 's' : ''} in spread`;
    },
    apply: (p, m) => {
      const n = m >= 2.4 ? 3 : m >= 1.5 ? 2 : 1;
      p.extraShots += n;
    }
  },
  {
    id: 'explosive_hits',
    name: 'Explosive Hits',
    coopOnly: false,
    formatDesc: (m) => `Kills explode for ${Math.round(30 * m)} AoE damage`,
    apply: (p, m) => { p.explosiveDmg += Math.round(30 * m); }
  },
  {
    id: 'magnet',
    name: 'Magnet',
    coopOnly: false,
    formatDesc: (m) => `+${Math.round(60 * m)} heart pickup range`,
    apply: (p, m) => { p.pickupRangeBonus += Math.round(60 * m); }
  },
  {
    id: 'tough_skin',
    name: 'Tough Skin',
    coopOnly: false,
    formatDesc: (m) => `+${Math.round(25 * m)} max HP and heal it`,
    apply: (p, m) => {
      const bonus = Math.round(25 * m);
      p.maxHp += bonus;
      p.hp = Math.min(p.maxHp, p.hp + bonus);
    }
  },
  {
    id: 'second_wind',
    name: 'Second Wind',
    coopOnly: false,
    canOffer: (p) => !p.hasSecondWind,
    formatDesc: (m) => {
      const bonusPips = m >= 2.4 ? 2 : m >= 1.5 ? 1 : 0;
      return bonusPips > 0
        ? `Auto-revive once at 30% HP + ${bonusPips} shield`
        : 'Auto-revive once at 30% HP';
    },
    apply: (p, m) => {
      p.hasSecondWind = true;
      p.secondWindAvailable = true;
      p.secondWindBonusShield = m >= 2.4 ? 2 : m >= 1.5 ? 1 : 0;
    }
  },
  {
    id: 'healing_aura',
    name: 'Healing Aura',
    coopOnly: true,
    formatDesc: (m) => `Heal nearby allies ${Math.round(3 * m)} HP/sec`,
    apply: (p, m) => { p.healingAura += 3 * m; }
  },
  {
    id: 'fast_revive',
    name: 'Fast Revive',
    coopOnly: true,
    formatDesc: (m) => `Revive downed allies ${(1 + 1.0 * m).toFixed(1)}x faster`,
    apply: (p, m) => { p.reviveSpeedMult *= (1 + 1.0 * m); }
  }
];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function pickWeighted(entries) {
  let total = 0;
  for (const e of entries) total += e.weight;
  let r = Math.random() * total;
  for (const e of entries) {
    r -= e.weight;
    if (r <= 0) return e;
  }
  return entries[entries.length - 1];
}

class GameSimulation {
  constructor(roomPlayers, onPhaseChange, gameTimeMinutes = config.DEFAULT_GAME_TIME_MIN, mapId = config.DEFAULT_MAP_ID) {
    this.onPhaseChange = onPhaseChange;
    this.phase = 'playing'; // 'playing' | 'upgrade' | 'gameover'
    this.endReason = 'wiped'; // 'wiped' | 'time_up'
    this.wave = 0;
    this.teamKills = 0;
    this.elapsed = 0;
    this.timeRemaining = Math.max(60, gameTimeMinutes * 60);
    this.waveBannerTimer = 0;
    const foundMap = config.MAPS.find((m) => m.id === mapId) || config.MAPS[0];
    this.mapId = foundMap.id;
    this.mapIdx = config.MAPS.indexOf(foundMap);
    this.obstacles = foundMap.obstacles || [];
    this.zones = foundMap.zones || [];

    this.nextEntityId = 1;
    this.players = new Map();
    this.enemies = [];
    this.playerBullets = [];
    this.enemyBullets = [];
    this.hearts = [];
    this.weaponDrops = [];
    this.smokeClouds = [];
    this.burstRings = [];
    this.lightningBolts = [];
    this.events = []; // Queued visual/audio events drained each snapshot
    this.pvpGraceTimer = config.PVP_SPAWN_GRACE;
    this.weaponSpawnTimer = 1.0;

    this.enemiesToSpawn = 0;
    this.bossPending = false;
    this.spawnTimer = 0;
    this.spawnInterval = config.SPAWN_INTERVAL_BASE;
    this.lastWaveWasBoss = false;

    this.upgradeTimerMs = 0;

    // Initialize player gameplay entities in a small circle around center
    const count = roomPlayers.length;
    const cx = config.ARENA_W / 2;
    const cy = config.ARENA_H / 2;
    roomPlayers.forEach((rp, idx) => {
      const angle = (idx / Math.max(1, count)) * Math.PI * 2;
      const offset = count > 1 ? 58 : 0;
      this.players.set(rp.id, {
        id: rp.id,
        name: rp.name,
        colorIndex: rp.colorIndex,
        x: cx + Math.cos(angle) * offset,
        y: cy + Math.sin(angle) * offset,
        aimAngle: 0,
        hp: config.PLAYER_BASE_HP,
        maxHp: config.PLAYER_BASE_HP,
        downed: false,
        reviveProgress: 0,
        invulnTimer: 0.6,
        fireTimer: 0,
        weaponId: rp.weaponId || null,
        attackCooldown: 0,
        frozenTimer: 0,
        smokeDpsAccum: 0,
        shieldPips: 0,
        hasSecondWind: false,
        secondWindAvailable: false,
        secondWindBonusShield: 0,
        // Upgrade multipliers
        damageMult: 1,
        fireRateMult: 1,
        speedMult: 1,
        vampireHeal: 0,
        extraShots: 0,
        explosiveDmg: 0,
        pickupRangeBonus: 0,
        healingAura: 0,
        reviveSpeedMult: 1,
        // Match stats
        kills: 0,
        damageDealt: 0,
        revives: 0,
        // Input & connection
        inputDx: 0,
        inputDy: 0,
        lastAckSeq: 0,
        connected: rp.connected,
        // Upgrade choices
        upgradeChoices: null,
        healFrac: 0,
        boostTimer: 0,
        portalCooldown: 0,
        hazardCooldown: 0,
        zoneHealFrac: 0
      });
    });

    this.startNextWave();
  }

  setPlayerConnected(playerId, connected) {
    const p = this.players.get(playerId);
    if (p) p.connected = connected;
  }

  removePlayer(playerId) {
    this.players.delete(playerId);
    if (this.phase === 'upgrade') {
      this.checkUpgradeComplete();
    } else if (this.phase === 'playing') {
      this.checkGameOver();
    }
  }

  setPlayerInput(playerId, dx, dy, seq) {
    const p = this.players.get(playerId);
    if (!p) return;
    if (typeof seq === 'number' && Number.isFinite(seq) && seq >= p.lastAckSeq) {
      p.lastAckSeq = seq;
    }
    // Clamp input vector to unit circle
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      p.inputDx = dx / len;
      p.inputDy = dy / len;
    } else {
      p.inputDx = dx;
      p.inputDy = dy;
    }
  }

  startNextWave() {
    this.wave += 1;
    this.phase = 'playing';
    this.waveBannerTimer = config.WAVE_BANNER_DURATION;
    this.lastWaveWasBoss = this.wave % 5 === 0;
    this.smokeClouds = [];
    this.burstRings = [];
    this.lightningBolts = [];
    this.weaponDrops = [];
    this.weaponSpawnTimer = 1.0;
    this.pvpGraceTimer = config.PVP_SPAWN_GRACE;
    for (const p of this.players.values()) {
      p.frozenTimer = 0;
    }

    const teamSize = Math.max(1, Math.min(config.MAX_PLAYERS_PER_ROOM, this.players.size));
    const totalCount = Math.round((4 + this.wave * 2) * (1 + 0.6 * (teamSize - 1)));

    this.bossPending = this.lastWaveWasBoss;
    this.enemiesToSpawn = this.bossPending ? Math.max(1, totalCount - 1) : totalCount;
    this.spawnInterval = Math.max(
      config.SPAWN_INTERVAL_MIN,
      config.SPAWN_INTERVAL_BASE - (this.wave - 1) * config.SPAWN_INTERVAL_DECAY
    );
    this.spawnTimer = 0.4;
  }

  step(dt) {
    this.elapsed += dt;

    // Pause simulation if no connected players (e.g. solo reconnect grace period)
    const connectedPlayers = [];
    for (const p of this.players.values()) {
      if (p.connected) connectedPlayers.push(p);
    }
    if (connectedPlayers.length === 0) return;

    if (this.phase === 'upgrade') {
      this.upgradeTimerMs -= dt * 1000;
      if (this.upgradeTimerMs <= 0) {
        this.autoPickRemainingUpgrades();
      }
      return;
    }

    if (this.phase !== 'playing') return;

    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    if (this.timeRemaining <= 0) {
      this.endReason = 'time_up';
      this.phase = 'gameover';
      this.playerBullets = [];
      this.enemyBullets = [];
      if (this.onPhaseChange) this.onPhaseChange('gameover', this.wave);
      return;
    }

    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer = Math.max(0, this.waveBannerTimer - dt);
    }
    if (this.pvpGraceTimer > 0) {
      this.pvpGraceTimer = Math.max(0, this.pvpGraceTimer - dt);
    }

    // 1. Move players & auto-fire
    this.updatePlayers(dt);

    // 2. Active weapon smoke clouds, burst rings & battlefield weapon drops
    this.updateSmokeAndRings(dt);
    this.updateWeaponDrops(dt);

    // 2. Spawn wave enemies gradually
    this.updateSpawning(dt);

    // 3. Update enemies & enemy attacks
    this.updateEnemies(dt);

    // 4. Update bullets
    this.updatePlayerBullets(dt);
    this.updateEnemyBullets(dt);

    // 5. Update hearts & pickups
    this.updateHearts(dt);

    // 6. Update revives & healing aura
    this.updateCoopMechanics(dt);

    // 7. Check Game Over or Wave Cleared
    if (this.checkGameOver()) return;

    if (!this.bossPending && this.enemiesToSpawn <= 0 && this.enemies.length === 0) {
      this.handleWaveCleared();
    }
  }

  updatePlayers(dt) {
    const minX = config.WALL_MARGIN + config.PLAYER_RADIUS;
    const maxX = config.ARENA_W - config.WALL_MARGIN - config.PLAYER_RADIUS;
    const minY = config.WALL_MARGIN + config.PLAYER_RADIUS;
    const maxY = config.ARENA_H - config.WALL_MARGIN - config.PLAYER_RADIUS;

    for (const p of this.players.values()) {
      if (!p.connected) continue;

      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
      if (p.boostTimer > 0) p.boostTimer = Math.max(0, p.boostTimer - dt);
      if (p.portalCooldown > 0) p.portalCooldown = Math.max(0, p.portalCooldown - dt);
      if (p.hazardCooldown > 0) p.hazardCooldown = Math.max(0, p.hazardCooldown - dt);
      if (p.frozenTimer > 0) {
        p.frozenTimer = Math.max(0, p.frozenTimer - dt);
        continue; // Controls & firing frozen for 3 seconds
      }

      const boostMult = p.boostTimer > 0 ? 1.45 : 1;
      const speed = p.downed
        ? config.PLAYER_DOWNED_SPEED
        : config.PLAYER_BASE_SPEED * p.speedMult * boostMult;

      p.x = clamp(p.x + p.inputDx * speed * dt, minX, maxX);
      p.y = clamp(p.y + p.inputDy * speed * dt, minY, maxY);
      this.resolveObstacles(p, config.PLAYER_RADIUS);

      if (p.downed) continue;

      // Interactive Map Zones (Boost pads, Healing springs, Hazards, Warp portals)
      for (const z of this.zones) {
        if (distSq(p.x, p.y, z.x, z.y) <= z.r * z.r) {
          if (z.type === 'boost') {
            p.boostTimer = 1.6;
          } else if (z.type === 'heal') {
            p.zoneHealFrac += 7 * dt;
            if (p.zoneHealFrac >= 1) {
              const whole = Math.floor(p.zoneHealFrac);
              p.zoneHealFrac -= whole;
              if (p.hp < p.maxHp) {
                p.hp = Math.min(p.maxHp, p.hp + whole);
              }
            }
          } else if (z.type === 'hazard' && p.hazardCooldown <= 0) {
            p.hazardCooldown = 0.85;
            this.damagePlayer(p, 10);
          } else if (z.type === 'portal' && p.portalCooldown <= 0) {
            p.portalCooldown = 2.8;
            this.events.push(['portal', Math.round(p.x), Math.round(p.y), z.tx, z.ty]);
            p.x = z.tx;
            p.y = z.ty;
          }
        }
      }

      // Find nearest enemy within auto-fire range
      let nearest = null;
      let nearestDistSq = config.PLAYER_BASE_RANGE * config.PLAYER_BASE_RANGE;
      for (const e of this.enemies) {
        const d2 = distSq(p.x, p.y, e.x, e.y);
        if (d2 <= nearestDistSq) {
          nearestDistSq = d2;
          nearest = e;
        }
      }

      if (nearest) {
        p.aimAngle = Math.atan2(nearest.y - p.y, nearest.x - p.x);
      } else if (Math.abs(p.inputDx) > 0.05 || Math.abs(p.inputDy) > 0.05) {
        p.aimAngle = Math.atan2(p.inputDy, p.inputDx);
      }

      p.fireTimer -= dt;
      if (nearest && p.fireTimer <= 0) {
        const rate = config.PLAYER_BASE_FIRE_RATE * p.fireRateMult;
        p.fireTimer = 1 / rate;
        this.firePlayerWeapon(p, p.aimAngle);
      }
    }
  }

  firePlayerWeapon(p, baseAngle) {
    const totalShots = 1 + p.extraShots;
    const spreadStep = 0.13;
    const startOffset = -((totalShots - 1) * spreadStep) / 2;
    const dmg = config.PLAYER_BASE_DAMAGE * p.damageMult;

    for (let i = 0; i < totalShots; i++) {
      const ang = baseAngle + startOffset + i * spreadStep;
      const muzzleDist = config.PLAYER_RADIUS + 8;
      this.playerBullets.push({
        id: this.nextEntityId++,
        ownerId: p.id,
        colorIndex: p.colorIndex,
        x: p.x + Math.cos(ang) * muzzleDist,
        y: p.y + Math.sin(ang) * muzzleDist,
        vx: Math.cos(ang) * config.PLAYER_BULLET_SPEED,
        vy: Math.sin(ang) * config.PLAYER_BULLET_SPEED,
        damage: dmg,
        life: config.PLAYER_BULLET_LIFE,
        pvp: false,
        pierce: false
      });
    }
    this.events.push(['shot', p.id]);
  }

  findAttackAngle(p, aimX, aimY) {
    if (
      typeof aimX === 'number' && Number.isFinite(aimX) &&
      typeof aimY === 'number' && Number.isFinite(aimY) &&
      Math.hypot(aimX, aimY) > 0.01
    ) {
      return Math.atan2(aimY, aimX);
    }

    // Auto-lock nearest rival player or nearest enemy when pressing Space / Attack button
    let bestTarget = null;
    let bestD2 = Infinity;
    for (const other of this.players.values()) {
      if (other.id === p.id || !other.connected || other.downed) continue;
      const d2 = distSq(p.x, p.y, other.x, other.y);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestTarget = other;
      }
    }
    for (const e of this.enemies) {
      const d2 = distSq(p.x, p.y, e.x, e.y);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestTarget = e;
      }
    }

    if (bestTarget) {
      return Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
    }
    return p.aimAngle;
  }

  triggerPlayerAttack(playerId, aimX, aimY) {
    if (this.phase !== 'playing') return;
    const p = this.players.get(playerId);
    if (!p || !p.connected || p.downed || p.frozenTimer > 0 || p.attackCooldown > 0) return;
    if (!p.weaponId) return;

    const weapon = config.WEAPONS.find((w) => w.id === p.weaponId);
    if (!weapon) return;
    p.attackCooldown = weapon.cooldown;
    const ang = this.findAttackAngle(p, aimX, aimY);
    p.aimAngle = ang;

    if (weapon.id === 'smoke') {
      this.smokeClouds.push({
        id: this.nextEntityId++,
        ownerId: p.id,
        x: p.x,
        y: p.y,
        radius: weapon.radius,
        life: weapon.duration,
        maxLife: weapon.duration,
        dps: weapon.dps
      });
      this.events.push(['smoke', Math.round(p.x), Math.round(p.y)]);

      const r2 = weapon.radius * weapon.radius;
      if (this.pvpGraceTimer <= 0) {
        for (const other of this.players.values()) {
          if (other.id === p.id || !other.connected || other.downed) continue;
          if (distSq(p.x, p.y, other.x, other.y) <= r2) {
            this.damagePlayer(other, weapon.damage, p.id);
          }
        }
      }
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (distSq(p.x, p.y, e.x, e.y) <= r2) {
          this.applyEnemyDamage(e, j, weapon.damage * p.damageMult, p.id, true);
        }
      }
    } else if (weapon.id === 'freeze') {
      this.burstRings.push({
        id: this.nextEntityId++,
        kind: 0,
        x: p.x,
        y: p.y,
        radius: weapon.radius,
        life: 0.48,
        maxLife: 0.48
      });
      this.events.push(['freeze', Math.round(p.x), Math.round(p.y)]);

      const r2 = weapon.radius * weapon.radius;
      for (const other of this.players.values()) {
        if (other.id === p.id || !other.connected || other.downed) continue;
        if (distSq(p.x, p.y, other.x, other.y) <= r2) {
          // Freeze other players' controls for 3 seconds
          other.frozenTimer = Math.max(other.frozenTimer, weapon.freezeDuration);
          if (this.pvpGraceTimer <= 0) {
            this.damagePlayer(other, weapon.damage, p.id);
          }
        }
      }
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (distSq(p.x, p.y, e.x, e.y) <= r2) {
          this.applyEnemyDamage(e, j, weapon.damage * p.damageMult, p.id, true);
        }
      }
    } else if (weapon.id === 'shotgun') {
      const count = weapon.pellets;
      const step = weapon.spread / Math.max(1, count - 1);
      const start = -weapon.spread / 2;
      const dmg = weapon.damage * p.damageMult;
      for (let i = 0; i < count; i++) {
        const a = ang + start + i * step;
        const muzzle = config.PLAYER_RADIUS + 8;
        this.playerBullets.push({
          id: this.nextEntityId++,
          ownerId: p.id,
          colorIndex: p.colorIndex,
          x: p.x + Math.cos(a) * muzzle,
          y: p.y + Math.sin(a) * muzzle,
          vx: Math.cos(a) * weapon.speed,
          vy: Math.sin(a) * weapon.speed,
          damage: dmg,
          life: weapon.life,
          pvp: true,
          pierce: false
        });
      }
      this.events.push(['shot', p.id]);
    } else if (weapon.id === 'sniper') {
      const muzzle = config.PLAYER_RADIUS + 8;
      this.playerBullets.push({
        id: this.nextEntityId++,
        ownerId: p.id,
        colorIndex: p.colorIndex,
        x: p.x + Math.cos(ang) * muzzle,
        y: p.y + Math.sin(ang) * muzzle,
        vx: Math.cos(ang) * weapon.speed,
        vy: Math.sin(ang) * weapon.speed,
        damage: weapon.damage * p.damageMult,
        life: weapon.life,
        pvp: true,
        pierce: true,
        hitSet: new Set()
      });
      this.events.push(['shot', p.id]);
    } else if (weapon.id === 'shockwave') {
      this.burstRings.push({
        id: this.nextEntityId++,
        kind: 1,
        x: p.x,
        y: p.y,
        radius: weapon.radius,
        life: 0.42,
        maxLife: 0.42
      });
      this.events.push(['exp', Math.round(p.x), Math.round(p.y)]);

      const r2 = weapon.radius * weapon.radius;
      const minX = config.WALL_MARGIN + config.PLAYER_RADIUS;
      const maxX = config.ARENA_W - config.WALL_MARGIN - config.PLAYER_RADIUS;
      const minY = config.WALL_MARGIN + config.PLAYER_RADIUS;
      const maxY = config.ARENA_H - config.WALL_MARGIN - config.PLAYER_RADIUS;

      if (this.pvpGraceTimer <= 0) {
        for (const other of this.players.values()) {
          if (other.id === p.id || !other.connected || other.downed) continue;
          const d2 = distSq(p.x, p.y, other.x, other.y);
          if (d2 <= r2) {
            const d = Math.sqrt(d2) || 1;
            other.x = clamp(other.x + ((other.x - p.x) / d) * 48, minX, maxX);
            other.y = clamp(other.y + ((other.y - p.y) / d) * 48, minY, maxY);
            this.damagePlayer(other, weapon.damage * p.damageMult, p.id);
          }
        }
      }
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        const d2 = distSq(p.x, p.y, e.x, e.y);
        if (d2 <= r2) {
          const d = Math.sqrt(d2) || 1;
          e.x = clamp(e.x + ((e.x - p.x) / d) * 42, config.WALL_MARGIN, config.ARENA_W - config.WALL_MARGIN);
          e.y = clamp(e.y + ((e.y - p.y) / d) * 42, config.WALL_MARGIN, config.ARENA_H - config.WALL_MARGIN);
          this.applyEnemyDamage(e, j, weapon.damage * p.damageMult, p.id, true);
        }
      }
    } else if (weapon.id === 'flamethrower') {
      const count = weapon.pellets;
      const step = weapon.spread / Math.max(1, count - 1);
      const start = -weapon.spread / 2;
      const dmg = weapon.damage * p.damageMult;
      for (let i = 0; i < count; i++) {
        const a = ang + start + i * step;
        const muzzle = config.PLAYER_RADIUS + 8;
        this.playerBullets.push({
          id: this.nextEntityId++,
          ownerId: p.id,
          colorIndex: 1, // Flame orange
          x: p.x + Math.cos(a) * muzzle,
          y: p.y + Math.sin(a) * muzzle,
          vx: Math.cos(a) * weapon.speed,
          vy: Math.sin(a) * weapon.speed,
          damage: dmg,
          life: weapon.life,
          pvp: true,
          pierce: false
        });
      }
      this.events.push(['shot', p.id]);
    } else if (weapon.id === 'boomerang') {
      const muzzle = config.PLAYER_RADIUS + 10;
      this.playerBullets.push({
        id: this.nextEntityId++,
        ownerId: p.id,
        colorIndex: p.colorIndex,
        x: p.x + Math.cos(ang) * muzzle,
        y: p.y + Math.sin(ang) * muzzle,
        vx: Math.cos(ang) * weapon.speed,
        vy: Math.sin(ang) * weapon.speed,
        speed: weapon.speed,
        damage: weapon.damage * p.damageMult,
        life: weapon.life,
        age: 0,
        reversed: false,
        boomerang: true,
        pvp: true,
        pierce: true,
        hitSet: new Set()
      });
      this.events.push(['shot', p.id]);
    } else if (weapon.id === 'lightning') {
      const r2 = weapon.radius * weapon.radius;
      const candidates = [];
      if (this.pvpGraceTimer <= 0) {
        for (const other of this.players.values()) {
          if (other.id === p.id || !other.connected || other.downed) continue;
          const d2 = distSq(p.x, p.y, other.x, other.y);
          if (d2 <= r2) candidates.push({ kind: 'p', ref: other, d2 });
        }
      }
      for (const e of this.enemies) {
        const d2 = distSq(p.x, p.y, e.x, e.y);
        if (d2 <= r2) candidates.push({ kind: 'e', ref: e, d2 });
      }
      candidates.sort((a, b) => a.d2 - b.d2);
      const targets = candidates.slice(0, weapon.maxTargets);
      for (const t of targets) {
        this.lightningBolts.push({
          x1: Math.round(p.x),
          y1: Math.round(p.y),
          x2: Math.round(t.ref.x),
          y2: Math.round(t.ref.y),
          life: 0.32,
          maxLife: 0.32
        });
        if (t.kind === 'p') {
          t.ref.frozenTimer = Math.max(t.ref.frozenTimer, weapon.stunDuration);
          this.damagePlayer(t.ref, weapon.damage * p.damageMult, p.id);
        } else {
          const idx = this.enemies.indexOf(t.ref);
          if (idx !== -1) {
            this.applyEnemyDamage(t.ref, idx, weapon.damage * p.damageMult, p.id, true);
          }
        }
      }
      this.events.push(['bolt', Math.round(p.x), Math.round(p.y)]);
    }
  }

  isPointBlocked(x, y, pad = 0) {
    for (const r of this.obstacles) {
      if (x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad) {
        return true;
      }
    }
    return false;
  }

  resolveObstacles(entity, radius) {
    for (const r of this.obstacles) {
      const cx = clamp(entity.x, r.x, r.x + r.w);
      const cy = clamp(entity.y, r.y, r.y + r.h);
      const dx = entity.x - cx;
      const dy = entity.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < radius * radius) {
        const d = Math.sqrt(d2);
        if (d > 0.001) {
          entity.x = cx + (dx / d) * radius;
          entity.y = cy + (dy / d) * radius;
        } else {
          // Inside rect center fallback: push out via nearest edge
          const left = entity.x - r.x;
          const right = r.x + r.w - entity.x;
          const top = entity.y - r.y;
          const bot = r.y + r.h - entity.y;
          const m = Math.min(left, right, top, bot);
          if (m === left) entity.x = r.x - radius;
          else if (m === right) entity.x = r.x + r.w + radius;
          else if (m === top) entity.y = r.y - radius;
          else entity.y = r.y + r.h + radius;
        }
      }
    }
  }

  spawnWeaponDrop() {
    const margin = config.WALL_MARGIN + 95;
    const wIdx = Math.floor(Math.random() * config.WEAPONS.length);
    const w = config.WEAPONS[wIdx];
    let x = margin + Math.random() * (config.ARENA_W - margin * 2);
    let y = margin + Math.random() * (config.ARENA_H - margin * 2);
    for (let attempt = 0; attempt < 20; attempt++) {
      const blocked = this.isPointBlocked(x, y, config.WEAPON_DROP_RADIUS + 14);
      const inZone = this.zones.some((z) => distSq(x, y, z.x, z.y) <= (z.r + 24) * (z.r + 24));
      if (!blocked && !inZone) break;
      x = margin + Math.random() * (config.ARENA_W - margin * 2);
      y = margin + Math.random() * (config.ARENA_H - margin * 2);
    }
    this.weaponDrops.push({
      id: this.nextEntityId++,
      weaponId: w.id,
      weaponIdx: wIdx,
      x,
      y,
      life: config.WEAPON_DROP_LIFETIME
    });
  }

  updateWeaponDrops(dt) {
    this.weaponSpawnTimer -= dt;
    if (this.weaponSpawnTimer <= 0) {
      this.weaponSpawnTimer = config.WEAPON_DROP_INTERVAL;
      const toSpawn = this.weaponDrops.length === 0 ? config.WEAPON_DROP_INITIAL : 1;
      for (let i = 0; i < toSpawn && this.weaponDrops.length < config.WEAPON_DROP_MAX; i++) {
        this.spawnWeaponDrop();
      }
    }

    const touchR = config.PLAYER_RADIUS + config.WEAPON_DROP_RADIUS;
    const touchR2 = touchR * touchR;
    for (let i = this.weaponDrops.length - 1; i >= 0; i--) {
      const drop = this.weaponDrops[i];
      drop.life -= dt;
      if (drop.life <= 0) {
        this.weaponDrops.splice(i, 1);
        continue;
      }

      for (const p of this.players.values()) {
        if (!p.connected || p.downed) continue;
        if (distSq(p.x, p.y, drop.x, drop.y) <= touchR2) {
          p.weaponId = drop.weaponId;
          p.attackCooldown = 0;
          this.events.push(['wpick', p.id, Math.round(drop.x), Math.round(drop.y), drop.weaponIdx]);
          this.weaponDrops.splice(i, 1);
          break;
        }
      }
    }
  }

  updateSmokeAndRings(dt) {
    for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
      const s = this.smokeClouds[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.smokeClouds.splice(i, 1);
        continue;
      }

      if (this.pvpGraceTimer <= 0) {
        const r2 = s.radius * s.radius;
        for (const p of this.players.values()) {
          if (p.id === s.ownerId || !p.connected || p.downed) continue;
          if (distSq(s.x, s.y, p.x, p.y) <= r2) {
            p.smokeDpsAccum += s.dps * dt;
            if (p.smokeDpsAccum >= 4) {
              const tickDmg = Math.floor(p.smokeDpsAccum);
              p.smokeDpsAccum -= tickDmg;
              this.damagePlayer(p, tickDmg, s.ownerId);
            }
          }
        }
      }
    }

    for (let i = this.burstRings.length - 1; i >= 0; i--) {
      const r = this.burstRings[i];
      r.life -= dt;
      if (r.life <= 0) this.burstRings.splice(i, 1);
    }

    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      const l = this.lightningBolts[i];
      l.life -= dt;
      if (l.life <= 0) this.lightningBolts.splice(i, 1);
    }
  }

  updateSpawning(dt) {
    if (this.bossPending) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.bossPending = false;
        this.spawnEnemy('boss');
        this.spawnTimer = 0.9;
      }
      return;
    }

    if (this.enemiesToSpawn <= 0) return;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = this.spawnInterval;
      this.enemiesToSpawn -= 1;

      const available = [];
      for (const def of Object.values(config.ENEMIES)) {
        if (def.type !== 'boss' && this.wave >= def.minWave) {
          available.push(def);
        }
      }
      const chosen = pickWeighted(available);
      this.spawnEnemy(chosen.type);
    }
  }

  spawnEnemy(type) {
    const def = config.ENEMIES[type];
    const teamSize = Math.max(1, Math.min(config.MAX_PLAYERS_PER_ROOM, this.players.size));
    const hpScale = (1 + 0.08 * (this.wave - 1)) * (1 + 0.25 * (teamSize - 1));
    const maxHp = Math.round(def.hp * hpScale);

    // Pick a spawn point along the arena perimeter
    const m = config.WALL_MARGIN + def.radius;
    const edge = Math.floor(Math.random() * 4);
    let x = 0;
    let y = 0;
    if (edge === 0) {
      x = m + Math.random() * (config.ARENA_W - 2 * m);
      y = m;
    } else if (edge === 1) {
      x = config.ARENA_W - m;
      y = m + Math.random() * (config.ARENA_H - 2 * m);
    } else if (edge === 2) {
      x = m + Math.random() * (config.ARENA_W - 2 * m);
      y = config.ARENA_H - m;
    } else {
      x = m;
      y = m + Math.random() * (config.ARENA_H - 2 * m);
    }

    this.enemies.push({
      id: this.nextEntityId++,
      type,
      code: ENEMY_TYPE_TO_CODE[type],
      x,
      y,
      hp: maxHp,
      maxHp,
      radius: def.radius,
      speed: def.speed,
      damage: def.damage,
      attackCooldown: 0,
      shootTimer: type === 'boss' ? def.ringInterval : (def.shootInterval || 0) * (0.6 + Math.random() * 0.5),
      phase: Math.random() * Math.PI * 2,
      angle: 0
    });
  }

  getNearestAlivePlayer(x, y) {
    let best = null;
    let bestD2 = Infinity;
    for (const p of this.players.values()) {
      if (!p.connected || p.downed) continue;
      const d2 = distSq(x, y, p.x, p.y);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = p;
      }
    }
    return best;
  }

  updateEnemies(dt) {
    const minX = config.WALL_MARGIN;
    const maxX = config.ARENA_W - config.WALL_MARGIN;
    const minY = config.WALL_MARGIN;
    const maxY = config.ARENA_H - config.WALL_MARGIN;

    for (const e of this.enemies) {
      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

      const target = this.getNearestAlivePlayer(e.x, e.y);
      if (!target) continue;

      const dx = target.x - e.x;
      const dy = target.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;
      e.angle = Math.atan2(dy, dx);

      if (e.type === 'bat') {
        const def = config.ENEMIES.bat;
        const zig = Math.sin(this.elapsed * def.zigzagFreq + e.phase) * def.zigzagAmp;
        // Perpendicular vector (-ny, nx)
        e.x += (nx * e.speed - ny * zig) * dt;
        e.y += (ny * e.speed + nx * zig) * dt;
      } else if (e.type === 'archer') {
        const def = config.ENEMIES.archer;
        if (dist > def.preferredDist + 35) {
          e.x += nx * e.speed * dt;
          e.y += ny * e.speed * dt;
        } else if (dist < def.preferredDist - 55) {
          e.x -= nx * e.speed * 0.85 * dt;
          e.y -= ny * e.speed * 0.85 * dt;
        } else {
          // Strafe gently around preferred range
          const dir = e.phase > Math.PI ? 1 : -1;
          e.x += -ny * e.speed * 0.5 * dir * dt;
          e.y += nx * e.speed * 0.5 * dir * dt;
        }

        e.shootTimer -= dt;
        if (e.shootTimer <= 0) {
          e.shootTimer = def.shootInterval;
          this.enemyBullets.push({
            id: this.nextEntityId++,
            x: e.x + nx * (e.radius + 6),
            y: e.y + ny * (e.radius + 6),
            vx: nx * def.bulletSpeed,
            vy: ny * def.bulletSpeed,
            radius: def.bulletRadius,
            damage: e.damage,
            isBoss: 0,
            life: 3.5
          });
        }
      } else if (e.type === 'boss') {
        const def = config.ENEMIES.boss;
        e.x += nx * e.speed * dt;
        e.y += ny * e.speed * dt;

        e.shootTimer -= dt;
        if (e.shootTimer <= 0) {
          e.shootTimer = def.ringInterval;
          const rotOffset = (this.elapsed * 0.6) % (Math.PI * 2);
          for (let i = 0; i < def.ringBullets; i++) {
            const ang = rotOffset + (i / def.ringBullets) * Math.PI * 2;
            this.enemyBullets.push({
              id: this.nextEntityId++,
              x: e.x + Math.cos(ang) * (e.radius + 6),
              y: e.y + Math.sin(ang) * (e.radius + 6),
              vx: Math.cos(ang) * def.bulletSpeed,
              vy: Math.sin(ang) * def.bulletSpeed,
              radius: def.bulletRadius,
              damage: e.damage,
              isBoss: 1,
              life: 4.5
            });
          }
        }
      } else {
        // Slime and Orc walk straight toward nearest alive player
        e.x += nx * e.speed * dt;
        e.y += ny * e.speed * dt;
      }

      e.x = clamp(e.x, minX + e.radius, maxX - e.radius);
      e.y = clamp(e.y, minY + e.radius, maxY - e.radius);
      this.resolveObstacles(e, e.radius);

      // Melee contact damage check against all alive connected players
      const def = config.ENEMIES[e.type];
      for (const p of this.players.values()) {
        if (!p.connected || p.downed) continue;
        const hitR = e.radius + config.PLAYER_RADIUS;
        if (distSq(e.x, e.y, p.x, p.y) <= hitR * hitR && e.attackCooldown <= 0) {
          e.attackCooldown = def.attackCooldown || 0.85;
          this.damagePlayer(p, e.damage);
        }
      }
    }
  }

  updatePlayerBullets(dt) {
    for (let i = this.playerBullets.length - 1; i >= 0; i--) {
      const b = this.playerBullets[i];
      if (b.boomerang) {
        b.age += dt;
        if (!b.reversed && b.age >= 0.55) {
          b.reversed = true;
          b.hitSet.clear();
        }
        if (b.reversed) {
          const owner = this.players.get(b.ownerId);
          if (owner) {
            const dx = owner.x - b.x;
            const dy = owner.y - b.y;
            const dist = Math.hypot(dx, dy) || 1;
            if (dist < config.PLAYER_RADIUS + 10) {
              this.playerBullets.splice(i, 1);
              continue;
            }
            b.vx = (dx / dist) * b.speed;
            b.vy = (dy / dist) * b.speed;
          }
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      if (
        b.life <= 0 ||
        (!b.boomerang && (
          b.x < config.WALL_MARGIN ||
          b.x > config.ARENA_W - config.WALL_MARGIN ||
          b.y < config.WALL_MARGIN ||
          b.y > config.ARENA_H - config.WALL_MARGIN ||
          this.isPointBlocked(b.x, b.y, config.PLAYER_BULLET_RADIUS)
        ))
      ) {
        this.playerBullets.splice(i, 1);
        continue;
      }

      let hit = false;
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (b.hitSet && b.hitSet.has(`e:${e.id}`)) continue;
        const hitR = e.radius + config.PLAYER_BULLET_RADIUS;
        if (distSq(b.x, b.y, e.x, e.y) <= hitR * hitR) {
          this.applyEnemyDamage(e, j, b.damage, b.ownerId, false);
          if (b.pierce && b.hitSet) {
            b.hitSet.add(`e:${e.id}`);
          } else {
            hit = true;
            break;
          }
        }
      }

      if (!hit && b.pvp && this.pvpGraceTimer <= 0) {
        for (const p of this.players.values()) {
          if (p.id === b.ownerId || !p.connected || p.downed) continue;
          if (b.hitSet && b.hitSet.has(`p:${p.id}`)) continue;
          const hitR = config.PLAYER_RADIUS + config.PLAYER_BULLET_RADIUS;
          if (distSq(b.x, b.y, p.x, p.y) <= hitR * hitR) {
            this.damagePlayer(p, b.damage, b.ownerId);
            if (b.pierce && b.hitSet) {
              b.hitSet.add(`p:${p.id}`);
            } else {
              hit = true;
              break;
            }
          }
        }
      }

      if (hit) {
        this.playerBullets.splice(i, 1);
      }
    }
  }

  applyEnemyDamage(enemy, enemyIdx, damage, attackerId, fromExplosion) {
    const dmg = Math.round(damage);
    enemy.hp -= dmg;

    const attacker = this.players.get(attackerId);
    if (attacker) {
      attacker.damageDealt += dmg;
    }

    this.events.push(['dmg', Math.round(enemy.x), Math.round(enemy.y), dmg, fromExplosion ? 1 : 0]);

    if (enemy.hp <= 0) {
      const ex = enemy.x;
      const ey = enemy.y;
      const isBoss = enemy.type === 'boss';
      this.enemies.splice(enemyIdx, 1);
      this.teamKills += 1;

      if (attacker) {
        attacker.kills += 1;
        if (attacker.vampireHeal > 0 && !attacker.downed) {
          attacker.hp = Math.min(attacker.maxHp, attacker.hp + attacker.vampireHeal);
        }
      }

      this.events.push([
        'kill',
        Math.round(ex),
        Math.round(ey),
        isBoss ? 1 : 0,
        attacker ? attacker.colorIndex : 0
      ]);

      // Drop hearts
      if (isBoss) {
        const drops = config.ENEMIES.boss.heartDrops;
        for (let k = 0; k < drops; k++) {
          const ang = (k / drops) * Math.PI * 2;
          this.spawnHeart(ex + Math.cos(ang) * 28, ey + Math.sin(ang) * 28);
        }
      } else if (Math.random() < config.HEART_DROP_CHANCE) {
        this.spawnHeart(ex, ey);
      }

      // Explosive Hits upgrade: damage nearby enemies, strictly NO chain explosions
      if (!fromExplosion && attacker && attacker.explosiveDmg > 0) {
        const expRadius = 96;
        const expR2 = expRadius * expRadius;
        this.events.push(['exp', Math.round(ex), Math.round(ey)]);
        for (let k = this.enemies.length - 1; k >= 0; k--) {
          const other = this.enemies[k];
          if (distSq(ex, ey, other.x, other.y) <= expR2) {
            this.applyEnemyDamage(other, k, attacker.explosiveDmg, attackerId, true);
          }
        }
      }
    }
  }

  spawnHeart(x, y) {
    const m = config.WALL_MARGIN + 20;
    this.hearts.push({
      id: this.nextEntityId++,
      x: clamp(x, m, config.ARENA_W - m),
      y: clamp(y, m, config.ARENA_H - m),
      life: config.HEART_LIFETIME
    });
  }

  updateEnemyBullets(dt) {
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const b = this.enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      if (
        b.life <= 0 ||
        b.x < config.WALL_MARGIN ||
        b.x > config.ARENA_W - config.WALL_MARGIN ||
        b.y < config.WALL_MARGIN ||
        b.y > config.ARENA_H - config.WALL_MARGIN ||
        this.isPointBlocked(b.x, b.y, b.radius)
      ) {
        this.enemyBullets.splice(i, 1);
        continue;
      }

      for (const p of this.players.values()) {
        if (!p.connected || p.downed) continue;
        const hitR = config.PLAYER_RADIUS + b.radius;
        if (distSq(b.x, b.y, p.x, p.y) <= hitR * hitR) {
          this.damagePlayer(p, b.damage);
          this.enemyBullets.splice(i, 1);
          break;
        }
      }
    }
  }

  damagePlayer(p, amount, attackerId = null) {
    if (p.downed || p.invulnTimer > 0) return;

    if (p.shieldPips > 0) {
      p.shieldPips -= 1;
      p.invulnTimer = config.PLAYER_HIT_INVULN;
      this.events.push(['shd', p.id]);
      return;
    }

    const dmg = Math.round(amount);
    p.hp -= dmg;
    p.invulnTimer = config.PLAYER_HIT_INVULN;
    this.events.push(['hurt', p.id]);

    const attacker = attackerId ? this.players.get(attackerId) : null;
    if (attacker) {
      attacker.damageDealt += dmg;
      this.events.push(['dmg', Math.round(p.x), Math.round(p.y), dmg, 1]);
    }

    if (p.hp <= 0) {
      if (p.secondWindAvailable) {
        p.secondWindAvailable = false;
        p.hp = Math.max(1, Math.ceil(p.maxHp * 0.30));
        p.invulnTimer = 1.6;
        if (p.secondWindBonusShield > 0) {
          p.shieldPips += p.secondWindBonusShield;
        }
        this.events.push(['rev', p.id, Math.round(p.x), Math.round(p.y)]);
      } else {
        p.hp = 0;
        p.downed = true;
        p.frozenTimer = 0;
        p.reviveProgress = 0;
        if (attacker) {
          attacker.kills += 1;
          this.events.push(['pvp', attacker.name, p.name, Math.round(p.x), Math.round(p.y)]);
        }
      }
    }
  }

  updateHearts(dt) {
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i];
      h.life -= dt;
      if (h.life <= 0) {
        this.hearts.splice(i, 1);
        continue;
      }

      // Find nearest alive player within magnet/pickup range
      let pullPlayer = null;
      let pullDist = Infinity;
      let picked = false;

      for (const p of this.players.values()) {
        if (!p.connected || p.downed) continue;
        const d = Math.hypot(p.x - h.x, p.y - h.y);
        const touchR = config.PLAYER_RADIUS + config.HEART_RADIUS;
        if (d <= touchR) {
          p.hp = Math.min(p.maxHp, p.hp + config.HEART_HEAL);
          this.events.push(['heal', Math.round(h.x), Math.round(h.y)]);
          this.hearts.splice(i, 1);
          picked = true;
          break;
        }
        const pickupR = config.PLAYER_PICKUP_RANGE + p.pickupRangeBonus;
        if (d <= pickupR && d < pullDist) {
          pullDist = d;
          pullPlayer = p;
        }
      }

      if (!picked && pullPlayer && pullDist > 1) {
        const pullSpeed = 240;
        h.x += ((pullPlayer.x - h.x) / pullDist) * pullSpeed * dt;
        h.y += ((pullPlayer.y - h.y) / pullDist) * pullSpeed * dt;
      }
    }
  }

  updateCoopMechanics(dt) {
    const alivePlayers = [];
    const downedPlayers = [];
    for (const p of this.players.values()) {
      if (!p.connected) continue;
      if (p.downed) downedPlayers.push(p);
      else alivePlayers.push(p);
    }

    // Healing aura (co-op upgrade)
    for (const healer of alivePlayers) {
      if (healer.healingAura <= 0) continue;
      for (const ally of alivePlayers) {
        if (ally.id === healer.id || ally.hp >= ally.maxHp) continue;
        if (distSq(healer.x, healer.y, ally.x, ally.y) <= 165 * 165) {
          ally.healFrac += healer.healingAura * dt;
          if (ally.healFrac >= 1) {
            const whole = Math.floor(ally.healFrac);
            ally.healFrac -= whole;
            ally.hp = Math.min(ally.maxHp, ally.hp + whole);
          }
        }
      }
    }

    // Revive downed teammates by standing close for 3 seconds
    const revR2 = config.REVIVE_RADIUS * config.REVIVE_RADIUS;
    for (const d of downedPlayers) {
      let bestReviver = null;
      for (const a of alivePlayers) {
        if (distSq(a.x, a.y, d.x, d.y) <= revR2) {
          if (!bestReviver || a.reviveSpeedMult > bestReviver.reviveSpeedMult) {
            bestReviver = a;
          }
        }
      }

      if (bestReviver) {
        d.reviveProgress += (dt / config.REVIVE_DURATION) * bestReviver.reviveSpeedMult;
        if (d.reviveProgress >= 1) {
          d.downed = false;
          d.reviveProgress = 0;
          d.hp = Math.max(1, Math.ceil(d.maxHp * config.REVIVE_HP_RATIO));
          d.invulnTimer = 1.0;
          bestReviver.revives += 1;
          this.events.push(['rev', d.id, Math.round(d.x), Math.round(d.y)]);
        }
      } else if (d.reviveProgress > 0) {
        d.reviveProgress = Math.max(0, d.reviveProgress - dt * 0.45);
      }
    }
  }

  checkGameOver() {
    let connectedCount = 0;
    let aliveCount = 0;
    for (const p of this.players.values()) {
      if (!p.connected) continue;
      connectedCount += 1;
      if (!p.downed) aliveCount += 1;
    }
    if (connectedCount > 0 && aliveCount === 0) {
      this.endReason = 'wiped';
      this.phase = 'gameover';
      this.playerBullets = [];
      this.enemyBullets = [];
      if (this.onPhaseChange) this.onPhaseChange('gameover', this.wave);
      return true;
    }
    return false;
  }

  handleWaveCleared() {
    this.enemyBullets = [];
    this.playerBullets = [];

    // Heal alive players 25% max HP, and auto-revive downed players at 50% HP
    for (const p of this.players.values()) {
      if (p.downed) {
        p.downed = false;
        p.reviveProgress = 0;
        p.hp = Math.max(1, Math.ceil(p.maxHp * config.WAVE_CLEAR_REVIVE_HP_RATIO));
        this.events.push(['rev', p.id, Math.round(p.x), Math.round(p.y)]);
      } else {
        p.hp = Math.min(p.maxHp, p.hp + Math.ceil(p.maxHp * config.WAVE_CLEAR_HEAL_RATIO));
      }
      p.invulnTimer = 0.8;
    }

    // Flow directly into the next wave without interrupting gameplay with an upgrade modal
    this.events.push(['wave_clear', this.wave]);
    this.startNextWave();
    if (this.onPhaseChange) this.onPhaseChange('playing', this.wave);
  }

  rollRarity(afterBoss) {
    const w = afterBoss ? config.RARITY_WEIGHTS_BOSS : config.RARITY_WEIGHTS_NORMAL;
    const total = w.common + w.rare + w.legendary;
    let r = Math.random() * total;
    if (r < w.common) return config.RARITIES.common;
    r -= w.common;
    if (r < w.rare) return config.RARITIES.rare;
    return config.RARITIES.legendary;
  }

  rollUpgradeChoices(player, isCoop, afterBoss) {
    const pool = UPGRADE_DEFS.filter((u) => {
      if (u.coopOnly && !isCoop) return false;
      if (u.canOffer && !u.canOffer(player)) return false;
      return true;
    });

    // Shuffle pool and take up to 3 unique cards
    const shuffled = pool.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const picked = shuffled.slice(0, config.UPGRADE_CHOICES);
    return picked.map((def, idx) => {
      const rarity = this.rollRarity(afterBoss);
      return {
        idx,
        id: def.id,
        name: def.name,
        desc: def.formatDesc(rarity.mult),
        rarity: rarity.id,
        rarityLabel: rarity.label,
        rarityColor: rarity.color,
        mult: rarity.mult
      };
    });
  }

  pickUpgrade(playerId, choiceIndex) {
    if (this.phase !== 'upgrade') return false;
    const p = this.players.get(playerId);
    if (!p || !p.upgradeChoices) return false;
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= p.upgradeChoices.length) {
      return false;
    }

    const card = p.upgradeChoices[choiceIndex];
    const def = UPGRADE_DEFS.find((u) => u.id === card.id);
    if (def) {
      def.apply(p, card.mult);
    }
    p.upgradeChoices = null;
    this.checkUpgradeComplete();
    return true;
  }

  autoPickRemainingUpgrades() {
    for (const p of this.players.values()) {
      if (p.upgradeChoices && p.upgradeChoices.length > 0) {
        const randIdx = Math.floor(Math.random() * p.upgradeChoices.length);
        const card = p.upgradeChoices[randIdx];
        const def = UPGRADE_DEFS.find((u) => u.id === card.id);
        if (def) def.apply(p, card.mult);
        p.upgradeChoices = null;
      }
    }
    this.startNextWave();
    if (this.onPhaseChange) this.onPhaseChange('playing', this.wave);
  }

  checkUpgradeComplete() {
    if (this.phase !== 'upgrade') return;
    for (const p of this.players.values()) {
      if (p.connected && p.upgradeChoices) {
        return; // Still waiting on at least one player
      }
    }
    this.startNextWave();
    if (this.onPhaseChange) this.onPhaseChange('playing', this.wave);
  }

  getUpgradeStateForPlayer(playerId) {
    const p = this.players.get(playerId);
    return p && p.upgradeChoices
      ? p.upgradeChoices.map(({ idx, id, name, desc, rarity, rarityLabel, rarityColor }) => ({
        idx, id, name, desc, rarity, rarityLabel, rarityColor
      }))
      : null;
  }

  buildSnapshot() {
    const waitingFor = [];
    if (this.phase === 'upgrade') {
      for (const p of this.players.values()) {
        if (p.connected && p.upgradeChoices) waitingFor.push(p.name);
      }
    }

    const playersArr = [];
    for (const p of this.players.values()) {
      const wIdx = p.weaponId ? config.WEAPONS.findIndex((w) => w.id === p.weaponId) : -1;
      playersArr.push({
        i: p.id,
        n: p.name,
        c: p.colorIndex,
        x: Math.round(p.x),
        y: Math.round(p.y),
        a: Math.round(p.aimAngle * 100) / 100,
        h: Math.ceil(p.hp),
        m: p.maxHp,
        d: p.downed ? 1 : 0,
        rp: Math.round(p.reviveProgress * 100) / 100,
        sh: p.shieldPips,
        k: p.kills,
        dm: Math.round(p.damageDealt),
        rv: p.revives,
        cn: p.connected ? 1 : 0,
        sq: p.lastAckSeq,
        sm: Math.round(p.speedMult * (p.boostTimer > 0 ? 1.45 : 1) * 100) / 100,
        wp: wIdx,
        cd: Math.round(p.attackCooldown * 10) / 10,
        fr: Math.round(p.frozenTimer * 10) / 10
      });
    }

    const enemiesArr = this.enemies.map((e) => ({
      i: e.id,
      tp: e.code,
      x: Math.round(e.x),
      y: Math.round(e.y),
      h: Math.ceil(e.hp),
      m: e.maxHp,
      a: Math.round(e.angle * 100) / 100
    }));

    const bulletsArr = this.playerBullets.map((b) => [
      b.id,
      Math.round(b.x),
      Math.round(b.y),
      b.colorIndex,
      b.boomerang ? 1 : 0
    ]);

    const enemyBulletsArr = this.enemyBullets.map((b) => [
      b.id,
      Math.round(b.x),
      Math.round(b.y),
      b.isBoss
    ]);

    const heartsArr = this.hearts.map((h) => [
      h.id,
      Math.round(h.x),
      Math.round(h.y)
    ]);

    const smokeArr = this.smokeClouds.map((s) => [
      s.id,
      Math.round(s.x),
      Math.round(s.y),
      Math.round(s.radius),
      s.ownerId,
      Math.round(s.life * 10) / 10
    ]);

    const burstArr = this.burstRings.map((r) => [
      r.id,
      r.kind,
      Math.round(r.x),
      Math.round(r.y),
      Math.round(r.radius),
      Math.round((r.life / r.maxLife) * 100) / 100
    ]);

    const weaponDropsArr = this.weaponDrops.map((d) => [
      d.id,
      Math.round(d.x),
      Math.round(d.y),
      d.weaponIdx
    ]);

    const boltsArr = this.lightningBolts.map((l) => [
      l.x1,
      l.y1,
      l.x2,
      l.y2,
      Math.round((l.life / l.maxLife) * 100) / 100
    ]);

    const ev = this.events;
    this.events = [];

    return {
      t: 's',
      ts: Date.now(),
      ph: this.phase,
      mp: this.mapIdx,
      w: this.wave,
      wb: this.waveBannerTimer > 0 ? 1 : 0,
      tl: Math.max(0, Math.ceil(this.timeRemaining)),
      tk: this.teamKills,
      el: this.enemiesToSpawn + (this.bossPending ? 1 : 0) + this.enemies.length,
      ut: this.phase === 'upgrade' ? Math.max(0, Math.ceil(this.upgradeTimerMs / 1000)) : 0,
      wf: waitingFor,
      p: playersArr,
      e: enemiesArr,
      b: bulletsArr,
      eb: enemyBulletsArr,
      ht: heartsArr,
      wd: weaponDropsArr,
      smk: smokeArr,
      br: burstArr,
      lb: boltsArr,
      ev
    };
  }
}

module.exports = { GameSimulation, UPGRADE_DEFS };
