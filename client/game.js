// Main client controller for Puff & Pass:
// UI state, lobby & chat, WebAudio SFX, input + touch joystick,
// client-side prediction/reconciliation, and 100ms entity interpolation.

(function () {
  const ARENA_W = 1600;
  const ARENA_H = 900;
  const WALL_MARGIN = 38;
  const PLAYER_RADIUS = 18;
  const PLAYER_BASE_SPEED = 250;
  const PLAYER_DOWNED_SPEED = 88;
  const INTERP_DELAY_MS = 100;
  const PLAYER_COLORS = ['#7fe0d0', '#ff8a3d', '#b07cff', '#ffd166', '#ff3d7f'];
  const WEAPONS = [
    { id: 'smoke', name: 'Smoke Bomb', color: '#8ef066' },
    { id: 'freeze', name: 'Frost Nova', color: '#7ae8ff' },
    { id: 'shotgun', name: 'Scatter Blaster', color: '#ffd447' },
    { id: 'sniper', name: 'Rail Lance', color: '#ff4d79' },
    { id: 'shockwave', name: 'Shock Ring', color: '#ff9f43' },
    { id: 'flamethrower', name: 'Dragon Breath', color: '#ff6b35' },
    { id: 'boomerang', name: 'Sawblade', color: '#d8b4fe' },
    { id: 'lightning', name: 'Storm Strike', color: '#fef08a' }
  ];
  const MAPS = [
    { id: 'grove', name: 'Emerald Sunburst', obstacles: [] },
    {
      id: 'ruins',
      name: 'Temple Oasis',
      obstacles: [
        { x: 340, y: 210, w: 110, h: 110 },
        { x: 1150, y: 210, w: 110, h: 110 },
        { x: 340, y: 580, w: 110, h: 110 },
        { x: 1150, y: 580, w: 110, h: 110 }
      ]
    },
    {
      id: 'maze',
      name: 'Mushroom Hedge',
      obstacles: [
        { x: 470, y: 170, w: 220, h: 46 },
        { x: 910, y: 170, w: 220, h: 46 },
        { x: 470, y: 684, w: 220, h: 46 },
        { x: 910, y: 684, w: 220, h: 46 },
        { x: 260, y: 340, w: 48, h: 220 },
        { x: 1292, y: 340, w: 48, h: 220 }
      ]
    },
    {
      id: 'swamp',
      name: 'Toxic Bayou',
      obstacles: [
        { x: 520, y: 265, w: 170, h: 46 },
        { x: 910, y: 589, w: 170, h: 46 }
      ]
    },
    {
      id: 'cyber',
      name: 'Neon Reactor',
      obstacles: [
        { x: 390, y: 335, w: 56, h: 230 },
        { x: 1154, y: 335, w: 56, h: 230 },
        { x: 670, y: 210, w: 260, h: 42 },
        { x: 670, y: 648, w: 260, h: 42 }
      ]
    },
    {
      id: 'volcano',
      name: 'Magma Crater',
      obstacles: [
        { x: 350, y: 195, w: 96, h: 96 },
        { x: 1154, y: 195, w: 96, h: 96 },
        { x: 350, y: 609, w: 96, h: 96 },
        { x: 1154, y: 609, w: 96, h: 96 }
      ]
    }
  ];

  // ---------- WebAudio Synthesizer ----------
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    unlock() {
      if (this.muted) return;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    beep(freq, endFreq, duration, type = 'sine', vol = 0.08) {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    play(kind) {
      if (this.muted) return;
      switch (kind) {
        case 'shot':
          this.beep(520, 260, 0.06, 'triangle', 0.045);
          break;
        case 'hit':
          this.beep(220, 120, 0.05, 'square', 0.03);
          break;
        case 'kill':
          this.beep(320, 620, 0.1, 'triangle', 0.065);
          break;
        case 'bossKill':
          this.beep(180, 65, 0.35, 'sawtooth', 0.11);
          break;
        case 'pickup':
          this.beep(560, 880, 0.12, 'sine', 0.075);
          break;
        case 'hurt':
          this.beep(160, 75, 0.16, 'sawtooth', 0.09);
          break;
        case 'revive':
          this.beep(400, 780, 0.22, 'sine', 0.085);
          break;
        case 'upgrade':
          this.beep(480, 960, 0.18, 'triangle', 0.08);
          break;
      }
    }
  }

  // ---------- DOM References ----------
  const els = {
    connBanner: document.getElementById('conn-banner'),
    screenHome: document.getElementById('screen-home'),
    screenLobby: document.getElementById('screen-lobby'),
    screenGame: document.getElementById('screen-game'),

    playerName: document.getElementById('player-name'),
    homeTimeGrid: document.getElementById('home-time-grid'),
    homeMapGrid: document.getElementById('home-map-grid'),
    btnCreate: document.getElementById('btn-create'),
    joinRoomId: document.getElementById('join-room-id'),
    btnJoin: document.getElementById('btn-join'),
    homeError: document.getElementById('home-error'),

    lobbyRoomId: document.getElementById('lobby-room-id'),
    lobbyMap: document.getElementById('lobby-map'),
    lobbyTime: document.getElementById('lobby-time'),
    lobbyCount: document.getElementById('lobby-count'),
    btnCopyId: document.getElementById('btn-copy-id'),
    btnCopyLink: document.getElementById('btn-copy-link'),
    lobbyNotice: document.getElementById('lobby-notice'),
    lobbyPlayers: document.getElementById('lobby-players'),
    chatLog: document.getElementById('chat-log'),
    chatForm: document.getElementById('chat-form'),
    chatInput: document.getElementById('chat-input'),
    btnLeaveLobby: document.getElementById('btn-leave-lobby'),
    btnReady: document.getElementById('btn-ready'),
    btnStart: document.getElementById('btn-start'),

    canvasStage: document.getElementById('canvas-stage'),
    canvas: document.getElementById('game-canvas'),
    hudHpFill: document.getElementById('hud-hp-fill'),
    hudHpText: document.getElementById('hud-hp-text'),
    hudShields: document.getElementById('hud-shields'),
    hudTeammates: document.getElementById('hud-teammates'),
    hudWave: document.getElementById('hud-wave'),
    hudTimer: document.getElementById('hud-timer'),
    hudKills: document.getElementById('hud-kills'),
    hudPing: document.getElementById('hud-ping'),
    btnLeaveGame: document.getElementById('btn-leave-game'),
    btnMute: document.getElementById('btn-mute'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    iconSoundOn: document.getElementById('icon-sound-on'),
    iconSoundOff: document.getElementById('icon-sound-off'),
    btnAttack: document.getElementById('btn-attack'),
    attackBtnName: document.getElementById('attack-btn-name'),
    attackBtnCd: document.getElementById('attack-btn-cd'),

    touchJoystick: document.getElementById('touch-joystick'),
    joystickBase: document.getElementById('joystick-base'),
    joystickKnob: document.getElementById('joystick-knob'),

    overlayUpgrade: document.getElementById('overlay-upgrade'),
    upgradeTimer: document.getElementById('upgrade-timer'),
    upgradeWaiting: document.getElementById('upgrade-waiting'),
    upgradeCards: document.getElementById('upgrade-cards'),

    overlayGameover: document.getElementById('overlay-gameover'),
    goTitle: document.getElementById('go-title'),
    goWave: document.getElementById('go-wave'),
    goKills: document.getElementById('go-kills'),
    goBestWave: document.getElementById('go-best-wave'),
    goStatsBody: document.getElementById('go-stats-body'),
    btnLeaveGameover: document.getElementById('btn-leave-gameover'),
    btnPlayAgain: document.getElementById('btn-play-again')
  };

  // ---------- Application State ----------
  const sfx = new SoundFX();
  const renderer = new window.EmberRenderer(els.canvas);

  const state = {
    screen: 'home',
    selectedGameTime: 6,
    selectedMap: 'grove',
    activeObstacles: [],
    roomId: null,
    playerId: null,
    hostId: null,
    lobbyPlayers: [],

    // Active game client state
    snapshots: [], // [{ recvTime, data }]
    localPred: {
      initialized: false,
      x: ARENA_W / 2,
      y: ARENA_H / 2,
      speedMult: 1,
      downed: false,
      frozen: false,
      errX: 0,
      errY: 0,
      pendingInputs: []
    },
    lastWaveSeen: 0,
    waveBannerStartMs: 0,
    lastPhaseSeen: 'playing',
    upgradePickedLocal: false,
    currentCards: [],

    // Keyboard & Touch input
    keys: new Set(),
    touchJoy: {
      active: false,
      touchId: null,
      originX: 0,
      originY: 0,
      dx: 0,
      dy: 0
    }
  };

  function createCrownSvg() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M3 18h18v2H3v-2zm0-2L2 7l5.5 4L12 4l4.5 7L22 7l-1 9H3z');
    path.setAttribute('fill', 'currentColor');
    svg.appendChild(path);
    return svg;
  }

  function createDownedSvg() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M12 3a7 7 0 0 0-7 7v8l2.5-1.8L10 18l2-1.8L14 18l2.5-1.8L19 18v-8a7 7 0 0 0-7-7zm-2.5 8a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6zm5 0a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6z');
    path.setAttribute('fill', 'currentColor');
    svg.appendChild(path);
    return svg;
  }

  function updateMuteIcons(muted) {
    els.iconSoundOn.classList.toggle('hidden', muted);
    els.iconSoundOff.classList.toggle('hidden', !muted);
  }

  const isTouchDevice = () => (
    document.body.classList.contains('is-touch') ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
  );

  if (isTouchDevice()) {
    document.body.classList.add('is-touch');
  }

  function resetTouchJoystickRest() {
    els.joystickKnob.style.transform = 'translate(0px, 0px)';
    if (document.body.classList.contains('is-touch')) {
      els.joystickBase.style.left = '';
      els.joystickBase.style.top = '';
      els.joystickBase.classList.add('rest');
      els.touchJoystick.classList.remove('hidden');
    } else {
      els.touchJoystick.classList.add('hidden');
    }
  }

  function showScreen(name) {
    state.screen = name;
    els.screenHome.classList.toggle('active', name === 'home');
    els.screenLobby.classList.toggle('active', name === 'lobby');
    els.screenGame.classList.toggle('active', name === 'game');
    if (name === 'game') {
      renderer.resize();
      resetTouchJoystickRest();
    }
  }

  function setConnBanner(text, isError) {
    if (!text) {
      els.connBanner.classList.add('hidden');
      els.connBanner.textContent = '';
      return;
    }
    els.connBanner.textContent = text;
    els.connBanner.classList.toggle('error', Boolean(isError));
    els.connBanner.classList.remove('hidden');
  }

  function sanitizeNameInput(raw) {
    return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 14);
  }

  function appendChatLine(author, text, colorHex, isSystem) {
    const line = document.createElement('div');
    line.className = isSystem ? 'chat-line system' : 'chat-line';
    if (isSystem) {
      line.textContent = text;
    } else {
      const nameSpan = document.createElement('span');
      nameSpan.className = 'chat-author';
      nameSpan.style.color = colorHex;
      nameSpan.textContent = `${author}:`;
      const msgSpan = document.createElement('span');
      msgSpan.textContent = text;
      line.appendChild(nameSpan);
      line.appendChild(msgSpan);
    }
    els.chatLog.appendChild(line);
    els.chatLog.scrollTop = els.chatLog.scrollHeight;
  }

  function resolveClientObstacles(pos, radius) {
    for (const r of state.activeObstacles) {
      const cx = Math.max(r.x, Math.min(r.x + r.w, pos.x));
      const cy = Math.max(r.y, Math.min(r.y + r.h, pos.y));
      const dx = pos.x - cx;
      const dy = pos.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < radius * radius) {
        const d = Math.sqrt(d2);
        if (d > 0.001) {
          pos.x = cx + (dx / d) * radius;
          pos.y = cy + (dy / d) * radius;
        }
      }
    }
  }

  function renderLobby(msg) {
    state.roomId = msg.roomId;
    state.hostId = msg.hostId;
    state.lobbyPlayers = msg.players;

    const mapObj = MAPS.find((m) => m.id === msg.mapId) || MAPS[0];
    els.lobbyRoomId.textContent = msg.roomId;
    els.lobbyMap.textContent = mapObj.name;
    els.lobbyTime.textContent = `${msg.gameTimeMinutes || 6} min`;
    els.lobbyCount.textContent = `${msg.players.length} / ${msg.maxPlayers}`;
    if (msg.notice) {
      els.lobbyNotice.textContent = msg.notice;
    }

    // Rebuild player list safely with textContent
    els.lobbyPlayers.textContent = '';
    let localPlayer = null;
    let allReady = msg.players.length >= 1;

    for (const p of msg.players) {
      if (p.id === state.playerId) localPlayer = p;
      if (!p.ready) allReady = false;

      const li = document.createElement('li');
      li.className = 'player-item';

      const ident = document.createElement('div');
      ident.className = 'player-ident';

      const dot = document.createElement('span');
      dot.className = 'color-dot';
      const hex = PLAYER_COLORS[p.colorIndex] || PLAYER_COLORS[0];
      dot.style.backgroundColor = hex;
      dot.style.color = hex;

      const nameEl = document.createElement('span');
      nameEl.className = 'player-name';
      nameEl.textContent = p.id === state.playerId ? `${p.name} (You)` : p.name;

      ident.appendChild(dot);
      ident.appendChild(nameEl);

      if (p.isHost) {
        const crown = document.createElement('span');
        crown.className = 'host-crown';
        crown.title = 'Host';
        crown.appendChild(createCrownSvg());
        ident.appendChild(crown);
      }

      const badge = document.createElement('span');
      badge.className = p.ready ? 'ready-badge ready' : 'ready-badge';
      badge.textContent = p.ready ? 'Ready' : 'Not Ready';

      li.appendChild(ident);
      li.appendChild(badge);
      els.lobbyPlayers.appendChild(li);
    }

    const isReady = Boolean(localPlayer && localPlayer.ready);
    els.btnReady.textContent = isReady ? 'Unready' : 'Ready';
    els.btnReady.classList.toggle('btn-ready', isReady);

    const isHost = state.playerId === state.hostId;
    els.btnStart.classList.toggle('hidden', !isHost);
    els.btnStart.disabled = !allReady;
  }

  function showUpgradeCards(cards) {
    state.upgradePickedLocal = false;
    state.currentCards = cards;
    els.upgradeCards.textContent = '';

    cards.forEach((card, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `upgrade-card rarity-${card.rarity}`;

      const rar = document.createElement('span');
      rar.className = 'upgrade-rarity';
      rar.style.color = card.rarityColor;
      rar.textContent = card.rarityLabel;

      const title = document.createElement('span');
      title.className = 'upgrade-title';
      title.textContent = card.name;

      const desc = document.createElement('span');
      desc.className = 'upgrade-desc';
      desc.textContent = card.desc;

      const hotkey = document.createElement('span');
      hotkey.className = 'upgrade-hotkey';
      hotkey.textContent = `[${i + 1}] Select`;

      btn.appendChild(rar);
      btn.appendChild(title);
      btn.appendChild(desc);
      btn.appendChild(hotkey);

      btn.addEventListener('click', () => pickUpgrade(i));
      els.upgradeCards.appendChild(btn);
    });

    els.overlayUpgrade.classList.remove('hidden');
  }

  function pickUpgrade(choiceIndex) {
    if (state.upgradePickedLocal) return;
    if (choiceIndex < 0 || choiceIndex >= state.currentCards.length) return;
    state.upgradePickedLocal = true;
    sfx.play('upgrade');
    net.send({ type: 'pick_upgrade', choiceIndex });

    const buttons = els.upgradeCards.querySelectorAll('button');
    buttons.forEach((b, idx) => {
      b.disabled = true;
      if (idx === choiceIndex) {
        b.style.boxShadow = '0 0 24px rgba(255, 138, 61, 0.65)';
      }
    });
  }

  function showGameOver(msg) {
    state.hostId = msg.hostId;
    els.overlayUpgrade.classList.add('hidden');
    els.goTitle.textContent = msg.reason === 'time_up' ? "TIME'S UP — MATCH COMPLETE" : 'SQUAD WIPED';
    els.goWave.textContent = String(msg.wave);
    els.goKills.textContent = String(msg.teamKills);
    els.goBestWave.textContent = String(msg.bestWave);

    els.goStatsBody.textContent = '';
    for (const s of msg.stats) {
      const tr = document.createElement('tr');

      const tdName = document.createElement('td');
      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.display = 'inline-block';
      dot.style.marginRight = '8px';
      dot.style.backgroundColor = PLAYER_COLORS[s.colorIndex] || PLAYER_COLORS[0];
      const txt = document.createElement('span');
      txt.textContent = s.name;
      tdName.appendChild(dot);
      tdName.appendChild(txt);

      const tdKills = document.createElement('td');
      tdKills.textContent = String(s.kills);

      const tdDmg = document.createElement('td');
      tdDmg.textContent = String(s.damageDealt);

      const tdRev = document.createElement('td');
      tdRev.textContent = String(s.revives);

      tr.appendChild(tdName);
      tr.appendChild(tdKills);
      tr.appendChild(tdDmg);
      tr.appendChild(tdRev);
      els.goStatsBody.appendChild(tr);
    }

    const isHost = state.playerId === state.hostId;
    els.btnPlayAgain.classList.toggle('hidden', !isHost);
    els.overlayGameover.classList.remove('hidden');
  }

  function resetMatchClientState() {
    state.snapshots = [];
    state.localPred.initialized = false;
    state.localPred.pendingInputs = [];
    state.localPred.errX = 0;
    state.localPred.errY = 0;
    state.lastWaveSeen = 0;
    state.waveBannerStartMs = 0;
    state.lastPhaseSeen = 'playing';
    state.upgradePickedLocal = false;
    state.currentCards = [];
    renderer.particles = [];
    renderer.floatingTexts = [];
    renderer.bulletTrails.clear();
    els.overlayUpgrade.classList.add('hidden');
    els.overlayGameover.classList.add('hidden');
  }

  // ---------- Networking Setup ----------
  const net = new window.EmberNet({
    onStatus: (text, isErr) => setConnBanner(text, isErr),
    onPing: (rtt) => {
      els.hudPing.textContent = `${rtt} ms`;
    },
    onDisconnectToMenu: () => {
      resetMatchClientState();
      showScreen('home');
    },
    onMessage: (msg) => {
      if (msg.t === 's') {
        handleSnapshot(msg);
        return;
      }

      switch (msg.type) {
        case 'joined':
          state.roomId = msg.roomId;
          state.playerId = msg.playerId;
          els.homeError.textContent = '';
          if (msg.state === 'lobby') {
            els.chatLog.textContent = '';
            els.lobbyNotice.textContent = '';
            net.setInActiveMatch(false);
            showScreen('lobby');
          } else {
            net.setInActiveMatch(true);
            showScreen('game');
          }
          break;

        case 'join_error':
          els.homeError.textContent = msg.message || 'Could not join room';
          net.disconnect();
          showScreen('home');
          break;

        case 'reconnect_failed':
          net.setInActiveMatch(false);
          resetMatchClientState();
          els.homeError.textContent = msg.message || 'Session expired';
          showScreen('home');
          break;

        case 'left_room':
          net.disconnect();
          resetMatchClientState();
          showScreen('home');
          break;

        case 'lobby_state':
          renderLobby(msg);
          break;

        case 'chat':
          appendChatLine(
            msg.name,
            msg.text,
            PLAYER_COLORS[msg.colorIndex] || PLAYER_COLORS[0],
            false
          );
          break;

        case 'chat_rate_limit':
          appendChatLine('', 'Slow down — max 1 chat message per second.', '', true);
          break;

        case 'system_notice':
          if (msg.hostId) state.hostId = msg.hostId;
          if (state.screen === 'lobby') {
            els.lobbyNotice.textContent = msg.message;
            appendChatLine('', msg.message, '', true);
          } else {
            renderer.spawnFloatingText(ARENA_W / 2, 110, msg.message, '#ffd166', 16);
          }
          break;

        case 'game_started': {
          state.hostId = msg.hostId;
          const mapObj = MAPS.find((m) => m.id === msg.mapId) || MAPS[0];
          state.activeObstacles = mapObj.obstacles;
          renderer.setMap(mapObj.id);
          net.setInActiveMatch(true);
          resetMatchClientState();
          showScreen('game');
          break;
        }

        case 'upgrade_offer':
          showUpgradeCards(msg.cards || []);
          break;

        case 'gameover':
          showGameOver(msg);
          break;

        case 'return_lobby':
          net.setInActiveMatch(false);
          resetMatchClientState();
          els.chatLog.textContent = '';
          showScreen('lobby');
          break;

        case 'error':
          if (msg.code === 'INACTIVE' || msg.code === 'TOO_MANY_CONNECTIONS' || msg.code === 'BAD_INPUT') {
            els.homeError.textContent = msg.message;
            net.setInActiveMatch(false);
            resetMatchClientState();
            showScreen('home');
          }
          break;
      }
    }
  });

  // ---------- Snapshot & Reconciliation ----------
  function handleSnapshot(snap) {
    const now = performance.now();
    state.snapshots.push({ recvTime: now, data: snap });
    if (state.snapshots.length > 20) {
      state.snapshots.shift();
    }

    // Sync map layout if reconnected or updated
    if (typeof snap.mp === 'number' && MAPS[snap.mp]) {
      state.activeObstacles = MAPS[snap.mp].obstacles;
      renderer.setMap(snap.mp);
    }

    // Wave banner tracking
    if (snap.w !== state.lastWaveSeen) {
      state.lastWaveSeen = snap.w;
      state.waveBannerStartMs = now;
    }

    // Phase transition UI sync
    if (snap.ph !== state.lastPhaseSeen) {
      state.lastPhaseSeen = snap.ph;
      if (snap.ph === 'playing') {
        els.overlayUpgrade.classList.add('hidden');
        els.overlayGameover.classList.add('hidden');
      }
    }

    if (snap.ph === 'upgrade') {
      els.upgradeTimer.textContent = `${snap.ut}s`;
      els.upgradeWaiting.textContent = snap.wf && snap.wf.length > 0
        ? `Waiting for: ${snap.wf.join(', ')}`
        : 'Starting next wave...';
    }

    // Process authoritative game events for particles, floating text, shake & SFX
    if (snap.ev && snap.ev.length > 0) {
      for (const ev of snap.ev) {
        const kind = ev[0];
        if (kind === 'dmg') {
          const [, x, y, amt, isExp] = ev;
          renderer.spawnFloatingText(x, y, `-${amt}`, isExp ? '#ff8a3d' : '#fff2d6', isExp ? 17 : 14);
          renderer.spawnParticles(x, y, '#ffae52', 3, 110, 2.5);
          sfx.play('hit');
        } else if (kind === 'kill') {
          const [, x, y, isBoss, cIdx] = ev;
          const col = PLAYER_COLORS[cIdx] || '#ff8a3d';
          if (isBoss) {
            renderer.spawnParticles(x, y, '#ff3d7f', 42, 320, 6);
            renderer.spawnParticles(x, y, '#ffd166', 24, 240, 4.5);
            renderer.addShake(16);
            sfx.play('bossKill');
          } else {
            renderer.spawnParticles(x, y, col, 12, 180, 3.5);
            sfx.play('kill');
          }
        } else if (kind === 'exp') {
          const [, x, y] = ev;
          renderer.spawnParticles(x, y, '#ff6a2b', 24, 260, 5);
        } else if (kind === 'hurt') {
          const [, pid] = ev;
          if (pid === state.playerId) {
            renderer.addShake(9);
            sfx.play('hurt');
          }
        } else if (kind === 'shd') {
          const [, pid] = ev;
          if (pid === state.playerId) {
            sfx.play('hit');
          }
        } else if (kind === 'rev') {
          const [, , x, y] = ev;
          renderer.spawnParticles(x, y, '#5ce6a0', 22, 200, 4);
          renderer.spawnFloatingText(x, y - 16, 'REVIVED!', '#5ce6a0', 16);
          sfx.play('revive');
        } else if (kind === 'heal') {
          const [, x, y] = ev;
          renderer.spawnParticles(x, y, '#ff3d7f', 10, 130, 3.5);
          renderer.spawnFloatingText(x, y, '+14', '#ff75a8', 15);
          sfx.play('pickup');
        } else if (kind === 'shot') {
          const [, pid] = ev;
          if (pid === state.playerId) sfx.play('shot');
        } else if (kind === 'smoke') {
          const [, x, y] = ev;
          renderer.spawnParticles(x, y, '#8ef066', 18, 220, 5);
          sfx.play('upgrade');
        } else if (kind === 'freeze') {
          const [, x, y] = ev;
          renderer.spawnParticles(x, y, '#7ae8ff', 28, 260, 4.5);
          renderer.spawnFloatingText(x, y - 22, 'FROST NOVA!', '#8be9ff', 16);
          sfx.play('revive');
        } else if (kind === 'pvp') {
          const [, killerName, victimName, x, y] = ev;
          renderer.spawnParticles(x, y, '#ff4d79', 20, 210, 4.5);
          renderer.spawnFloatingText(x, y - 26, `${killerName} downed ${victimName}!`, '#ffd447', 15);
          sfx.play('kill');
        } else if (kind === 'wpick') {
          const [, pid, x, y, wIdx] = ev;
          const wInfo = WEAPONS[wIdx] || WEAPONS[0];
          renderer.spawnParticles(x, y, wInfo.color, 18, 190, 4);
          renderer.spawnFloatingText(x, y - 16, `+${wInfo.name}!`, wInfo.color, 15);
          if (pid === state.playerId) sfx.play('upgrade');
        } else if (kind === 'bolt') {
          const [, x, y] = ev;
          renderer.spawnParticles(x, y, '#fef08a', 20, 240, 4);
          sfx.play('hit');
        } else if (kind === 'wave_clear') {
          const [, clearedWave] = ev;
          renderer.spawnFloatingText(ARENA_W / 2, 125, `WAVE ${clearedWave} CLEARED! +25% HP`, '#86f257', 18);
          sfx.play('pickup');
        } else if (kind === 'portal') {
          const [, x1, y1, x2, y2] = ev;
          renderer.spawnParticles(x1, y1, '#c084fc', 16, 190, 4);
          renderer.spawnParticles(x2, y2, '#c084fc', 20, 220, 4.5);
          renderer.spawnFloatingText(x2, y2 - 20, 'WARP!', '#e9d5ff', 14);
          sfx.play('revive');
        }
      }
    }

    // Reconcile local player prediction with server authoritative state
    const srvLocal = snap.p.find((p) => p.i === state.playerId);
    if (srvLocal) {
      state.localPred.speedMult = srvLocal.sm || 1;
      state.localPred.downed = Boolean(srvLocal.d);
      state.localPred.frozen = (srvLocal.fr || 0) > 0;

      if (!state.localPred.initialized) {
        state.localPred.initialized = true;
        state.localPred.x = srvLocal.x;
        state.localPred.y = srvLocal.y;
      } else {
        // Rewind to authoritative position, then replay unacknowledged inputs
        let rx = srvLocal.x;
        let ry = srvLocal.y;
        const ackSeq = srvLocal.sq || 0;
        const kept = [];
        const minX = WALL_MARGIN + PLAYER_RADIUS;
        const maxX = ARENA_W - WALL_MARGIN - PLAYER_RADIUS;
        const minY = WALL_MARGIN + PLAYER_RADIUS;
        const maxY = ARENA_H - WALL_MARGIN - PLAYER_RADIUS;
        const spd = srvLocal.d ? PLAYER_DOWNED_SPEED : PLAYER_BASE_SPEED * (srvLocal.sm || 1);

        for (const inp of state.localPred.pendingInputs) {
          if (inp.seq > ackSeq) {
            kept.push(inp);
            rx = Math.max(minX, Math.min(maxX, rx + inp.dx * spd * inp.dt));
            ry = Math.max(minY, Math.min(maxY, ry + inp.dy * spd * inp.dt));
            const tmp = { x: rx, y: ry };
            resolveClientObstacles(tmp, PLAYER_RADIUS);
            rx = tmp.x;
            ry = tmp.y;
          }
        }
        state.localPred.pendingInputs = kept;

        const prevDisplayX = state.localPred.x - state.localPred.errX;
        const prevDisplayY = state.localPred.y - state.localPred.errY;
        const diffX = rx - prevDisplayX;
        const diffY = ry - prevDisplayY;
        if (Math.hypot(diffX, diffY) > 70) {
          // Large correction (teleport/reconnect): snap cleanly
          state.localPred.x = rx;
          state.localPred.y = ry;
          state.localPred.errX = 0;
          state.localPred.errY = 0;
        } else {
          state.localPred.errX = diffX;
          state.localPred.errY = diffY;
          state.localPred.x = rx;
          state.localPred.y = ry;
        }
      }

      updateHUD(snap, srvLocal);
    }
  }

  function updateHUD(snap, localP) {
    const pct = Math.max(0, Math.min(100, (localP.h / Math.max(1, localP.m)) * 100));
    els.hudHpFill.style.width = `${pct}%`;
    els.hudHpText.textContent = localP.d ? 'DOWNED' : `${localP.h} / ${localP.m}`;

    els.hudWave.textContent = snap.w % 5 === 0 ? `Wave ${snap.w} (Boss)` : `Wave ${snap.w}`;
    const tl = Math.max(0, snap.tl || 0);
    const mins = String(Math.floor(tl / 60)).padStart(2, '0');
    const secs = String(tl % 60).padStart(2, '0');
    els.hudTimer.textContent = `${mins}:${secs}`;
    els.hudTimer.classList.toggle('urgent', tl <= 15);
    els.hudKills.textContent = `Kills: ${snap.tk}`;

    // Active Weapon Attack Button HUD
    const isTouch = document.body.classList.contains('is-touch');
    const wpIdx = typeof localP.wp === 'number' ? localP.wp : -1;
    const wInfo = wpIdx >= 0 ? WEAPONS[wpIdx] : null;
    els.attackBtnName.textContent = wInfo ? wInfo.name : 'No Weapon';
    if (!wInfo) {
      els.btnAttack.disabled = true;
      els.btnAttack.classList.add('cooldown');
      els.attackBtnCd.textContent = isTouch ? 'Find Drop' : 'Collect on Field';
    } else if (localP.d) {
      els.btnAttack.disabled = true;
      els.btnAttack.classList.add('cooldown');
      els.attackBtnCd.textContent = 'DOWNED';
    } else if ((localP.fr || 0) > 0) {
      els.btnAttack.disabled = true;
      els.btnAttack.classList.add('cooldown');
      els.attackBtnCd.textContent = `FROZEN ${localP.fr.toFixed(1)}s`;
    } else if ((localP.cd || 0) > 0) {
      els.btnAttack.disabled = true;
      els.btnAttack.classList.add('cooldown');
      els.attackBtnCd.textContent = `${localP.cd.toFixed(1)}s`;
    } else {
      els.btnAttack.disabled = false;
      els.btnAttack.classList.remove('cooldown');
      els.attackBtnCd.textContent = isTouch ? 'TAP ATTACK' : 'READY [Space]';
    }

    // Shield pips
    els.hudShields.textContent = '';
    for (let i = 0; i < localP.sh; i++) {
      const pip = document.createElement('span');
      pip.className = 'shield-pip';
      els.hudShields.appendChild(pip);
    }

    // Teammates panel
    els.hudTeammates.textContent = '';
    for (const p of snap.p) {
      if (p.i === state.playerId) continue;
      const row = document.createElement('div');
      row.className = 'teammate-row';

      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.width = '8px';
      dot.style.height = '8px';
      dot.style.backgroundColor = PLAYER_COLORS[p.c] || PLAYER_COLORS[0];

      const name = document.createElement('span');
      name.className = 'teammate-name';
      name.textContent = p.n;

      row.appendChild(dot);
      row.appendChild(name);

      if (p.d) {
        const downTag = document.createElement('span');
        downTag.className = 'teammate-downed';
        downTag.appendChild(createDownedSvg());
        const downLabel = document.createElement('span');
        downLabel.textContent = 'Down';
        downTag.appendChild(downLabel);
        row.appendChild(downTag);
      } else {
        const track = document.createElement('div');
        track.className = 'mini-hp-track';
        const fill = document.createElement('div');
        fill.className = 'mini-hp-fill';
        fill.style.width = `${Math.max(0, Math.min(100, (p.h / Math.max(1, p.m)) * 100))}%`;
        track.appendChild(fill);
        row.appendChild(track);
      }

      els.hudTeammates.appendChild(row);
    }
  }

  // ---------- Input Handling (Keyboard + Mobile Touch Joystick) ----------
  function getMoveVector() {
    let dx = 0;
    let dy = 0;

    if (state.keys.has('KeyW') || state.keys.has('ArrowUp')) dy -= 1;
    if (state.keys.has('KeyS') || state.keys.has('ArrowDown')) dy += 1;
    if (state.keys.has('KeyA') || state.keys.has('ArrowLeft')) dx -= 1;
    if (state.keys.has('KeyD') || state.keys.has('ArrowRight')) dx += 1;

    if (state.touchJoy.active) {
      dx += state.touchJoy.dx;
      dy += state.touchJoy.dy;
    }

    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    return { dx, dy };
  }

  function triggerAttack(aimX = null, aimY = null) {
    if (state.screen !== 'game') return;
    if (!els.overlayUpgrade.classList.contains('hidden')) return;
    if (!els.overlayGameover.classList.contains('hidden')) return;
    sfx.unlock();
    if (aimX !== null && aimY !== null) {
      net.send({ type: 'attack', ax: aimX, ay: aimY });
    } else {
      net.send({ type: 'attack' });
    }
  }

  window.addEventListener('keydown', (e) => {
    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    const typing = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

    if (!typing && e.code === 'KeyM') {
      const muted = sfx.toggleMute();
      updateMuteIcons(muted);
      return;
    }

    if (state.screen === 'game') {
      sfx.unlock();
      if (!els.overlayUpgrade.classList.contains('hidden')) {
        if (e.key === '1') pickUpgrade(0);
        if (e.key === '2') pickUpgrade(1);
        if (e.key === '3') pickUpgrade(2);
      }
      if (!typing && e.code === 'Space') {
        e.preventDefault();
        triggerAttack();
      }
      if (!typing) {
        state.keys.add(e.code);
      }
    }
  });

  els.btnAttack.addEventListener('touchstart', (e) => {
    document.body.classList.add('is-touch');
    e.stopPropagation();
    e.preventDefault();
    triggerAttack();
  }, { passive: false });

  els.btnAttack.addEventListener('click', (e) => {
    e.currentTarget.blur();
    triggerAttack();
  });

  els.canvas.addEventListener('mousedown', (e) => {
    if (document.body.classList.contains('is-touch')) return;
    if (e.button !== 0 || state.screen !== 'game') return;
    const rect = els.canvas.getBoundingClientRect();
    const clickX = renderer.camX + ((e.clientX - rect.left) / rect.width) * renderer.viewW;
    const clickY = renderer.camY + ((e.clientY - rect.top) / rect.height) * renderer.viewH;
    const px = state.localPred.x;
    const py = state.localPred.y;
    const dx = clickX - px;
    const dy = clickY - py;
    const len = Math.hypot(dx, dy);
    if (len > 4) {
      triggerAttack(Math.round((dx / len) * 1000) / 1000, Math.round((dy / len) * 1000) / 1000);
    } else {
      triggerAttack();
    }
  });

  window.addEventListener('keyup', (e) => {
    state.keys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    state.keys.clear();
  });

  // Mobile Multi-Touch Virtual Joystick (supports full stage + resting left thumbstick)
  const MAX_JOY_RADIUS = 48;
  els.canvasStage.addEventListener('touchstart', (e) => {
    if (state.screen !== 'game') return;
    if (e.target && e.target.closest('button, .overlay')) return;
    document.body.classList.add('is-touch');
    sfx.unlock();

    for (const t of e.changedTouches) {
      if (state.touchJoy.active) break;
      e.preventDefault();

      state.touchJoy.active = true;
      state.touchJoy.touchId = t.identifier;
      state.touchJoy.originX = t.clientX;
      state.touchJoy.originY = t.clientY;
      state.touchJoy.dx = 0;
      state.touchJoy.dy = 0;

      els.joystickBase.classList.remove('rest');
      els.joystickBase.style.left = `${t.clientX}px`;
      els.joystickBase.style.top = `${t.clientY}px`;
      els.joystickKnob.style.transform = 'translate(0px, 0px)';
      els.touchJoystick.classList.remove('hidden');
      break;
    }
  }, { passive: false });

  window.addEventListener('touchmove', (e) => {
    if (!state.touchJoy.active) return;
    for (const t of e.changedTouches) {
      if (t.identifier === state.touchJoy.touchId) {
        e.preventDefault();
        const rawX = t.clientX - state.touchJoy.originX;
        const rawY = t.clientY - state.touchJoy.originY;
        const dist = Math.hypot(rawX, rawY);
        const clamped = Math.min(MAX_JOY_RADIUS, dist);
        const ang = Math.atan2(rawY, rawX);
        const kx = Math.cos(ang) * clamped;
        const ky = Math.sin(ang) * clamped;

        els.joystickKnob.style.transform = `translate(${kx}px, ${ky}px)`;
        state.touchJoy.dx = dist > 5 ? kx / MAX_JOY_RADIUS : 0;
        state.touchJoy.dy = dist > 5 ? ky / MAX_JOY_RADIUS : 0;
        break;
      }
    }
  }, { passive: false });

  function endTouchJoy(e) {
    if (!state.touchJoy.active) return;
    for (const t of e.changedTouches) {
      if (t.identifier === state.touchJoy.touchId) {
        state.touchJoy.active = false;
        state.touchJoy.touchId = null;
        state.touchJoy.dx = 0;
        state.touchJoy.dy = 0;
        resetTouchJoystickRest();
        break;
      }
    }
  }
  window.addEventListener('touchend', endTouchJoy);
  window.addEventListener('touchcancel', endTouchJoy);

  // ---------- Interpolation & Animation Frame Loop ----------
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  function buildInterpolatedState(nowMs) {
    const snaps = state.snapshots;
    if (snaps.length === 0) return null;

    const renderTime = nowMs - INTERP_DELAY_MS;
    let s0 = snaps[0];
    let s1 = snaps[snaps.length - 1];
    let alpha = 1;

    if (snaps.length >= 2) {
      for (let i = snaps.length - 1; i >= 1; i--) {
        if (snaps[i - 1].recvTime <= renderTime && snaps[i].recvTime >= renderTime) {
          s0 = snaps[i - 1];
          s1 = snaps[i];
          const span = s1.recvTime - s0.recvTime;
          alpha = span > 0 ? Math.max(0, Math.min(1, (renderTime - s0.recvTime) / span)) : 1;
          break;
        }
      }
      if (renderTime < snaps[0].recvTime) {
        s0 = snaps[0];
        s1 = snaps[0];
        alpha = 0;
      }
    }

    const d0 = s0.data;
    const d1 = s1.data;

    // Map entities by id for fast interpolation
    const p0Map = new Map(d0.p.map((p) => [p.i, p]));
    const players = d1.p.map((p1) => {
      if (p1.i === state.playerId && state.localPred.initialized) {
        // Use instant client-predicted local player position with smooth error correction
        return {
          ...p1,
          x: state.localPred.x - state.localPred.errX,
          y: state.localPred.y - state.localPred.errY
        };
      }
      const p0 = p0Map.get(p1.i);
      if (!p0) return p1;
      return {
        ...p1,
        x: lerp(p0.x, p1.x, alpha),
        y: lerp(p0.y, p1.y, alpha),
        a: lerpAngle(p0.a, p1.a, alpha)
      };
    });

    const e0Map = new Map(d0.e.map((e) => [e.i, e]));
    const enemies = d1.e.map((e1) => {
      const e0 = e0Map.get(e1.i);
      if (!e0) return e1;
      return {
        ...e1,
        x: lerp(e0.x, e1.x, alpha),
        y: lerp(e0.y, e1.y, alpha),
        a: lerpAngle(e0.a, e1.a, alpha)
      };
    });

    const b0Map = new Map(d0.b.map((b) => [b[0], b]));
    const playerBullets = d1.b.map((b1) => {
      const b0 = b0Map.get(b1[0]);
      return {
        id: b1[0],
        x: b0 ? lerp(b0[1], b1[1], alpha) : b1[1],
        y: b0 ? lerp(b0[2], b1[2], alpha) : b1[2],
        c: b1[3],
        boom: b1[4] || 0
      };
    });

    const eb0Map = new Map(d0.eb.map((b) => [b[0], b]));
    const enemyBullets = d1.eb.map((eb1) => {
      const eb0 = eb0Map.get(eb1[0]);
      return {
        id: eb1[0],
        x: eb0 ? lerp(eb0[1], eb1[1], alpha) : eb1[1],
        y: eb0 ? lerp(eb0[2], eb1[2], alpha) : eb1[2],
        isBoss: eb1[3]
      };
    });

    const h0Map = new Map(d0.ht.map((h) => [h[0], h]));
    const hearts = d1.ht.map((h1) => {
      const h0 = h0Map.get(h1[0]);
      return {
        id: h1[0],
        x: h0 ? lerp(h0[1], h1[1], alpha) : h1[1],
        y: h0 ? lerp(h0[2], h1[2], alpha) : h1[2]
      };
    });

    let waveBannerAlpha = 0;
    const bannerElapsed = (nowMs - state.waveBannerStartMs) / 1000;
    if (d1.wb && bannerElapsed < 2.4) {
      waveBannerAlpha = bannerElapsed < 0.3 ? bannerElapsed / 0.3 : Math.max(0, 1 - (bannerElapsed - 1.5) / 0.9);
    }

    const smokeClouds = (d1.smk || []).map((s) => ({
      id: s[0],
      x: s[1],
      y: s[2],
      radius: s[3],
      ownerId: s[4],
      life: s[5]
    }));

    const burstRings = (d1.br || []).map((r) => ({
      id: r[0],
      kind: r[1],
      x: r[2],
      y: r[3],
      radius: r[4],
      lifeRatio: r[5]
    }));

    const weaponDrops = (d1.wd || []).map((d) => ({
      id: d[0],
      x: d[1],
      y: d[2],
      w: d[3]
    }));

    const lightningBolts = (d1.lb || []).map((l) => ({
      x1: l[0],
      y1: l[1],
      x2: l[2],
      y2: l[3],
      lifeRatio: l[4]
    }));

    return {
      localPlayerId: state.playerId,
      wave: d1.w,
      waveBannerAlpha,
      players,
      enemies,
      playerBullets,
      enemyBullets,
      hearts,
      weaponDrops,
      smokeClouds,
      burstRings,
      lightningBolts
    };
  }

  let lastFrameMs = performance.now();
  function frame(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (state.screen === 'game') {
      const { dx, dy } = getMoveVector();
      const latestSnap = state.snapshots.length > 0 ? state.snapshots[state.snapshots.length - 1].data : null;
      const inPlay = !latestSnap || latestSnap.ph === 'playing';

      if (inPlay) {
        const effDx = state.localPred.frozen ? 0 : dx;
        const effDy = state.localPred.frozen ? 0 : dy;
        const sentSeq = net.sendInput(effDx, effDy);
        if (state.localPred.initialized) {
          const minX = WALL_MARGIN + PLAYER_RADIUS;
          const maxX = ARENA_W - WALL_MARGIN - PLAYER_RADIUS;
          const minY = WALL_MARGIN + PLAYER_RADIUS;
          const maxY = ARENA_H - WALL_MARGIN - PLAYER_RADIUS;
          const spd = state.localPred.downed
            ? PLAYER_DOWNED_SPEED
            : PLAYER_BASE_SPEED * state.localPred.speedMult;

          state.localPred.x = Math.max(minX, Math.min(maxX, state.localPred.x + effDx * spd * dt));
          state.localPred.y = Math.max(minY, Math.min(maxY, state.localPred.y + effDy * spd * dt));
          resolveClientObstacles(state.localPred, PLAYER_RADIUS);
          state.localPred.errX *= Math.pow(0.001, dt);
          state.localPred.errY *= Math.pow(0.001, dt);

          const recordSeq = sentSeq !== null ? sentSeq : net.inputSeq;
          state.localPred.pendingInputs.push({ seq: recordSeq, dx: effDx, dy: effDy, dt });
          if (state.localPred.pendingInputs.length > 90) {
            state.localPred.pendingInputs.shift();
          }
        }
      }

      renderer.updateEffects(dt);
      const renderState = buildInterpolatedState(nowMs);
      if (renderState) {
        renderer.render(renderState, nowMs / 1000);
      }
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- UI Event Bindings ----------
  if (els.homeTimeGrid) {
    const timeBtns = els.homeTimeGrid.querySelectorAll('.time-btn');
    timeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mins = Number(btn.dataset.minutes);
        if (!Number.isFinite(mins)) return;
        state.selectedGameTime = mins;
        timeBtns.forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
  }

  if (els.homeMapGrid) {
    const mapBtns = els.homeMapGrid.querySelectorAll('.map-btn');
    mapBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mapId = btn.dataset.map;
        if (!mapId) return;
        state.selectedMap = mapId;
        mapBtns.forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
  }

  els.btnCreate.addEventListener('click', () => {
    sfx.unlock();
    els.homeError.textContent = '';
    const name = sanitizeNameInput(els.playerName.value) || 'Adventurer';
    els.playerName.value = name;
    net.connect(() => {
      net.send({
        type: 'create_room',
        name,
        gameTimeMinutes: state.selectedGameTime,
        mapId: state.selectedMap
      });
    });
  });

  els.btnJoin.addEventListener('click', () => {
    sfx.unlock();
    els.homeError.textContent = '';
    const name = sanitizeNameInput(els.playerName.value) || 'Adventurer';
    const roomId = els.joinRoomId.value.trim().toUpperCase();
    els.playerName.value = name;
    els.joinRoomId.value = roomId;
    if (!roomId) {
      els.homeError.textContent = 'Enter a room ID';
      return;
    }
    net.connect(() => {
      net.send({ type: 'join_room', roomId, name });
    });
  });

  els.joinRoomId.addEventListener('input', () => {
    els.joinRoomId.value = els.joinRoomId.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  });

  els.btnCopyId.addEventListener('click', async () => {
    if (!state.roomId) return;
    try {
      await navigator.clipboard.writeText(state.roomId);
      els.btnCopyId.textContent = 'Copied!';
      setTimeout(() => { els.btnCopyId.textContent = 'Copy room ID'; }, 1500);
    } catch (_) {}
  });

  els.btnCopyLink.addEventListener('click', async () => {
    if (!state.roomId) return;
    const url = `${window.location.origin}/?room=${encodeURIComponent(state.roomId)}`;
    try {
      await navigator.clipboard.writeText(url);
      els.btnCopyLink.textContent = 'Link Copied!';
      setTimeout(() => { els.btnCopyLink.textContent = 'Copy room link'; }, 1500);
    } catch (_) {}
  });

  els.btnReady.addEventListener('click', () => {
    sfx.unlock();
    net.send({ type: 'toggle_ready' });
  });

  function requestAppFullscreen() {
    const el = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) return;
    if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    } else if (el.webkitRequestFullscreen) {
      try { el.webkitRequestFullscreen(); } catch (_) {}
    }
  }

  function toggleFullscreen() {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else if (document.webkitExitFullscreen) try { document.webkitExitFullscreen(); } catch (_) {}
    } else {
      requestAppFullscreen();
    }
  }

  els.btnStart.addEventListener('click', () => {
    sfx.unlock();
    if (document.body.classList.contains('is-touch')) {
      requestAppFullscreen();
    }
    net.send({ type: 'start_game' });
  });

  function leaveRoom() {
    net.send({ type: 'leave_room' });
    net.disconnect();
    resetMatchClientState();
    showScreen('home');
  }

  els.btnLeaveLobby.addEventListener('click', leaveRoom);
  els.btnLeaveGameover.addEventListener('click', leaveRoom);
  els.btnLeaveGame.addEventListener('click', (e) => {
    e.currentTarget.blur();
    leaveRoom();
  });

  els.btnPlayAgain.addEventListener('click', () => {
    sfx.unlock();
    net.send({ type: 'play_again' });
  });

  els.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = els.chatInput.value.trim();
    if (!text) return;
    net.send({ type: 'chat', text });
    els.chatInput.value = '';
  });

  els.btnMute.addEventListener('click', (e) => {
    e.currentTarget.blur();
    const muted = sfx.toggleMute();
    updateMuteIcons(muted);
  });

  if (els.btnFullscreen) {
    els.btnFullscreen.addEventListener('click', (e) => {
      e.currentTarget.blur();
      toggleFullscreen();
    });
  }

  window.addEventListener('fullscreenchange', () => renderer.resize());
  window.addEventListener('resize', () => renderer.resize());
  window.addEventListener('orientationchange', () => {
    setTimeout(() => renderer.resize(), 120);
  });

  // Auto-fill join field from /?room=ABC123
  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room');
  if (urlRoom) {
    els.joinRoomId.value = urlRoom.trim().toUpperCase().slice(0, 6);
  }

  // Attempt session recovery on page reload mid-game
  net.tryResumeFromSession();
})();
