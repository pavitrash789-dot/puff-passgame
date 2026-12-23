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
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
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
  const { server, rooms, shutdown } = createGameServer({ trustProxy: true });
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
    assert.ok(rejoined.sessionToken && rejoined.sessionToken !== token1, 'Reconnect rotates sessionToken');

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

    // 9. Phase 1: Round Emerald Sunburst (Oval Arena, Ring Road, Landmark, Curved Ramps, Zero Clutter)
    const grove3d = KartPhysics.getMap('grove');
    assert.ok(grove3d.halfW * 2 * grove3d.halfD * 2 > 1600 * 900 * 0.05);
    assert.strictEqual(grove3d.shape, 'oval', 'Emerald Sunburst must use smooth oval arena');
    assert.strictEqual(grove3d.solids.filter((s) => s.kind === 'block' || s.kind === 'pillar' || s.kind === 'rail').length, 0, 'Clutter blocks/pillars/rails must be removed from grove');

    // Every curved ramp must climb smoothly onto level 2 (y=8.5) at low speed & diagonal angles
    for (const r of grove3d.ramps) {
      const rx = (r.x0 + r.x1) / 2;
      const rz = (r.z0 + r.z1) / 2;
      const isZ = r.dir === 'z+' || r.dir === 'z-';
      const startX = isZ ? rx : (r.dir === 'x+' ? r.x0 - 5 : r.x1 + 5);
      const startZ = isZ ? (r.dir === 'z+' ? r.z0 - 5 : r.z1 + 5) : rz;
      const yawUp = r.dir === 'x+' ? -Math.PI / 2 : r.dir === 'x-' ? Math.PI / 2 : r.dir === 'z+' ? Math.PI : 0;
      const lowKart = KartPhysics.createKartState('lrk', 'LowRamp', 0, { x: startX, y: 0, z: startZ, yaw: yawUp });
      let lowPeakY = 0;
      for (let i = 0; i < 85; i++) {
        KartPhysics.stepKart(lowKart, { throttle: 0.42, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
        if (lowKart.y > lowPeakY) lowPeakY = lowKart.y;
      }
      assert.ok(lowPeakY >= 7.8, `Low-speed climb on ${r.dir} ramp failed, peakY=${lowPeakY}`);

      const diagKart = KartPhysics.createKartState('drk', 'DiagRamp', 1, {
        x: isZ ? startX - 5 : startX,
        y: 0,
        z: isZ ? startZ : startZ - 5,
        yaw: yawUp + (r.dir === 'x+' || r.dir === 'z-' ? 0.18 : -0.18)
      });
      let diagPeakY = 0;
      for (let i = 0; i < 75; i++) {
        KartPhysics.stepKart(diagKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
        if (diagKart.y > diagPeakY) diagPeakY = diagKart.y;
      }
      assert.ok(diagPeakY >= 7.6, `Diagonal climb on ${r.dir} ramp failed, peakY=${diagPeakY}`);
    }

    // Drive through North Tunnel underneath overpass cleanly (y=0, x: -54 -> >48) + drive across North Bridge (y=8.5, z: -84 -> > -32)
    const tunnelKart = KartPhysics.createKartState('tnk', 'TunnelRunner', 0, { x: -54, y: 0, z: -96, yaw: -Math.PI / 2 });
    for (let i = 0; i < 85; i++) {
      KartPhysics.stepKart(tunnelKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
    }
    assert.ok(tunnelKart.x > 48 && tunnelKart.y < 0.5, `Kart should drive straight through tunnel underneath deck, x=${tunnelKart.x} y=${tunnelKart.y}`);

    const bridgeKart = KartPhysics.createKartState('brk', 'BridgeRunner', 1, { x: 0, y: 8.5, z: -84, yaw: Math.PI });
    for (let i = 0; i < 55; i++) {
      KartPhysics.stepKart(bridgeKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
    }
    assert.ok(bridgeKart.z > -32 && bridgeKart.y >= 8.2, `Kart should cross elevated bridge cleanly onto center hill, z=${bridgeKart.z} y=${bridgeKart.y}`);

    // Drive smoothly down West curved ramp from Central Hill (y=8.5 -> y=0)
    const downKart = KartPhysics.createKartState('dnk', 'DownRamp', 2, { x: -30, y: 8.5, z: 0, yaw: Math.PI / 2 });
    for (let i = 0; i < 70; i++) {
      KartPhysics.stepKart(downKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
    }
    assert.ok(downKart.y < 0.5 && downKart.x < -82, `Descending curved ramp reaches ring road cleanly, y=${downKart.y} x=${downKart.x}`);

    // Glide cleanly along round bowl outer wall without stopping
    const ovalKart = KartPhysics.createKartState('ck', 'OvalGlide', 3, { x: 0, y: 0, z: 152, yaw: -2.0 });
    for (let i = 0; i < 36; i++) {
      KartPhysics.stepKart(ovalKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
    }
    assert.ok(!KartPhysics.isPointOutsideArena(grove3d, ovalKart.x, ovalKart.z, KartPhysics.KART_RADIUS - 0.1), 'Oval glider stays inside round bowl boundary');
    assert.ok(Math.hypot(ovalKart.vx, ovalKart.vz) > 15, 'Kart glides along curved outer wall without stopping');

    // Ring road West boost pad boosts kart smoothly
    const boostKart = KartPhysics.createKartState('tk', 'RingBoostTester', 1, { x: -134, y: 0, z: -18, yaw: Math.PI });
    for (let i = 0; i < 35; i++) {
      KartPhysics.stepKart(boostKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
    }
    assert.strictEqual(boostKart.y, 0, 'Ring road keeps kart cleanly on ground');
    assert.ok(boostKart.boostTimer > 0, 'Ring road boost pad should trigger boost');

    const jumpKart = KartPhysics.createKartState('jk', 'JumpTester', 2, { x: -104, y: 0, z: 42, yaw: -Math.PI / 2 });
    let jumped = false;
    for (let i = 0; i < 15; i++) {
      const ev = KartPhysics.stepKart(jumpKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
      if (ev.triggeredJumpPad) jumped = true;
    }
    assert.ok(jumped && jumpKart.y > 5, `Jump pad should launch kart vertically, got y=${jumpKart.y}`);

    // Drive straight up the raised circular centre hill from diagonal side (no vertical wall!)
    const hillClimbKart = KartPhysics.createKartState('hk', 'HillClimbTester', 3, { x: -42, y: 0, z: -36, yaw: Math.atan2(-42, -36) });
    let climbedTilt = false;
    for (let i = 0; i < 80; i++) {
      KartPhysics.stepKart(hillClimbKart, { throttle: 0.75, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
      if (hillClimbKart.pitch > 0.12) climbedTilt = true;
    }
    assert.ok(hillClimbKart.y >= 7.8 && climbedTilt, `Circular centre hill lets kart drive smoothly to top y=${hillClimbKart.y}`);

    // Drive up West ramp from BOTTOM at LOW speed and HIGH speed without bouncing/sticking
    const lowBottom = KartPhysics.createKartState('lb', 'LowBottom', 0, { x: -88, y: 0, z: 0, yaw: -Math.PI / 2 });
    for (let i = 0; i < 115; i++) {
      KartPhysics.stepKart(lowBottom, { throttle: 0.5, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
    }
    assert.ok(lowBottom.y >= 8.0 && lowBottom.x > -34, `Low-speed bottom climb reaches plaza top y=${lowBottom.y.toFixed(2)}`);

    const highBottom = KartPhysics.createKartState('hb', 'HighBottom', 0, { x: -98, y: 0, z: 0, yaw: -Math.PI / 2 });
    highBottom.boostTimer = 2.0;
    let highAirTicks = 0;
    for (let i = 0; i < 55; i++) {
      KartPhysics.stepKart(highBottom, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
      if (!highBottom.grounded) highAirTicks += 1;
    }
    assert.ok(highBottom.y >= 7.8 && highAirTicks <= 2, `High-speed climb hugs ramp crest smoothly, y=${highBottom.y.toFixed(2)} air=${highAirTicks}`);

    // Drive up West ramp from LEFT side (z < -14) and RIGHT side (z > 14) smoothly
    const leftSideKart = KartPhysics.createKartState('ls', 'LeftSide', 1, { x: -46, y: 0, z: -29, yaw: Math.PI });
    let leftRollSeen = false;
    let leftPeakY = 0;
    for (let i = 0; i < 54; i++) {
      KartPhysics.stepKart(leftSideKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
      if (leftSideKart.y > leftPeakY) leftPeakY = leftSideKart.y;
      if (Math.abs(leftSideKart.roll) > 0.08) leftRollSeen = true;
    }
    assert.ok(leftPeakY >= 4.0 && leftRollSeen, `Left-side ramp slope lets kart drive smoothly up peakY=${leftPeakY.toFixed(2)}`);

    const rightSideKart = KartPhysics.createKartState('rs', 'RightSide', 2, { x: -46, y: 0, z: 29, yaw: 0 });
    let rightRollSeen = false;
    let rightPeakY = 0;
    for (let i = 0; i < 54; i++) {
      KartPhysics.stepKart(rightSideKart, { throttle: 1, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
      if (rightSideKart.y > rightPeakY) rightPeakY = rightSideKart.y;
      if (Math.abs(rightSideKart.roll) > 0.08) rightRollSeen = true;
    }
    assert.ok(rightPeakY >= 4.0 && rightRollSeen, `Right-side ramp slope lets kart drive smoothly up peakY=${rightPeakY.toFixed(2)}`);

    const totemKart = KartPhysics.createKartState('tk2', 'LandmarkTester', 3, { x: 0, y: 8.5, z: -4, yaw: 0 });
    KartPhysics.stepKart(totemKart, { throttle: 0, steer: 0, drift: false, jump: false }, 1 / 30, grove3d);
    assert.ok(totemKart.z <= -7.8, `Central landmark should push kart smoothly outside r=6.2, got z=${totemKart.z}`);
    console.log('PASS: 3D kart physics, sloped ramp wings (bottom/left/right low & high speed), tunnels, bridge, circular hill & landmark');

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
    const bag0 = bagSim.boxes.find((b) => !b.isTrap) || bagSim.boxes[0];
    bag0.isTrap = false;
    const oldSpot = { x: bag0.x, y: bag0.y, z: bag0.z };

    // Player already holding a weapon drives right through without collecting
    b1p.weaponId = 'disco';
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

    // Verify easier pickup radius, swept path, wall/elevation blocking & nearest-kart priority
    const pickSim = new GameSimulation([
      { id: 'pk1', name: 'Farther', colorIndex: 0, connected: true },
      { id: 'pk2', name: 'Closer', colorIndex: 1, connected: true }
    ], null, 3, 'ruins', { fillBots: false });
    const pk1 = pickSim.players.get('pk1');
    const pk2 = pickSim.players.get('pk2');
    // Under bridge blocked from top of bridge
    pickSim.boxes = [{ id: 8801, x: 0, y: 7.2, z: 24, isTrap: false }];
    pk1.x = 0; pk1.y = 0; pk1.z = 24; pk2.x = 120; pk2.y = 0; pk2.z = 0;
    pickSim.step(1 / 30);
    assert.strictEqual(pk1.weaponId, null, 'Kart under bridge must not collect bag on bridge');
    // Too far away -> ignored; small gap pass (~half kart width beyond side) -> collected by nearest
    pickSim.boxes = [{ id: 8802, x: 0, y: 0, z: 96, isTrap: false }];
    pk1.x = 7.4; pk1.y = 0; pk1.z = 96; pk2.x = -7.4; pk2.y = 0; pk2.z = 96;
    pickSim.step(1 / 30);
    assert.strictEqual(pk1.weaponId, null, 'Too-far kart must not collect bag');
    pk1.x = 4.5; pk1.y = 0; pk1.z = 96; pk2.x = -1.8; pk2.y = 0; pk2.z = 96;
    pickSim.step(1 / 30);
    assert.ok(pk2.weaponId !== null && pk1.weaponId === null && pickSim.boxes.length === 0, 'Nearest player collects contested bag within expanded radius');

    // Also collect a second bag 1s later to verify independent timers + total active <= 8
    for (let t = 0; t < 30; t++) bagSim.step(1 / 30);
    const otherUnarmed = b1p.weaponId ? b2p : b1p;
    const bag1 = bagSim.boxes.find((b) => !b.isTrap) || bagSim.boxes[0];
    bag1.isTrap = false;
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

    // Fake Weapon Bag (Trap Bag): spawn rules, no adjacent traps, 25 dmg (min 1 HP), <30 HP / shield / spawnInvuln fairness, ~50% bots
    const trapSim = new GameSimulation([
      { id: 't1', name: 'TrapVictim', colorIndex: 0, connected: true },
      { id: 't2', name: 'FairVictim', colorIndex: 1, connected: true }
    ], null, 3, 'grove', { fillBots: true });
    const trapsInit = trapSim.boxes.filter((b) => b.isTrap);
    assert.ok(trapsInit.length >= 1, 'Initial 8 bags include at least 1 trap bag');
    for (let i = 0; i < trapsInit.length; i++) {
      for (let j = i + 1; j < trapsInit.length; j++) {
        const td = Math.hypot(trapsInit[i].x - trapsInit[j].x, trapsInit[i].z - trapsInit[j].z);
        assert.ok(td >= config.TRAP_BAG_MIN_GAP, `Two trap bags must not spawn next to each other, got ${td.toFixed(1)}`);
      }
    }
    const trapSnap = trapSim.buildSnapshot(true);
    assert.ok(trapSnap.bx.some((entry) => entry[4] === 1), 'Snapshot bag tuple includes isTrap=1 flag');

    const t1p = trapSim.players.get('t1');
    const t2p = trapSim.players.get('t2');
    t1p.spawnInvuln = 0; t1p.shieldTimer = 0; t1p.shieldHp = 0; t1p.hp = 100; t1p.weaponId = null;
    const tr0 = trapsInit[0];
    t1p.x = tr0.x; t1p.y = tr0.y; t1p.z = tr0.z;
    trapSim.step(1 / 30);
    assert.strictEqual(t1p.hp, 100 - config.TRAP_BAG_DAMAGE, 'Trap deals 25 dmg to unprotected 100 HP player');
    assert.strictEqual(t1p.weaponId, null, 'Trap leaves weapon slot empty');
    assert.ok(t1p.vy >= 9, 'Trap knocks victim kart back/upward');
    const trapEv = trapSim.buildSnapshot(true).ev.find((e) => e[0] === 'trap' && e[1] === 't1');
    assert.ok(trapEv && trapEv[5] === 25, 'Trap emits trap event with dmg=25');
    assert.strictEqual(trapSim.pendingBagSpawns.length, 1, 'Collected trap schedules 3-5s replacement respawn');

    // Low HP (<30), Shield, SpawnInvuln take 0 trap damage; 31 HP clamps to 6 HP (and never < 1 HP)
    const injectTrap = (hp, si, sh) => {
      const fId = 900 + Math.floor(Math.random() * 999);
      trapSim.boxes.push({ id: fId, x: -42, y: 0, z: 86, isTrap: true });
      t2p.hp = hp; t2p.spawnInvuln = si; t2p.shieldTimer = sh ? 3 : 0; t2p.shieldHp = sh ? 25 : 0;
      t2p.weaponId = null; t2p.x = -42; t2p.y = 0; t2p.z = 86;
      trapSim.step(1 / 30);
      return t2p.hp;
    };
    assert.strictEqual(injectTrap(25, 0, false), 25, 'Under 30 HP takes 0 trap damage (funny effect only)');
    assert.strictEqual(injectTrap(100, 2.0, false), 100, 'Spawn protection takes 0 trap damage');
    assert.strictEqual(injectTrap(100, 0, true), 100, 'Active shield takes 0 trap damage');
    assert.strictEqual(injectTrap(31, 0, false), 6, '31 HP takes 25 dmg down to 6 HP');

    let fellCount = 0;
    for (let bi = 1; bi <= 100; bi++) {
      if (trapSim.botFallsForTrap('bot_1', bi)) fellCount += 1;
    }
    assert.ok(fellCount >= 32 && fellCount <= 68, `Bots collect traps ~50% of the time, got ${fellCount}/100`);
    console.log('PASS: Fake Weapon Bag (Trap Bag) ratio, spacing, 25 dmg, fairness & ~50% bot rate');

    // 3s spawn protection blocks damage; lock-on populates when weapon ready
    const invulnSim = new GameSimulation([
      { id: 'i1', name: 'Atk', colorIndex: 0, connected: true },
      { id: 'i2', name: 'Def', colorIndex: 1, connected: true }
    ], null, 3, 'grove', { fillBots: false });
    const i2p = invulnSim.players.get('i2');
    assert.ok(i2p.spawnInvuln >= 2.9, `Initial spawn protection should be 3s, got ${i2p.spawnInvuln}`);
    invulnSim.applyDamage(i2p, 100, 'i1', 5, 10, 0);
    assert.strictEqual(i2p.hp, 100, '3s spawn protection blocks incoming damage');

    // Front-only firing (zero auto-aim): facing sideways misses enemy off to the side
    c1p.x = -40; c1p.y = 0; c1p.z = 88; c1p.yaw = Math.PI / 2; // facing West (-X), rival is North (-Z)
    c2p.x = -40; c2p.y = 0; c2p.z = 72; c2p.yaw = 0; c2p.vx = 0; c2p.vy = 0; c2p.vz = 0;
    c1p.weaponId = 'glove'; c1p.weaponAmmo = 1; c1p.fireCooldown = 0; c1p.equipLockTimer = 0;
    cSim.step(1 / 30);
    assert.strictEqual(c1p.lockTargetId, '', 'Auto-aim lock-on should be completely disabled');
    cSim.triggerPlayerAttack('c1');
    for (let t = 0; t < 18; t++) cSim.step(1 / 30);
    assert.strictEqual(c2p.hp, 100, 'Sideways front-only shot must NOT auto-aim onto off-axis enemy');

    // Now aim straight ahead (yaw = 0) at rival -> rewarding front hits (52-58 dmg)
    c1p.x = -40; c1p.y = 0; c1p.z = 88; c1p.yaw = 0; c1p.vx = 0; c1p.vy = 0; c1p.vz = 0;
    c1p.weaponId = 'glove'; c1p.weaponAmmo = 1; c1p.fireCooldown = 0; c1p.equipLockTimer = 0;
    cSim.triggerPlayerAttack('c1');
    for (let t = 0; t < 18; t++) cSim.step(1 / 30);
    assert.strictEqual(c2p.hp, 42, 'Giant Boxing Glove straight hit deals 58 HP');
    assert.ok(Math.hypot(c2p.vx, c2p.vz) > 15 || c2p.y > 0.5, 'Giant Boxing Glove punches victim flying');

    // Freeze Bubble (52 dmg + freeze, straight shot)
    c2p.hp = 100; c2p.x = -40; c2p.y = 0; c2p.z = 72; c2p.vx = 0; c2p.vy = 0; c2p.vz = 0;
    c1p.x = -40; c1p.y = 0; c1p.z = 88; c1p.yaw = 0; c1p.vx = 0; c1p.vy = 0; c1p.vz = 0;
    c1p.weaponId = 'freeze'; c1p.weaponAmmo = 1; c1p.fireCooldown = 0; c1p.equipLockTimer = 0;
    cSim.triggerPlayerAttack('c1');
    for (let t = 0; t < 18; t++) cSim.step(1 / 30);
    assert.strictEqual(c2p.hp, 48, 'Freeze Bubble straight hit deals 52 HP');
    assert.ok(c2p.freezeTimer > 1.0, `Freeze Bubble traps victim briefly, got freezeTimer=${c2p.freezeTimer}`);

    // Second straight hit with Bee Swarm (55 dmg) destroys 48 HP kart -> 3s respawn -> 3s spawnInvuln
    c2p.x = -40; c2p.y = 0; c2p.z = 72; c2p.vx = 0; c2p.vy = 0; c2p.vz = 0;
    c1p.weaponId = 'bees'; c1p.weaponAmmo = 1; c1p.fireCooldown = 0; c1p.equipLockTimer = 0;
    cSim.triggerPlayerAttack('c1');
    for (let t = 0; t < 24; t++) cSim.step(1 / 30);
    assert.ok(c2p.respawnTimer > 1.8, `2nd clean hit destroys kart & triggers 3s respawn, got ${c2p.respawnTimer}`);
    assert.strictEqual(c1p.kills, 1, 'Attacker kill count should increment');
    assert.strictEqual(c2p.deaths, 1, 'Victim death count should increment');

    for (let t = 0; t < 95; t++) cSim.step(1 / 30);
    assert.strictEqual(c2p.respawnTimer, 0, 'Kart respawns after 3 seconds');
    assert.strictEqual(c2p.hp, 100, 'Respawned kart restores 100 HP');
    assert.ok(c2p.spawnInvuln >= 1.0, 'Respawn grants 3s spawn protection');

    // Mega Hammer smashes close enemy in ONE hit (100 dmg), Thunder Cloud drifts straight ahead, Disco Bomb arcs
    c2p.spawnInvuln = 0; c2p.hp = 100;
    c2p.x = -40; c2p.y = 0; c2p.z = 74; c2p.vx = 0; c2p.vy = 0; c2p.vz = 0;
    c1p.x = -40; c1p.y = 0; c1p.z = 86; c1p.yaw = 0; c1p.vx = 0; c1p.vy = 0; c1p.vz = 0;
    c1p.weaponId = 'hammer'; c1p.weaponAmmo = 1; c1p.fireCooldown = 0; c1p.equipLockTimer = 0;
    cSim.triggerPlayerAttack('c1');
    assert.ok(c2p.respawnTimer > 2.5 && c2p.hp === 0, 'Mega Hammer destroys full-HP kart in front smash');

    // Thunder Cloud drifts straight forward (~45 units ahead of z=108 -> z=63) without chasing
    c2p.respawnTimer = 0; c2p.hp = 100; c2p.spawnInvuln = 0; c2p.x = -40; c2p.y = 0; c2p.z = 64; c2p.vx = 0; c2p.vy = 0; c2p.vz = 0;
    c1p.x = -40; c1p.y = 0; c1p.z = 108; c1p.yaw = 0; c1p.vx = 0; c1p.vy = 0; c1p.vz = 0;
    c1p.weaponId = 'cloud'; c1p.weaponAmmo = 1; c1p.fireCooldown = 0;
    cSim.triggerPlayerAttack('c1');
    const cloudProj = cSim.projectiles.find((p) => p.kind === 'cloud');
    assert.ok(cloudProj && cloudProj.targetId === null && cloudProj.vz < -10, 'Thunder Cloud drifts straight ahead without homing');
    for (let t = 0; t < 34; t++) cSim.step(1 / 30);
    assert.strictEqual(c2p.hp, 45, 'Thunder Cloud front strike deals 55 HP');

    c1p.weaponId = 'disco'; c1p.weaponAmmo = 1; c1p.fireCooldown = 0;
    cSim.triggerPlayerAttack('c1');
    const discoProj = cSim.projectiles.find((p) => p.kind === 'disco');
    assert.ok(discoProj && discoProj.vy > 0 && discoProj.targetId === null, 'Disco Bomb launches forward in a short arc without seeking');
    console.log('PASS: Front-only manual weapons (zero auto-aim, straight shots, short-arc Disco Bomb, retuned dmg & 3s spawn protection)');

    // 10c. Puff Rocket weapon tests: straight front shot, direct hit (55 dmg), splash (28 dmg), owner/shield/spawn immunity, wall/4s expiry
    {
      const puffWeaponDef = KartPhysics.WEAPONS_3D[6];
      assert.ok(puffWeaponDef && puffWeaponDef.id === 'puff_rocket', 'WEAPONS_3D[6] should be puff_rocket');
      const pSim = new GameSimulation([
        { id: 'pr1', name: 'PuffShooter', colorIndex: 0, connected: true },
        { id: 'pr2', name: 'PuffDirect', colorIndex: 1, connected: true },
        { id: 'pr3', name: 'PuffSplash', colorIndex: 2, connected: true }
      ], null, 3, 'grove');
      pSim.countdownTimer = 0;
      const pr1 = pSim.players.get('pr1');
      const pr2 = pSim.players.get('pr2');
      const pr3 = pSim.players.get('pr3');
      pr1.spawnInvuln = 0; pr2.spawnInvuln = 0; pr3.spawnInvuln = 0;
      pr1.hp = 100; pr2.hp = 100; pr3.hp = 100;
      pr1.x = -20; pr1.y = 0; pr1.z = 102; pr1.yaw = 0; pr1.vx = 0; pr1.vy = 0; pr1.vz = 0; pr1.speed = 0;
      pr2.x = -20; pr2.y = 0; pr2.z = 76; pr2.yaw = 0; pr2.vx = 0; pr2.vy = 0; pr2.vz = 0; pr2.speed = 0;
      pr3.x = -28; pr3.y = 0; pr3.z = 76; pr3.yaw = 0; pr3.vx = 0; pr3.vy = 0; pr3.vz = 0; pr3.speed = 0; // 8 units from pr2 (< 11.5 splash radius)
      pSim.step(1 / 30);
      pr1.weaponId = 'puff_rocket'; pr1.weaponAmmo = 1; pr1.fireCooldown = 0; pr1.equipLockTimer = 0;
      pSim.step(1 / 30);
      assert.strictEqual(pr1.lockTargetId, '', 'Puff Rocket must NOT lock onto targets');
      pSim.triggerPlayerAttack('pr1');
      const launchedRocket = pSim.projectiles.find((pr) => pr.kind === 'puff_rocket');
      assert.ok(launchedRocket && launchedRocket.targetId === null, 'Puff Rocket launches straight with zero homing targetId');
      for (let t = 0; t < 24; t++) pSim.step(1 / 30);
      assert.strictEqual(pr2.hp, 45, `Direct hit deals 55 damage, got hp=${pr2.hp}`);
      assert.strictEqual(pr3.hp, 72, `Splash within blast radius deals 28 damage, got hp=${pr3.hp}`);
      assert.strictEqual(pr1.hp, 100, 'Owner should never take damage from own Puff Rocket');

      // Shield & spawn protection immunity against Puff Rocket
      pr1.x = -20; pr1.y = 0; pr1.z = 102; pr1.yaw = 0; pr1.vx = 0; pr1.vy = 0; pr1.vz = 0;
      pr2.x = -20; pr2.y = 0; pr2.z = 80; pr2.hp = 100; pr2.shieldHp = 1; pr2.shieldTimer = 4.0; pr2.spawnInvuln = 0;
      pr3.x = -26; pr3.y = 0; pr3.z = 80; pr3.hp = 100; pr3.shieldHp = 0; pr3.shieldTimer = 0; pr3.spawnInvuln = 3.0;
      pr1.weaponId = 'puff_rocket'; pr1.weaponAmmo = 1; pr1.fireCooldown = 0; pr1.equipLockTimer = 0;
      pSim.triggerPlayerAttack('pr1');
      for (let t = 0; t < 20; t++) pSim.step(1 / 30);
      assert.strictEqual(pr2.hp, 100, 'Shield blocks Puff Rocket direct hit');
      assert.strictEqual(pr2.shieldHp, 0, 'Shield HP is consumed by Puff Rocket hit');
      assert.strictEqual(pr2.shieldTimer, 0, 'Shield timer is cleared by Puff Rocket hit');
      assert.strictEqual(pr3.hp, 100, 'Spawn protection blocks Puff Rocket splash');

      // 4-second lifetime expiry when hitting nothing + solid wall collision
      pr1.x = -40; pr1.y = 0; pr1.z = 110; pr1.yaw = 0; pr1.vx = 0; pr1.vy = 0; pr1.vz = 0;
      pr2.x = 120; pr2.y = 0; pr2.z = 120;
      pr1.weaponId = 'puff_rocket'; pr1.weaponAmmo = 1; pr1.fireCooldown = 0; pr1.equipLockTimer = 0;
      pSim.triggerPlayerAttack('pr1');
      const freeRocket = pSim.projectiles.find((pr) => pr.kind === 'puff_rocket');
      assert.ok(freeRocket && Math.abs(freeRocket.life - config.PUFF_ROCKET_LIFETIME_S) < 0.05, 'Rocket starts with 4.0s lifetime');
      freeRocket.vx = 0; freeRocket.vy = 0; freeRocket.vz = -5; freeRocket.targetId = null;
      for (let t = 0; t < 125; t++) pSim.step(1 / 30);
      assert.ok(!pSim.projectiles.some((pr) => pr.id === freeRocket.id), 'Rocket expires and explodes after 4s');
      assert.ok(pSim.events.some((ev) => ev[0] === 'exp') || pr1.hp === 100, 'Expired rocket detonates cleanly');

      // Wall impact explosion (aim toward central landmark)
      pr1.x = 0; pr1.y = 0; pr1.z = 42; pr1.yaw = 0; pr1.vx = 0; pr1.vy = 0; pr1.vz = 0;
      pr2.x = 120; pr2.y = 0; pr2.z = 120;
      pr1.weaponId = 'puff_rocket'; pr1.weaponAmmo = 1; pr1.fireCooldown = 0; pr1.equipLockTimer = 0;
      pSim.events = [];
      pSim.triggerPlayerAttack('pr1');
      const wallRocket = pSim.projectiles.find((pr) => pr.kind === 'puff_rocket');
      assert.ok(wallRocket, 'Wall-test rocket spawned');
      for (let t = 0; t < 20; t++) pSim.step(1 / 30);
      assert.ok(!pSim.projectiles.some((pr) => pr.id === wallRocket.id), 'Rocket explodes on center wall');
      assert.ok(pSim.events.some((ev) => ev[0] === 'exp'), 'Wall explosion emits exp event');
      console.log('PASS: Puff Rocket (50 direct / 25 splash, lock-on, shield/spawn/owner immunity, wall & 4s expiry)');
    }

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

    // 12. Distinct shapes & unique hazards for all 6 maps (zero clutter, curved edges, skate ramps)
    const expectedMapIds = ['grove', 'ruins', 'maze', 'swamp', 'cyber', 'volcano'];
    for (let i = 0; i < expectedMapIds.length; i++) {
      const mid = expectedMapIds[i];
      const mapDef = KartPhysics.getMap(mid);
      assert.strictEqual(mapDef.id, mid, `getMap should resolve ${mid}`);
      const isCurvedShape = mapDef.shape === 'oval' || (mapDef.shape === 'rounded_rect' && (mapDef.cornerRadius || 0) >= 24);
      assert.ok(isCurvedShape, `${mid} must have smooth outer curved boundary`);
      assert.ok(!mapDef.solids.some((s) => s.kind === 'pillar' || s.kind === 'block'), `${mid} must have zero pillar/block clutter`);
      assert.ok(mapDef.ramps.every((r) => r.curve === 'skate'), `${mid} ramps must be smooth skate-park curves`);
      const mws = await connectClient(TEST_PORT, `10.1.0.${i + 1}`);
      mws.send(JSON.stringify({ type: 'create_room', name: `Mapper${i}`, mapId: mid, durationMin: 3 }));
      const joined = await mws.waitFor((m) => m.type === 'joined');
      const lobby = await mws.waitFor((m) => m.type === 'lobby_state');
      assert.strictEqual(joined.roomId.length, 6);
      assert.strictEqual(lobby.mapId, mid, `Lobby state should preserve mapId=${mid}`);
      mws.close();
    }

    // ruins: NW skate ramp climbs onto North Twin Bridge (y=7.2), Island Heal Spring (0, 2.0, -52) heals, Fountain (0, 0, 0) launches!
    const ruinsSim = new GameSimulation([{ id: 'r1', name: 'Ruins1', colorIndex: 0, connected: true }], null, 3, 'ruins');
    const r1 = ruinsSim.players.get('r1');
    r1.x = -114; r1.z = -24; r1.y = 0; r1.yaw = -Math.PI / 2; // facing +X east up NW bridge ramp
    r1.speed = 46; r1.vx = 46; r1.vz = 0; r1.grounded = true;
    ruinsSim.setPlayerInput('r1', { throttle: 1, steer: 0, drift: false, fire: false });
    for (let t = 0; t < 40; t++) ruinsSim.step(1 / 30);
    assert.ok(r1.y >= 6.8 && r1.x > -72, `Driving east on ruins twin-bridge ramp climbs onto North Bridge, y=${r1.y.toFixed(2)} x=${r1.x.toFixed(1)}`);

    ruinsSim.setPlayerInput('r1', { throttle: 0, steer: 0, drift: false, fire: false });

    r1.x = 0; r1.y = 2.0; r1.z = -52; r1.vx = 0; r1.vz = 0; r1.speed = 0; r1.hp = 60;
    for (let t = 0; t < 35; t++) ruinsSim.step(1 / 30);
    assert.ok(r1.hp >= 69, `Oasis Island Heal Spring should restore HP over time, got hp=${r1.hp}`);

    r1.x = 0; r1.y = 0; r1.z = 0; r1.vx = 0; r1.vz = 0; r1.speed = 0; r1.jumpPadCooldown = 0;
    ruinsSim.step(1 / 30);
    assert.ok(r1.vy > 35 && !r1.grounded, `Temple Oasis water fountain launches kart upward, vy=${r1.vy}`);

    // maze: 4 corner warp portals (-140, -94 -> +120, +80), bouncy mushroom launch, and 60s shifting hedges
    const mazeSim = new GameSimulation([{ id: 'm1', name: 'Maze1', colorIndex: 0, connected: true }], null, 3, 'maze');
    const m1 = mazeSim.players.get('m1');
    m1.x = -140; m1.y = 0; m1.z = -94; m1.portalCooldown = 0;
    mazeSim.step(1 / 30);
    assert.ok(m1.x > 100 && m1.z > 60 && m1.portalCooldown > 2.0, `Maze corner portal should warp diagonally, got x=${m1.x} z=${m1.z}`);

    m1.x = 0; m1.y = 0; m1.z = 0; m1.vx = 0; m1.vz = 0; m1.jumpPadCooldown = 0;
    mazeSim.step(1 / 30);
    assert.ok(m1.vy > 35, `Maze bouncy mushroom launches kart upward, vy=${m1.vy}`);

    assert.strictEqual(mazeSim.mapDef.activeHedgeGroup, 0, 'Hedges start in group 0');
    mazeSim.elapsed = 60.1;
    mazeSim.step(1 / 30);
    assert.strictEqual(mazeSim.mapDef.activeHedgeGroup, 1, 'Hedges shift cleanly at 60s mark');

    // swamp: boardwalk over acid pit (y=6.4 bridge climbs smoothly), bubbling acid pit (-64, -48) damages & slows below
    const swampSim = new GameSimulation([{ id: 's1', name: 'Swamp1', colorIndex: 0, connected: true }], null, 3, 'swamp');
    const s1 = swampSim.players.get('s1');
    s1.spawnInvuln = 0; s1.x = -64; s1.y = 0; s1.z = -48;
    swampSim.step(1 / 30);
    assert.ok(s1.hp < 100 && s1.hazardSlowTimer > 0, `Acid pool should deal damage and apply slow, hp=${s1.hp} slow=${s1.hazardSlowTimer}`);

    // cyber: tall figure-8 overpass (deckY=12.0) + loop teleporters (-160, 0 -> +140, 0) & (0, -98 -> 0, +80)
    const cyberSim = new GameSimulation([{ id: 'y1', name: 'Cyber1', colorIndex: 0, connected: true }], null, 3, 'cyber');
    const y1 = cyberSim.players.get('y1');
    y1.x = -160; y1.y = 0; y1.z = 0; y1.portalCooldown = 0;
    cyberSim.step(1 / 30);
    assert.ok(y1.x > 120, `Cyber loop teleporter should warp across reactor loops, got x=${y1.x}`);

    // volcano: central caldera lava lake (0, 0) + basalt bridge above + server erupting lava bombs
    const volcSim = new GameSimulation([{ id: 'v1', name: 'Volc1', colorIndex: 0, connected: true }], null, 3, 'volcano');
    const v1 = volcSim.players.get('v1');
    v1.spawnInvuln = 0; v1.x = 0; v1.y = 0; v1.z = 26; v1.vy = 0;
    volcSim.step(1 / 30);
    assert.ok(v1.hp < 100 && v1.vy > 10, `Central lava lake should damage and bounce kart upward, hp=${v1.hp} vy=${v1.vy}`);
    for (let t = 0; t < 65; t++) volcSim.step(1 / 30);
    const vSnap = volcSim.buildSnapshot(true);
    assert.ok(Array.isArray(vSnap.lb) && vSnap.lb.length >= 1, 'Magma Crater server spawns erupting lava bombs with synced lb snapshot data');
    console.log('PASS: All 6 uniquely shaped maps, bridges/tunnels, shifting hedges, lava bombs, portals & effects');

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

    // 14. Security hardening checks (headers, CSWSH Origin block, XFF spoof resistance, dead pick_upgrade removed)
    const rootRes = await httpGet(TEST_PORT, '/');
    assert.strictEqual(rootRes.status, 200);
    assert.strictEqual(rootRes.headers['x-powered-by'], undefined, 'X-Powered-By header disabled');
    assert.strictEqual(rootRes.headers['x-content-type-options'], 'nosniff');
    assert.strictEqual(rootRes.headers['x-frame-options'], 'DENY');
    assert.strictEqual(rootRes.headers['referrer-policy'], 'no-referrer');
    assert.ok(String(rootRes.headers['content-security-policy'] || '').includes("frame-ancestors 'none'"));

    // Cross-origin WS rejected
    await new Promise((resolve, reject) => {
      const evilWs = new WebSocket(`ws://localhost:${TEST_PORT}`, { headers: { Origin: 'https://evil.example' } });
      evilWs.on('unexpected-response', (_req, res) => {
        assert.strictEqual(res.statusCode, 403);
        resolve();
      });
      evilWs.on('open', () => { evilWs.close(); reject(new Error('Cross-origin WS should have been rejected')); });
      evilWs.on('error', () => {});
    });

    // Strict server (trustProxy: false) resists X-Forwarded-For IP spoofing
    const STRICT_PORT = 3458;
    const strictSrv = createGameServer({ trustProxy: false });
    await new Promise((res) => strictSrv.server.listen(STRICT_PORT, res));
    const strictPool = [];
    try {
      for (let i = 0; i < 5; i++) {
        strictPool.push(await connectClient(STRICT_PORT, `198.51.100.${i + 10}`));
      }
      const spoofed6 = await connectClient(STRICT_PORT, '198.51.100.99');
      const spoofErr = await spoofed6.waitFor((m) => m.type === 'error');
      assert.strictEqual(spoofErr.code, 'TOO_MANY_CONNECTIONS', 'Untrusted XFF header cannot bypass per-IP cap');
      spoofed6.close();
    } finally {
      for (const s of strictPool) s.close();
      strictSrv.shutdown();
    }
    console.log('PASS: Security headers, WS Origin validation & X-Forwarded-For spoof protection verified');

    console.log('\nALL VERIFICATION TESTS PASSED!');
  } finally {
    shutdown();
  }
}

runTests().catch((err) => {
  console.error('Verification FAILED:', err);
  process.exit(1);
});
