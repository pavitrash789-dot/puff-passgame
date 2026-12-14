// Bot load test for Puff & Pass:
// Creates a room, joins 4 more bots (5 total), readies up, starts the game,
// and sends random movement inputs for 60 seconds while logging snapshot sizes,
// inter-snapshot intervals, and errors.

const http = require('http');
const WebSocket = require('ws');
const config = require('../server/config');
const { createGameServer } = require('../server/index');

const DURATION_MS = Number(process.env.BOT_DURATION_MS) || 60000;
const PORT = Number(process.env.PORT) || config.PORT;
const WS_URL = process.env.BOT_WS_URL || `ws://localhost:${PORT}`;

function checkHealth(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://localhost:${port}/health`, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve(res.statusCode === 200 && body.trim() === 'ok'));
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function connectBot(name, url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const bot = {
      name,
      ws,
      playerId: null,
      roomId: null,
      seq: 0,
      dx: 0,
      dy: 0,
      snapCount: 0,
      snapBytesTotal: 0,
      snapBytesMax: 0,
      lastSnapAt: 0,
      deltaSumMs: 0,
      deltaCount: 0,
      errors: []
    };

    ws.on('open', () => resolve(bot));
    ws.on('error', (err) => {
      bot.errors.push(err.message);
      reject(err);
    });
  });
}

async function run() {
  let activePort = PORT;
  let wsUrl = WS_URL;
  let localServer = null;
  const alreadyRunning = await checkHealth(PORT);
  if (!alreadyRunning) {
    console.log(`No Puff & Pass server detected on port ${PORT}; starting embedded test server...`);
    localServer = createGameServer();
    try {
      await new Promise((res, rej) => {
        const onErr = (err) => rej(err);
        localServer.server.once('error', onErr);
        localServer.wss.once('error', onErr);
        localServer.server.listen(PORT, () => {
          localServer.server.off('error', onErr);
          localServer.wss.off('error', onErr);
          res();
        });
      });
    } catch (err) {
      if (err.code === 'EADDRINUSE' && !process.env.PORT) {
        await new Promise((res) => localServer.server.listen(0, res));
        activePort = localServer.server.address().port;
        wsUrl = `ws://localhost:${activePort}`;
        console.log(`Port ${PORT} busy; embedded test server listening on port ${activePort}`);
      } else {
        throw err;
      }
    }
  } else {
    console.log(`Connected to running server on port ${PORT}`);
  }

  const bots = [];
  let roomId = null;

  try {
    // 1. Connect host bot and create room
    const host = await connectBot('Bot-Host', wsUrl);
    bots.push(host);

    await new Promise((resolve, reject) => {
      host.ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString('utf8'));
        if (msg.type === 'joined') {
          host.playerId = msg.playerId;
          host.roomId = msg.roomId;
          roomId = msg.roomId;
          resolve();
        } else if (msg.type === 'join_error' || msg.type === 'error') {
          reject(new Error(msg.message));
        }
      });
      host.ws.send(JSON.stringify({ type: 'create_room', name: host.name }));
    });

    console.log(`Created room ${roomId} with ${host.name}`);

    // 2. Join 4 more bots
    for (let i = 2; i <= 5; i++) {
      const bot = await connectBot(`Bot-${i}`, wsUrl);
      bots.push(bot);
      await new Promise((resolve, reject) => {
        const onMsg = (raw) => {
          const msg = JSON.parse(raw.toString('utf8'));
          if (msg.type === 'joined') {
            bot.playerId = msg.playerId;
            bot.roomId = msg.roomId;
            bot.ws.off('message', onMsg);
            resolve();
          } else if (msg.type === 'join_error' || msg.type === 'error') {
            reject(new Error(msg.message));
          }
        };
        bot.ws.on('message', onMsg);
        bot.ws.send(JSON.stringify({ type: 'join_room', roomId, name: bot.name }));
      });
    }

    console.log(`All 5 bots joined room ${roomId}`);

    // Attach simulation listeners for all 5 bots
    let gameStarted = false;
    let latestWave = 1;
    let latestPhase = 'lobby';
    let latestKills = 0;

    for (const bot of bots) {
      bot.ws.on('message', (raw) => {
        const bytes = Buffer.byteLength(raw);
        let msg;
        try {
          msg = JSON.parse(raw.toString('utf8'));
        } catch (err) {
          bot.errors.push(`JSON parse error: ${err.message}`);
          return;
        }

        if (msg.t === 's') {
          const now = Date.now();
          bot.snapCount += 1;
          bot.snapBytesTotal += bytes;
          if (bytes > bot.snapBytesMax) bot.snapBytesMax = bytes;
          if (bot.lastSnapAt > 0) {
            bot.deltaSumMs += now - bot.lastSnapAt;
            bot.deltaCount += 1;
          }
          bot.lastSnapAt = now;

          if (msg.k) {
            latestKills = msg.k.reduce((acc, x) => acc + (x.sc || 0), 0);
          }
          latestPhase = msg.ph;
        } else if (msg.type === 'game_started') {
          gameStarted = true;
        } else if (msg.type === 'upgrade_offer') {
          // Pick a random upgrade card
          const choice = Math.floor(Math.random() * (msg.cards ? msg.cards.length : 3));
          bot.ws.send(JSON.stringify({ type: 'pick_upgrade', choiceIndex: choice }));
        } else if (msg.type === 'gameover') {
          // If the bots get wiped during the 60s stress test, host restarts!
          if (bot === host) {
            setTimeout(() => {
              if (bot.ws.readyState === WebSocket.OPEN) {
                bot.ws.send(JSON.stringify({ type: 'play_again' }));
              }
            }, 300);
          }
        } else if (msg.type === 'return_lobby') {
          bot.ws.send(JSON.stringify({ type: 'toggle_ready' }));
          if (bot === host) {
            setTimeout(() => {
              if (bot.ws.readyState === WebSocket.OPEN) {
                bot.ws.send(JSON.stringify({ type: 'start_game' }));
              }
            }, 400);
          }
        } else if (msg.type === 'error' || msg.type === 'join_error') {
          bot.errors.push(msg.message || 'Unknown error');
        }
      });
    }

    // 3. Ready up all 5 bots & start game
    for (const bot of bots) {
      bot.ws.send(JSON.stringify({ type: 'toggle_ready' }));
    }

    await new Promise((r) => setTimeout(r, 200));
    host.ws.send(JSON.stringify({ type: 'start_game' }));

    await new Promise((r) => setTimeout(r, 300));
    if (!gameStarted) {
      throw new Error('Game did not start after all 5 bots readied up');
    }

    console.log(`Game started! Running random movement for ${DURATION_MS / 1000}s...`);

    // Random kart steering inputs every 250ms
    const dirTimer = setInterval(() => {
      for (const bot of bots) {
        const th = Math.random() < 0.15 ? -0.5 : 1;
        const st = Math.round((Math.random() * 2 - 1) * 100) / 100;
        const dr = Math.random() < 0.25 ? 1 : 0;
        const jp = Math.random() < 0.1 ? 1 : 0;
        bot.seq += 1;
        if (bot.ws.readyState === WebSocket.OPEN) {
          bot.ws.send(JSON.stringify({ type: 'input', th, st, dr, jp, seq: bot.seq }));
        }
      }
    }, 250);

    // Periodic progress log every 10s
    const logTimer = setInterval(() => {
      const avgSnapBytes = host.snapCount > 0 ? Math.round(host.snapBytesTotal / host.snapCount) : 0;
      const avgTickMs = host.deltaCount > 0 ? (host.deltaSumMs / host.deltaCount).toFixed(1) : '0.0';
      console.log(
        `[bots] wave=${latestWave} phase=${latestPhase} kills=${latestKills} ` +
        `snaps=${host.snapCount} avgBytes=${avgSnapBytes} maxBytes=${host.snapBytesMax} avgSnapDelta=${avgTickMs}ms`
      );
    }, 10000);

    await new Promise((r) => setTimeout(r, DURATION_MS));
    clearInterval(dirTimer);
    clearInterval(logTimer);

    // Summary
    let totalErrors = 0;
    for (const bot of bots) {
      totalErrors += bot.errors.length;
      const avgBytes = bot.snapCount > 0 ? Math.round(bot.snapBytesTotal / bot.snapCount) : 0;
      const avgInterval = bot.deltaCount > 0 ? (bot.deltaSumMs / bot.deltaCount).toFixed(1) : '0.0';
      console.log(
        `${bot.name}: snaps=${bot.snapCount}, avgSnap=${avgBytes}B, maxSnap=${bot.snapBytesMax}B, ` +
        `avgSnapshotInterval=${avgInterval}ms, errors=${bot.errors.length}`
      );
      if (bot.errors.length > 0) {
        console.error(`  Errors for ${bot.name}:`, bot.errors);
      }
    }

    if (totalErrors > 0) {
      throw new Error(`Bot test encountered ${totalErrors} error(s)`);
    }
    if (host.snapCount < 10) {
      throw new Error('Too few snapshots received');
    }

    console.log('Bot load test PASSED cleanly!');
  } finally {
    for (const bot of bots) {
      try { bot.ws.close(); } catch (_) {}
    }
    if (localServer) {
      localServer.shutdown();
    }
  }
}

run().catch((err) => {
  console.error('Bot test FAILED:', err);
  process.exit(1);
});
