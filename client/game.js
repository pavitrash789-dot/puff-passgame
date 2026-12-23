// Main client controller for Puff & Pass (3D Kart Battle Arena — Phase 4):
// Room/Lobby/Chat UI, Match Timer, WebAudio Engine & Combat SFX, Live FFA Leaderboard,
// Tab Scoreboard, Results Podium, Prediction + Reconciliation & Interpolation.

import { KartRenderer3D, HomeKartPreview, KART_STYLES } from './render3d.js?v=27';

const FIXED_PRED_DT = 1 / 30;
const BASE_INTERP_DELAY_MS = 105;
const PLAYER_COLORS = ['#7fe0d0', '#ff8a3d', '#b07cff', '#ffd166', '#ff3d7f'];
const MAPS = [
  { id: 'grove', name: 'Emerald Sunburst' },
  { id: 'ruins', name: 'Temple Oasis' },
  { id: 'maze', name: 'Mushroom Hedge' },
  { id: 'swamp', name: 'Toxic Bayou' },
  { id: 'cyber', name: 'Neon Reactor' },
  { id: 'volcano', name: 'Magma Crater' }
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalizeAngle(a) {
  let res = a % (Math.PI * 2);
  if (res > Math.PI) res -= Math.PI * 2;
  if (res < -Math.PI) res += Math.PI * 2;
  return res;
}

function lerpAngle(a, b, t) {
  const diff = normalizeAngle(b - a);
  return a + diff * t;
}

// ---------- WebAudio Synthesizer ----------
class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engOsc = null;
    this.engGain = null;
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
    if (this.muted) this.stopEngine();
    return this.muted;
  }

  updateEngine(speed, boosting, active) {
    if (this.muted || !active || !this.ctx || this.ctx.state !== 'running') {
      if (this.engGain && this.ctx) {
        this.engGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      return;
    }
    if (!this.engOsc) {
      this.engOsc = this.ctx.createOscillator();
      this.engGain = this.ctx.createGain();
      this.engOsc.type = 'triangle';
      this.engOsc.frequency.value = 52;
      this.engGain.gain.value = 0;
      this.engOsc.connect(this.engGain);
      this.engGain.connect(this.ctx.destination);
      this.engOsc.start();
    }
    const ratio = Math.min(1, Math.abs(speed) / 60);
    const targetFreq = 50 + ratio * 92 + (boosting ? 26 : 0);
    const targetVol = 0.012 + ratio * 0.022;
    this.engOsc.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.06);
    this.engGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.08);
  }

  stopEngine() {
    if (this.engGain && this.ctx) {
      this.engGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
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

  whoosh(duration = 0.28, vol = 0.08) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const frameCount = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, frameCount, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.exponentialRampToValueAtTime(2100, now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.002, now);
    gain.gain.linearRampToValueAtTime(vol, now + duration * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration);
  }

  playProximityWhoosh(vol = 0.08) {
    if (this.muted) return;
    this.whoosh(0.18, Math.max(0.015, Math.min(0.18, vol)));
  }

  play(kind) {
    if (this.muted) return;
    switch (kind) {
      case 'jump':
        this.beep(280, 620, 0.14, 'triangle', 0.075);
        break;
      case 'boost':
        this.beep(240, 860, 0.22, 'sawtooth', 0.065);
        break;
      case 'pop':
        this.beep(210, 680, 0.065, 'sine', 0.1);
        this.beep(560, 260, 0.08, 'triangle', 0.06);
        break;
      case 'click':
        this.beep(720, 420, 0.045, 'triangle', 0.065);
        break;
      case 'countdown_tick':
        this.beep(620, 560, 0.1, 'sine', 0.075);
        break;
      case 'countdown_go':
        this.beep(880, 1180, 0.18, 'triangle', 0.09);
        break;
      case 'bag_drop':
        this.beep(520, 880, 0.12, 'sine', 0.045);
        break;
      case 'whoosh':
        this.whoosh(0.28, 0.09);
        this.beep(360, 920, 0.16, 'sine', 0.04);
        break;
      case 'pickup':
        this.beep(520, 980, 0.14, 'sine', 0.08);
        break;
      case 'rocket':
      case 'disco':
        this.beep(420, 740, 0.14, 'triangle', 0.075);
        break;
      case 'puff_rocket':
        this.beep(260, 560, 0.18, 'sawtooth', 0.075);
        this.whoosh(0.24, 0.085);
        break;
      case 'lock_beep':
        this.beep(980, 1280, 0.085, 'square', 0.05);
        break;
      case 'mg':
      case 'bees':
        this.beep(580, 760, 0.14, 'sawtooth', 0.055);
        break;
      case 'glove':
        this.beep(260, 90, 0.16, 'square', 0.085);
        break;
      case 'cloud':
      case 'zap':
        this.beep(980, 220, 0.2, 'sawtooth', 0.09);
        break;
      case 'freeze':
        this.beep(780, 1280, 0.22, 'sine', 0.08);
        break;
      case 'hammer':
        this.beep(160, 50, 0.34, 'square', 0.11);
        break;
      case 'exp':
        this.beep(140, 42, 0.34, 'sawtooth', 0.1);
        break;
      case 'hit':
        this.beep(640, 820, 0.06, 'triangle', 0.06);
        break;
      case 'hurt':
        this.beep(160, 75, 0.16, 'sawtooth', 0.09);
        break;
      case 'trap':
        this.beep(460, 120, 0.26, 'sawtooth', 0.1);
        this.beep(280, 95, 0.32, 'triangle', 0.09);
        break;
      case 'shield':
        this.beep(440, 720, 0.18, 'sine', 0.07);
        break;
      case 'croak':
        this.beep(220, 320, 0.08, 'triangle', 0.04);
        break;
      case 'gameover':
        this.beep(523, 784, 0.25, 'triangle', 0.09);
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
  homeKartCanvas: document.getElementById('home-kart-canvas'),
  btnPlay: document.getElementById('btn-play'),
  btnPickerOpen: document.getElementById('btn-picker-open'),
  btnPickerClose: document.getElementById('btn-picker-close'),
  overlayHomePicker: document.getElementById('overlay-home-picker'),
  homeSelPill: document.getElementById('home-sel-pill'),
  homeKartGrid: document.getElementById('home-kart-grid'),
  homeTimeGrid: document.getElementById('home-time-grid'),
  homeMapGrid: document.getElementById('home-map-grid'),
  btnLowGfxHome: document.getElementById('btn-low-gfx-home'),
  btnCreate: document.getElementById('btn-create'),
  homeJoinBox: document.getElementById('home-join-box'),
  joinRoomId: document.getElementById('join-room-id'),
  btnJoin: document.getElementById('btn-join'),
  btnJoinGo: document.getElementById('btn-join-go'),
  homeError: document.getElementById('home-error'),
  countdownBanner: document.getElementById('countdown-banner'),
  rotateOverlay: document.getElementById('rotate-overlay'),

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
  minimapCanvas: document.getElementById('minimap-canvas'),
  hudHpFill: document.getElementById('hud-hp-fill'),
  hudHpText: document.getElementById('hud-hp-text'),
  hudShields: document.getElementById('hud-shields'),
  hudTeammates: document.getElementById('hud-teammates'),
  hudWave: document.getElementById('hud-wave'),
  hudTimer: document.getElementById('hud-timer'),
  hudKills: document.getElementById('hud-kills'),
  hudPing: document.getElementById('hud-ping'),
  hudSpeed: document.getElementById('hud-speed'),
  hudBoostTag: document.getElementById('hud-boost-tag'),
  hudDriftFill: document.getElementById('hud-drift-fill'),
  killFeed: document.getElementById('kill-feed'),
  rocketDangerArrow: document.getElementById('rocket-danger-arrow'),
  rocketDangerIcon: document.getElementById('rocket-danger-icon'),
  trapToast: document.getElementById('trap-toast'),
  debugOverlay: document.getElementById('debug-overlay'),
  respawnBanner: document.getElementById('respawn-banner'),
  respawnCountdown: document.getElementById('respawn-countdown'),
  btnLeaveGame: document.getElementById('btn-leave-game'),
  btnMute: document.getElementById('btn-mute'),
  btnLowGfx: document.getElementById('btn-low-gfx'),
  btnFullscreen: document.getElementById('btn-fullscreen'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  btnAttack: document.getElementById('btn-attack'),
  attackBtnSvg: document.getElementById('attack-btn-svg'),
  attackBtnName: document.getElementById('attack-btn-name'),
  attackBtnCd: document.getElementById('attack-btn-cd'),
  btnDrift: document.getElementById('btn-drift'),

  stashRevealCard: document.getElementById('stash-reveal-card'),
  stashBagStage: document.getElementById('stash-bag-stage'),
  stashFxBurst: document.getElementById('stash-fx-burst'),
  stashRevealWeapon: document.getElementById('stash-reveal-weapon'),
  stashRevealIcon: document.getElementById('stash-reveal-icon'),
  stashRevealName: document.getElementById('stash-reveal-name'),
  stashFlyIcon: document.getElementById('stash-fly-icon'),

  touchJoystick: document.getElementById('touch-joystick'),
  joystickBase: document.getElementById('joystick-base'),
  joystickKnob: document.getElementById('joystick-knob'),

  overlayScoreboard: document.getElementById('overlay-scoreboard'),
  scoreboardBody: document.getElementById('scoreboard-body'),
  overlayUpgrade: document.getElementById('overlay-upgrade'),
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
const renderer = new KartRenderer3D(els.canvas, els.minimapCanvas);
renderer.onFrogCroak = (fx, fz) => {
  if (state.localKart && Math.hypot(state.localKart.x - fx, state.localKart.z - fz) < 28) {
    sfx.play('croak');
  }
};
const homePreview = new HomeKartPreview(els.homeKartCanvas);

const state = {
  screen: 'home',
  selectedGameTime: 6,
  selectedMap: 'grove',
  selectedKartStyle: 0,
  isSolo: false,
  countdownTimer: 0,
  lastCountdownLabel: '',
  goBannerUntilMs: 0,
  roomId: null,
  playerId: null,
  playerName: 'Racer',
  playerColorIndex: 0,
  hostId: null,
  lobbyPlayers: [],

  // Authoritative sync & prediction state
  snapshots: [], // [{ recvTime, data }]
  lastSnapKartMap: new Map(), // id -> last full kart snapshot object
  lastSnapMeta: { ph: 'playing', mp: 'grove', cd: 0, tl: 360, hs: 0, bx: [], pr: [], mn: [], lb: [] },
  lastSnapRecvMs: 0,
  interpDelayMs: BASE_INTERP_DELAY_MS,
  remoteWheelSpin: new Map(), // id -> wheelSpin radians
  localKart: null,
  localWeaponIdx: -1,
  lastRenderedWeaponIdx: -1,
  localWeaponAmmo: 0,
  localRespawnTimer: 0,
  localKills: 0,
  localShieldOn: false,
  localSpawnInvuln: false,
  localFrozen: false,
  lastLockBeepAtMs: 0,
  lastRocketWhooshAtMs: 0,
  trapToastUntilMs: 0,
  killFeedItems: [], // [{ text, color, expiresAt }]

  pred: {
    initialized: false,
    errX: 0,
    errY: 0,
    errZ: 0,
    errYaw: 0,
    accum: 0,
    prevX: 0,
    prevY: 0,
    prevZ: 0,
    prevYaw: 0,
    replayKart: null,
    pendingInputs: [] // [{ seq, inp, dt }]
  },

  localTimerRemaining: 360,
  debugVisible: false,
  pingMs: 0,
  serverTickMs: 0,
  fps: 0,
  fpsFrames: 0,
  fpsLastAt: performance.now(),
  lowFpsStreak: 0,
  manualGfxOverride: false,
  autoLoweredGfx: false,
  debugLastDrawAt: 0,
  touchDriftActive: false,
  touchActionHeld: false,
  mouseActionHeld: false,
  actionEdgeQueued: false,
  hopKeyQueued: false,
  stashReveal: {
    active: false,
    startMs: 0,
    lastMs: 0,
    elapsed: 0,
    weaponIdx: -1,
    stage: 0,
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0
  },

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

function syncLowGfxButtons() {
  const low = renderer.lowGraphics;
  if (els.btnLowGfxHome) {
    els.btnLowGfxHome.textContent = low ? 'Low Quality (Fast)' : 'High Quality';
    els.btnLowGfxHome.classList.toggle('btn-ready', low);
  }
  if (els.btnLowGfx) {
    els.btnLowGfx.textContent = low ? 'GFX: Low' : 'GFX: High';
    els.btnLowGfx.classList.toggle('btn-ready', low);
  }
}
syncLowGfxButtons();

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
  const touchOn = document.body.classList.contains('is-touch');
  if (touchOn) {
    els.joystickBase.style.left = '';
    els.joystickBase.style.top = '';
    els.joystickBase.classList.add('rest');
    els.touchJoystick.classList.remove('hidden');
    if (els.btnDrift) els.btnDrift.classList.remove('hidden');
  } else {
    els.touchJoystick.classList.add('hidden');
    if (els.btnDrift) els.btnDrift.classList.add('hidden');
  }
}

function showScreen(name) {
  state.screen = name;
  els.screenHome.classList.toggle('active', name === 'home');
  els.screenLobby.classList.toggle('active', name === 'lobby');
  els.screenGame.classList.toggle('active', name === 'game');
  if (homePreview) homePreview.active = (name === 'home');
  if (name === 'home' && els.overlayHomePicker) {
    els.overlayHomePicker.classList.add('hidden');
  }
  if (name === 'game') {
    renderer.resize();
    resetTouchJoystickRest();
  }
  updateRotateOverlay();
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

function pushKillFeed(text, color = '#f3fae9') {
  state.killFeedItems.unshift({ text, color, expiresAt: performance.now() + 5000 });
  if (state.killFeedItems.length > 4) state.killFeedItems.length = 4;
  renderKillFeed();
}

function renderKillFeed() {
  if (!els.killFeed) return;
  const now = performance.now();
  state.killFeedItems = state.killFeedItems.filter((item) => item.expiresAt > now);
  els.killFeed.textContent = '';
  for (const item of state.killFeedItems) {
    const div = document.createElement('div');
    div.className = 'kill-item';
    div.style.color = item.color;
    div.textContent = item.text;
    els.killFeed.appendChild(div);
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

  els.lobbyPlayers.textContent = '';
  let localPlayer = null;
  let allReady = msg.players.length >= 1;

  for (const p of msg.players) {
    if (p.id === state.playerId) {
      localPlayer = p;
      state.playerName = p.name;
      state.playerColorIndex = p.colorIndex;
    }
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

const WEAPON_SVG_TEMPLATES = {
  hop: `<svg class="attack-btn-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  disco: `<svg class="attack-btn-icon" viewBox="0 0 36 36" width="24" height="24" fill="none"><circle cx="18" cy="18" r="11.5" fill="#ff4de3" stroke="#0b180d" stroke-width="2.4"/><ellipse cx="18" cy="18" rx="11.5" ry="4.5" stroke="#ffe066" stroke-width="2"/><line x1="18" y1="6.5" x2="18" y2="29.5" stroke="#fff5fb" stroke-width="1.8"/><circle cx="14" cy="13" r="2.2" fill="#ffffff"/></svg>`,
  bees: `<svg class="attack-btn-icon" viewBox="0 0 36 36" width="24" height="24" fill="none"><ellipse cx="18" cy="20" rx="9" ry="7" fill="#ffd447" stroke="#0b180d" stroke-width="2.4"/><path d="M14 14 V26 M19 13 V27 M24 15 V25" stroke="#0b180d" stroke-width="2.6"/><ellipse cx="14" cy="11" rx="4.5" ry="3.2" fill="#e8fbff" stroke="#0b180d" stroke-width="2"/><ellipse cx="22" cy="11" rx="4.5" ry="3.2" fill="#e8fbff" stroke="#0b180d" stroke-width="2"/><circle cx="23" cy="19" r="1.5" fill="#0b180d"/></svg>`,
  glove: `<svg class="attack-btn-icon" viewBox="0 0 36 36" width="24" height="24" fill="none"><path d="M10 14 C8 9 13 6 19 7 L25 8 C29 9 31 14 29 20 L26 25 H12 L10 19 Z" fill="#ff4757" stroke="#0b180d" stroke-width="2.4" stroke-linejoin="round"/><rect x="12" y="25" width="14" height="6" rx="2" fill="#ffd447" stroke="#0b180d" stroke-width="2.2"/><path d="M14 13 H22" stroke="#ffb8c0" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  cloud: `<svg class="attack-btn-icon" viewBox="0 0 36 36" width="24" height="24" fill="none"><path d="M9 21 C6 21 5 17 8 15 C8 10 13 7 18 9 C22 7 27 10 27 15 C30 16 30 21 26 21 Z" fill="#6b7fa3" stroke="#0b180d" stroke-width="2.3" stroke-linejoin="round"/><polygon points="19 20 14 27 18 27 15 34 24 24 19 24" fill="#ffe066" stroke="#0b180d" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  freeze: `<svg class="attack-btn-icon" viewBox="0 0 36 36" width="24" height="24" fill="none"><circle cx="18" cy="18" r="11" fill="#7ef9ff" fill-opacity="0.72" stroke="#0b180d" stroke-width="2.4"/><path d="M18 9 V27 M9 18 H27 M12 12 L24 24 M24 12 L12 24" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/><circle cx="14" cy="13" r="2.2" fill="#ffffff" fill-opacity="0.85"/></svg>`,
  hammer: `<svg class="attack-btn-icon" viewBox="0 0 36 36" width="24" height="24" fill="none"><rect x="7" y="7" width="18" height="11" rx="3" fill="#ff9436" stroke="#0b180d" stroke-width="2.4"/><rect x="19" y="9" width="4" height="7" fill="#ffd447"/><rect x="14" y="18" width="5" height="13" rx="2" fill="#a87d47" stroke="#0b180d" stroke-width="2.2"/></svg>`,
  puff_rocket: `<svg class="attack-btn-icon" viewBox="0 0 36 36" width="24" height="24" fill="none"><path d="M19.5 14.5 C16.5 12 18.5 8.5 16 6.2 C13.8 4.2 10.5 5 10.2 7.5 C10 9.6 12.2 10.2 13 8.8" fill="none" stroke="#111510" stroke-width="4.2" stroke-linecap="round"/><path d="M19.5 14.5 C16.5 12 18.5 8.5 16 6.2 C13.8 4.2 10.5 5 10.2 7.5 C10 9.6 12.2 10.2 13 8.8" fill="none" stroke="#dcf9d6" stroke-width="2.4" stroke-linecap="round"/><path d="M18.2 13.8 C15 11.2 14.2 15.2 17.4 17 Z" fill="#dcf9d6" stroke="#111510" stroke-width="1.8" stroke-linejoin="round"/><polygon points="10.2,29.5 13.2,31.2 24.8,17.2 19.2,13.6" fill="#f5ecc8" stroke="#111510" stroke-width="2.4" stroke-linejoin="round"/><path d="M19.4 14.2 C21.2 13.8 23.6 15.2 24.4 16.9 L22.2 18.6 L18.2 16 Z" fill="#ff5a1f" stroke="#111510" stroke-width="1.8" stroke-linejoin="round"/><circle cx="21.4" cy="15.8" r="1.4" fill="#ffd447"/><path d="M12.2 26.8 L15.2 28.4 M15.3 21.6 L19.8 24.2" stroke="#5b543f" stroke-width="1.4" stroke-linecap="round"/><circle cx="17.8" cy="19.2" r="0.85" fill="#111510"/><circle cx="15.1" cy="24.2" r="0.85" fill="#111510"/></svg>`
};

function spawnStashHudParticles() {
  if (!els.stashFxBurst) return;
  els.stashFxBurst.innerHTML = '';
  const low = renderer && renderer.lowGraphics;
  const puffCount = low ? 4 : 7;
  const sparkCount = low ? 5 : 9;
  for (let i = 0; i < puffCount; i++) {
    const p = document.createElement('span');
    p.className = 'stash-smoke-puff';
    const ang = -Math.PI * 0.9 + (i / Math.max(1, puffCount - 1)) * Math.PI * 0.8;
    const dist = 28 + (i % 3) * 14;
    p.style.setProperty('--tx', `${Math.round(Math.cos(ang) * dist)}px`);
    p.style.setProperty('--ty', `${Math.round(Math.sin(ang) * dist - 14)}px`);
    els.stashFxBurst.appendChild(p);
  }
  for (let i = 0; i < sparkCount; i++) {
    const s = document.createElement('span');
    s.className = 'stash-sparkle';
    const ang = -Math.PI * 0.95 + (i / Math.max(1, sparkCount - 1)) * Math.PI * 0.9;
    const dist = 38 + (i % 4) * 15;
    s.style.setProperty('--tx', `${Math.round(Math.cos(ang) * dist)}px`);
    s.style.setProperty('--ty', `${Math.round(Math.sin(ang) * dist - 18)}px`);
    s.style.background = i % 2 === 0 ? '#ffd447' : '#86f257';
    els.stashFxBurst.appendChild(s);
  }
}

function clearStashReveal() {
  const sr = state.stashReveal;
  sr.active = false;
  sr.stage = 0;
  sr.elapsed = 0;
  sr.weaponIdx = -1;
  if (els.stashRevealCard) {
    els.stashRevealCard.classList.add('hidden');
    els.stashRevealCard.classList.remove('is-entering', 'is-fading');
  }
  if (els.stashBagStage) {
    els.stashBagStage.classList.remove('is-shaking', 'is-open', 'is-rising', 'is-flying');
  }
  if (els.stashFxBurst) {
    els.stashFxBurst.innerHTML = '';
  }
  if (els.stashFlyIcon) {
    els.stashFlyIcon.classList.add('hidden');
    els.stashFlyIcon.innerHTML = '';
  }
}

function startStashReveal(weaponIdx) {
  const wDef = weaponIdx >= 0 ? window.KartPhysics.WEAPONS_3D[weaponIdx] : null;
  if (!wDef) return;
  clearStashReveal();
  const sr = state.stashReveal;
  sr.active = true;
  sr.startMs = performance.now();
  sr.lastMs = sr.startMs;
  sr.elapsed = 0;
  sr.weaponIdx = weaponIdx;
  sr.stage = 0;

  if (els.stashRevealIcon) {
    els.stashRevealIcon.innerHTML = WEAPON_SVG_TEMPLATES[wDef.id] || WEAPON_SVG_TEMPLATES.hop;
    els.stashRevealIcon.style.background = wDef.color;
  }
  if (els.stashRevealName) {
    els.stashRevealName.textContent = wDef.ammo > 1 ? `${wDef.name} x${wDef.ammo}` : wDef.name;
  }
  if (els.stashFlyIcon) {
    els.stashFlyIcon.innerHTML = WEAPON_SVG_TEMPLATES[wDef.id] || WEAPON_SVG_TEMPLATES.hop;
    els.stashFlyIcon.style.background = wDef.color;
  }
  updateWeaponButtonUI();
}

function updateStashReveal(nowMs) {
  const sr = state.stashReveal;
  if (!sr.active) return;
  if (state.localRespawnTimer > 0) {
    clearStashReveal();
    updateWeaponButtonUI();
    return;
  }

  const el = (nowMs - sr.startMs) / 1000;

  // Stage 1 (0.14s): Show shaking top-center Stash Bag card (clear above road)
  if (sr.stage < 1 && el >= 0.14) {
    sr.stage = 1;
    if (els.stashRevealCard && els.stashBagStage) {
      els.stashRevealCard.classList.remove('hidden', 'is-fading');
      els.stashRevealCard.classList.add('is-entering');
      els.stashBagStage.classList.add('is-shaking');
    }
  }

  // Stage 2 (0.44s): Bag stops shaking, green zip opens, smoke & sparkles burst, icon + name rise out
  if (sr.stage < 2 && el >= 0.44) {
    sr.stage = 2;
    if (els.stashBagStage) {
      els.stashBagStage.classList.remove('is-shaking');
      els.stashBagStage.classList.add('is-open', 'is-rising');
    }
    spawnStashHudParticles();
    sfx.play('pop');
    sfx.play('whoosh');
  }

  // Stage 3 (1.00s): Detach weapon icon & fly into weapon slot while card fades
  if (sr.stage < 3 && el >= 1.00) {
    sr.stage = 3;
    const iconRect = els.stashRevealIcon ? els.stashRevealIcon.getBoundingClientRect() : null;
    const slotRect = els.btnAttack ? els.btnAttack.getBoundingClientRect() : null;
    sr.fromX = iconRect && iconRect.width > 0 ? iconRect.left + iconRect.width / 2 : window.innerWidth / 2;
    sr.fromY = iconRect && iconRect.height > 0 ? iconRect.top + iconRect.height / 2 : 110;
    sr.toX = slotRect && slotRect.width > 0 ? slotRect.left + slotRect.width / 2 : window.innerWidth - 74;
    sr.toY = slotRect && slotRect.height > 0 ? slotRect.top + slotRect.height / 2 : window.innerHeight - 64;

    if (els.stashBagStage) els.stashBagStage.classList.add('is-flying');
    if (els.stashRevealCard) els.stashRevealCard.classList.add('is-fading');
    if (els.stashFlyIcon) {
      els.stashFlyIcon.classList.remove('hidden');
    }
    sfx.play('whoosh');
  }

  if (sr.stage === 3 && els.stashFlyIcon && el < 1.46) {
    const t = Math.max(0, Math.min(1, (el - 1.00) / 0.46));
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const x = sr.fromX + (sr.toX - sr.fromX) * ease;
    const arcLift = Math.sin(t * Math.PI) * 38;
    const y = sr.fromY + (sr.toY - sr.fromY) * ease - arcLift;
    const scale = 1.08 - 0.56 * ease;
    const rot = -10 + 10 * ease;
    els.stashFlyIcon.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${rot.toFixed(1)}deg)`;
  }

  // Stage 4 (1.46s): Weapon reaches slot -> snap-lock in and enable!
  if (el >= 1.46) {
    clearStashReveal();
    updateWeaponButtonUI();
    sfx.play('pop');
    if (els.btnAttack) {
      els.btnAttack.classList.remove('stash-locked-in');
      void els.btnAttack.offsetWidth;
      els.btnAttack.classList.add('stash-locked-in');
    }
  }
}

function updateWeaponButtonUI() {
  const isTouch = document.body.classList.contains('is-touch');
  const w = state.localWeaponIdx >= 0 ? window.KartPhysics.WEAPONS_3D[state.localWeaponIdx] : null;
  const revealing = state.stashReveal && state.stashReveal.active;
  if (state.localRespawnTimer > 0) {
    els.attackBtnName.textContent = 'Destroyed';
    els.attackBtnCd.textContent = `${Math.ceil(state.localRespawnTimer)}s`;
    els.btnAttack.classList.add('cooldown');
    els.btnAttack.classList.remove('has-weapon');
    els.btnAttack.style.background = '';
    if (els.attackBtnSvg) els.attackBtnSvg.innerHTML = WEAPON_SVG_TEMPLATES.hop;
  } else if (revealing) {
    els.attackBtnName.textContent = 'Stash Bag...';
    els.attackBtnCd.textContent = 'Opening';
    els.btnAttack.classList.add('cooldown');
    els.btnAttack.classList.remove('has-weapon');
    els.btnAttack.style.background = '#2f6e33';
    if (els.attackBtnSvg) els.attackBtnSvg.innerHTML = WEAPON_SVG_TEMPLATES.hop;
  } else if (w) {
    els.attackBtnName.textContent = state.localWeaponAmmo > 1 ? `${w.name} (${state.localWeaponAmmo})` : w.name;
    els.attackBtnCd.textContent = isTouch ? 'TAP FIRE' : 'Space / Click';
    els.btnAttack.classList.remove('cooldown');
    els.btnAttack.classList.add('has-weapon');
    els.btnAttack.style.background = w.color;
    if (els.attackBtnSvg) els.attackBtnSvg.innerHTML = WEAPON_SVG_TEMPLATES[w.id] || WEAPON_SVG_TEMPLATES.hop;
    if (state.localWeaponIdx !== state.lastRenderedWeaponIdx && els.btnAttack) {
      els.btnAttack.classList.remove('stash-locked-in');
      void els.btnAttack.offsetWidth;
      els.btnAttack.classList.add('stash-locked-in');
    }
    state.lastRenderedWeaponIdx = state.localWeaponIdx;
  } else {
    state.lastRenderedWeaponIdx = -1;
    els.attackBtnName.textContent = 'Hop';
    els.attackBtnCd.textContent = isTouch ? 'Grab Bag' : 'Space (Get Bag)';
    els.btnAttack.classList.remove('cooldown', 'has-weapon');
    els.btnAttack.style.background = '';
    if (els.attackBtnSvg) els.attackBtnSvg.innerHTML = WEAPON_SVG_TEMPLATES.hop;
  }
  if (state.localRespawnTimer > 0 || revealing) {
    state.lastRenderedWeaponIdx = -1;
  }
}

function initKartArena(mapId, gameTimeMin) {
  const mapDef = window.KartPhysics.getMap(mapId || 'grove');
  if (renderer.mapId !== mapDef.id) {
    renderer.buildArena(mapDef.id);
  }
  const spawn = mapDef.spawns[state.playerColorIndex % mapDef.spawns.length];
  state.localKart = window.KartPhysics.createKartState(
    state.playerId || 'local',
    state.playerName || 'Racer',
    state.playerColorIndex || 0,
    spawn
  );
  state.localKart.kartStyle = state.selectedKartStyle;
  state.localWeaponIdx = -1;
  state.lastRenderedWeaponIdx = -1;
  state.localWeaponAmmo = 0;
  state.localRespawnTimer = 0;
  state.localKills = 0;
  state.localShieldOn = false;
  state.localSpawnInvuln = true;
  state.killFeedItems = [];
  renderKillFeed();

  state.pred.initialized = false;
  state.pred.errX = 0;
  state.pred.errY = 0;
  state.pred.errZ = 0;
  state.pred.errYaw = 0;
  state.pred.pendingInputs = [];
  state.snapshots = [];
  state.remoteWheelSpin.clear();

  state.localTimerRemaining = (gameTimeMin || state.selectedGameTime || 6) * 60;
  els.hudHpFill.style.width = '100%';
  els.hudHpText.textContent = '100 / 100';
  els.hudTeammates.textContent = '';
  els.hudWave.textContent = mapDef.name;
  els.hudKills.textContent = 'Kills: 0';
  els.respawnBanner.classList.add('hidden');
  els.btnAttack.disabled = false;
  updateWeaponButtonUI();
}

function showGameOver(msg) {
  state.hostId = msg.hostId;
  sfx.stopEngine();
  sfx.play('gameover');
  els.overlayUpgrade.classList.add('hidden');
  if (els.overlayScoreboard) els.overlayScoreboard.classList.add('hidden');
  els.respawnBanner.classList.add('hidden');

  const sorted = [...(msg.stats || [])].sort(
    (a, b) => (b.kills - a.kills) || ((a.deaths || 0) - (b.deaths || 0)) || (b.damageDealt - a.damageDealt)
  );
  const top = sorted[0];
  const winnerName = msg.winnerName || (top ? top.name : 'Racer');
  const totalKOs = sorted.reduce((acc, s) => acc + (s.kills || 0), 0);

  els.goTitle.textContent = `${winnerName.toUpperCase()} WINS!`;
  els.goWave.textContent = winnerName;
  els.goKills.textContent = String(top ? top.kills : 0);
  els.goBestWave.textContent = String(totalKOs);

  els.goStatsBody.textContent = '';
  sorted.forEach((s, idx) => {
    const tr = document.createElement('tr');

    const tdRank = document.createElement('td');
    tdRank.textContent = `#${idx + 1}`;
    tdRank.style.fontWeight = '800';
    tdRank.style.color = idx === 0 ? '#ffd447' : '#b0d4af';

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
    if (s.isBot) {
      const bp = document.createElement('span');
      bp.className = 'bot-pill';
      bp.textContent = 'BOT';
      tdName.appendChild(bp);
    }

    const tdKills = document.createElement('td');
    tdKills.textContent = String(s.kills);
    const tdDeaths = document.createElement('td');
    tdDeaths.textContent = String(s.deaths || 0);
    const tdDmg = document.createElement('td');
    tdDmg.textContent = String(s.damageDealt);

    tr.appendChild(tdRank);
    tr.appendChild(tdName);
    tr.appendChild(tdKills);
    tr.appendChild(tdDeaths);
    tr.appendChild(tdDmg);
    els.goStatsBody.appendChild(tr);
  });

  const isHost = state.playerId === state.hostId;
  const isSolo = Boolean(msg.isSolo || state.isSolo);
  if (els.btnLeaveGameover) {
    els.btnLeaveGameover.textContent = isSolo ? 'Home' : 'Leave Room';
  }
  els.btnPlayAgain.classList.toggle('hidden', !isHost && !isSolo);
  els.overlayGameover.classList.remove('hidden');
}

function resetMatchClientState() {
  sfx.stopEngine();
  state.localKart = null;
  state.localWeaponIdx = -1;
  state.lastRenderedWeaponIdx = -1;
  state.localWeaponAmmo = 0;
  state.countdownTimer = 0;
  state.lastCountdownLabel = '';
  state.goBannerUntilMs = 0;
  if (els.countdownBanner) els.countdownBanner.classList.add('hidden');
  state.snapshots = [];
  state.lastSnapKartMap.clear();
  state.lastSnapMeta = { ph: 'playing', mp: 'grove', cd: 0, tl: 360, hs: 0, bx: [], pr: [], mn: [], lb: [] };
  state.lastSnapRecvMs = 0;
  state.interpDelayMs = BASE_INTERP_DELAY_MS;
  state.remoteWheelSpin.clear();
  state.killFeedItems = [];
  renderKillFeed();
  state.pred.initialized = false;
  state.pred.pendingInputs = [];
  state.pred.errX = 0;
  state.pred.errY = 0;
  state.pred.errZ = 0;
  state.pred.errYaw = 0;
  state.pred.accum = 0;
  state.lowFpsStreak = 0;
  state.touchDriftActive = false;
  state.touchActionHeld = false;
  state.mouseActionHeld = false;
  state.actionEdgeQueued = false;
  state.hopKeyQueued = false;
  state.localFrozen = false;
  state.lastLockBeepAtMs = 0;
  state.lastRocketWhooshAtMs = 0;
  state.trapToastUntilMs = 0;
  if (els.rocketDangerArrow) els.rocketDangerArrow.classList.add('hidden');
  if (els.trapToast) els.trapToast.classList.add('hidden');
  clearStashReveal();
  renderer.clearKarts();
  els.respawnBanner.classList.add('hidden');
  if (els.overlayScoreboard) els.overlayScoreboard.classList.add('hidden');
  els.overlayUpgrade.classList.add('hidden');
  els.overlayGameover.classList.add('hidden');
}

// ---------- Snapshot Reconciliation & Events ----------
function applySnapshotToKart(target, s) {
  target.x = s.x;
  target.y = s.y;
  target.z = s.z;
  target.yaw = s.yw;
  target.pitch = s.pt;
  target.roll = s.rl;
  target.vx = s.vx;
  target.vy = s.vy;
  target.vz = s.vz;
  target.speed = s.sp;
  target.steerAngle = s.st;
  target.driftDir = s.dr;
  target.driftCharge = s.dc;
  target.boostTimer = s.bt;
  target.jumpPadCooldown = s.jc;
  target.hopCooldown = s.hc;
  target.grounded = Boolean(s.gr);
  target.freezeTimer = s.fz ? 1.5 : 0;
}

function resolveDeltaSnapshot(raw) {
  if (!raw.d) {
    state.lastSnapKartMap.clear();
    for (const k of (raw.k || [])) {
      state.lastSnapKartMap.set(k.i, { ...k });
    }
    state.lastSnapMeta = {
      ph: raw.ph || 'playing',
      mp: raw.mp || state.lastSnapMeta.mp,
      cd: typeof raw.cd === 'number' ? raw.cd : 0,
      tl: typeof raw.tl === 'number' ? raw.tl : state.lastSnapMeta.tl,
      hs: typeof raw.hs === 'number' ? raw.hs : 0,
      bx: raw.bx || [],
      pr: raw.pr || [],
      mn: raw.mn || [],
      lb: raw.lb || []
    };
    return raw;
  }

  if (raw.ph !== undefined) state.lastSnapMeta.ph = raw.ph;
  if (raw.mp !== undefined) state.lastSnapMeta.mp = raw.mp;
  if (raw.cd !== undefined) state.lastSnapMeta.cd = raw.cd;
  if (raw.tl !== undefined) state.lastSnapMeta.tl = raw.tl;
  if (raw.hs !== undefined) state.lastSnapMeta.hs = raw.hs;
  if (raw.bx !== undefined) state.lastSnapMeta.bx = raw.bx;
  if (raw.pr !== undefined) state.lastSnapMeta.pr = raw.pr;
  if (raw.mn !== undefined) state.lastSnapMeta.mn = raw.mn;
  if (raw.lb !== undefined) state.lastSnapMeta.lb = raw.lb;

  for (const dk of (raw.k || [])) {
    const prev = state.lastSnapKartMap.get(dk.i);
    if (prev) Object.assign(prev, dk);
    else state.lastSnapKartMap.set(dk.i, { ...dk });
  }

  return {
    t: 's',
    ts: raw.ts,
    tk: raw.tk,
    ph: state.lastSnapMeta.ph,
    mp: state.lastSnapMeta.mp,
    cd: state.lastSnapMeta.cd,
    tl: state.lastSnapMeta.tl,
    hs: state.lastSnapMeta.hs,
    k: Array.from(state.lastSnapKartMap.values()).map((k) => ({ ...k })),
    bx: state.lastSnapMeta.bx,
    pr: state.lastSnapMeta.pr,
    mn: state.lastSnapMeta.mn,
    lb: state.lastSnapMeta.lb,
    ev: raw.ev || []
  };
}

function handleSnapshot(rawSnap) {
  const now = performance.now();
  if (state.lastSnapRecvMs > 0) {
    const gap = now - state.lastSnapRecvMs;
    const targetDelay = Math.max(105, Math.min(185, gap * 1.45 + 32));
    state.interpDelayMs = targetDelay > state.interpDelayMs
      ? lerp(state.interpDelayMs, targetDelay, 0.35)
      : lerp(state.interpDelayMs, targetDelay, 0.06);
  }
  state.lastSnapRecvMs = now;

  const snap = resolveDeltaSnapshot(rawSnap);
  state.snapshots.push({ recvTime: now, data: snap });
  if (state.snapshots.length > 24) {
    state.snapshots.shift();
  }

  if (snap.mp && renderer.mapId !== snap.mp) {
    const mapDef = window.KartPhysics.getMap(snap.mp);
    renderer.buildArena(mapDef.id);
    els.hudWave.textContent = mapDef.name;
  }
  if (typeof snap.hs === 'number' && renderer.mapDef) {
    renderer.mapDef.activeHedgeGroup = snap.hs;
  }

  if (typeof snap.tl === 'number') {
    state.localTimerRemaining = snap.tl;
  }
  if (typeof snap.tk === 'number') {
    state.serverTickMs = snap.tk;
  }

  const prevCd = state.countdownTimer;
  state.countdownTimer = typeof snap.cd === 'number' ? snap.cd : 0;
  if (state.countdownTimer > 0) {
    const label = state.countdownTimer > 0.25 ? String(Math.ceil(state.countdownTimer - 0.25)) : 'GO!';
    if (els.countdownBanner) {
      if (state.lastCountdownLabel !== label) {
        els.countdownBanner.textContent = label;
        els.countdownBanner.classList.toggle('is-go', label === 'GO!');
        els.countdownBanner.classList.remove('hidden');
        // Restart pop animation cleanly
        els.countdownBanner.style.animation = 'none';
        void els.countdownBanner.offsetWidth;
        els.countdownBanner.style.animation = '';
        sfx.play(label === 'GO!' ? 'countdown_go' : 'countdown_tick');
        state.lastCountdownLabel = label;
      }
      if (label === 'GO!') state.goBannerUntilMs = now + 420;
    }
  } else {
    if (prevCd > 0 && state.lastCountdownLabel !== 'GO!') {
      state.lastCountdownLabel = 'GO!';
      state.goBannerUntilMs = now + 520;
      if (els.countdownBanner) {
        els.countdownBanner.textContent = 'GO!';
        els.countdownBanner.classList.add('is-go');
        els.countdownBanner.classList.remove('hidden');
        sfx.play('countdown_go');
      }
    } else if (els.countdownBanner && now > state.goBannerUntilMs) {
      els.countdownBanner.classList.add('hidden');
      state.lastCountdownLabel = '';
    }
  }

  const kartNameById = new Map((snap.k || []).map((k) => [k.i, k.n]));

  // Process authoritative combat & world events
  if (snap.ev && snap.ev.length > 0) {
    for (const ev of snap.ev) {
      const kind = ev[0];
      if (kind === 'jpad') {
        const pid = ev[1];
        const jpos = renderer.lastKartPos.get(pid) || (pid === state.playerId ? state.localKart : null);
        if (renderer.mapId === 'ruins' && jpos) {
          renderer.spawnFountainSplash(jpos.x, jpos.y, jpos.z);
        }
        if (pid === state.playerId) {
          sfx.play('jump');
          renderer.addShake(0.6);
        }
      } else if (kind === 'bpad' && ev[1] === state.playerId) {
        sfx.play('boost');
        renderer.addShake(0.45);
      } else if (kind === 'box') {
        const [, collectorId, bx, by, bz, wIdx] = ev;
        if (collectorId === state.playerId) {
          renderer.spawnPickupJumpBag(bx, by + 1.8, bz);
          sfx.play('pop');
          startStashReveal(wIdx);
        } else {
          renderer.spawnStashPuff(bx, by + 1.6, bz, false);
        }
      } else if (kind === 'trap') {
        const [, victimId, tx, ty, tz, dmg] = ev;
        renderer.spawnTrapGotcha(victimId, tx, ty, tz);
        if (victimId === state.playerId) {
          sfx.play('pop');
          sfx.play('trap');
          renderer.addShake(0.85);
          const lines = dmg > 0
            ? [`It was a trap! (-${dmg} HP)`, `Bamboozled! Fake Stash Bag! (-${dmg} HP)`, `Gotcha! Rigged zip pouch! (-${dmg} HP)`]
            : ['It was a trap! Lucky escape — 0 damage!', 'It was a trap! Too low or shielded to hurt!'];
          const line = lines[Math.floor(Math.random() * lines.length)];
          if (els.trapToast) {
            els.trapToast.textContent = line;
            els.trapToast.classList.remove('hidden');
            state.trapToastUntilMs = performance.now() + 2400;
          }
          clearStashReveal();
          updateWeaponButtonUI();
        } else if (state.localKart && Math.hypot(state.localKart.x - tx, state.localKart.z - tz) < 62) {
          sfx.play('pop');
        }
      } else if (kind === 'bag_drop') {
        const [, bid, bx, by, bz] = ev;
        renderer.triggerBagDrop(bid, bx, by, bz);
        sfx.play('bag_drop');
      } else if (kind === 'fire') {
        const [, pid, wIdx] = ev;
        renderer.triggerKartSquash(pid, 0.8, 1.18);
        if (pid === state.playerId) {
          const w = window.KartPhysics.WEAPONS_3D[wIdx];
          sfx.play(w ? w.id : 'pickup');
        }
      } else if (kind === 'zap') {
        const [, x, y, z] = ev;
        renderer.spawnZapBolt(x, y, z);
        if (state.localKart && Math.hypot(state.localKart.x - x, state.localKart.z - z) < 55) {
          renderer.addShake(0.95);
          sfx.play('zap');
        }
      } else if (kind === 'hammer') {
        const [, x, y, z, rad] = ev;
        renderer.spawnHammerSmash(x, y, z, rad || 18.5);
        if (state.localKart && Math.hypot(state.localKart.x - x, state.localKart.z - z) < 48) {
          renderer.addShake(1.4);
          sfx.play('hammer');
        }
      } else if (kind === 'glove') {
        const [, x, y, z] = ev;
        renderer.spawnGlovePow(x, y, z);
        if (state.localKart && Math.hypot(state.localKart.x - x, state.localKart.z - z) < 42) {
          renderer.addShake(0.85);
          sfx.play('glove');
        }
      } else if (kind === 'freeze') {
        const [, vid, x, y, z] = ev;
        renderer.spawnFreezePop(x, y, z);
        renderer.triggerKartSquash(vid, 0.72, 1.15);
        if (vid === state.playerId) sfx.play('freeze');
      } else if (kind === 'exp') {
        const [, x, y, z, rad] = ev;
        renderer.spawnExplosion(x, y, z, rad || 12);
        if (state.localKart) {
          const dist = Math.hypot(state.localKart.x - x, state.localKart.y - y, state.localKart.z - z);
          if (dist < 42) {
            renderer.addShake(Math.max(0.45, 1.5 - dist * 0.025));
            sfx.play('exp');
          }
        }
      } else if (kind === 'hurt') {
        renderer.triggerKartSquash(ev[1], 0.7, 1.22);
        if (ev[1] === state.playerId) {
          renderer.addShake(0.95);
          sfx.play('hurt');
        }
      } else if (kind === 'hit') {
        renderer.triggerKartSquash(ev[1], 1.15, 1.12);
        if (ev[1] === state.playerId) {
          sfx.play('hit');
        }
      } else if (kind === 'shd' && ev[1] === state.playerId) {
        sfx.play('shield');
      } else if (kind === 'resp' && ev[1] === state.playerId) {
        sfx.play('pickup');
      } else if (kind === 'portal') {
        const [, pid, x1, y1, z1, x2, y2, z2] = ev;
        const pCount = renderer.lowGraphics ? 5 : 10;
        for (let p = 0; p < pCount; p++) {
          renderer.spawnParticle(x1, y1 + 1, z1, (Math.random() - 0.5) * 12, 6 + Math.random() * 10, (Math.random() - 0.5) * 12, '#c084fc', 1.2, 0.45);
          renderer.spawnParticle(x2, y2 + 1, z2, (Math.random() - 0.5) * 12, 6 + Math.random() * 10, (Math.random() - 0.5) * 12, '#e9d5ff', 1.2, 0.45);
        }
        if (pid === state.playerId) {
          sfx.play('shield');
          renderer.addShake(0.5);
        }
      } else if (kind === 'kill') {
        const [, killerId, victimId, wIdx] = ev;
        const killerName = kartNameById.get(killerId) || 'Arena';
        const victimName = kartNameById.get(victimId) || 'Racer';
        const wDef = wIdx >= 0 ? window.KartPhysics.WEAPONS_3D[wIdx] : null;
        const tag = wDef ? wDef.name : 'Ram';
        pushKillFeed(`${killerName} [${tag}] ${victimName}`, wDef ? wDef.color : '#ffd447');
        const vpos = renderer.lastKartPos.get(victimId) || (victimId === state.playerId ? state.localKart : null);
        if (vpos) {
          renderer.spawnConfettiBurst(vpos.x, vpos.y, vpos.z);
          renderer.spawnComicPopup('BOOM', vpos.x, vpos.y + 1.5, vpos.z, 10.6);
          if (renderer.mapId === 'grove') {
            renderer.spawnFireworkShow(vpos.x, vpos.y + 2, vpos.z);
          }
        }
      }
    }
  }

  if (!Array.isArray(snap.k)) return;

  const srvLocal = snap.k.find((k) => k.i === state.playerId);
  if (srvLocal) {
    if (!state.localKart) {
      state.localKart = window.KartPhysics.createKartState(srvLocal.i, srvLocal.n, srvLocal.c);
    }
    state.localKart.colorIndex = srvLocal.c;
    state.localKart.kartStyle = typeof srvLocal.ks === 'number' ? srvLocal.ks : srvLocal.c;
    state.localKart.name = srvLocal.n;

    state.localWeaponIdx = typeof srvLocal.wi === 'number' ? srvLocal.wi : -1;
    state.localWeaponAmmo = srvLocal.wa || 0;
    state.localRespawnTimer = srvLocal.rt || 0;
    state.localKills = srvLocal.sc || 0;
    state.localShieldOn = Boolean(srvLocal.sh);
    state.localSpawnInvuln = Boolean(srvLocal.si);
    state.localFrozen = Boolean(srvLocal.fz);

    if (state.localRespawnTimer > 0) {
      els.respawnBanner.classList.remove('hidden');
      els.respawnCountdown.textContent = `Respawning in ${Math.max(1, Math.ceil(state.localRespawnTimer))}...`;
      state.pred.pendingInputs = [];
      applySnapshotToKart(state.localKart, srvLocal);
    } else {
      els.respawnBanner.classList.add('hidden');
      if (!state.pred.initialized) {
        state.pred.initialized = true;
        applySnapshotToKart(state.localKart, srvLocal);
        state.pred.prevX = state.localKart.x;
        state.pred.prevY = state.localKart.y;
        state.pred.prevZ = state.localKart.z;
        state.pred.prevYaw = state.localKart.yaw;
      } else {
        const predAlpha = Math.max(0, Math.min(1, state.pred.accum / FIXED_PRED_DT));
        const curRenderX = lerp(state.pred.prevX, state.localKart.x, predAlpha);
        const curRenderY = lerp(state.pred.prevY, state.localKart.y, predAlpha);
        const curRenderZ = lerp(state.pred.prevZ, state.localKart.z, predAlpha);
        const curRenderYaw = lerpAngle(state.pred.prevYaw, state.localKart.yaw, predAlpha);
        const prevDisplayX = curRenderX - state.pred.errX;
        const prevDisplayY = curRenderY - state.pred.errY;
        const prevDisplayZ = curRenderZ - state.pred.errZ;
        const prevDisplayYaw = curRenderYaw - state.pred.errYaw;

        if (!state.pred.replayKart) {
          state.pred.replayKart = window.KartPhysics.createKartState(srvLocal.i, srvLocal.n, srvLocal.c);
        }
        const replay = state.pred.replayKart;
        replay.id = srvLocal.i;
        replay.name = srvLocal.n;
        replay.colorIndex = srvLocal.c;
        applySnapshotToKart(replay, srvLocal);
        replay.wheelSpin = state.localKart.wheelSpin;

        const ackSeq = srvLocal.sq || 0;
        const kept = [];
        for (const item of state.pred.pendingInputs) {
          if (item.seq > ackSeq) {
            kept.push(item);
            window.KartPhysics.stepKart(replay, item.inp, item.dt, renderer.mapDef);
          }
        }
        state.pred.pendingInputs = kept;

        const dx = replay.x - prevDisplayX;
        const dy = replay.y - prevDisplayY;
        const dz = replay.z - prevDisplayZ;
        const dist = Math.hypot(dx, dy, dz);

        Object.assign(state.localKart, replay);
        state.pred.prevX = replay.x;
        state.pred.prevY = replay.y;
        state.pred.prevZ = replay.z;
        state.pred.prevYaw = replay.yaw;
        state.pred.accum = 0;

        if (dist > 18) {
          state.pred.errX = 0;
          state.pred.errY = 0;
          state.pred.errZ = 0;
          state.pred.errYaw = 0;
        } else {
          state.pred.errX = dx;
          state.pred.errY = dy;
          state.pred.errZ = dz;
          state.pred.errYaw = normalizeAngle(replay.yaw - prevDisplayYaw);
        }
      }
    }

    const hpPct = Math.max(0, Math.min(100, srvLocal.hp));
    els.hudHpFill.style.width = `${hpPct}%`;
    els.hudHpText.textContent = state.localRespawnTimer > 0 ? 'DESTROYED' : `${srvLocal.hp} / 100`;
    els.hudKills.textContent = `Kills: ${state.localKills}`;

    els.hudShields.textContent = '';
    if (state.localShieldOn) {
      const pip = document.createElement('span');
      pip.className = 'shield-pip';
      els.hudShields.appendChild(pip);
    }

    updateWeaponButtonUI();
  }

  // Live Ranked FFA Leaderboard (Top-left HUD + Tab full standings)
  const ranked = snap.k.filter((rk) => rk.cn);
  ranked.sort((a, b) => ((b.sc || 0) - (a.sc || 0)) || ((a.dt || 0) - (b.dt || 0)));

  els.hudTeammates.textContent = '';
  ranked.forEach((rk, idx) => {
    const row = document.createElement('div');
    row.className = rk.i === state.playerId ? 'teammate-row is-local' : 'teammate-row';

    const rankEl = document.createElement('span');
    rankEl.className = 'rank-num';
    rankEl.textContent = `${idx + 1}`;

    const dot = document.createElement('span');
    dot.className = 'color-dot';
    dot.style.width = '8px';
    dot.style.height = '8px';
    dot.style.backgroundColor = PLAYER_COLORS[rk.c] || PLAYER_COLORS[0];

    const name = document.createElement('span');
    name.className = 'teammate-name';
    name.textContent = rk.n;

    const kills = document.createElement('span');
    kills.className = 'kills-badge';
    kills.textContent = `${rk.sc || 0} KO`;

    row.appendChild(rankEl);
    row.appendChild(dot);
    row.appendChild(name);
    if (rk.bo) {
      const bp = document.createElement('span');
      bp.className = 'bot-pill';
      bp.textContent = 'BOT';
      row.appendChild(bp);
    }
    row.appendChild(kills);
    els.hudTeammates.appendChild(row);
  });

  if (els.scoreboardBody) {
    els.scoreboardBody.textContent = '';
    ranked.forEach((rk, idx) => {
      const tr = document.createElement('tr');
      const tdR = document.createElement('td');
      tdR.textContent = `#${idx + 1}`;
      const tdN = document.createElement('td');
      tdN.textContent = rk.bo ? `${rk.n} [BOT]` : rk.n;
      const tdK = document.createElement('td');
      tdK.textContent = String(rk.sc || 0);
      const tdD = document.createElement('td');
      tdD.textContent = String(rk.dt || 0);
      tr.appendChild(tdR);
      tr.appendChild(tdN);
      tr.appendChild(tdK);
      tr.appendChild(tdD);
      els.scoreboardBody.appendChild(tr);
    });
  }
}

// ---------- Networking Setup ----------
const net = new window.EmberNet({
  onStatus: (text, isErr) => setConnBanner(text, isErr),
  onPing: (rtt) => {
    state.pingMs = rtt;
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
          initKartArena(state.selectedMap, state.selectedGameTime);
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
        }
        break;

      case 'game_started':
        state.isSolo = Boolean(msg.isSolo);
        if (msg.playerId) state.playerId = msg.playerId;
        if (typeof msg.colorIndex === 'number') state.playerColorIndex = msg.colorIndex;
        state.hostId = msg.hostId;
        net.setInActiveMatch(true);
        resetMatchClientState();
        initKartArena(msg.mapId || state.selectedMap, msg.gameTimeMinutes);
        if (state.isSolo && els.countdownBanner) {
          state.countdownTimer = 3.5;
          state.lastCountdownLabel = '3';
          els.countdownBanner.textContent = '3';
          els.countdownBanner.classList.remove('hidden', 'is-go');
        }
        showScreen('game');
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

// ---------- Driving & Combat Input ----------
function getKartInput() {
  let throttle = 0;
  let steer = 0;

  if (state.keys.has('KeyW') || state.keys.has('ArrowUp')) throttle += 1;
  if (state.keys.has('KeyS') || state.keys.has('ArrowDown')) throttle -= 1;
  if (state.keys.has('KeyA') || state.keys.has('ArrowLeft')) steer += 1;
  if (state.keys.has('KeyD') || state.keys.has('ArrowRight')) steer -= 1;

  if (state.touchJoy.active) {
    throttle += -state.touchJoy.dy;
    steer += -state.touchJoy.dx;
  }

  throttle = Math.max(-1, Math.min(1, throttle));
  steer = Math.max(-1, Math.min(1, steer));

  const drift = state.keys.has('ShiftLeft') || state.keys.has('ShiftRight') || state.touchDriftActive;
  const wantActionHeld = state.keys.has('Space') || state.touchActionHeld || state.mouseActionHeld;
  const hasWeapon = state.localWeaponIdx >= 0 && state.localWeaponAmmo > 0;

  const fire = hasWeapon && (wantActionHeld || state.actionEdgeQueued);
  const jump = state.hopKeyQueued || (!hasWeapon && state.actionEdgeQueued);

  state.hopKeyQueued = false;
  state.actionEdgeQueued = false;

  return { throttle, steer, drift, jump, fire };
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'F3') {
    e.preventDefault();
    state.debugVisible = !state.debugVisible;
    if (els.debugOverlay) {
      els.debugOverlay.classList.toggle('hidden', !state.debugVisible);
      els.debugOverlay.setAttribute('aria-hidden', state.debugVisible ? 'false' : 'true');
    }
    return;
  }
  const activeTag = document.activeElement ? document.activeElement.tagName : '';
  const typing = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

  if (!typing && e.code === 'KeyM') {
    const muted = sfx.toggleMute();
    updateMuteIcons(muted);
    return;
  }

  if (state.screen === 'game' && !typing) {
    sfx.unlock();
    if (e.code === 'Tab') {
      e.preventDefault();
      if (els.overlayScoreboard && els.overlayGameover.classList.contains('hidden')) {
        els.overlayScoreboard.classList.remove('hidden');
      }
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) {
        state.actionEdgeQueued = true;
        if (!state.stashReveal.active && state.localWeaponIdx >= 0 && state.localWeaponAmmo > 0) {
          net.send({ type: 'attack' });
        }
      }
    }
    if (e.code === 'KeyF' || e.code === 'KeyC') {
      if (!e.repeat) state.hopKeyQueued = true;
    }
    state.keys.add(e.code);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Tab' && els.overlayScoreboard) {
    els.overlayScoreboard.classList.add('hidden');
  }
  state.keys.delete(e.code);
});

window.addEventListener('blur', () => {
  state.keys.clear();
  state.touchDriftActive = false;
  state.touchActionHeld = false;
  state.mouseActionHeld = false;
  if (els.overlayScoreboard) els.overlayScoreboard.classList.add('hidden');
});

function triggerFireOrHop() {
  if (state.screen !== 'game') return;
  sfx.unlock();
  state.actionEdgeQueued = true;
  if (!state.stashReveal.active && state.localWeaponIdx >= 0 && state.localWeaponAmmo > 0) {
    net.send({ type: 'attack' });
  }
}

els.btnAttack.addEventListener('touchstart', (e) => {
  document.body.classList.add('is-touch');
  e.stopPropagation();
  e.preventDefault();
  state.touchActionHeld = true;
  triggerFireOrHop();
}, { passive: false });

els.btnAttack.addEventListener('touchend', (e) => {
  e.stopPropagation();
  state.touchActionHeld = false;
});

els.btnAttack.addEventListener('touchcancel', () => {
  state.touchActionHeld = false;
});

els.btnAttack.addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (!document.body.classList.contains('is-touch')) {
    triggerFireOrHop();
  }
});

els.canvas.addEventListener('mousedown', (e) => {
  if (document.body.classList.contains('is-touch')) return;
  if (e.button === 0 && state.screen === 'game') {
    state.mouseActionHeld = true;
    triggerFireOrHop();
  }
});

window.addEventListener('mouseup', () => {
  state.mouseActionHeld = false;
});

if (els.btnDrift) {
  const setDrift = (on) => {
    state.touchDriftActive = on;
    els.btnDrift.classList.toggle('active', on);
  };
  els.btnDrift.addEventListener('touchstart', (e) => {
    document.body.classList.add('is-touch');
    e.stopPropagation();
    e.preventDefault();
    sfx.unlock();
    setDrift(true);
  }, { passive: false });
  els.btnDrift.addEventListener('touchend', (e) => {
    e.stopPropagation();
    setDrift(false);
  });
  els.btnDrift.addEventListener('touchcancel', () => setDrift(false));
}

// Mobile Virtual Driving Joystick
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

// ---------- Interpolation & Render Assembly ----------
function buildInterpolatedFrame(nowMs, dt) {
  const karts = [];

  if (state.localKart) {
    const predAlpha = state.localRespawnTimer > 0 ? 1 : Math.max(0, Math.min(1, state.pred.accum / FIXED_PRED_DT));
    const baseX = lerp(state.pred.prevX || state.localKart.x, state.localKart.x, predAlpha);
    const baseY = lerp(state.pred.prevY || state.localKart.y, state.localKart.y, predAlpha);
    const baseZ = lerp(state.pred.prevZ || state.localKart.z, state.localKart.z, predAlpha);
    const baseYaw = lerpAngle(state.pred.prevYaw ?? state.localKart.yaw, state.localKart.yaw, predAlpha);
    karts.push({
      ...state.localKart,
      x: baseX - state.pred.errX,
      y: baseY - state.pred.errY,
      z: baseZ - state.pred.errZ,
      yaw: baseYaw - state.pred.errYaw,
      respawnTimer: state.localRespawnTimer,
      weaponIdx: state.localWeaponIdx,
      shieldOn: state.localShieldOn,
      spawnInvuln: state.localSpawnInvuln,
      frozen: state.localFrozen
    });
  }

  const snaps = state.snapshots;
  if (snaps.length === 0) {
    return { karts, combat: null };
  }

  const renderTime = nowMs - state.interpDelayMs;
  let s0 = snaps[0];
  let s1 = snaps[snaps.length - 1];
  let alpha = 1;
  let extrapSec = 0;

  if (snaps.length >= 2) {
    if (renderTime >= s1.recvTime) {
      // Snapshot delayed over internet: smoothly extrapolate using server velocity (capped at 85ms)
      s0 = s1;
      alpha = 1;
      extrapSec = Math.min(0.085, (renderTime - s1.recvTime) / 1000);
    } else {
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
  }

  const d0Map = new Map((s0.data.k || []).map((k) => [k.i, k]));
  for (const k1 of (s1.data.k || [])) {
    if (k1.i === state.playerId || !k1.cn) continue;
    const k0 = d0Map.get(k1.i);
    const speed = k0 ? lerp(k0.sp, k1.sp, alpha) : k1.sp;
    const prevSpin = state.remoteWheelSpin.get(k1.i) || 0;
    const wheelSpin = prevSpin + speed * dt * 1.4;
    state.remoteWheelSpin.set(k1.i, wheelSpin);

    karts.push({
      id: k1.i,
      name: k1.n,
      colorIndex: k1.c,
      kartStyle: typeof k1.ks === 'number' ? k1.ks : k1.c,
      x: (k0 ? lerp(k0.x, k1.x, alpha) : k1.x) + (k1.vx || 0) * extrapSec,
      y: (k0 ? lerp(k0.y, k1.y, alpha) : k1.y) + (k1.vy || 0) * extrapSec,
      z: (k0 ? lerp(k0.z, k1.z, alpha) : k1.z) + (k1.vz || 0) * extrapSec,
      vy: k1.vy || 0,
      yaw: k0 ? lerpAngle(k0.yw, k1.yw, alpha) : k1.yw,
      pitch: k0 ? lerp(k0.pt, k1.pt, alpha) : k1.pt,
      roll: k0 ? lerp(k0.rl, k1.rl, alpha) : k1.rl,
      speed,
      steerAngle: k0 ? lerp(k0.st, k1.st, alpha) : k1.st,
      driftDir: k1.dr,
      driftCharge: k1.dc,
      boostTimer: k1.bt,
      grounded: Boolean(k1.gr),
      respawnTimer: k1.rt || 0,
      weaponIdx: typeof k1.wi === 'number' ? k1.wi : -1,
      shieldOn: Boolean(k1.sh),
      spawnInvuln: Boolean(k1.si),
      frozen: Boolean(k1.fz),
      wheelSpin
    });
  }

  const p0Map = new Map((s0.data.pr || []).map((p) => [p[0], p]));
  const projectiles = (s1.data.pr || []).map((p1) => {
    const p0 = p0Map.get(p1[0]);
    return {
      id: p1[0],
      kind: p1[1],
      x: p0 ? lerp(p0[2], p1[2], alpha) : p1[2],
      y: p0 ? lerp(p0[3], p1[3], alpha) : p1[3],
      z: p0 ? lerp(p0[4], p1[4], alpha) : p1[4],
      yaw: p0 ? lerpAngle(p0[5], p1[5], alpha) : p1[5],
      ownerId: p1[6] || ''
    };
  });

  const mines = (s1.data.mn || []).map((m) => ({
    id: m[0],
    x: m[1],
    y: m[2],
    z: m[3],
    armed: Boolean(m[4]),
    colorIndex: m[5]
  }));

  return {
    karts,
    combat: {
      boxes: s1.data.bx || [],
      projectiles,
      mines,
      lavaBombs: s1.data.lb || []
    }
  };
}

function updateDrivingHUD(kart) {
  const tl = Math.max(0, Math.ceil(state.localTimerRemaining));
  const mins = String(Math.floor(tl / 60)).padStart(2, '0');
  const secs = String(tl % 60).padStart(2, '0');
  els.hudTimer.textContent = `${mins}:${secs}`;
  els.hudTimer.classList.toggle('urgent', tl <= 15);

  const kmh = state.localRespawnTimer > 0 ? 0 : Math.round(Math.abs(kart.speed) * 1.8);
  els.hudSpeed.textContent = `${kmh} km/h`;
  els.hudBoostTag.classList.toggle('hidden', kart.boostTimer <= 0 || state.localRespawnTimer > 0);

  const driftPct = kart.driftDir !== 0 && state.localRespawnTimer <= 0
    ? Math.min(100, (kart.driftCharge / window.KartPhysics.TUNING.driftChargeThreshold) * 100)
    : 0;
  els.hudDriftFill.style.width = `${driftPct}%`;
}

let lastFrameMs = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  if (state.screen === 'home' && homePreview) {
    homePreview.render(nowMs / 1000);
  }

  if (state.screen === 'game' && state.localKart) {
    const latestSnap = state.snapshots.length > 0 ? state.snapshots[state.snapshots.length - 1].data : null;
    const inPlay = (!latestSnap || latestSnap.ph === 'playing') && state.countdownTimer <= 0;

    if (inPlay && state.localRespawnTimer <= 0) {
      const inp = getKartInput();
      const sentSeq = net.sendInput(inp.throttle, inp.steer, inp.drift, inp.jump, inp.fire);
      const recordSeq = sentSeq !== null ? sentSeq : net.inputSeq;

      state.pred.accum += dt;
      let steps = 0;
      while (state.pred.accum >= FIXED_PRED_DT && steps < 2) {
        state.pred.prevX = state.localKart.x;
        state.pred.prevY = state.localKart.y;
        state.pred.prevZ = state.localKart.z;
        state.pred.prevYaw = state.localKart.yaw;

        const wasGrounded = state.localKart.grounded;
        const prevVy = state.localKart.vy;

        window.KartPhysics.stepKart(state.localKart, inp, FIXED_PRED_DT, renderer.mapDef);
        if (wasGrounded && !state.localKart.grounded && state.localKart.vy > 12) {
          sfx.play('jump');
        }
        if (!wasGrounded && state.localKart.grounded && prevVy < -24) {
          renderer.addShake(0.75);
        }

        state.pred.pendingInputs.push({ seq: recordSeq, inp, dt: FIXED_PRED_DT });
        if (state.pred.pendingInputs.length > 90) {
          state.pred.pendingInputs.shift();
        }
        state.pred.accum -= FIXED_PRED_DT;
        steps += 1;
      }
      if (state.pred.accum > FIXED_PRED_DT * 2) {
        state.pred.accum = 0;
      }

      const decay = Math.pow(0.0004, dt);
      state.pred.errX *= decay;
      state.pred.errY *= decay;
      state.pred.errZ *= decay;
      state.pred.errYaw *= decay;
    } else if (state.localRespawnTimer > 0) {
      net.sendInput(0, 0, false, false, false);
    }

    if (state.killFeedItems.length > 0) {
      const hasExpired = state.killFeedItems.some((it) => it.expiresAt <= nowMs);
      if (hasExpired) renderKillFeed();
    }
    if (els.trapToast && state.trapToastUntilMs > 0 && nowMs > state.trapToastUntilMs) {
      state.trapToastUntilMs = 0;
      els.trapToast.classList.add('hidden');
    }

    updateDrivingHUD(state.localKart);
    updateStashReveal(nowMs);
    sfx.updateEngine(state.localKart.speed, state.localKart.boostTimer > 0, inPlay && state.localRespawnTimer <= 0);
    const { karts, combat } = buildInterpolatedFrame(nowMs, dt);
    let dangerRocket = null;
    let dangerDist = Infinity;
    if (combat && Array.isArray(combat.projectiles) && combat.projectiles.length > 0 && state.localKart) {
      let nearestRocketDist = Infinity;
      for (let i = 0; i < combat.projectiles.length; i++) {
        const pr = combat.projectiles[i];
        if (pr.kind !== 5) continue;
        const d = Math.hypot(pr.x - state.localKart.x, pr.y - state.localKart.y, pr.z - state.localKart.z);
        if (d < nearestRocketDist) nearestRocketDist = d;
        if (pr.ownerId !== state.playerId && state.localRespawnTimer <= 0 && d < 36 && d < dangerDist) {
          dangerDist = d;
          dangerRocket = pr;
        }
      }
      if (nearestRocketDist < 48 && nowMs - state.lastRocketWhooshAtMs > 260) {
        state.lastRocketWhooshAtMs = nowMs;
        const vol = Math.max(0.025, Math.min(0.16, 0.16 * (1 - nearestRocketDist / 50)));
        sfx.playProximityWhoosh(vol);
      }
    }
    if (els.rocketDangerArrow) {
      const showArrow = Boolean(dangerRocket && state.localKart && state.localRespawnTimer <= 0);
      els.rocketDangerArrow.classList.toggle('hidden', !showArrow);
      if (showArrow) {
        const dx = dangerRocket.x - state.localKart.x;
        const dz = dangerRocket.z - state.localKart.z;
        const yaw = state.localKart.yaw || 0;
        const fwdDot = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
        const rightDot = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
        const deg = (Math.atan2(rightDot, fwdDot) * 180) / Math.PI;
        if (els.rocketDangerIcon) {
          els.rocketDangerIcon.style.transform = `rotate(${deg.toFixed(1)}deg)`;
        }
        if (nowMs - state.lastLockBeepAtMs > 420) {
          state.lastLockBeepAtMs = nowMs;
          sfx.play('lock_beep');
        }
      }
    }
    const aliveList = karts.filter((k) => (k.respawnTimer || 0) <= 0);
    renderer.updateEffects(dt, aliveList, nowMs / 1000);
    renderer.render(karts, state.playerId, dt, nowMs / 1000, combat);

    state.fpsFrames += 1;
    if (nowMs - state.fpsLastAt >= 500) {
      state.fps = Math.round((state.fpsFrames * 1000) / (nowMs - state.fpsLastAt));
      state.fpsFrames = 0;
      state.fpsLastAt = nowMs;

      if (!renderer.lowGraphics && !state.manualGfxOverride && state.fps > 0 && state.fps < 34) {
        state.lowFpsStreak += 1;
        if (state.lowFpsStreak >= 5) {
          state.lowFpsStreak = 0;
          state.autoLoweredGfx = true;
          renderer.setLowGraphics(true);
          syncLowGfxButtons();
        }
      } else {
        state.lowFpsStreak = 0;
      }
    }
    if (state.debugVisible && els.debugOverlay && nowMs - state.debugLastDrawAt >= 200) {
      state.debugLastDrawAt = nowMs;
      const stats = renderer.getDebugStats();
      const kbps = (net.getBytesPerSec() / 1024).toFixed(1);
      const tickStr = state.serverTickMs > 0 ? `${state.serverTickMs.toFixed(2)} ms` : 'n/a';
      els.debugOverlay.textContent =
        `FPS: ${state.fps}${state.autoLoweredGfx ? ' (Auto-Low)' : ''}\n` +
        `Ping: ${state.pingMs} ms\n` +
        `Server Tick: ${tickStr}\n` +
        `Draw Calls: ${stats.drawCalls} (${stats.triangles} tris)\n` +
        `Data In: ${kbps} KB/s`;
    }
  } else {
    sfx.stopEngine();
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- UI Event Bindings ----------
function updateHomeSelectionSummary() {
  if (!els.homeSelPill) return;
  const mapObj = MAPS.find((m) => m.id === state.selectedMap) || MAPS[0];
  const kartObj = KART_STYLES.find((k) => k.id === state.selectedKartStyle) || KART_STYLES[0];
  els.homeSelPill.textContent = `${mapObj.name} • ${kartObj.name} • ${state.selectedGameTime} min`;
}
updateHomeSelectionSummary();

if (els.homeTimeGrid) {
  const timeBtns = els.homeTimeGrid.querySelectorAll('.time-btn');
  timeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.unlock();
      sfx.play('click');
      const mins = Number(btn.dataset.minutes);
      if (!Number.isFinite(mins)) return;
      state.selectedGameTime = mins;
      timeBtns.forEach((b) => b.classList.toggle('active', b === btn));
      updateHomeSelectionSummary();
    });
  });
}

if (els.homeMapGrid) {
  const mapBtns = els.homeMapGrid.querySelectorAll('.map-btn');
  mapBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.unlock();
      sfx.play('click');
      const mapId = btn.dataset.map;
      if (!mapId) return;
      state.selectedMap = mapId;
      mapBtns.forEach((b) => b.classList.toggle('active', b === btn));
      updateHomeSelectionSummary();
    });
  });
}

if (els.homeKartGrid) {
  const kartBtns = els.homeKartGrid.querySelectorAll('.kart-btn');
  kartBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.unlock();
      sfx.play('click');
      const kIdx = Number(btn.dataset.kart);
      if (!Number.isInteger(kIdx)) return;
      state.selectedKartStyle = kIdx;
      kartBtns.forEach((b) => b.classList.toggle('active', b === btn));
      if (homePreview) homePreview.setStyle(kIdx);
      updateHomeSelectionSummary();
    });
  });
}

if (els.btnPickerOpen && els.overlayHomePicker) {
  els.btnPickerOpen.addEventListener('click', () => {
    sfx.unlock();
    sfx.play('click');
    els.overlayHomePicker.classList.remove('hidden');
  });
}

if (els.btnPickerClose && els.overlayHomePicker) {
  els.btnPickerClose.addEventListener('click', () => {
    sfx.unlock();
    sfx.play('click');
    els.overlayHomePicker.classList.add('hidden');
  });
}

if (els.overlayHomePicker) {
  els.overlayHomePicker.addEventListener('click', (e) => {
    if (e.target === els.overlayHomePicker) {
      els.overlayHomePicker.classList.add('hidden');
    }
  });
}

function toggleLowGraphics() {
  state.manualGfxOverride = true;
  state.autoLoweredGfx = false;
  renderer.setLowGraphics(!renderer.lowGraphics);
  syncLowGfxButtons();
}

if (els.btnLowGfxHome) {
  els.btnLowGfxHome.addEventListener('click', () => {
    sfx.unlock();
    sfx.play('click');
    toggleLowGraphics();
  });
}
if (els.btnLowGfx) {
  els.btnLowGfx.addEventListener('click', (e) => {
    e.currentTarget.blur();
    toggleLowGraphics();
  });
}

if (els.btnPlay) {
  els.btnPlay.addEventListener('click', () => {
    sfx.unlock();
    sfx.play('click');
    els.homeError.textContent = '';
    const name = sanitizeNameInput(els.playerName.value) || 'Racer';
    els.playerName.value = name;
    state.playerName = name;
    net.connect(() => {
      net.send({
        type: 'play_solo',
        name,
        gameTimeMinutes: state.selectedGameTime,
        mapId: state.selectedMap,
        kartStyle: state.selectedKartStyle
      });
    });
  });
}

els.btnCreate.addEventListener('click', () => {
  sfx.unlock();
  sfx.play('click');
  els.homeError.textContent = '';
  const name = sanitizeNameInput(els.playerName.value) || 'Racer';
  els.playerName.value = name;
  state.isSolo = false;
  net.connect(() => {
    net.send({
      type: 'create_room',
      name,
      gameTimeMinutes: state.selectedGameTime,
      mapId: state.selectedMap,
      kartStyle: state.selectedKartStyle
    });
  });
});

function submitJoinRoom() {
  sfx.unlock();
  sfx.play('click');
  els.homeError.textContent = '';
  const name = sanitizeNameInput(els.playerName.value) || 'Racer';
  const roomId = els.joinRoomId.value.trim().toUpperCase();
  els.playerName.value = name;
  els.joinRoomId.value = roomId;
  if (!roomId) {
    els.homeError.textContent = 'Enter a room code to join friends';
    if (els.homeJoinBox) els.homeJoinBox.classList.remove('hidden');
    els.joinRoomId.focus();
    return;
  }
  state.isSolo = false;
  net.connect(() => {
    net.send({ type: 'join_room', roomId, name, kartStyle: state.selectedKartStyle });
  });
}

els.btnJoin.addEventListener('click', () => {
  const code = els.joinRoomId.value.trim();
  if (els.homeJoinBox && els.homeJoinBox.classList.contains('hidden') && !code) {
    sfx.unlock();
    sfx.play('click');
    els.homeError.textContent = '';
    els.homeJoinBox.classList.remove('hidden');
    els.joinRoomId.focus();
    return;
  }
  submitJoinRoom();
});

if (els.btnJoinGo) {
  els.btnJoinGo.addEventListener('click', submitJoinRoom);
}

els.joinRoomId.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    submitJoinRoom();
  }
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
  if (!document.fullscreenElement && !document.webkitFullscreenElement) {
    if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    } else if (el.webkitRequestFullscreen) {
      try { el.webkitRequestFullscreen(); } catch (_) {}
    }
  }
  if (screen.orientation && screen.orientation.lock) {
    screen.orientation.lock('landscape').catch(() => {});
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
  state.isSolo = false;
  net.setInActiveMatch(false);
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
const isIphoneDevice = /iPhone|iPod/i.test(navigator.userAgent || '') ||
  (/MacIntel/i.test(navigator.platform || '') && navigator.maxTouchPoints > 1 && Math.min(window.screen.width, window.screen.height) <= 500);

function updateRotateOverlay() {
  if (!els.rotateOverlay) return;
  const isPortrait = window.innerHeight > window.innerWidth;
  const isTouch = document.body.classList.contains('is-touch');
  const shouldShow = isPortrait && (isIphoneDevice || (isTouch && state.screen === 'game'));
  els.rotateOverlay.classList.toggle('hidden', !shouldShow);
}

window.addEventListener('resize', () => {
  renderer.resize();
  updateRotateOverlay();
  if (state.screen === 'game') resetTouchJoystickRest();
});
window.addEventListener('orientationchange', () => {
  setTimeout(() => {
    renderer.resize();
    updateRotateOverlay();
    if (state.screen === 'game') resetTouchJoystickRest();
  }, 120);
});

updateRotateOverlay();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });
}

const params = new URLSearchParams(window.location.search);
const urlRoom = params.get('room');
if (urlRoom) {
  els.joinRoomId.value = urlRoom.trim().toUpperCase().slice(0, 6);
  if (els.homeJoinBox) els.homeJoinBox.classList.remove('hidden');
}

document.body.dataset.ready = '1';
net.tryResumeFromSession();
