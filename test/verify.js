// Automated integration & unit verification suite for Puff & Pass.
// Covers all requirements: health check, 100 unique room IDs, 6th player rejection,
// IP connection limit, host migration, reconnect within 30s, revive, upgrade timeout,
// game over, play again, and malformed input resilience.

const assert = require('assert');
const http = require('http');
const WebSocket = require('ws');
const config = require('../server/config');
const { createGameServer, generateUniqueRoomId } = require('../server/index');
const { GameSimulation } = require('../server/game');

function httpGet(port, path) {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:${port}${path}`, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    }).on('error', reject);
  });
}

function connectClient(port, forwardedIp) {
  return new Promise((resolve, reject) => {
    const opts = forwardedIp ? { headers: { 'x-forwarded-for': forwardedIp } } : {};
    const ws = new WebSocket(`ws://localhost:${port}`, opts);
    const msgs = [];
    const waiters = [];

    ws.on('message', (raw) => {
      const parsed = JSON.parse(raw.toString('utf8'));
      const idx = waiters.findIndex((w) => w.pred(parsed));
      if (idx !== -1) {
        const w = waiters.splice(idx, 1)[0];
        clearTimeout(w.timer);
        w.resolve(parsed);
      } else {
        msgs.push(parsed);
      }
    });

    ws.waitFor = (pred, timeoutMs = 4000) => {
      const existingIdx = msgs.findIndex(pred);
      if (existingIdx !== -1) {
        return Promise.resolve(msgs.splice(existingIdx, 1)[0]);
      }
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          const i = waiters.findIndex((w) => w.resolve === res);
          if (i !== -1) waiters.splice(i, 1);
          rej(new Error('Timed out waiting for WS message'));
        }, timeoutMs);
        waiters.push({ pred, resolve: res, timer });
      });
    };

    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

async function runTests() {
  const TEST_PORT = 3456;
  const { server, rooms, shutdown } = createGameServer();
  await new Promise((res) => server.listen(TEST_PORT, res));
  console.log(`Test server started on port ${TEST_PORT}`);

  try {
    // 1. /health endpoint
    const health = await httpGet(TEST_PORT, '/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.body, 'ok');
    console.log('PASS: /health returns 200 ok');

    // 2. Unique room IDs across 100 created rooms
    const generated = new Map();
    const alphabetSet = new Set(config.ROOM_ID_ALPHABET.split(''));
    for (let i = 0; i < 100; i++) {
      const id = generateUniqueRoomId(generated);
      assert.strictEqual(id.length, 6);
      for (const ch of id) {
        assert.ok(alphabetSet.has(ch), `Invalid char ${ch} in room ID ${id}`);
      }
      assert.ok(!generated.has(id), `Duplicate room ID ${id}`);
      generated.set(id, true);
    }
    console.log('PASS: 100 unique room IDs generated from unambiguous alphabet');

    // 3. Room full (6th player rejected), case-insensitive join, Room not found, IP limit
    const clients = [];
    const c1 = await connectClient(TEST_PORT, '10.0.0.1');
    clients.push(c1);
    c1.send(JSON.stringify({ type: 'create_room', name: 'HostPlayer' }));
    const j1 = await c1.waitFor((m) => m.type === 'joined');
    const roomId = j1.roomId;

    for (let i = 2; i <= 5; i++) {
      const ci = await connectClient(TEST_PORT, `10.0.0.${i}`);
      clients.push(ci);
      // Use lowercase to test case-insensitivity
      ci.send(JSON.stringify({ type: 'join_room', roomId: roomId.toLowerCase(), name: `Player${i}` }));
      const ji = await ci.waitFor((m) => m.type === 'joined');
      assert.strictEqual(ji.roomId, roomId);
    }

    const c6 = await connectClient(TEST_PORT, '10.0.0.6');
    clients.push(c6);
    c6.send(JSON.stringify({ type: 'join_room', roomId, name: 'Sixth' }));
    const errFull = await c6.waitFor((m) => m.type === 'join_error');
    assert.strictEqual(errFull.message, 'Room is full');

    c6.send(JSON.stringify({ type: 'join_room', roomId: 'ZZZZZZ', name: 'Missing' }));
    const errMissing = await c6.waitFor((m) => m.type === 'join_error');
    assert.strictEqual(errMissing.message, 'Room not found');
    console.log('PASS: 6th player rejected ("Room is full"), case-insensitive ID, "Room not found"');

    // 4. Max 5 connections per IP enforced
    const ipSockets = [];
    for (let i = 0; i < 5; i++) {
      ipSockets.push(await connectClient(TEST_PORT, '192.168.1.99'));
    }
    const sixthIp = await connectClient(TEST_PORT, '192.168.1.99');
    const ipErr = await sixthIp.waitFor((m) => m.type === 'error');
    assert.strictEqual(ipErr.code, 'TOO_MANY_CONNECTIONS');
    for (const s of ipSockets) s.close();
    sixthIp.close();
    console.log('PASS: Max 5 simultaneous connections per IP enforced');

    // 5. Lobby chat sanitization + rate limit + host migration
    c1.send(JSON.stringify({ type: 'chat', text: '  Hello <script>alert(1)</script>  ' }));
    const chatMsg = await clients[1].waitFor((m) => m.type === 'chat');
    assert.strictEqual(chatMsg.text, 'Hello <script>alert(1)</script>'); // Client uses textContent; server strips control chars

    // Immediate second chat hits rate limit
    c1.send(JSON.stringify({ type: 'chat', text: 'Second fast msg' }));
    const rateMsg = await c1.waitFor((m) => m.type === 'chat_rate_limit');
    assert.strictEqual(rateMsg.type, 'chat_rate_limit');

    // Host leaves -> Player2 becomes host
    c1.send(JSON.stringify({ type: 'leave_room' }));
    await c1.waitFor((m) => m.type === 'left_room');
    const migratedState = await clients[1].waitFor(
      (m) => m.type === 'lobby_state' && m.players.length === 4 && m.players[0].isHost
    );
    assert.strictEqual(migratedState.hostId, migratedState.players[0].id);
    console.log('PASS: Chat rate limit & host migration work');

    // Clean up extra lobby clients
    for (const c of clients) c.close();
    await new Promise((r) => setTimeout(r, 80));

    // 6. Game already in progress + Reconnect within 30s + Game Over + Play Again
    const p1 = await connectClient(TEST_PORT, '10.1.0.1');
    p1.send(JSON.stringify({ type: 'create_room', name: 'SoloHero' }));
    const pj1 = await p1.waitFor((m) => m.type === 'joined');
    const gRoomId = pj1.roomId;
    const token1 = pj1.sessionToken;

    p1.send(JSON.stringify({ type: 'toggle_ready' }));
    await p1.waitFor((m) => m.type === 'lobby_state' && m.players[0].ready);
    p1.send(JSON.stringify({ type: 'start_game' }));
    await p1.waitFor((m) => m.type === 'game_started');

    // Joining an already started game is rejected
    const late = await connectClient(TEST_PORT, '10.1.0.2');
    late.send(JSON.stringify({ type: 'join_room', roomId: gRoomId, name: 'Latecomer' }));
    const lateErr = await late.waitFor((m) => m.type === 'join_error');
    assert.strictEqual(lateErr.message, 'Game already in progress');
    late.close();

    // Drop p1 mid-game and reconnect using sessionToken within 30s
    p1.close();
    await new Promise((r) => setTimeout(r, 150));
    const p1Re = await connectClient(TEST_PORT, '10.1.0.1');
    p1Re.send(JSON.stringify({ type: 'reconnect', roomId: gRoomId, sessionToken: token1 }));
    const rejoined = await p1Re.waitFor((m) => m.type === 'joined');
    assert.strictEqual(rejoined.reconnected, true);
    assert.strictEqual(rejoined.roomId, gRoomId);

    // Malformed input clamping / resilience
    p1Re.send('not json {{{');
    p1Re.send(JSON.stringify({ type: 'input', dx: 100, dy: 100, seq: 1 }));
    const snap = await p1Re.waitFor((m) => m.t === 's');
    assert.ok(snap.p.length === 1);
    console.log('PASS: "Game already in progress", mid-game reconnect, malformed input resilience');

    // Trigger Game Over via authoritative room simulation and test Play Again
    const liveRoom = rooms.get(gRoomId);
    assert.ok(liveRoom && liveRoom.sim);
    const simPlayer = liveRoom.sim.players.values().next().value;
    simPlayer.hp = 0;
    simPlayer.downed = true;
    liveRoom.sim.checkGameOver();

    const goMsg = await p1Re.waitFor((m) => m.type === 'gameover');
    assert.strictEqual(goMsg.wave, 1);
    assert.strictEqual(goMsg.bestWave, 1);

    p1Re.send(JSON.stringify({ type: 'play_again' }));
    const retLobby = await p1Re.waitFor((m) => m.type === 'return_lobby');
    assert.strictEqual(retLobby.roomId, gRoomId);
    const lobbyAgain = await p1Re.waitFor((m) => m.type === 'lobby_state');
    assert.strictEqual(lobbyAgain.bestWave, 1);
    assert.strictEqual(lobbyAgain.players[0].ready, false);
    p1Re.close();
    console.log('PASS: Game Over screen & Play Again returns same room to lobby');

    // 7. Unit simulation tests: Revive (3s -> 40% HP) and Upgrade Phase 15s Timeout
    let phaseLog = [];
    const sim = new GameSimulation(
      [
        { id: 'a', name: 'Alice', colorIndex: 0, connected: true },
        { id: 'b', name: 'Bob', colorIndex: 1, connected: true }
      ],
      (ph) => phaseLog.push(ph)
    );
    const alice = sim.players.get('a');
    const bob = sim.players.get('b');
    bob.hp = 0;
    bob.downed = true;
    bob.x = alice.x + 20;
    bob.y = alice.y;
    sim.enemies = [];
    sim.enemiesToSpawn = 1;
    sim.spawnTimer = 99; // prevent enemy interference during revive test

    // Step 3.1 seconds (93 ticks at 30Hz)
    for (let t = 0; t < 95; t++) sim.step(1 / 30);
    assert.strictEqual(bob.downed, false, 'Bob should be revived after 3 seconds');
    assert.strictEqual(bob.hp, Math.ceil(bob.maxHp * config.REVIVE_HP_RATIO));
    assert.strictEqual(alice.revives, 1);
    console.log('PASS: Co-op revive works (3s standing close revives at 40% HP)');

    // Clear wave 1 -> heals players and flows directly into Wave 2 (no recurring upgrade popup)
    bob.hp = 50;
    sim.enemiesToSpawn = 0;
    sim.enemies = [];
    sim.step(1 / 30);
    assert.strictEqual(sim.phase, 'playing');
    assert.strictEqual(sim.wave, 2);
    assert.strictEqual(bob.hp, 75);
    console.log('PASS: Wave clear heals players and advances directly to Wave 2 without upgrade popup');

    // 8. Weapon selection & PvP abilities (Smoke Bomb, 3s Frost Nova freeze, PvP kill)
    const pvpSim = new GameSimulation([
      { id: 's1', name: 'Smoker', colorIndex: 0, weaponId: 'smoke', connected: true },
      { id: 'f1', name: 'Froster', colorIndex: 1, weaponId: 'freeze', connected: true },
      { id: 'k1', name: 'Sniper', colorIndex: 2, weaponId: 'sniper', connected: true }
    ]);
    pvpSim.enemies = [];
    pvpSim.enemiesToSpawn = 1;
    pvpSim.spawnTimer = 99;
    pvpSim.pvpGraceTimer = 0;

    const smoker = pvpSim.players.get('s1');
    const froster = pvpSim.players.get('f1');
    const sniper = pvpSim.players.get('k1');
    smoker.invulnTimer = 0;
    froster.invulnTimer = 0;
    sniper.invulnTimer = 0;

    // Place Froster near Smoker; Smoker throws Smoke Bomb
    froster.x = smoker.x + 80;
    froster.y = smoker.y;
    sniper.x = smoker.x + 120;
    sniper.y = smoker.y;
    const hpBeforeSmoke = froster.hp;
    pvpSim.triggerPlayerAttack('s1');
    assert.strictEqual(pvpSim.smokeClouds.length, 1);
    assert.ok(froster.hp < hpBeforeSmoke, 'Smoke Bomb burst should damage nearby rival');

    // Froster triggers Frost Nova -> freezes Smoker's & Sniper's controls for 3 seconds
    froster.invulnTimer = 0;
    smoker.invulnTimer = 0;
    pvpSim.triggerPlayerAttack('f1');
    assert.strictEqual(smoker.frozenTimer, 3.0, 'Smoker should be frozen for 3.0 seconds');

    const frozenStartX = smoker.x;
    pvpSim.setPlayerInput('s1', 1, 0, 1);
    for (let t = 0; t < 45; t++) pvpSim.step(1 / 30); // 1.5s while frozen
    assert.strictEqual(smoker.x, frozenStartX, 'Frozen player must not move');
    assert.ok(smoker.frozenTimer > 1.0, 'Freeze should still be active at 1.5s');

    for (let t = 0; t < 50; t++) pvpSim.step(1 / 30); // +1.67s -> past 3.0s
    assert.strictEqual(smoker.frozenTimer, 0, 'Freeze should expire after 3 seconds');
    pvpSim.step(1 / 30);
    assert.ok(smoker.x > frozenStartX, 'Unfrozen player can move again');

    // Sniper kills Froster in PvP
    froster.hp = 40;
    froster.invulnTimer = 0;
    sniper.attackCooldown = 0;
    const dx = froster.x - sniper.x;
    const dy = froster.y - sniper.y;
    pvpSim.triggerPlayerAttack('k1', dx, dy);
    for (let t = 0; t < 20; t++) pvpSim.step(1 / 30);
    assert.strictEqual(froster.downed, true, 'PvP weapon attack should down rival player');
    assert.ok(sniper.kills >= 1, 'Attacker kills should increment on PvP kill');
    console.log('PASS: Smoke Bomb, 3s Frost Nova control freeze, and PvP player killing work');

    // 9. Battlefield weapon pickups (players start with NO weapon, collect on field) + new weapons
    const fieldSim = new GameSimulation([
      { id: 'u1', name: 'Collector', colorIndex: 0, connected: true },
      { id: 'u2', name: 'Rival', colorIndex: 1, connected: true }
    ]);
    fieldSim.enemies = [];
    fieldSim.enemiesToSpawn = 1;
    fieldSim.spawnTimer = 99;
    fieldSim.pvpGraceTimer = 0;

    const u1 = fieldSim.players.get('u1');
    const u2 = fieldSim.players.get('u2');
    assert.strictEqual(u1.weaponId, null, 'Players must not start with a special weapon directly');
    fieldSim.triggerPlayerAttack('u1');
    assert.strictEqual(u1.attackCooldown, 0, 'Cannot attack before collecting a weapon on battlefield');

    // Advance 1.1s -> initial battlefield weapon drops spawn
    for (let t = 0; t < 35; t++) fieldSim.step(1 / 30);
    assert.ok(fieldSim.weaponDrops.length >= 2, 'Weapon drops should spawn on battlefield');

    const drop = fieldSim.weaponDrops[0];
    u1.x = drop.x;
    u1.y = drop.y;
    fieldSim.step(1 / 30);
    assert.strictEqual(u1.weaponId, drop.weaponId, 'Walking over drop equips weapon');

    // Test new weapons: Dragon Breath, Sawblade (boomerang), Storm Strike (lightning)
    u1.weaponId = 'flamethrower';
    u1.attackCooldown = 0;
    fieldSim.triggerPlayerAttack('u1', 1, 0);
    assert.ok(fieldSim.playerBullets.length >= 7, 'Dragon Breath spawns 7 fireballs');

    fieldSim.playerBullets = [];
    u1.weaponId = 'boomerang';
    u1.attackCooldown = 0;
    fieldSim.triggerPlayerAttack('u1', 1, 0);
    assert.strictEqual(fieldSim.playerBullets.length, 1);
    assert.strictEqual(fieldSim.playerBullets[0].boomerang, true);
    for (let t = 0; t < 20; t++) fieldSim.step(1 / 30); // > 0.55s -> reverses toward owner
    assert.strictEqual(fieldSim.playerBullets[0].reversed, true, 'Sawblade should reverse back');

    u1.weaponId = 'lightning';
    u1.attackCooldown = 0;
    u2.x = u1.x + 100;
    u2.y = u1.y;
    u2.invulnTimer = 0;
    const u2HpBefore = u2.hp;
    fieldSim.triggerPlayerAttack('u1');
    assert.ok(u2.hp < u2HpBefore, 'Storm Strike should damage nearby rival');
    assert.ok(u2.frozenTimer > 0, 'Storm Strike should briefly stun rival');
    console.log('PASS: Battlefield weapon drops, no starting weapon, Dragon Breath, Sawblade, Storm Strike work');

    // 10. Game time options (1, 3, 6, 10, 15, 20 min) & match timer end
    const tClient = await connectClient(TEST_PORT, '10.2.0.2');
    for (const mins of [1, 3, 6, 10, 15, 20]) {
      tClient.send(JSON.stringify({ type: 'create_room', name: 'TimerHost', gameTimeMinutes: mins }));
      await tClient.waitFor((m) => m.type === 'joined');
      const st = await tClient.waitFor((m) => m.type === 'lobby_state');
      assert.strictEqual(st.gameTimeMinutes, mins);
      tClient.send(JSON.stringify({ type: 'leave_room' }));
      await tClient.waitFor((m) => m.type === 'left_room');
    }
    tClient.close();

    let endReason = null;
    const timerSim = new GameSimulation(
      [{ id: 't1', name: 'T1', colorIndex: 0, connected: true }],
      (ph) => { if (ph === 'gameover') endReason = timerSim.endReason; },
      1
    );
    assert.strictEqual(timerSim.timeRemaining, 60);
    timerSim.timeRemaining = 0.02;
    timerSim.step(1 / 30);
    assert.strictEqual(timerSim.phase, 'gameover');
    assert.strictEqual(endReason, 'time_up');
    console.log('PASS: Game time options (1, 3, 6, 10, 15, 20 min) and match timer end work');

    // 11. Map selection options (6 creative maps), obstacle collision & interactive zones
    const mClient = await connectClient(TEST_PORT, '10.2.0.3');
    for (const mId of ['grove', 'ruins', 'maze', 'swamp', 'cyber', 'volcano']) {
      mClient.send(JSON.stringify({ type: 'create_room', name: 'MapHost', mapId: mId }));
      await mClient.waitFor((m) => m.type === 'joined');
      const st = await mClient.waitFor((m) => m.type === 'lobby_state');
      assert.strictEqual(st.mapId, mId);
      mClient.send(JSON.stringify({ type: 'leave_room' }));
      await mClient.waitFor((m) => m.type === 'left_room');
    }
    mClient.close();

    // Verify pillar obstacle blocks player movement on Temple Oasis (ruins) + healing spring
    const ruinsSim = new GameSimulation(
      [{ id: 'r1', name: 'Runner', colorIndex: 0, connected: true }],
      null,
      6,
      'ruins'
    );
    const r1 = ruinsSim.players.get('r1');
    r1.x = 340 + 55;
    r1.y = 210 + 55; // Inside top-left pillar (340..450, 210..320)
    ruinsSim.step(1 / 30);
    assert.ok(
      r1.x < 340 || r1.x > 450 || r1.y < 210 || r1.y > 320,
      'Obstacle should push player outside pillar bounds'
    );

    r1.hp = 60;
    r1.x = 800;
    r1.y = 185; // Healing spring on Temple Oasis
    for (let i = 0; i < 15; i++) ruinsSim.step(1 / 30);
    assert.ok(r1.hp > 60, 'Healing spring zone should heal injured player');

    // Verify Emerald Sunburst boost pad sets boostTimer
    const groveSim = new GameSimulation(
      [{ id: 'g1', name: 'Booster', colorIndex: 0, connected: true }],
      null,
      6,
      'grove'
    );
    const g1 = groveSim.players.get('g1');
    g1.x = 420;
    g1.y = 260;
    groveSim.step(1 / 30);
    assert.ok(g1.boostTimer > 0, 'Boost pad should activate boostTimer');

    // Verify Mushroom Hedge portal teleports player across the arena
    const mazeSim = new GameSimulation(
      [{ id: 'z1', name: 'Warper', colorIndex: 0, connected: true }],
      null,
      6,
      'maze'
    );
    const z1 = mazeSim.players.get('z1');
    z1.x = 140;
    z1.y = 450;
    mazeSim.step(1 / 30);
    assert.ok(z1.x > 1400, `Portal should warp player to tx=1460, got x=${z1.x}`);

    // Verify Toxic Bayou hazard pit damages player
    const swampSim = new GameSimulation(
      [{ id: 's1', name: 'Wader', colorIndex: 0, connected: true }],
      null,
      6,
      'swamp'
    );
    const s1 = swampSim.players.get('s1');
    s1.x = 430;
    s1.y = 610;
    for (let i = 0; i < 30; i++) swampSim.step(1 / 30);
    assert.ok(s1.hp < s1.maxHp, 'Acid hazard pit should damage player standing in it');

    console.log('PASS: Map selection (6 maps), obstacle collision & interactive zones work');

    console.log('\nALL VERIFICATION TESTS PASSED!');
  } finally {
    shutdown();
  }
}

runTests().catch((err) => {
  console.error('Verification FAILED:', err);
  process.exit(1);
});
