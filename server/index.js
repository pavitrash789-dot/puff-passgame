// HTTP + WebSocket server and room manager for Puff & Pass.

const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const WebSocket = require('ws');
const config = require('./config');
const { Room } = require('./room');

/**
 * Generate a cryptographically random 6-character room ID from the
 * unambiguous alphabet, regenerating if a collision occurs.
 */
function generateUniqueRoomId(existingRooms) {
  const alphabet = config.ROOM_ID_ALPHABET;
  const len = alphabet.length; // 30
  const maxValidByte = Math.floor(256 / len) * len; // 240, prevents modulo bias

  for (let attempt = 0; attempt < 100; attempt++) {
    let id = '';
    while (id.length < config.ROOM_ID_LEN) {
      const buf = crypto.randomBytes(config.ROOM_ID_LEN * 2);
      for (let i = 0; i < buf.length && id.length < config.ROOM_ID_LEN; i++) {
        if (buf[i] < maxValidByte) {
          id += alphabet[buf[i] % len];
        }
      }
    }
    if (!existingRooms.has(id)) {
      return id;
    }
  }
  throw new Error('Unable to allocate unique room ID');
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function createGameServer() {
  const app = express();
  const clientDir = path.join(__dirname, '..', 'client');
  const publicDir = path.join(__dirname, '..', 'public');
  const threeBuildDir = path.join(__dirname, '..', 'node_modules', 'three', 'build');

  app.get('/health', (_req, res) => {
    res.status(200).type('text/plain').send('ok');
  });

  app.use('/vendor/three', express.static(threeBuildDir, {
    maxAge: '1d'
  }));

  app.use('/public', express.static(publicDir, {
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }));

  app.use(express.static(clientDir, {
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }));

  const server = http.createServer(app);
  const wss = new WebSocket.Server({
    server,
    maxPayload: config.MAX_MESSAGE_BYTES
  });

  const rooms = new Map(); // roomId -> Room
  const ipConnections = new Map(); // ip -> active socket count

  function sendJson(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
      } catch (_) {}
    }
  }

  wss.on('connection', (ws, req) => {
    const ip = getClientIp(req);
    const currentCount = ipConnections.get(ip) || 0;
    if (currentCount >= config.MAX_CONNECTIONS_PER_IP) {
      sendJson(ws, { type: 'error', code: 'TOO_MANY_CONNECTIONS', message: 'Too many connections from this IP' });
      ws.close(1008, 'Too many connections');
      return;
    }
    ipConnections.set(ip, currentCount + 1);

    const conn = {
      ip,
      roomId: null,
      playerId: null,
      soloRoom: null,
      msgWindowStart: Date.now(),
      msgCount: 0,
      violations: 0
    };

    function clearSoloRoom() {
      if (conn.soloRoom) {
        conn.soloRoom.destroy();
        conn.soloRoom = null;
        if (!conn.roomId) conn.playerId = null;
      }
    }

    function recordViolation(reason) {
      conn.violations += 1;
      if (conn.violations >= config.MAX_VIOLATIONS) {
        sendJson(ws, { type: 'error', code: 'BAD_INPUT', message: reason || 'Protocol violation' });
        ws.close(1008, 'Protocol violation');
      }
    }

    function leaveCurrentRoom() {
      clearSoloRoom();
      if (!conn.roomId || !conn.playerId) return;
      const room = rooms.get(conn.roomId);
      if (room) {
        room.removePlayer(conn.playerId);
      }
      conn.roomId = null;
      conn.playerId = null;
    }

    ws.on('message', (data, isBinary) => {
      try {
        if (isBinary) {
          recordViolation('Binary messages are not supported');
          return;
        }

        const byteLen = Buffer.isBuffer(data) ? data.length : Buffer.byteLength(String(data));
        if (byteLen > config.MAX_MESSAGE_BYTES) {
          recordViolation('Message exceeds 1 KB limit');
          return;
        }

        // Per-connection sliding 1-second rate limit
        const now = Date.now();
        if (now - conn.msgWindowStart >= config.RATE_LIMIT_WINDOW_MS) {
          conn.msgWindowStart = now;
          conn.msgCount = 0;
        }
        conn.msgCount += 1;
        if (conn.msgCount > config.RATE_LIMIT_MAX_MSGS) {
          recordViolation('Rate limit exceeded');
          return;
        }

        let msg;
        try {
          msg = JSON.parse(data.toString('utf8'));
        } catch (_) {
          recordViolation('Malformed JSON');
          return;
        }

        if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
          recordViolation('Invalid message format');
          return;
        }

        switch (msg.type) {
          case 'ping': {
            const t = typeof msg.t === 'number' && Number.isFinite(msg.t) ? msg.t : 0;
            sendJson(ws, { type: 'pong', t });
            break;
          }

          case 'play_solo': {
            leaveCurrentRoom();
            let gameTimeMin = config.DEFAULT_GAME_TIME_MIN;
            if (msg.gameTimeMinutes !== undefined) {
              const parsedTime = Number(msg.gameTimeMinutes);
              if (config.ALLOWED_GAME_TIMES_MIN.includes(parsedTime)) {
                gameTimeMin = parsedTime;
              }
            }
            let mapId = config.DEFAULT_MAP_ID;
            if (typeof msg.mapId === 'string' && config.MAPS.some((m) => m.id === msg.mapId)) {
              mapId = msg.mapId;
            }
            const kartStyle = Number.isInteger(msg.kartStyle) && msg.kartStyle >= 0 && msg.kartStyle < 6 ? msg.kartStyle : 0;
            const soloRoom = new Room('SOLO', null, gameTimeMin, mapId, { isSolo: true });
            const res = soloRoom.addPlayer(ws, msg.name, kartStyle, true);
            if (res.error) {
              soloRoom.destroy();
              sendJson(ws, { type: 'join_error', message: res.error });
              return;
            }
            conn.soloRoom = soloRoom;
            conn.playerId = res.player.id;
            soloRoom.startSoloMatch();
            break;
          }

          case 'create_room': {
            leaveCurrentRoom();
            let gameTimeMin = config.DEFAULT_GAME_TIME_MIN;
            if (msg.gameTimeMinutes !== undefined) {
              const parsedTime = Number(msg.gameTimeMinutes);
              if (config.ALLOWED_GAME_TIMES_MIN.includes(parsedTime)) {
                gameTimeMin = parsedTime;
              }
            }
            let mapId = config.DEFAULT_MAP_ID;
            if (typeof msg.mapId === 'string' && config.MAPS.some((m) => m.id === msg.mapId)) {
              mapId = msg.mapId;
            }
            const kartStyle = Number.isInteger(msg.kartStyle) && msg.kartStyle >= 0 && msg.kartStyle < 6 ? msg.kartStyle : null;
            const roomId = generateUniqueRoomId(rooms);
            const room = new Room(roomId, (deletedId) => {
              rooms.delete(deletedId);
            }, gameTimeMin, mapId, { isSolo: false });
            rooms.set(roomId, room);

            const res = room.addPlayer(ws, msg.name, kartStyle);
            if (res.error) {
              rooms.delete(roomId);
              room.destroy();
              sendJson(ws, { type: 'join_error', message: res.error });
              return;
            }
            conn.roomId = roomId;
            conn.playerId = res.player.id;
            break;
          }

          case 'join_room': {
            leaveCurrentRoom();
            if (typeof msg.roomId !== 'string') {
              sendJson(ws, { type: 'join_error', message: 'Room not found' });
              return;
            }
            const normalizedId = msg.roomId.trim().toUpperCase();
            const room = rooms.get(normalizedId);
            if (!room) {
              sendJson(ws, { type: 'join_error', message: 'Room not found' });
              return;
            }
            const kartStyle = Number.isInteger(msg.kartStyle) && msg.kartStyle >= 0 && msg.kartStyle < 6 ? msg.kartStyle : null;
            const res = room.addPlayer(ws, msg.name, kartStyle);
            if (res.error) {
              sendJson(ws, { type: 'join_error', message: res.error });
              return;
            }
            conn.roomId = normalizedId;
            conn.playerId = res.player.id;
            break;
          }

          case 'reconnect': {
            if (typeof msg.roomId !== 'string' || typeof msg.sessionToken !== 'string') {
              sendJson(ws, { type: 'reconnect_failed', message: 'Session expired' });
              return;
            }
            const normalizedId = msg.roomId.trim().toUpperCase();
            const room = rooms.get(normalizedId);
            if (!room) {
              sendJson(ws, { type: 'reconnect_failed', message: 'Room not found' });
              return;
            }
            const res = room.reconnectPlayer(ws, msg.sessionToken);
            if (res.error) {
              sendJson(ws, { type: 'reconnect_failed', message: res.error });
              return;
            }
            conn.roomId = normalizedId;
            conn.playerId = res.player.id;
            break;
          }

          case 'leave_room': {
            leaveCurrentRoom();
            sendJson(ws, { type: 'left_room' });
            break;
          }

          case 'toggle_ready': {
            if (!conn.roomId || !conn.playerId) return;
            const room = rooms.get(conn.roomId);
            if (room) room.toggleReady(conn.playerId);
            break;
          }

          case 'attack': {
            if (!conn.playerId) return;
            let ax = null;
            let ay = null;
            if (msg.ax !== undefined || msg.ay !== undefined) {
              if (
                typeof msg.ax !== 'number' || !Number.isFinite(msg.ax) ||
                typeof msg.ay !== 'number' || !Number.isFinite(msg.ay)
              ) {
                recordViolation('Invalid attack aim');
                return;
              }
              ax = msg.ax;
              ay = msg.ay;
            }
            const room = conn.soloRoom || (conn.roomId ? rooms.get(conn.roomId) : null);
            if (room) room.handleAttack(conn.playerId, ax, ay);
            break;
          }

          case 'start_game': {
            if (!conn.roomId || !conn.playerId) return;
            const room = rooms.get(conn.roomId);
            if (room) room.startGame(conn.playerId);
            break;
          }

          case 'chat': {
            if (!conn.roomId || !conn.playerId) return;
            if (typeof msg.text !== 'string') {
              recordViolation('Invalid chat text');
              return;
            }
            const room = rooms.get(conn.roomId);
            if (room) room.handleChat(conn.playerId, msg.text);
            break;
          }

          case 'input': {
            if (!conn.playerId) return;
            if (typeof msg.seq !== 'number' || !Number.isFinite(msg.seq) || msg.seq < 0) {
              recordViolation('Invalid input payload');
              return;
            }
            let throttle = 0;
            let steer = 0;
            if (typeof msg.th === 'number' && Number.isFinite(msg.th) && typeof msg.st === 'number' && Number.isFinite(msg.st)) {
              throttle = msg.th;
              steer = msg.st;
            } else if (typeof msg.throttle === 'number' && Number.isFinite(msg.throttle) && typeof msg.steer === 'number' && Number.isFinite(msg.steer)) {
              throttle = msg.throttle;
              steer = msg.steer;
            } else if (typeof msg.dx === 'number' && Number.isFinite(msg.dx) && typeof msg.dy === 'number' && Number.isFinite(msg.dy)) {
              steer = msg.dx;
              throttle = msg.dy;
            } else {
              recordViolation('Invalid input payload');
              return;
            }
            const room = conn.soloRoom || (conn.roomId ? rooms.get(conn.roomId) : null);
            if (room) {
              room.handleInput(conn.playerId, {
                throttle,
                steer,
                drift: Boolean(msg.dr || msg.drift),
                jump: Boolean(msg.jp || msg.jump),
                fire: Boolean(msg.fr || msg.fire)
              }, Math.floor(msg.seq));
            }
            break;
          }

          case 'pick_upgrade': {
            if (!conn.roomId || !conn.playerId) return;
            if (!Number.isInteger(msg.choiceIndex) || msg.choiceIndex < 0 || msg.choiceIndex > 2) {
              recordViolation('Invalid upgrade choice');
              return;
            }
            const room = rooms.get(conn.roomId);
            if (room) room.handlePickUpgrade(conn.playerId, msg.choiceIndex);
            break;
          }

          case 'play_again': {
            if (!conn.playerId) return;
            const room = conn.soloRoom || (conn.roomId ? rooms.get(conn.roomId) : null);
            if (room) room.playAgain(conn.playerId);
            break;
          }

          default:
            recordViolation('Unknown message type');
        }
      } catch (err) {
        console.error('WS message handling error:', err);
        recordViolation('Internal message error');
      }
    });

    ws.on('close', () => {
      const c = ipConnections.get(conn.ip) || 1;
      if (c <= 1) ipConnections.delete(conn.ip);
      else ipConnections.set(conn.ip, c - 1);

      clearSoloRoom();
      if (conn.roomId && conn.playerId) {
        const room = rooms.get(conn.roomId);
        if (room) {
          room.handleSocketClose(conn.playerId);
        }
      }
    });

    ws.on('error', () => {
      // Handled by 'close'
    });
  });

  function shutdown() {
    for (const room of rooms.values()) {
      room.destroy();
    }
    rooms.clear();
    wss.close();
    server.close();
  }

  return { app, server, wss, rooms, shutdown };
}

if (require.main === module) {
  const { server } = createGameServer();
  server.listen(config.PORT, () => {
    console.log(`Puff & Pass server listening on http://localhost:${config.PORT}`);
  });
}

module.exports = { createGameServer, generateUniqueRoomId };
