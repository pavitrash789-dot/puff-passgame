// Room class managing lobby state, player slots, reconnect grace timers,
// chat, fixed-timestep simulation loop, and snapshot broadcasting.

const crypto = require('crypto');
const WebSocket = require('ws');
const config = require('./config');
const { GameSimulation } = require('./game');

function sanitizeText(str, maxLen) {
  if (typeof str !== 'string') return '';
  // Strip control characters and collapse whitespace, then slice to maxLen
  return str
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

class Room {
  constructor(id, onDelete, gameTimeMinutes = config.DEFAULT_GAME_TIME_MIN, mapId = config.DEFAULT_MAP_ID, options = {}) {
    this.id = id;
    this.onDelete = onDelete;
    this.isSolo = Boolean(options.isSolo);
    this.gameTimeMinutes = config.ALLOWED_GAME_TIMES_MIN.includes(gameTimeMinutes)
      ? gameTimeMinutes
      : config.DEFAULT_GAME_TIME_MIN;
    const validMap = config.MAPS.find((m) => m.id === mapId);
    this.mapId = validMap ? validMap.id : config.DEFAULT_MAP_ID;
    this.state = 'lobby'; // 'lobby' | 'playing'
    this.hostId = null;
    this.bestWave = 0;

    this.players = new Map(); // playerId -> playerObj
    this.tokenToPlayerId = new Map(); // sessionToken -> playerId

    this.sim = null;
    this.loopTimer = null;
    this.inactivityTimer = null;

    this.lastTickTime = performance.now();
    this.lastTickMs = 0;
    this.accumulator = 0;
    this.snapAccum = 0;
    this.destroyed = false;

    this.touchActivity();
  }

  touchActivity() {
    if (this.destroyed) return;
    if (this.inactivityTimer) clearTimeout(this.inactivityTimer);
    this.inactivityTimer = setTimeout(() => {
      this.broadcast({ type: 'error', code: 'INACTIVE', message: 'Room closed due to inactivity' });
      this.destroy();
    }, config.ROOM_INACTIVITY_MS);
  }

  getNextAvailableColorIndex() {
    const used = new Set();
    for (const p of this.players.values()) {
      used.add(p.colorIndex);
    }
    for (let i = 0; i < config.PLAYER_COLORS.length; i++) {
      if (!used.has(i)) return i;
    }
    return 0;
  }

  addPlayer(ws, rawName, kartStyle = null, silent = false) {
    if (this.destroyed) return { error: 'Room not found' };
    if (this.state !== 'lobby') return { error: 'Game already in progress' };
    if (this.players.size >= config.MAX_PLAYERS_PER_ROOM) return { error: 'Room is full' };

    this.touchActivity();
    const cleanName = sanitizeText(rawName, config.NAME_MAX_LEN) || `Adventurer`;
    const id = crypto.randomBytes(6).toString('hex');
    const sessionToken = crypto.randomBytes(16).toString('hex');
    const colorIndex = this.getNextAvailableColorIndex();
    const safeStyle = Number.isInteger(kartStyle) && kartStyle >= 0 && kartStyle < 6 ? kartStyle : colorIndex;

    if (!this.hostId) {
      this.hostId = id;
    }

    const player = {
      id,
      name: cleanName,
      colorIndex,
      kartStyle: safeStyle,
      ready: false,
      ws,
      connected: true,
      sessionToken,
      disconnectTimer: null,
      lastChatAt: 0
    };

    this.players.set(id, player);
    this.tokenToPlayerId.set(sessionToken, id);

    if (!silent) {
      this.sendTo(player, {
        type: 'joined',
        roomId: this.id,
        playerId: id,
        sessionToken,
        state: this.state
      });
      this.broadcastLobbyState(`${player.name} joined the room.`);
    }
    return { player };
  }

  reconnectPlayer(ws, sessionToken) {
    if (this.destroyed) return { error: 'Room not found' };
    if (typeof sessionToken !== 'string' || !sessionToken) {
      return { error: 'Invalid session' };
    }
    const playerId = this.tokenToPlayerId.get(sessionToken);
    if (!playerId) return { error: 'Session expired' };

    const player = this.players.get(playerId);
    if (!player) return { error: 'Session expired' };

    this.touchActivity();

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }

    // Close previous socket if still lingering
    if (player.ws && player.ws !== ws && player.ws.readyState === WebSocket.OPEN) {
      try { player.ws.close(1000, 'Replaced by reconnect'); } catch (_) {}
    }

    player.ws = ws;
    player.connected = true;
    this.tokenToPlayerId.delete(player.sessionToken);
    player.sessionToken = crypto.randomBytes(16).toString('hex');
    this.tokenToPlayerId.set(player.sessionToken, player.id);

    if (this.sim) {
      this.sim.setPlayerConnected(player.id, true);
      if (typeof this.sim.forceNextFullSnapshot === 'function') {
        this.sim.forceNextFullSnapshot();
      }
    }

    this.sendTo(player, {
      type: 'joined',
      roomId: this.id,
      playerId: player.id,
      sessionToken: player.sessionToken,
      state: this.state,
      reconnected: true
    });

    if (this.state === 'lobby') {
      this.broadcastLobbyState(`${player.name} reconnected.`);
    } else if (this.sim) {
      this.sendTo(player, {
        type: 'game_started',
        isSolo: this.isSolo,
        roomId: this.id,
        hostId: this.hostId,
        bestWave: this.bestWave,
        gameTimeMinutes: this.gameTimeMinutes,
        mapId: this.mapId
      });
      // Immediately send full snapshot so reconnecting client syncs kart/weapon/bags without waiting up to 50ms
      const immSnap = this.sim.buildSnapshot(true);
      immSnap.tk = Math.round(this.lastTickMs * 100) / 100;
      this.sendTo(player, immSnap);
      if (this.sim.phase === 'playing' && !this.loopTimer) {
        this.startLoops();
      } else if (this.sim.phase === 'gameover') {
        this.sendTo(player, this.buildGameOverPayload());
      }
    }

    return { player };
  }

  handleSocketClose(playerId) {
    const player = this.players.get(playerId);
    if (!player) return;

    player.ws = null;
    player.connected = false;

    if (this.state === 'lobby') {
      // In lobby, remove immediately on disconnect
      this.removePlayer(playerId, `${player.name} left the room.`);
      return;
    }

    // Mid-game disconnect: keep slot for 30 seconds so player can reconnect
    if (this.sim) {
      this.sim.setPlayerConnected(playerId, false);
    }

    if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
    player.disconnectTimer = setTimeout(() => {
      this.removePlayer(playerId, `${player.name} disconnected.`);
    }, config.RECONNECT_GRACE_MS);

    this.broadcast({
      type: 'system_notice',
      message: `${player.name} disconnected (30s to reconnect).`
    });
  }

  removePlayer(playerId, notice) {
    const player = this.players.get(playerId);
    if (!player) return;

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }

    this.players.delete(playerId);
    this.tokenToPlayerId.delete(player.sessionToken);

    if (this.sim) {
      this.sim.removePlayer(playerId);
    }

    if (this.players.size === 0) {
      this.destroy();
      return;
    }

    // Promote next player to host if host left
    let hostNotice = notice || null;
    if (this.hostId === playerId) {
      const nextHost = this.pickNextHost();
      if (nextHost) {
        this.hostId = nextHost.id;
        hostNotice = `${player.name} left. ${nextHost.name} is now the host!`;
      }
    }

    if (this.state === 'lobby') {
      this.broadcastLobbyState(hostNotice);
    } else {
      if (hostNotice) {
        this.broadcast({ type: 'system_notice', message: hostNotice, hostId: this.hostId });
      }
      if (this.sim && this.sim.phase === 'gameover') {
        this.broadcast(this.buildGameOverPayload());
      }
    }
  }

  pickNextHost() {
    // Prefer a connected player first, fallback to any remaining player
    for (const p of this.players.values()) {
      if (p.connected) return p;
    }
    return this.players.values().next().value || null;
  }

  toggleReady(playerId) {
    if (this.state !== 'lobby') return;
    const p = this.players.get(playerId);
    if (!p) return;
    this.touchActivity();
    p.ready = !p.ready;
    this.broadcastLobbyState();
  }

  handleChat(playerId, rawMessage) {
    if (this.state !== 'lobby') return;
    const p = this.players.get(playerId);
    if (!p) return;

    const now = Date.now();
    if (now - p.lastChatAt < config.CHAT_COOLDOWN_MS) {
      this.sendTo(p, { type: 'chat_rate_limit' });
      return;
    }

    const text = sanitizeText(rawMessage, config.CHAT_MAX_LEN);
    if (!text) return;

    p.lastChatAt = now;
    this.touchActivity();
    this.broadcast({
      type: 'chat',
      playerId: p.id,
      name: p.name,
      colorIndex: p.colorIndex,
      text
    });
  }

  startSoloMatch() {
    if (this.destroyed || !this.isSolo || this.players.size < 1) return;
    this.touchActivity();
    this.state = 'playing';

    const roomPlayers = Array.from(this.players.values());
    this.sim = new GameSimulation(roomPlayers, (newPhase, wave) => {
      this.onSimPhaseChange(newPhase, wave);
    }, this.gameTimeMinutes, this.mapId, { fillBots: true, countdown: true });

    const soloPlayer = roomPlayers[0];
    this.sendTo(soloPlayer, {
      type: 'game_started',
      isSolo: true,
      roomId: this.id,
      sessionToken: soloPlayer.sessionToken,
      playerId: soloPlayer.id,
      colorIndex: soloPlayer.colorIndex,
      kartStyle: soloPlayer.kartStyle,
      hostId: this.hostId,
      bestWave: this.bestWave,
      gameTimeMinutes: this.gameTimeMinutes,
      mapId: this.mapId
    });

    this.startLoops();
  }

  startGame(requesterId) {
    if (this.state !== 'lobby') return;
    if (requesterId !== this.hostId) return;
    if (this.players.size < 1) return;

    // Require at least 1 connected player and all connected players in the lobby to be ready
    let connectedCount = 0;
    for (const p of this.players.values()) {
      if (p.connected) {
        connectedCount += 1;
        if (!p.ready) return;
      }
    }
    if (connectedCount < 1) return;

    this.touchActivity();
    this.state = 'playing';

    const roomPlayers = Array.from(this.players.values());
    // Private rooms strictly contain real players only — NO bots at any time
    this.sim = new GameSimulation(roomPlayers, (newPhase, wave) => {
      this.onSimPhaseChange(newPhase, wave);
    }, this.gameTimeMinutes, this.mapId, { fillBots: false, countdown: false });

    this.broadcast({
      type: 'game_started',
      isSolo: false,
      roomId: this.id,
      hostId: this.hostId,
      bestWave: this.bestWave,
      gameTimeMinutes: this.gameTimeMinutes,
      mapId: this.mapId
    });

    this.startLoops();
  }

  onSimPhaseChange(newPhase, wave) {
    this.touchActivity();
    if (newPhase === 'gameover') {
      if (wave > this.bestWave) {
        this.bestWave = wave;
      }
      this.stopLoops();
      this.broadcast(this.buildGameOverPayload());
    }
  }

  buildGameOverPayload() {
    const stats = [];
    if (this.sim) {
      for (const sp of this.sim.players.values()) {
        stats.push({
          id: sp.id,
          name: sp.name,
          colorIndex: sp.colorIndex,
          isBot: Boolean(sp.isBot),
          kills: sp.kills,
          deaths: sp.deaths || 0,
          damageDealt: Math.round(sp.damageDealt),
          revives: sp.revives
        });
      }
    }
    stats.sort((a, b) => (b.kills - a.kills) || (a.deaths - b.deaths) || (b.damageDealt - a.damageDealt));
    const winner = stats[0] || null;
    return {
      type: 'gameover',
      isSolo: this.isSolo,
      reason: this.sim ? this.sim.endReason : 'time_up',
      wave: this.sim ? this.sim.wave : 1,
      bestWave: this.bestWave,
      teamKills: this.sim ? this.sim.teamKills : 0,
      hostId: this.hostId,
      winnerName: winner ? winner.name : 'Racer',
      winnerColorIndex: winner ? winner.colorIndex : 0,
      stats
    };
  }

  playAgain(requesterId) {
    if (this.state !== 'playing') return;
    if (requesterId !== this.hostId) return;
    if (!this.sim || this.sim.phase !== 'gameover') return;

    this.touchActivity();
    this.stopLoops();
    this.sim = null;

    if (this.isSolo) {
      this.startSoloMatch();
      return;
    }

    this.state = 'lobby';
    // Keep disconnected players within their 30s reconnect grace window alive across rematches
    for (const p of this.players.values()) {
      p.ready = false;
    }

    this.broadcast({ type: 'return_lobby', roomId: this.id });
    this.broadcastLobbyState('Returned to lobby. Ready up for another run!');
  }

  handleInput(playerId, inputObj, seq) {
    if (this.state !== 'playing' || !this.sim) return;
    this.touchActivity();
    this.sim.setPlayerInput(playerId, inputObj, seq);
  }

  handleAttack(playerId, aimX, aimY) {
    if (this.state !== 'playing' || !this.sim) return;
    this.touchActivity();
    if (typeof this.sim.triggerPlayerAttack === 'function') {
      this.sim.triggerPlayerAttack(playerId, aimX, aimY);
    }
  }

  hasConnectedPlayer() {
    for (const p of this.players.values()) {
      if (p.connected && p.ws && p.ws.readyState === WebSocket.OPEN) return true;
    }
    return false;
  }

  startLoops() {
    this.stopLoops();
    this.lastTickTime = performance.now();
    this.accumulator = 0;
    this.snapAccum = 0;

    const fixedStep = 1 / config.TICK_RATE;
    const snapStep = 1 / config.SNAPSHOT_RATE;

    // Single non-overlapping 30Hz fixed-timestep loop + 20Hz snapshot broadcast
    const stepCycle = () => {
      if (this.destroyed || !this.sim) return;

      const now = performance.now();
      const frameDt = Math.min(config.MAX_DT, Math.max(0, (now - this.lastTickTime) / 1000));
      this.lastTickTime = now;

      if (this.hasConnectedPlayer()) {
        this.accumulator += frameDt;
        let substeps = 0;
        while (this.accumulator >= fixedStep && substeps < 2) {
          const t0 = performance.now();
          this.sim.step(fixedStep);
          this.lastTickMs = performance.now() - t0;
          this.accumulator -= fixedStep;
          substeps += 1;
        }
        if (this.accumulator > fixedStep * 2) {
          this.accumulator = 0;
        }

        this.snapAccum += frameDt;
        if (this.snapAccum >= snapStep && !this.destroyed && this.sim) {
          this.snapAccum %= snapStep;
          const snap = this.sim.buildSnapshot();
          snap.tk = Math.round(this.lastTickMs * 100) / 100;
          this.broadcast(snap);
        }
      } else {
        // Pause simulation loop cleanly while all sockets are disconnected (resumes on reconnect)
        this.accumulator = 0;
        this.snapAccum = 0;
        this.loopTimer = null;
        return;
      }

      if (!this.destroyed && this.sim) {
        const nextDelay = Math.max(4, config.TICK_MS - (performance.now() - now));
        this.loopTimer = setTimeout(stepCycle, nextDelay);
      }
    };

    // Deterministic phase stagger (0..25ms) so concurrent rooms distribute evenly across the 33.3ms frame window
    let idHash = 0;
    for (let i = 0; i < this.id.length; i++) idHash = (idHash * 31 + this.id.charCodeAt(i)) | 0;
    const phaseOffset = Math.abs(idHash) % 26;
    this.loopTimer = setTimeout(stepCycle, Math.max(8, config.TICK_MS + phaseOffset));
  }

  stopLoops() {
    if (this.loopTimer) {
      clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
  }

  broadcastLobbyState(notice = null) {
    const playersList = Array.from(this.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      colorIndex: p.colorIndex,
      ready: p.ready,
      isHost: p.id === this.hostId,
      connected: p.connected
    }));

    this.broadcast({
      type: 'lobby_state',
      roomId: this.id,
      hostId: this.hostId,
      bestWave: this.bestWave,
      gameTimeMinutes: this.gameTimeMinutes,
      mapId: this.mapId,
      maxPlayers: config.MAX_PLAYERS_PER_ROOM,
      players: playersList,
      notice
    });
  }

  sendTo(player, payload) {
    if (!player || !player.ws || player.ws.readyState !== WebSocket.OPEN) return;
    try {
      player.ws.send(JSON.stringify(payload));
    } catch (_) {
      // Socket send errors are handled on close
    }
  }

  broadcast(payload) {
    const encoded = JSON.stringify(payload);
    for (const p of this.players.values()) {
      if (p.ws && p.ws.readyState === WebSocket.OPEN) {
        try {
          p.ws.send(encoded);
        } catch (_) {}
      }
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopLoops();
    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
      this.inactivityTimer = null;
    }
    for (const p of this.players.values()) {
      if (p.disconnectTimer) {
        clearTimeout(p.disconnectTimer);
        p.disconnectTimer = null;
      }
    }
    this.players.clear();
    this.tokenToPlayerId.clear();
    this.sim = null;
    if (this.onDelete) this.onDelete(this.id);
  }
}

module.exports = { Room, sanitizeText };
