// Automated integration & unit verification suite for Puff & Pass (3D Kart Arena).

const assert = require('assert');
const http = require('http');
const WebSocket = require('ws');
const config = require('../server/config');
const { createGameServer, generateUniqueRoomId } = require('../server/index');
const { GameSimulation } = require('../server/game');
const KartPhysics = require('../client/kartPhysics');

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
    // 1. /health endpoint & static Three.js vendor mount
    const health = await httpGet(TEST_PORT, '/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.body, 'ok');
    const threeRes = await httpGet(TEST_PORT, '/vendor/three/three.module.js');
    assert.strictEqual(threeRes.status, 200);
    console.log('PASS: /health returns 200 ok & /vendor/three served locally');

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

    // 3. Room full (6th player rejected), case-insensitive join, Room not found
    const clients = [];
    const c1 = await connectClient(TEST_PORT, '10.0.0.1');
    clients.push(c1);
    c1.send(JSON.stringify({ type: 'create_room', name: 'HostPlayer' }));
    const j1 = await c1.waitFor((m) => m.type === 'joined');
    const roomId = j1.roomId;

    for (let i = 2; i <= 5; i++) {
      const ci = await connectClient(TEST_PORT, `10.0.0.${i}`);
      clients.push(ci);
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
    assert.strictEqual(chatMsg.text, 'Hello <script>alert(1)</script>');

    c1.send(JSON.stringify({ type: 'chat', text: 'Second fast msg' }));
    const rateMsg = await c1.waitFor((m) => m.type === 'chat_rate_limit');
    assert.strictEqual(rateMsg.type, 'chat_rate_limit');

    c1.send(JSON.stringify({ type: 'leave_room' }));
    await c1.waitFor((m) => m.type === 'left_room');
    const migratedState = await clients[1].waitFor(
      (m) => m.type === 'lobby_state' && m.players.length === 4 && m.players[0].isHost
    );
    assert.strictEqual(migratedState.hostId, migratedState.players[0].id);
    console.log('PASS: Chat rate limit & host migration work');

    for (const c of clients) c.close();
    await new Promise((r) => setTimeout(r, 80));

    // 6. Game already in progress + Reconnect within 30s + Game Over + Play Again
    const p1 = await connectClient(TEST_PORT, '10.1.0.1');
    p1.send(JSON.stringify({ type: 'create_room', name: 'SoloRacer', gameTimeMinutes: 1 }));
    const pj1 = await p1.waitFor((m) => m.type === 'joined');
    const gRoomId = pj1.roomId;
    const token1 = pj1.sessionToken;

    p1.send(JSON.stringify({ type: 'toggle_ready' }));
    await p1.waitFor((m) => m.type === 'lobby_state' && m.players[0].ready);
    p1.send(JSON.stringify({ type: 'start_game' }));
    await p1.waitFor((m) => m.type === 'game_started');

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

    // Malformed input clamping / resilience (private room has 1 human + 0 bots)
    p1Re.send('not json {{{');
    p1Re.send(JSON.stringify({ type: 'input', th: 100, st: -50, dr: 1, jp: 1, seq: 7 }));
    const snap = await p1Re.waitFor((m) => m.t === 's' && m.k && m.k.some((x) => x.sq === 7));
    assert.strictEqual(snap.k.length, 1, 'Private room must have NO bots (1 human only)');
    const soloHuman = snap.k.find((x) => x.sq === 7);
    assert.ok(soloHuman.sp > 0 || soloHuman.vy !== 0, 'Kart should move/jump from clamped input');
    assert.strictEqual(snap.k.filter((x) => x.bo === 1).length, 0, 'Rooms contain zero bots');
    console.log('PASS: "Game already in progress", mid-game reconnect, malformed input resilience, room 0-bots');

    // Trigger match timer end -> Game Over & Play Again returns same room to lobby
    const liveRoom = rooms.get(gRoomId);
    assert.ok(liveRoom && liveRoom.sim);
    liveRoom.sim.timeRemaining = 0.02;

    const goMsg = await p1Re.waitFor((m) => m.type === 'gameover');
    assert.strictEqual(goMsg.reason, 'time_up');

    p1Re.send(JSON.stringify({ type: 'play_again' }));
    const retLobby = await p1Re.waitFor((m) => m.type === 'return_lobby');
    assert.strictEqual(retLobby.roomId, gRoomId);
    const lobbyAgain = await p1Re.waitFor((m) => m.type === 'lobby_state');
    assert.strictEqual(lobbyAgain.players[0].ready, false);
    p1Re.close();
    console.log('PASS: Timer Game Over & Play Again returns same room to lobby');

    // 7. 5-Player live WebSocket kart sync (20Hz snapshots, input acks, position sync)
    const syncClients = [];
    const syncHost = await connectClient(TEST_PORT, '10.2.0.1');
    syncClients.push(syncHost);
    syncHost.send(JSON.stringify({ type: 'create_room', name: 'Sync1', gameTimeMinutes: 3 }));
    const sj1 = await syncHost.waitFor((m) => m.type === 'joined');
    const syncRoomId = sj1.roomId;

    for (let i = 2; i <= 5; i++) {
      const sc = await connectClient(TEST_PORT, `10.2.0.${i}`);
      syncClients.push(sc);
      sc.send(JSON.stringify({ type: 'join_room', roomId: syncRoomId, name: `Sync${i}` }));
      await sc.waitFor((m) => m.type === 'joined');
    }
    for (const sc of syncClients) {
      sc.send(JSON.stringify({ type: 'toggle_ready' }));
    }
    await new Promise((r) => setTimeout(r, 120));
    syncHost.send(JSON.stringify({ type: 'start_game' }));
    await Promise.all(syncClients.map((sc) => sc.waitFor((m) => m.type === 'game_started')));

    // All 5 players drive forward with alternating steering
    syncClients.forEach((sc, idx) => {
      sc.send(JSON.stringify({ type: 'input', th: 1, st: idx % 2 === 0 ? 0.4 : -0.4, dr: 0, jp: 1, seq: 1 }));
    });
    await new Promise((r) => setTimeout(r, 350));
    const latestSync = await syncClients[4].waitFor((m) => m.t === 's' && m.k && m.k.every((x) => x.sq >= 1));
    assert.strictEqual(latestSync.k.length, 5);
    for (const k of latestSync.k) {
      assert.ok(Math.abs(k.sp) > 1, `Kart ${k.n} should be moving in synced snapshot`);
    }
    for (const sc of syncClients) sc.close();
    console.log('PASS: 5-player 3D kart online sync & snapshot serialization work');

    // 8. Kart-to-kart 3D bump collision & timer unit check
    const bumpSim = new GameSimulation([
      { id: 'k1', name: 'A', colorIndex: 0, connected: true },
      { id: 'k2', name: 'B', colorIndex: 1, connected: true }
    ], null, 1, 'grove');
    const ka = bumpSim.players.get('k1');
    const kb = bumpSim.players.get('k2');
    ka.x = 0; ka.y = 0; ka.z = 10; ka.vx = 20; ka.vz = 0;
    kb.x = 2.0; kb.y = 0; kb.z = 10; kb.vx = -20; kb.vz = 0;
    bumpSim.step(1 / 30);
    assert.ok(kb.x - ka.x >= KartPhysics.KART_RADIUS * 1.9, 'Bump collision should separate overlapping karts');
    console.log('PASS: 3D kart-to-kart bump collision works');

    // 9. Phase 1 + Emerald Sunburst Curved Geometry, Ramp Climbing & Clutter Removal
    const grove3d = KartPhysics.getMap('grove');
    assert.ok(grove3d.halfW * 2 * grove3d.halfD * 2 > 1600 * 900 * 0.05);
    assert.strictEqual(grove3d.solids.filter((s) => s.kind === 'block').length, 0, 'B1-B4 clutter blocks must be removed from grove');
    assert.strictEqual(grove3d.cornerRadius, 34, 'Outer boundary should have curved cornerRadius');

    // Every curved ramp must be climbable at low speed & diagonal angles, and roll down smoothly
    for (const r of grove3d.ramps) {
      const rx = (r.x0 + r.x1) / 2;
      const startZ = r.dir === 'z+' ? r.z0 - 4 : r.z1 + 4;
      const yawUp = r.dir === 'z+' ? Math.PI : 0;
      const lowKart = KartPhysics.createKartState('lrk', 'LowRamp', 0, { x: rx, y: 0, z: startZ, yaw: yawUp });
      let lowPeakY = 0;
      for (let i = 0; i < 90; i++) {
        KartPhysics.stepKart(lowKart, { throttle: 0.42, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
        if (lowKart.y > lowPeakY) lowPeakY = lowKart.y;
      }
      assert.ok(lowPeakY >= 9.8, `Low-speed climb on ${r.dir} ramp failed, peakY=${lowPeakY}`);

      const diagKart = KartPhysics.createKartState('drk', 'DiagRamp', 1, { x: rx - 8, y: 0, z: startZ, yaw: yawUp + (r.dir === 'z+' ? 0.24 : -0.24) });
      let diagPeakY = 0;
      for (let i = 0; i < 75; i++) {
        KartPhysics.stepKart(diagKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
        if (diagKart.y > diagPeakY) diagPeakY = diagKart.y;
      }
      assert.ok(diagPeakY >= 9.5, `Diagonal climb on ${r.dir} ramp failed, peakY=${diagPeakY}`);
    }

    // Drive down NW curved ramp cleanly from y=10 -> y=0 without getting stuck
    const downKart = KartPhysics.createKartState('dnk', 'DownRamp', 2, { x: -108, y: 10, z: -60, yaw: 0 });
    for (let i = 0; i < 65; i++) {
      KartPhysics.stepKart(downKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
    }
    assert.ok(downKart.y < 0.5 && downKart.z < -105, `Descending curved ramp smoothly reaches ground, y=${downKart.y} z=${downKart.z}`);

    // Glide cleanly along curved outer corner
    const cornerKart = KartPhysics.createKartState('ck', 'CornerGlide', 3, { x: 154, y: 0, z: 113, yaw: -1.4 });
    for (let i = 0; i < 32; i++) {
      KartPhysics.stepKart(cornerKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
    }
    assert.ok(!KartPhysics.isPointOutsideArena(grove3d, cornerKart.x, cornerKart.z, KartPhysics.KART_RADIUS - 0.1), 'Corner glider stays inside curved boundary');
    assert.ok(Math.hypot(cornerKart.vx, cornerKart.vz) > 15, 'Kart glides along curved corner without stopping');

    const tunnelKart = KartPhysics.createKartState('tk', 'TunnelTester', 1, { x: -155, y: 0, z: 0, yaw: -Math.PI / 2 });
    for (let i = 0; i < 45; i++) {
      KartPhysics.stepKart(tunnelKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
    }
    assert.strictEqual(tunnelKart.y, 0, 'Kart should drive cleanly through tunnel at y=0');
    assert.ok(tunnelKart.x > -100, `Kart should pass through West tunnel, got x=${tunnelKart.x}`);
    assert.ok(tunnelKart.boostTimer > 0, 'Boost pad inside West tunnel should trigger boost');

    const jumpKart = KartPhysics.createKartState('jk', 'JumpTester', 2, { x: 0, y: 0, z: -64, yaw: Math.PI });
    let jumped = false;
    for (let i = 0; i < 15; i++) {
      const ev = KartPhysics.stepKart(jumpKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
      if (ev.triggeredJumpPad) jumped = true;
    }
    assert.ok(jumped && jumpKart.y > 5, `Jump pad should launch kart vertically, got y=${jumpKart.y}`);

    const wallKart = KartPhysics.createKartState('wk', 'WallTester', 3, { x: -108, y: 0, z: -22, yaw: 0 });
    KartPhysics.stepKart(wallKart, { throttle: 0, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
    assert.ok(wallKart.z >= -14.5, `Solid plateau wall should push kart out to tunnel lane, got z=${wallKart.z}`);
    console.log('PASS: 3D kart physics & Emerald Sunburst curved skate-park geometry, low-speed ramps, boundary & clutter removal');

    // 10. Phase 3 Combat: Mystery Box pickups, 6 weapons, explosions, shield & 3s respawn
    const cSim = new GameSimulation([
      { id: 'c1', name: 'Blaster', colorIndex: 0, connected: true },
      { id: 'c2', name: 'Target', colorIndex: 1, connected: true }
    ], null, 3, 'grove', { fillBots: false });
    const c1p = cSim.players.get('c1');
    const c2p = cSim.players.get('c2');
    c1p.spawnInvuln = 0;
    c2p.spawnInvuln = 0;

    // Dynamic Stash Bag Spawning System: 8 spread-out safe bags, unarmed pickup only,
    // simultaneous touch awards 1, individual 3-5s replacement timers, never >8, new safe spot
    for (const mid of ['grove', 'ruins', 'maze', 'swamp', 'cyber', 'volcano']) {
      const mSim = new GameSimulation([{ id: 's', name: 'SafeChk', colorIndex: 0, connected: true }], null, 3, mid, { fillBots: false });
      assert.strictEqual(mSim.boxes.length, config.STASH_MAX_BAGS, `Expected 8 initial bags on ${mid}`);
      for (const b of mSim.boxes) {
        assert.ok(mSim.isSafeStashSpot(b.x, b.y, b.z), `Initial bag on ${mid} (${b.x}, ${b.y}, ${b.z}) must be safe & reachable`);
      }
      for (let i = 0; i < mSim.boxes.length; i++) {
        for (let j = i + 1; j < mSim.boxes.length; j++) {
          const d = Math.hypot(mSim.boxes[i].x - mSim.boxes[j].x, mSim.boxes[i].z - mSim.boxes[j].z);
          assert.ok(d >= 20, `Starting bags on ${mid} should be spread apart, got dist=${d.toFixed(1)}`);
        }
      }
    }

    const bagSim = new GameSimulation([
      { id: 'b1', name: 'Bag1', colorIndex: 0, connected: true },
      { id: 'b2', name: 'Bag2', colorIndex: 1, connected: true }
    ], null, 3, 'grove', { fillBots: false });
    const b1p = bagSim.players.get('b1');
    const b2p = bagSim.players.get('b2');
    const bag0 = bagSim.boxes[0];
    const oldSpot = { x: bag0.x, y: bag0.y, z: bag0.z };

    // Player already holding a weapon drives right through without collecting
    b1p.weaponId = 'boost';
    b1p.weaponAmmo = 1;
    b1p.x = bag0.x; b1p.y = bag0.y; b1p.z = bag0.z;
    bagSim.step(1 / 30);
    assert.strictEqual(bagSim.boxes.length, 8, 'Armed player drives through Stash Bag without collecting it');

    // Simultaneous touch by 2 unarmed karts -> only ONE gets it, spawns 1 timer in [3, 5]s
    b1p.weaponId = null; b1p.weaponAmmo = 0;
    b2p.weaponId = null; b2p.weaponAmmo = 0;
    b1p.x = bag0.x; b1p.y = bag0.y; b1p.z = bag0.z;
    b2p.x = bag0.x; b2p.y = bag0.y; b2p.z = bag0.z;
    bagSim.step(1 / 30);
    const armedCount = (b1p.weaponId ? 1 : 0) + (b2p.weaponId ? 1 : 0);
    assert.strictEqual(armedCount, 1, 'Simultaneous touch should award bag to only ONE player');
    assert.strictEqual(bagSim.boxes.length, 7, 'Collected bag removed from active bags immediately');
    assert.strictEqual(bagSim.pendingBagSpawns.length, 1, 'Collected bag schedules its own replacement timer');
    const pendingT = bagSim.pendingBagSpawns[0].timer;
    assert.ok(pendingT >= 2.9 && pendingT <= 5.0, `Replacement delay must be 3-5s, got ${pendingT}`);

    const bagWinner = b1p.weaponId ? b1p : b2p;
    assert.ok(bagWinner.equipLockTimer > 1.3, 'Weapon awaits collection animation slot landing');
    assert.strictEqual(bagSim.triggerPlayerAttack(bagWinner.id), false, 'Weapon cannot fire before reaching slot');

    // Also collect a second bag 1s later to verify independent timers + total active <= 8
    for (let t = 0; t < 30; t++) bagSim.step(1 / 30);
    const otherUnarmed = b1p.weaponId ? b2p : b1p;
    const bag1 = bagSim.boxes[0];
    otherUnarmed.x = bag1.x; otherUnarmed.y = bag1.y; otherUnarmed.z = bag1.z;
    bagSim.step(1 / 30);
    assert.strictEqual(bagSim.boxes.length, 6);
    assert.strictEqual(bagSim.pendingBagSpawns.length, 2, 'Two collected bags have separate replacement timers');
    assert.ok(bagSim.boxes.length + bagSim.pendingBagSpawns.length <= 8, 'Never more than 8 active+pending bags');

    // Advance 5.17s more -> both individual replacement timers finish (> max 5.0s), back to 8 bags at different spots!
    for (let t = 0; t < 155; t++) bagSim.step(1 / 30);
    assert.strictEqual(bagSim.boxes.length, 8, 'Both replacement bags spawned within 3-5s back to 8 max bags');
    assert.strictEqual(bagWinner.equipLockTimer, 0, 'Weapon unlocks as soon as it reaches the slot');
    assert.strictEqual(bagSim.triggerPlayerAttack(bagWinner.id), true, 'Weapon fires immediately once in slot');
    const reusedExact = bagSim.boxes.some((b) => Math.hypot(b.x - oldSpot.x, b.z - oldSpot.z) < 12);
    assert.ok(!reusedExact, 'Replacement bag should not reuse the spot just collected');

    // Shield absorbs hit
    c2p.weaponId = 'shield';
    c2p.weaponAmmo = 1;
    c2p.fireCooldown = 0;
    c2p.equipLockTimer = 0;
    cSim.triggerPlayerAttack('c2');
    assert.ok(c2p.shieldTimer > 0 && c2p.shieldHp === 2, 'Leaf Dome shield activates with 2 charges');

    c1p.x = 0; c1p.y = 0; c1p.z = 30; c1p.yaw = 0; // facing North (-Z)
    c2p.x = 0; c2p.y = 0; c2p.z = 12; c2p.yaw = 0;
    c1p.weaponId = 'rocket';
    c1p.weaponAmmo = 1;
    c1p.fireCooldown = 0;
    c1p.equipLockTimer = 0;
    cSim.triggerPlayerAttack('c1');
    for (let t = 0; t < 20; t++) cSim.step(1 / 30);
    assert.strictEqual(c2p.hp, 100, 'Shield should absorb rocket splash without HP loss');
    assert.strictEqual(c2p.shieldHp, 1, 'Shield charge should decrement by 1');

    // Kill victim with Melon Bomb & Rocket -> triggers 3.0s respawn, then respawns with 100 HP
    c2p.shieldTimer = 0;
    c2p.shieldHp = 0;
    c2p.spawnInvuln = 0;
    c2p.hp = 50;
    c2p.x = 0; c2p.y = 0; c2p.z = 12; c2p.vx = 0; c2p.vz = 0;
    c1p.x = 0; c1p.y = 0; c1p.z = 22; c1p.yaw = 0; c1p.vx = 0; c1p.vz = 0;
    c1p.weaponId = 'rocket'; c1p.weaponAmmo = 1; c1p.fireCooldown = 0; c1p.equipLockTimer = 0;
    cSim.triggerPlayerAttack('c1');
    for (let t = 0; t < 15; t++) cSim.step(1 / 30);
    assert.ok(c2p.respawnTimer > 2.0, `Fatal hit should trigger ~3s respawn timer, got ${c2p.respawnTimer}`);
    assert.strictEqual(c1p.kills, 1, 'Attacker kill count should increment');
    assert.strictEqual(c2p.deaths, 1, 'Victim death count should increment');

    for (let t = 0; t < 95; t++) cSim.step(1 / 30); // +3.16s -> respawns
    assert.strictEqual(c2p.respawnTimer, 0, 'Kart should respawn after 3 seconds');
    assert.strictEqual(c2p.hp, 100, 'Respawned kart restores 100 HP');

    // Machine Gun (12 ammo), Spore Mine (arms & detonates), Melon Bomb (lobs & bounces), Nitro Surge (boost)
    c1p.weaponId = 'mg'; c1p.weaponAmmo = 12; c1p.fireCooldown = 0;
    cSim.triggerPlayerAttack('c1');
    assert.strictEqual(c1p.weaponAmmo, 11);
    assert.ok(cSim.projectiles.some((p) => p.kind === 'mg'));

    cSim.mines = [];
    c1p.weaponId = 'mine'; c1p.weaponAmmo = 2; c1p.fireCooldown = 0;
    cSim.triggerPlayerAttack('c1');
    const mine = cSim.mines.find((m) => m.ownerId === 'c1');
    assert.ok(mine, 'Spore Mine should spawn for c1');
    mine.armTimer = 0;
    c2p.spawnInvuln = 0;
    c2p.x = mine.x; c2p.y = mine.y; c2p.z = mine.z;
    const minesBefore = cSim.mines.length;
    cSim.step(1 / 30);
    assert.ok(!cSim.mines.includes(mine) && cSim.mines.length < minesBefore, 'Armed mine should detonate when rival drives over');
    assert.ok(c2p.hp < 100, 'Mine explosion damages rival');

    c1p.weaponId = 'bomb'; c1p.weaponAmmo = 1; c1p.fireCooldown = 0;
    cSim.triggerPlayerAttack('c1');
    assert.ok(cSim.projectiles.some((p) => p.kind === 'bomb'));

    c1p.weaponId = 'boost'; c1p.weaponAmmo = 2; c1p.fireCooldown = 0;
    cSim.triggerPlayerAttack('c1');
    assert.ok(c1p.boostTimer >= 2.0, 'Nitro Surge activates boost');
    console.log('PASS: Phase 3 combat (mystery boxes, all 6 weapons, shield, explosions & 3s respawn)');

    // 11. Phase 4 AI Kart Bots & FFA Scoring / Results Ranking (Solo Mode opt-in)
    const botSim = new GameSimulation([
      { id: 'h1', name: 'Human1', colorIndex: 0, connected: true }
    ], null, 3, 'grove', { fillBots: true });
    assert.strictEqual(botSim.players.size, 5, '1 human + 4 AI bots should total 5 racers');
    const botsOnly = Array.from(botSim.players.values()).filter((p) => p.isBot);
    assert.strictEqual(botsOnly.length, 4);
    const botStartPos = botsOnly.map((b) => ({ x: b.x, z: b.z }));
    for (let t = 0; t < 45; t++) botSim.step(1 / 30); // 1.5s of bot driving
    const movedCount = botsOnly.filter((b, i) => Math.hypot(b.x - botStartPos[i].x, b.z - botStartPos[i].z) > 6).length;
    assert.ok(movedCount >= 3, `AI bots should actively drive across arena, moved=${movedCount}`);
    console.log('PASS: Phase 4 AI bots fill empty slots and navigate arena autonomously');

    // 12. Phase 5: All 6 3D Maps, X-Ramps, Heal Springs, Acid/Lava Hazards & Portals
    const expectedMapIds = ['grove', 'ruins', 'maze', 'swamp', 'cyber', 'volcano'];
    for (let i = 0; i < expectedMapIds.length; i++) {
      const mid = expectedMapIds[i];
      const mapDef = KartPhysics.getMap(mid);
      assert.strictEqual(mapDef.id, mid, `getMap should resolve ${mid}`);
      const mws = await connectClient(TEST_PORT, `10.1.0.${i + 1}`);
      mws.send(JSON.stringify({ type: 'create_room', name: `Mapper${i}`, mapId: mid, durationMin: 3 }));
      const joined = await mws.waitFor((m) => m.type === 'joined');
      const lobby = await mws.waitFor((m) => m.type === 'lobby_state');
      assert.strictEqual(joined.roomId.length, 6);
      assert.strictEqual(lobby.mapId, mid, `Lobby state should preserve mapId=${mid}`);
      mws.close();
    }

    // ruins x+ ramp (x: -152 -> -110 climbs y: 0 -> 10) & heal zone (-132, 0)
    const ruinsSim = new GameSimulation([{ id: 'r1', name: 'Ruins1', colorIndex: 0, connected: true }], null, 3, 'ruins');
    const r1 = ruinsSim.players.get('r1');
    r1.x = -148; r1.z = -64; r1.y = 0; r1.yaw = -Math.PI / 2; // facing +X
    r1.speed = 46; r1.vx = 46; r1.vz = 0; r1.grounded = true;
    for (let t = 0; t < 26; t++) ruinsSim.step(1 / 30);
    assert.ok(r1.y > 4, `Driving east on ruins x+ ramp should climb height, got y=${r1.y.toFixed(2)}`);

    r1.x = -132; r1.y = 0; r1.z = 0; r1.vx = 0; r1.vz = 0; r1.speed = 0; r1.hp = 60;
    for (let t = 0; t < 35; t++) ruinsSim.step(1 / 30);
    assert.ok(r1.hp >= 69, `Heal oasis should restore HP over time, got hp=${r1.hp}`);

    // maze portal (-156, 0 -> +146, 0)
    const mazeSim = new GameSimulation([{ id: 'm1', name: 'Maze1', colorIndex: 0, connected: true }], null, 3, 'maze');
    const m1 = mazeSim.players.get('m1');
    m1.x = -156; m1.y = 0; m1.z = 0; m1.portalCooldown = 0;
    mazeSim.step(1 / 30);
    assert.ok(m1.x > 130 && m1.portalCooldown > 2.0, `Maze portal should teleport across arena, got x=${m1.x}`);

    // swamp acid hazard (-46, -66): damage + slow
    const swampSim = new GameSimulation([{ id: 's1', name: 'Swamp1', colorIndex: 0, connected: true }], null, 3, 'swamp');
    const s1 = swampSim.players.get('s1');
    s1.spawnInvuln = 0; s1.x = -46; s1.y = 0; s1.z = -66;
    swampSim.step(1 / 30);
    assert.ok(s1.hp < 100 && s1.hazardSlowTimer > 0, `Acid pool should deal damage and apply slow, hp=${s1.hp} slow=${s1.hazardSlowTimer}`);

    // cyber portal (0, -98 -> 0, +88)
    const cyberSim = new GameSimulation([{ id: 'y1', name: 'Cyber1', colorIndex: 0, connected: true }], null, 3, 'cyber');
    const y1 = cyberSim.players.get('y1');
    y1.x = 0; y1.y = 0; y1.z = -98; y1.portalCooldown = 0;
    cyberSim.step(1 / 30);
    assert.ok(y1.z > 70, `Cyber teleporter should warp across reactor, got z=${y1.z}`);

    // volcano lava crater (0, 0): damage + high bounceVy
    const volcSim = new GameSimulation([{ id: 'v1', name: 'Volc1', colorIndex: 0, connected: true }], null, 3, 'volcano');
    const v1 = volcSim.players.get('v1');
    v1.spawnInvuln = 0; v1.x = 0; v1.y = 0; v1.z = 0; v1.vy = 0;
    volcSim.step(1 / 30);
    assert.ok(v1.hp < 100 && v1.vy > 10, `Lava crater should damage and launch kart upward, hp=${v1.hp} vy=${v1.vy}`);
    console.log('PASS: Phase 5 all 6 3D maps, x-ramps, heal springs, acid/lava hazards & portals');

    // 13. Solo PLAY (instant 1 human + 4 bots + 3-2-1-GO countdown) & Clean Transition to Bot-Free Room
    const soloWs = await connectClient(TEST_PORT, '10.3.0.1');
    soloWs.send(JSON.stringify({ type: 'play_solo', name: 'QuickPlay', mapId: 'grove', gameTimeMinutes: 3, kartStyle: 3 }));
    const soloStart = await soloWs.waitFor((m) => m.type === 'game_started');
    assert.strictEqual(soloStart.isSolo, true, 'PLAY launches solo match with no room/lobby');
    const soloSnap = await soloWs.waitFor((m) => m.t === 's' && Array.isArray(m.k));
    assert.strictEqual(soloSnap.k.length, 5, 'Solo match has 1 human + 4 bots immediately');
    assert.strictEqual(soloSnap.k.filter((k) => k.bo === 1).length, 4, 'Exactly 4 bots in solo match');
    assert.strictEqual(soloSnap.k.find((k) => k.bo === 0).ks, 3, 'Selected kartStyle is preserved');
    assert.ok(soloSnap.cd > 2.5, `Solo match begins with 3-2-1-GO countdown, got cd=${soloSnap.cd}`);

    // Exit solo to Home -> create room -> verify ZERO bots carry over into the room!
    soloWs.send(JSON.stringify({ type: 'leave_room' }));
    await soloWs.waitFor((m) => m.type === 'left_room');
    soloWs.send(JSON.stringify({ type: 'create_room', name: 'QuickPlay', mapId: 'grove', gameTimeMinutes: 3, kartStyle: 3 }));
    const roomAfterSolo = await soloWs.waitFor((m) => m.type === 'joined');
    assert.strictEqual(roomAfterSolo.roomId.length, 6);
    soloWs.send(JSON.stringify({ type: 'toggle_ready' }));
    await soloWs.waitFor((m) => m.type === 'lobby_state' && m.players[0].ready);
    soloWs.send(JSON.stringify({ type: 'start_game' }));
    await soloWs.waitFor((m) => m.type === 'game_started');
    const postSoloRoomSnap = await soloWs.waitFor((m) => m.t === 's' && Array.isArray(m.k));
    assert.strictEqual(postSoloRoomSnap.k.length, 1, 'Room created after solo match has ZERO bots');
    assert.strictEqual(postSoloRoomSnap.k.filter((k) => k.bo === 1).length, 0);
    soloWs.close();
    console.log('PASS: Solo PLAY (4 bots + 3-2-1-GO) & Create room after solo has 0 bots');

    console.log('\nALL VERIFICATION TESTS PASSED!');
  } finally {
    shutdown();
  }
}

runTests().catch((err) => {
  console.error('Verification FAILED:', err);
  process.exit(1);
});
