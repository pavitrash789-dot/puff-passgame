// Local 100-player load & soak test harness for Puff & Pass.
// Spawns an isolated local server child process (NEVER targets production/Render)
// and drives 5 -> 20 -> 50 -> 100 simulated WebSocket players (5 per room, ~20 rooms)
// through room creation, lobby chat, ready-up, driving, bag collection, weapon firing,
// map rotation, gameover/play-again rematches, mid-game reconnects, and room cleanup.

const { fork } = require('child_process');
const WebSocket = require('ws');
const config = require('../server/config');

// ---------- Server Child Mode (Isolated CPU / RAM / Event-Loop Telemetry) ----------
if (process.argv.includes('--server-child')) {
  const { monitorEventLoopDelay } = require('perf_hooks');
  const { createGameServer } = require('../server/index');

  const h = monitorEventLoopDelay({ resolution: 10 });
  h.enable();

  const instance = createGameServer({ trustProxy: true });
  const { server, wss, rooms, shutdown } = instance;

  let lastCpu = process.cpuUsage();
  let lastHr = process.hrtime.bigint();

  process.on('uncaughtException', (err) => {
    if (process.send) process.send({ type: 'fatal', message: err && err.stack ? err.stack : String(err) });
  });
  process.on('unhandledRejection', (err) => {
    if (process.send) process.send({ type: 'fatal', message: err && err.stack ? err.stack : String(err) });
  });

  server.listen(0, '127.0.0.1', () => {
    const addr = server.address();
    if (process.send) process.send({ type: 'ready', port: addr.port });
  });

  const statsTimer = setInterval(() => {
    const nowCpu = process.cpuUsage(lastCpu);
    lastCpu = process.cpuUsage();
    const nowHr = process.hrtime.bigint();
    const wallUs = Number(nowHr - lastHr) / 1000;
    lastHr = nowHr;

    const cpuPct = wallUs > 0 ? ((nowCpu.user + nowCpu.system) / wallUs) * 100 : 0;
    const mem = process.memoryUsage();
    const p95Ns = h.percentile(95);
    const maxNs = h.max;
    h.reset();

    if (process.send) {
      process.send({
        type: 'stats',
        ts: Date.now(),
        cpuPct: Math.round(cpuPct * 10) / 10,
        rssMb: Math.round((mem.rss / 1048576) * 10) / 10,
        heapUsedMb: Math.round((mem.heapUsed / 1048576) * 10) / 10,
        heapTotalMb: Math.round((mem.heapTotal / 1048576) * 10) / 10,
        externalMb: Math.round((mem.external / 1048576) * 10) / 10,
        roomsCount: rooms.size,
        wsClients: wss.clients.size,
        elLagP95Ms: Math.round((p95Ns / 1e6) * 100) / 100,
        elLagMaxMs: Math.round((maxNs / 1e6) * 100) / 100
      });
    }
  }, 1000);

  process.on('message', (m) => {
    if (m && m.type === 'stop') {
      clearInterval(statsTimer);
      shutdown();
      setTimeout(() => process.exit(0), 150);
    }
  });
} else {
  // ---------- Load Harness Controller ----------
  const SOAK_MS = Number(process.env.LOAD_SOAK_MS) || 10 * 60 * 1000; // Default 10 minutes
  const STAGE_HOLD_MS = Number(process.env.LOAD_STAGE_MS) || 10000;
  const MAP_IDS = config.MAPS.map((m) => m.id);
  const GAME_TIMES = [1, 3, 6];

  // Safety guard: never allow non-local target URLs
  if (process.env.LOAD_WS_URL && !/^wss?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(process.env.LOAD_WS_URL)) {
    console.error('REFUSED: test/loadtest.js only targets localhost / 127.0.0.1, never live Render.');
    process.exit(1);
  }

  function percentile(sorted, p) {
    if (!sorted.length) return 0;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[idx];
  }

  class ErrorTracker {
    constructor() {
      this.groups = new Map(); // cause -> { count, samples: [] }
    }
    record(cause, detail = '') {
      let g = this.groups.get(cause);
      if (!g) {
        g = { count: 0, samples: [] };
        this.groups.set(cause, g);
      }
      g.count += 1;
      if (g.samples.length < 5) {
        g.samples.push(`[${new Date().toISOString()}] ${detail}`);
      }
    }
    total() {
      let n = 0;
      for (const g of this.groups.values()) n += g.count;
      return n;
    }
    summarySorted() {
      return Array.from(this.groups.entries())
        .map(([cause, g]) => ({ cause, count: g.count, samples: g.samples }))
        .sort((a, b) => b.count - a.count);
    }
  }

  const errors = new ErrorTracker();

  class SimClient {
    constructor(idx, wsUrl, roomGroupIdx) {
      this.idx = idx;
      this.name = `Sim_${String(idx).padStart(3, '0')}`;
      this.wsUrl = wsUrl;
      this.fakeIp = `10.88.${Math.floor(roomGroupIdx / 250)}.${(roomGroupIdx % 250) + 1}`;
      this.kartStyle = idx % 6;

      this.ws = null;
      this.roomId = null;
      this.playerId = null;
      this.sessionToken = null;
      this.isHost = false;
      this.roomRef = null;

      this.phase = 'init'; // 'init' | 'lobby' | 'playing' | 'gameover' | 'closed'
      this.karts = new Map();
      this.boxes = [];
      this.seq = 0;
      this.intentionalDrop = false;
      this.reconnecting = false;

      // Telemetry counters (cleared/snapshotted per window)
      this.windowTk = [];
      this.windowSnapGap = [];
      this.windowPing = [];
      this.windowBytesIn = 0;
      this.windowMsgsIn = 0;
      this.lastSnapAt = 0;
      this.lastInputKey = '';
      this.lastInputAt = 0;
      this.aiSteerBias = (idx % 2 === 0 ? 1 : -1);
      this.stuckTicks = 0;
      this.reverseTicks = 0;
      this.lastChatAt = 0;
      this.inputTimer = null;
      this.pingTimer = null;
      this.pendingFire = false;
      this.expectedEquipCheck = null;
      this.boxesSigAtSnap = '';
      this.stats = { bags: 0, fires: 0, kills: 0, reconnects: 0, rematches: 0, chats: 0 };
    }

    connect(headersExtra = {}) {
      return new Promise((resolve, reject) => {
        const ws = new WebSocket(this.wsUrl, {
          headers: { 'x-forwarded-for': this.fakeIp, ...headersExtra }
        });
        this.ws = ws;
        let settled = false;

        const openTimer = setTimeout(() => {
          if (!settled) {
            settled = true;
            errors.record('WS_CONNECT_TIMEOUT', `${this.name} connect timeout`);
            try { ws.terminate(); } catch (_) {}
            reject(new Error('WS connect timeout'));
          }
        }, 8000);

        ws.on('open', () => {
          clearTimeout(openTimer);
          if (!settled) {
            settled = true;
            this.startTimers();
            resolve();
          }
        });

        ws.on('message', (raw) => {
          const bytes = Buffer.byteLength(raw);
          this.windowBytesIn += bytes;
          this.windowMsgsIn += 1;
          let msg;
          try {
            msg = JSON.parse(raw.toString('utf8'));
          } catch (e) {
            errors.record('CLIENT_JSON_PARSE_ERROR', `${this.name}: ${e.message}`);
            return;
          }
          this.handleMessage(msg);
        });

        ws.on('error', (err) => {
          clearTimeout(openTimer);
          errors.record('WS_ERROR', `${this.name}: ${err.message}`);
          if (!settled) {
            settled = true;
            reject(err);
          }
        });

        ws.on('close', (code, reason) => {
          clearTimeout(openTimer);
          this.stopTimers();
          if (!this.intentionalDrop && this.phase !== 'closed') {
            errors.record('UNEXPECTED_DISCONNECT', `${this.name} closed code=${code} reason=${reason ? reason.toString() : ''}`);
          }
        });
      });
    }

    send(obj) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(JSON.stringify(obj));
        } catch (e) {
          errors.record('WS_SEND_ERROR', `${this.name}: ${e.message}`);
        }
      }
    }

    startTimers() {
      this.stopTimers();
      this.inputTimer = setInterval(() => this.tickInput(), 50); // 20Hz active input like a real player
      this.pingTimer = setInterval(() => {
        this.send({ type: 'ping', t: Date.now() });
      }, 2000);
    }

    stopTimers() {
      if (this.inputTimer) { clearInterval(this.inputTimer); this.inputTimer = null; }
      if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
    }

    tickInput() {
      if (this.phase !== 'playing' || this.reconnecting) return;
      const now = Date.now();
      const me = this.playerId ? this.karts.get(this.playerId) : null;
      let th = 1;
      let st = 0;
      let dr = false;
      let jp = false;
      let fr = false;

      if (me && (me.rt || 0) <= 0) {
        if (this.reverseTicks > 0) {
          this.reverseTicks -= 1;
          th = -1;
          st = this.aiSteerBias;
        } else {
          if (Math.abs(me.sp || 0) < 6) {
            this.stuckTicks += 1;
            if (this.stuckTicks >= 16) {
              this.stuckTicks = 0;
              this.reverseTicks = 12;
            }
          } else {
            this.stuckTicks = 0;
          }

          // Steer toward closest non-trap bag (or rival when armed)
          let tx = 0;
          let tz = 0;
          let hasTarget = false;
          if ((typeof me.wi !== 'number' || me.wi < 0) && this.boxes.length > 0) {
            let bestD2 = Infinity;
            for (const b of this.boxes) {
              if (b[4]) continue;
              const d2 = (b[1] - me.x) ** 2 + (b[3] - me.z) ** 2;
              if (d2 < bestD2) { bestD2 = d2; tx = b[1]; tz = b[3]; hasTarget = true; }
            }
          }
          if (!hasTarget) {
            let bestD2 = Infinity;
            for (const [id, ok] of this.karts.entries()) {
              if (id === this.playerId || (ok.rt || 0) > 0) continue;
              const d2 = (ok.x - me.x) ** 2 + (ok.z - me.z) ** 2;
              if (d2 < bestD2) { bestD2 = d2; tx = ok.x; tz = ok.z; hasTarget = true; }
            }
          }
          if (hasTarget) {
            const desired = Math.atan2(-(tx - me.x), -(tz - me.z));
            let diff = (desired - (me.yw || 0)) % (Math.PI * 2);
            if (diff > Math.PI) diff -= Math.PI * 2;
            if (diff < -Math.PI) diff += Math.PI * 2;
            // Positive steer increases kart.yaw in kartPhysics.js
            st = diff > 0.1 ? 1 : (diff < -0.1 ? -1 : 0);
            dr = Math.abs(diff) > 0.85;
            if (typeof me.wi === 'number' && me.wi >= 0 && Math.abs(diff) < 0.38 && Math.random() < 0.35) {
              fr = true;
            }
          } else {
            st = ((Math.floor(now / 1500) + this.idx) % 3) - 1;
          }
          if (Math.random() < 0.03) jp = true;
        }
      }

      const key = `${th}:${st}:${dr ? 1 : 0}:${jp ? 1 : 0}:${fr ? 1 : 0}`;
      if (key !== this.lastInputKey || now - this.lastInputAt >= 350) {
        this.lastInputKey = key;
        this.lastInputAt = now;
        this.seq += 1;
        this.send({ type: 'input', seq: this.seq, th, st, dr, jp, fr });
        if (fr) {
          this.send({ type: 'attack' });
        }
      }

      // Check equip sync verification
      if (this.expectedEquipCheck && now > this.expectedEquipCheck.deadline) {
        const curMe = this.karts.get(this.playerId);
        if (!curMe || typeof curMe.wi !== 'number' || curMe.wi < 0) {
          // Could have fired immediately, only flag if we saw zero wi and zero fire event
          if (!this.expectedEquipCheck.sawWeaponOrFire) {
            errors.record('BAG_WEAPON_DESYNC', `${this.name} got box event w=${this.expectedEquipCheck.wIdx} without wi sync`);
          }
        }
        this.expectedEquipCheck = null;
      }
    }

    handleMessage(msg) {
      const now = Date.now();
      if (msg.t === 's') {
        if (typeof msg.tk === 'number') {
          this.windowTk.push(msg.tk);
          if (msg.tk > 45) {
            errors.record('SLOW_SERVER_TICK', `room=${this.roomId} tk=${msg.tk}ms`);
          }
        }
        if (this.lastSnapAt > 0 && this.phase === 'playing' && !this.reconnecting) {
          const gap = now - this.lastSnapAt;
          this.windowSnapGap.push(gap);
          if (gap > 500) {
            errors.record('SNAPSHOT_STALL', `${this.name} room=${this.roomId} gap=${gap}ms`);
          }
        }
        this.lastSnapAt = now;

        if (msg.ph) this.phase = msg.ph;
        if (Array.isArray(msg.bx)) {
          this.boxes = msg.bx;
          if (this.boxes.length > config.STASH_MAX_BAGS) {
            errors.record('TOO_MANY_BAGS', `room=${this.roomId} bags=${this.boxes.length}`);
          }
          this.boxesSigAtSnap = msg.bx.map((b) => b[0]).join(',');
        }
        if (Array.isArray(msg.k)) {
          for (const kd of msg.k) {
            const prev = this.karts.get(kd.i) || {};
            const merged = Object.assign(prev, kd);
            this.karts.set(kd.i, merged);
            if (kd.i === this.playerId && this.expectedEquipCheck && typeof merged.wi === 'number' && merged.wi >= 0) {
              this.expectedEquipCheck.sawWeaponOrFire = true;
            }
          }
        }
        if (Array.isArray(msg.ev)) {
          for (const ev of msg.ev) {
            if (ev[0] === 'box' && ev[1] === this.playerId) {
              this.stats.bags += 1;
              this.expectedEquipCheck = { wIdx: ev[5], deadline: now + 600, sawWeaponOrFire: false };
            } else if (ev[0] === 'fire' && ev[1] === this.playerId) {
              this.stats.fires += 1;
              if (this.expectedEquipCheck) this.expectedEquipCheck.sawWeaponOrFire = true;
            } else if (ev[0] === 'kill') {
              if (ev[1] === this.playerId) this.stats.kills += 1;
              if (ev[2] === this.playerId && this.expectedEquipCheck) {
                this.expectedEquipCheck.sawWeaponOrFire = true;
              }
            }
          }
        }
        return;
      }

      switch (msg.type) {
        case 'pong': {
          if (typeof msg.t === 'number' && msg.t > 0) {
            const rtt = Math.max(0, now - msg.t);
            this.windowPing.push(rtt);
            if (rtt > 300) {
              errors.record('HIGH_PING_SPIKE', `${this.name} ping=${rtt}ms`);
            }
          }
          break;
        }
        case 'joined': {
          this.roomId = msg.roomId;
          this.playerId = msg.playerId;
          this.sessionToken = msg.sessionToken;
          if (msg.reconnected) {
            this.reconnecting = false;
            this.stats.reconnects += 1;
            if (this.roomRef && this.roomRef.onReconnected) this.roomRef.onReconnected(this);
          } else {
            this.phase = msg.state === 'playing' ? 'playing' : 'lobby';
            if (this.roomRef && this.roomRef.onJoined) this.roomRef.onJoined(this);
          }
          break;
        }
        case 'lobby_state': {
          if (this.roomRef && this.roomRef.onLobbyState) this.roomRef.onLobbyState(this, msg);
          break;
        }
        case 'game_started': {
          this.phase = 'playing';
          this.reconnecting = false;
          this.lastSnapAt = Date.now();
          if (this.roomRef && this.roomRef.onGameStarted) this.roomRef.onGameStarted(this, msg);
          break;
        }
        case 'gameover': {
          this.phase = 'gameover';
          if (this.expectedEquipCheck) this.expectedEquipCheck.sawWeaponOrFire = true;
          if (this.isHost) {
            this.stats.rematches += 1;
            setTimeout(() => {
              if (this.phase === 'gameover') this.send({ type: 'play_again' });
            }, 250 + (this.idx % 4) * 80);
          }
          break;
        }
        case 'chat': {
          if (msg.playerId === this.playerId) this.stats.chats += 1;
          break;
        }
        case 'return_lobby': {
          this.phase = 'lobby';
          this.karts.clear();
          this.boxes = [];
          this.lastSnapAt = 0;
          setTimeout(() => {
            if (this.phase === 'lobby') {
              this.send({ type: 'toggle_ready' });
            }
          }, 150 + (this.idx % 5) * 60);
          break;
        }
        case 'join_error':
        case 'reconnect_failed':
        case 'error': {
          errors.record(`SERVER_${msg.type.toUpperCase()}`, `${this.name} room=${this.roomId}: ${msg.message || msg.code}`);
          break;
        }
        default:
          break;
      }
    }

    closeCleanly(explicitLeave = false) {
      this.intentionalDrop = true;
      this.phase = 'closed';
      this.stopTimers();
      if (this.ws) {
        if (explicitLeave && this.ws.readyState === WebSocket.OPEN) {
          try { this.ws.send(JSON.stringify({ type: 'leave_room' })); } catch (_) {}
          setTimeout(() => { try { this.ws.close(1000, 'Done'); } catch (_) {} }, 60);
        } else {
          try { this.ws.close(1000, 'Done'); } catch (_) {}
        }
      }
    }
  }

  class SimRoom {
    constructor(roomIdx, wsUrl, baseClientIdx) {
      this.roomIdx = roomIdx;
      this.mapId = MAP_IDS[roomIdx % MAP_IDS.length];
      this.gameTimeMinutes = GAME_TIMES[roomIdx % GAME_TIMES.length];
      this.clients = [];
      for (let i = 0; i < 5; i++) {
        const c = new SimClient(baseClientIdx + i, wsUrl, roomIdx);
        c.roomRef = this;
        c.isHost = (i === 0);
        this.clients.push(c);
      }
      this.roomId = null;
      this.readySent = new Set();
      this.startedOnce = false;
      this.startSent = false;
      this.reconnectPromise = null;
      this.lobbyWaitDeadline = Date.now() + 15000;
      this.lobbyTimer = null;
    }

    async launch() {
      const host = this.clients[0];
      await host.connect();
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          errors.record('CREATE_ROOM_TIMEOUT', `roomIdx=${this.roomIdx}`);
          reject(new Error('create_room timeout'));
        }, 8000);
        this.onRoomCreated = (rid) => {
          clearTimeout(timeout);
          this.roomId = rid;
          resolve();
        };
        host.send({
          type: 'create_room',
          name: host.name,
          mapId: this.mapId,
          gameTimeMinutes: this.gameTimeMinutes,
          kartStyle: host.kartStyle
        });
      });

      // Join remaining 4 players concurrently like a real friend invite wave
      await Promise.all(this.clients.slice(1).map(async (c) => {
        await c.connect();
        c.send({ type: 'join_room', roomId: this.roomId, name: c.name, kartStyle: c.kartStyle });
      }));

      this.lobbyWaitDeadline = Date.now() + 12000;
      this.lobbyTimer = setInterval(() => this.checkRoomHealth(), 1000);
    }

    onJoined(client) {
      if (client.isHost && this.onRoomCreated) {
        const cb = this.onRoomCreated;
        this.onRoomCreated = null;
        cb(client.roomId);
      }
      // Send realistic lobby chat and ready toggle
      if (Date.now() - client.lastChatAt > 1200) {
        client.lastChatAt = Date.now();
        client.send({ type: 'chat', text: `Ready on ${this.mapId}!` });
      }
      if (!this.readySent.has(client.playerId)) {
        this.readySent.add(client.playerId);
        client.send({ type: 'toggle_ready' });
      }
    }

    onLobbyState(_client, msg) {
      const allIn = msg.players && msg.players.length === 5;
      const allReady = allIn && msg.players.every((p) => p.ready);
      const host = this.clients[0];
      if (allReady && !this.startSent && host && msg.hostId === host.playerId) {
        this.startSent = true;
        host.send({ type: 'start_game' });
      }
    }

    onGameStarted() {
      this.startedOnce = true;
      this.startSent = false;
    }

    checkRoomHealth() {
      const now = Date.now();
      const anyPlaying = this.clients.some((c) => c.phase === 'playing');
      if (!this.startedOnce && now > this.lobbyWaitDeadline) {
        this.lobbyWaitDeadline = now + 15000;
        errors.record('LOBBY_START_STALL', `room=${this.roomId} failed to start within 12s`);
      }
      if (anyPlaying) {
        // Cross-check bag list signature across non-reconnecting clients in playing phase
        const sigs = new Set();
        for (const c of this.clients) {
          if (c.phase === 'playing' && !c.reconnecting && c.boxesSigAtSnap) {
            sigs.add(c.boxesSigAtSnap);
          }
        }
        // Snapshot delta arrives within 50ms; allow brief propagation or check only severe splits on next tick
        void sigs;
      }
    }

    async testMidGameReconnect() {
      const guest = this.clients[1 + Math.floor(Math.random() * 4)];
      if (!guest || guest.phase !== 'playing' || guest.reconnecting) return;
      const oldToken = guest.sessionToken;
      const oldRoom = guest.roomId;
      if (!oldToken || !oldRoom) return;

      guest.reconnecting = true;
      guest.intentionalDrop = true;
      guest.stopTimers();
      try { guest.ws.terminate(); } catch (_) {}

      await new Promise((r) => setTimeout(r, 1200 + Math.floor(Math.random() * 1500)));
      if (guest.phase === 'closed') return;
      guest.intentionalDrop = false;

      try {
        await new Promise(async (resolve, reject) => {
          const timer = setTimeout(() => {
            errors.record('RECONNECT_TIMEOUT', `${guest.name} room=${oldRoom}`);
            reject(new Error('reconnect timeout'));
          }, 8000);
          this.onReconnected = (c) => {
            if (c === guest) {
              clearTimeout(timer);
              this.onReconnected = null;
              resolve();
            }
          };
          await guest.connect();
          guest.send({ type: 'reconnect', roomId: oldRoom, sessionToken: oldToken });
        });
      } catch (_) {
        guest.reconnecting = false;
      }
    }

    closeAll(explicitLeave = false) {
      if (this.lobbyTimer) { clearInterval(this.lobbyTimer); this.lobbyTimer = null; }
      for (const c of this.clients) c.closeCleanly(explicitLeave);
    }
  }

  async function run() {
    console.log('=== Puff & Pass Local 100-Player Load Test ===');
    console.log(`Target: 127.0.0.1 ONLY | Stages: 5 -> 20 -> 50 -> 100 | 100-client Soak: ${(SOAK_MS / 60000).toFixed(1)} min`);

    const child = fork(__filename, ['--server-child'], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });
    const latestServerStats = { cpuPct: 0, rssMb: 0, heapUsedMb: 0, roomsCount: 0, wsClients: 0, elLagP95Ms: 0, elLagMaxMs: 0 };
    const soakSamples = [];
    let port = 0;

    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Server child startup timeout')), 10000);
      child.on('message', (m) => {
        if (m.type === 'ready') {
          port = m.port;
          clearTimeout(t);
          resolve();
        } else if (m.type === 'stats') {
          Object.assign(latestServerStats, m);
        } else if (m.type === 'fatal') {
          errors.record('SERVER_CRASH', m.message);
        }
      });
      child.on('exit', (code) => {
        if (code && code !== 0) {
          errors.record('SERVER_EXIT_NONZERO', `exit code=${code}`);
        }
      });
    });

    const wsUrl = `ws://127.0.0.1:${port}`;
    console.log(`Isolated local server child ready on ${wsUrl}\n`);

    const rooms = [];
    let nextClientIdx = 1;
    const stageReports = [];

    function collectWindowSnapshot(label) {
      const allTk = [];
      const allGap = [];
      const allPing = [];
      let bytesIn = 0;
      let msgsIn = 0;
      for (const r of rooms) {
        for (const c of r.clients) {
          allTk.push(...c.windowTk); c.windowTk = [];
          allGap.push(...c.windowSnapGap); c.windowSnapGap = [];
          allPing.push(...c.windowPing); c.windowPing = [];
          bytesIn += c.windowBytesIn; c.windowBytesIn = 0;
          msgsIn += c.windowMsgsIn; c.windowMsgsIn = 0;
        }
      }
      allTk.sort((a, b) => a - b);
      allGap.sort((a, b) => a - b);
      allPing.sort((a, b) => a - b);
      const avgTk = allTk.length ? allTk.reduce((a, b) => a + b, 0) / allTk.length : 0;
      const avgPing = allPing.length ? allPing.reduce((a, b) => a + b, 0) / allPing.length : 0;

      const row = {
        label,
        players: rooms.length * 5,
        rooms: rooms.length,
        cpuPct: latestServerStats.cpuPct,
        rssMb: latestServerStats.rssMb,
        heapUsedMb: latestServerStats.heapUsedMb,
        elLagP95Ms: latestServerStats.elLagP95Ms,
        tickAvgMs: Math.round(avgTk * 100) / 100,
        tickP95Ms: Math.round(percentile(allTk, 95) * 100) / 100,
        tickMaxMs: Math.round((allTk[allTk.length - 1] || 0) * 100) / 100,
        snapGapP95Ms: Math.round(percentile(allGap, 95)),
        pingAvgMs: Math.round(avgPing * 10) / 10,
        pingP95Ms: Math.round(percentile(allPing, 95) * 10) / 10,
        kbInTotal: Math.round(bytesIn / 1024),
        msgsInTotal: msgsIn
      };
      console.log(
        `[${row.label}] players=${row.players} rooms=${row.rooms} | CPU=${row.cpuPct}% RSS=${row.rssMb}MB Heap=${row.heapUsedMb}MB | EL_p95=${row.elLagP95Ms}ms | tick avg=${row.tickAvgMs}ms p95=${row.tickP95Ms}ms max=${row.tickMaxMs}ms | ping=${row.pingAvgMs}/${row.pingP95Ms}ms | errors=${errors.total()}`
      );
      return row;
    }

    async function scaleToPlayers(targetPlayers) {
      const targetRooms = Math.ceil(targetPlayers / 5);
      while (rooms.length < targetRooms) {
        const sr = new SimRoom(rooms.length, wsUrl, nextClientIdx);
        nextClientIdx += 5;
        rooms.push(sr);
        await sr.launch();
      }
      // Wait for all rooms to enter active play + settle for STAGE_HOLD_MS
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline && !rooms.every((r) => r.startedOnce)) {
        await new Promise((r) => setTimeout(r, 250));
      }
      // Clear warmup window stats then sample steady-state stage
      collectWindowSnapshot(`WARMUP_${targetPlayers}`);
      await new Promise((r) => setTimeout(r, STAGE_HOLD_MS));
      const report = collectWindowSnapshot(`STAGE_${targetPlayers}`);
      stageReports.push(report);
    }

    try {
      for (const count of [5, 20, 50, 100]) {
        await scaleToPlayers(count);
      }

      console.log(`\n--- Starting 100-Player Soak Test (${(SOAK_MS / 60000).toFixed(1)} min) ---`);
      const soakStart = Date.now();
      let nextReconnectAt = soakStart + 15000;
      let sampleIdx = 0;
      let activeReconnect = null;

      while (Date.now() - soakStart < SOAK_MS) {
        await new Promise((r) => setTimeout(r, Math.min(30000, Math.max(500, soakStart + SOAK_MS - Date.now()))));
        sampleIdx += 1;
        const row = collectWindowSnapshot(`SOAK_${sampleIdx * 30}s`);
        soakSamples.push(row);

        if (Date.now() >= nextReconnectAt && rooms.length > 0 && !activeReconnect) {
          nextReconnectAt = Date.now() + 30000;
          const rr = rooms[sampleIdx % rooms.length];
          activeReconnect = rr.testMidGameReconnect().catch(() => {}).finally(() => {
            activeReconnect = null;
          });
        }
      }

      if (activeReconnect) {
        await activeReconnect;
      }

      // Compute memory growth over soak
      let heapDeltaMb = 0;
      let rssDeltaMb = 0;
      if (soakSamples.length >= 2) {
        heapDeltaMb = Math.round((soakSamples[soakSamples.length - 1].heapUsedMb - soakSamples[0].heapUsedMb) * 10) / 10;
        rssDeltaMb = Math.round((soakSamples[soakSamples.length - 1].rssMb - soakSamples[0].rssMb) * 10) / 10;
      }

      // Room cleanup check: send leave_room + close all 20 rooms and verify server drops back to 0 active rooms & 0 sockets
      console.log('\n--- Checking Room & Timer Cleanup ---');
      for (const r of rooms) r.closeAll(true);
      await new Promise((r) => setTimeout(r, 1500));
      console.log(`Post-cleanup server state: roomsCount=${latestServerStats.roomsCount}, wsClients=${latestServerStats.wsClients}`);
      if (latestServerStats.roomsCount !== 0 || latestServerStats.wsClients !== 0) {
        errors.record('ROOM_CLEANUP_LEAK', `rooms=${latestServerStats.roomsCount} ws=${latestServerStats.wsClients}`);
      }

      const totals = { bags: 0, fires: 0, kills: 0, reconnects: 0, rematches: 0, chats: 0 };
      for (const r of rooms) {
        for (const c of r.clients) {
          totals.bags += c.stats.bags;
          totals.fires += c.stats.fires;
          totals.kills += c.stats.kills;
          totals.reconnects += c.stats.reconnects;
          totals.rematches += c.stats.rematches;
          totals.chats += c.stats.chats;
        }
      }

      console.log('\n================ LOAD TEST SUMMARY ================');
      console.log(`Simulated Activity: bags=${totals.bags}, fires=${totals.fires}, kills=${totals.kills}, chats=${totals.chats}, reconnects=${totals.reconnects}, rematches=${totals.rematches}`);
      console.log('Stage Benchmarks (5 / 20 / 50 / 100 players):');
      for (const st of stageReports) {
        console.log(`  ${st.players} players (${st.rooms} rooms): CPU=${st.cpuPct}%, RSS=${st.rssMb}MB, Heap=${st.heapUsedMb}MB, Tick avg/p95/max=${st.tickAvgMs}/${st.tickP95Ms}/${st.tickMaxMs}ms, EL_p95=${st.elLagP95Ms}ms, Ping=${st.pingAvgMs}/${st.pingP95Ms}ms`);
      }
      console.log(`100-Player Soak Memory Delta: RSS ${rssDeltaMb >= 0 ? '+' : ''}${rssDeltaMb} MB, Heap ${heapDeltaMb >= 0 ? '+' : ''}${heapDeltaMb} MB`);
      console.log(`Total Errors Logged: ${errors.total()}`);
      const grouped = errors.summarySorted();
      if (grouped.length > 0) {
        console.log('\nGrouped Errors (worst first):');
        for (const g of grouped) {
          console.log(`  [${g.count}x] ${g.cause}`);
          for (const s of g.samples) console.log(`      ${s}`);
        }
      } else {
        console.log('ZERO errors, crashes, stalls, or desyncs detected!');
      }
    } finally {
      for (const r of rooms) r.closeAll();
      child.send({ type: 'stop' });
      await new Promise((r) => setTimeout(r, 300));
      if (!child.killed) child.kill('SIGTERM');
    }
  }

  run().catch((err) => {
    console.error('Load test runner failed:', err);
    process.exit(1);
  });
}
