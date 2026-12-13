// Atmospheric 2D Canvas renderer for Puff & Pass.
// Pre-renders cached stone floor tiles, torches, vignette lighting,
// character/enemy art, glowing projectiles, particles, and floating combat text.

(function () {
  const ARENA_W = 1600;
  const ARENA_H = 900;
  const WALL_MARGIN = 38;
  const TILE_SIZE = 64;

  const PLAYER_COLORS = ['#7fe0d0', '#ff8a3d', '#b07cff', '#ffd166', '#ff3d7f'];
  const PLAYER_DARK_COLORS = ['#2a6b62', '#8f4114', '#563294', '#8a6818', '#8a173e'];
  const WEAPON_META = [
    { name: 'Smoke Bomb', tag: 'SMK', color: '#8ef066' },
    { name: 'Frost Nova', tag: 'ICE', color: '#7ae8ff' },
    { name: 'Scatter Blaster', tag: 'SG', color: '#ffd447' },
    { name: 'Rail Lance', tag: 'RL', color: '#ff4d79' },
    { name: 'Shock Ring', tag: 'SHK', color: '#ff9f43' },
    { name: 'Dragon Breath', tag: 'FIR', color: '#ff6b35' },
    { name: 'Sawblade', tag: 'SAW', color: '#d8b4fe' },
    { name: 'Storm Strike', tag: 'ZAP', color: '#fef08a' }
  ];

  const MAPS = [
    {
      id: 'grove',
      obstacles: [],
      zones: [
        { type: 'boost', x: 420, y: 260, r: 44 },
        { type: 'boost', x: 1180, y: 260, r: 44 },
        { type: 'boost', x: 420, y: 640, r: 44 },
        { type: 'boost', x: 1180, y: 640, r: 44 }
      ]
    },
    {
      id: 'ruins',
      obstacles: [
        { x: 340, y: 210, w: 110, h: 110 },
        { x: 1150, y: 210, w: 110, h: 110 },
        { x: 340, y: 580, w: 110, h: 110 },
        { x: 1150, y: 580, w: 110, h: 110 }
      ],
      zones: [
        { type: 'heal', x: 800, y: 185, r: 58 },
        { type: 'heal', x: 800, y: 715, r: 58 }
      ]
    },
    {
      id: 'maze',
      obstacles: [
        { x: 470, y: 170, w: 220, h: 46 },
        { x: 910, y: 170, w: 220, h: 46 },
        { x: 470, y: 684, w: 220, h: 46 },
        { x: 910, y: 684, w: 220, h: 46 },
        { x: 260, y: 340, w: 48, h: 220 },
        { x: 1292, y: 340, w: 48, h: 220 }
      ],
      zones: [
        { type: 'portal', x: 140, y: 450, r: 36 },
        { type: 'portal', x: 1460, y: 450, r: 36 }
      ]
    },
    {
      id: 'swamp',
      obstacles: [
        { x: 520, y: 265, w: 170, h: 46 },
        { x: 910, y: 589, w: 170, h: 46 }
      ],
      zones: [
        { type: 'hazard', x: 430, y: 610, r: 66 },
        { type: 'hazard', x: 1170, y: 290, r: 66 },
        { type: 'boost', x: 800, y: 165, r: 42 },
        { type: 'boost', x: 800, y: 735, r: 42 }
      ]
    },
    {
      id: 'cyber',
      obstacles: [
        { x: 390, y: 335, w: 56, h: 230 },
        { x: 1154, y: 335, w: 56, h: 230 },
        { x: 670, y: 210, w: 260, h: 42 },
        { x: 670, y: 648, w: 260, h: 42 }
      ],
      zones: [
        { type: 'portal', x: 800, y: 115, r: 34 },
        { type: 'portal', x: 800, y: 785, r: 34 },
        { type: 'boost', x: 250, y: 450, r: 42 },
        { type: 'boost', x: 1350, y: 450, r: 42 }
      ]
    },
    {
      id: 'volcano',
      obstacles: [
        { x: 350, y: 195, w: 96, h: 96 },
        { x: 1154, y: 195, w: 96, h: 96 },
        { x: 350, y: 609, w: 96, h: 96 },
        { x: 1154, y: 609, w: 96, h: 96 }
      ],
      zones: [
        { type: 'hazard', x: 430, y: 450, r: 64 },
        { type: 'hazard', x: 1170, y: 450, r: 64 },
        { type: 'heal', x: 800, y: 165, r: 48 }
      ]
    }
  ];

  // Deterministic PRNG for floor tile cracks & moss so tiles stay consistent on resize
  function mulberry32(seed) {
    let t = seed >>> 0;
    return function () {
      t += 0x6d2b79f5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Shared drawing helpers
  function ball(ctx, x, y, r, innerColor, outerColor, outline = true) {
    const g = ctx.createRadialGradient(x - r * 0.28, y - r * 0.28, r * 0.1, x, y, r);
    g.addColorStop(0, innerColor);
    g.addColorStop(1, outerColor);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (outline) {
      ctx.strokeStyle = '#08140a';
      ctx.lineWidth = Math.min(2.8, Math.max(1.5, r * 0.14));
      ctx.stroke();
    }
  }

  function glow(ctx, x, y, r, rgb, alpha) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
    g.addColorStop(0.45, `rgba(${rgb}, ${alpha * 0.4})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function shad(ctx, x, y, rx, ry) {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 2, 10, 0.5)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function label(ctx, text, x, y, color, fontSize = 14, align = 'center') {
    ctx.save();
    ctx.font = `700 ${fontSize}px 'Fredoka', 'Plus Jakarta Sans', system-ui, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(3, fontSize * 0.22);
    ctx.strokeStyle = 'rgba(7, 18, 9, 0.94)';
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function hexToRgbTuple(hex) {
    const clean = hex.replace('#', '');
    const n = parseInt(clean, 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  }

  function roundedRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  // Torch positions mounted along the four dungeon walls
  const TORCHES = [
    { x: 240, y: WALL_MARGIN - 6 },
    { x: 600, y: WALL_MARGIN - 6 },
    { x: 1000, y: WALL_MARGIN - 6 },
    { x: 1360, y: WALL_MARGIN - 6 },
    { x: 240, y: ARENA_H - WALL_MARGIN + 6 },
    { x: 600, y: ARENA_H - WALL_MARGIN + 6 },
    { x: 1000, y: ARENA_H - WALL_MARGIN + 6 },
    { x: 1360, y: ARENA_H - WALL_MARGIN + 6 },
    { x: WALL_MARGIN - 6, y: 260 },
    { x: WALL_MARGIN - 6, y: 640 },
    { x: ARENA_W - WALL_MARGIN + 6, y: 260 },
    { x: ARENA_W - WALL_MARGIN + 6, y: 640 }
  ];

  class ArenaRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.floorCanvas = document.createElement('canvas');
      this.floorCtx = this.floorCanvas.getContext('2d');
      this.dpr = 1;
      this.scale = 1;
      this.mapId = 'grove';
      this.camX = 0;
      this.camY = 0;
      this.viewW = ARENA_W;
      this.viewH = ARENA_H;
      this.isMobileCam = false;
      this.floorBuilt = false;

      this.particles = [];
      this.floatingTexts = [];
      this.bulletTrails = new Map(); // bulletId -> [{x, y}]
      this.shakeMag = 0;

      this.resize();
    }

    setMap(mapIdOrIdx) {
      let nextId = 'grove';
      if (typeof mapIdOrIdx === 'number' && MAPS[mapIdOrIdx]) {
        nextId = MAPS[mapIdOrIdx].id;
      } else if (typeof mapIdOrIdx === 'string' && MAPS.some((m) => m.id === mapIdOrIdx)) {
        nextId = mapIdOrIdx;
      }
      if (this.mapId !== nextId) {
        this.mapId = nextId;
        this.buildFloorCache();
      }
    }

    resize() {
      const stage = this.canvas.parentElement;
      const vw = stage ? stage.clientWidth : window.innerWidth;
      const vh = stage ? stage.clientHeight : window.innerHeight;

      const isTouch = document.body.classList.contains('is-touch');
      this.isMobileCam = isTouch || vw < 920 || (vw / Math.max(1, vh) < 1.35);

      let cssW = vw;
      let cssH = vh;
      if (!this.isMobileCam) {
        const aspect = ARENA_W / ARENA_H;
        cssH = vw / aspect;
        if (cssH > vh) {
          cssH = vh;
          cssW = vh * aspect;
        }
      }

      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.style.width = `${Math.floor(cssW)}px`;
      this.canvas.style.height = `${Math.floor(cssH)}px`;
      this.canvas.width = Math.max(1, Math.floor(cssW * this.dpr));
      this.canvas.height = Math.max(1, Math.floor(cssH * this.dpr));

      if (this.isMobileCam) {
        // Fill 100% of phone screen with zero black bars; camera pans over 1600x900 arena
        this.scale = Math.max(this.canvas.width / ARENA_W, this.canvas.height / ARENA_H);
        this.viewW = this.canvas.width / this.scale;
        this.viewH = this.canvas.height / this.scale;
        this.camX = Math.max(0, Math.min(Math.max(0, ARENA_W - this.viewW), this.camX));
        this.camY = Math.max(0, Math.min(Math.max(0, ARENA_H - this.viewH), this.camY));
      } else {
        this.scale = this.canvas.width / ARENA_W;
        this.viewW = ARENA_W;
        this.viewH = ARENA_H;
        this.camX = 0;
        this.camY = 0;
      }

      if (!this.floorBuilt) {
        this.buildFloorCache();
      }
    }

    buildFloorCache() {
      const floorScale = 1.5;
      this.floorCanvas.width = Math.round(ARENA_W * floorScale);
      this.floorCanvas.height = Math.round(ARENA_H * floorScale);
      this.floorBuilt = true;
      const fctx = this.floorCtx;
      fctx.save();
      fctx.scale(floorScale, floorScale);

      const mapDef = MAPS.find((m) => m.id === this.mapId) || MAPS[0];
      const cx = ARENA_W / 2;
      const cy = ARENA_H / 2;
      const rand = mulberry32(420710);

      // Map-specific creative floor art
      if (mapDef.id === 'ruins') {
        // Temple Oasis: carved emerald temple flagstones + sacred center rune circle
        fctx.fillStyle = '#102916';
        fctx.fillRect(0, 0, ARENA_W, ARENA_H);
        const cols = Math.ceil(ARENA_W / TILE_SIZE);
        const rows = Math.ceil(ARENA_H / TILE_SIZE);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const tx = c * TILE_SIZE;
            const ty = r * TILE_SIZE;
            const shade = rand();
            fctx.fillStyle = `rgb(${Math.floor(22 + shade * 10)}, ${Math.floor(50 + shade * 16)}, ${Math.floor(28 + shade * 10)})`;
            fctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
            fctx.strokeStyle = 'rgba(134, 242, 87, 0.12)';
            fctx.lineWidth = 1.4;
            fctx.strokeRect(tx + 1, ty + 1, TILE_SIZE - 2, TILE_SIZE - 2);
            if (rand() < 0.22) {
              fctx.fillStyle = 'rgba(86, 186, 74, 0.24)';
              fctx.beginPath();
              fctx.arc(tx + 16 + rand() * 32, ty + 16 + rand() * 32, 6 + rand() * 8, 0, Math.PI * 2);
              fctx.fill();
            }
          }
        }
        // Carved stone rune rings in center
        fctx.strokeStyle = 'rgba(127, 224, 208, 0.22)';
        fctx.lineWidth = 4;
        fctx.beginPath();
        fctx.arc(cx, cy, 130, 0, Math.PI * 2);
        fctx.stroke();
        fctx.setLineDash([14, 10]);
        fctx.beginPath();
        fctx.arc(cx, cy, 155, 0, Math.PI * 2);
        fctx.stroke();
        fctx.setLineDash([]);
      } else if (mapDef.id === 'maze') {
        // Mushroom Hedge: meadow checkerboard + fairy mushroom rings
        const cols = Math.ceil(ARENA_W / TILE_SIZE);
        const rows = Math.ceil(ARENA_H / TILE_SIZE);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            fctx.fillStyle = (r + c) % 2 === 0 ? '#1b4f23' : '#225e2b';
            fctx.fillRect(c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE);
          }
        }
        // Fairy mushroom rings around center
        for (let m = 0; m < 12; m++) {
          const ang = (m / 12) * Math.PI * 2;
          const mx = cx + Math.cos(ang) * 145;
          const my = cy + Math.sin(ang) * 145;
          fctx.fillStyle = '#fef3c7';
          fctx.beginPath();
          fctx.arc(mx, my + 2, 4, 0, Math.PI * 2);
          fctx.fill();
          fctx.fillStyle = m % 2 === 0 ? '#ff4d79' : '#c084fc';
          fctx.strokeStyle = '#08140a';
          fctx.lineWidth = 1.8;
          fctx.beginPath();
          fctx.arc(mx, my, 7, 0, Math.PI * 2);
          fctx.fill();
          fctx.stroke();
        }
      } else if (mapDef.id === 'swamp') {
        // Toxic Bayou: murky bayou floor + wooden boardwalk path + lily pads
        fctx.fillStyle = '#102b18';
        fctx.fillRect(0, 0, ARENA_W, ARENA_H);
        for (let i = 0; i < 42; i++) {
          fctx.fillStyle = i % 2 === 0 ? 'rgba(34, 88, 42, 0.35)' : 'rgba(130, 230, 70, 0.08)';
          fctx.beginPath();
          fctx.arc(
            WALL_MARGIN + rand() * (ARENA_W - WALL_MARGIN * 2),
            WALL_MARGIN + rand() * (ARENA_H - WALL_MARGIN * 2),
            24 + rand() * 55,
            0,
            Math.PI * 2
          );
          fctx.fill();
        }
        // Wooden plank walkways across the center & north/south bridges
        fctx.fillStyle = '#4e3422';
        fctx.strokeStyle = '#08140a';
        fctx.lineWidth = 2.5;
        for (let x = 220; x <= 1360; x += 48) {
          roundedRectPath(fctx, x, cy - 38, 42, 76, 5);
          fctx.fill();
          fctx.stroke();
        }
        for (let y = 150; y <= 730; y += 44) {
          roundedRectPath(fctx, cx - 34, y, 68, 38, 5);
          fctx.fill();
          fctx.stroke();
        }
      } else if (mapDef.id === 'cyber') {
        // Neon Reactor: dark jade circuit grid + glowing hexagonal reactor core
        fctx.fillStyle = '#0a221d';
        fctx.fillRect(0, 0, ARENA_W, ARENA_H);
        fctx.strokeStyle = 'rgba(72, 232, 178, 0.16)';
        fctx.lineWidth = 1.5;
        for (let x = 0; x <= ARENA_W; x += TILE_SIZE) {
          fctx.beginPath();
          fctx.moveTo(x, 0);
          fctx.lineTo(x, ARENA_H);
          fctx.stroke();
        }
        for (let y = 0; y <= ARENA_H; y += TILE_SIZE) {
          fctx.beginPath();
          fctx.moveTo(0, y);
          fctx.lineTo(ARENA_W, y);
          fctx.stroke();
        }
        // Reactor hex rings
        fctx.strokeStyle = 'rgba(110, 228, 71, 0.3)';
        fctx.lineWidth = 4;
        fctx.beginPath();
        for (let s = 0; s < 6; s++) {
          const ang = (s / 6) * Math.PI * 2;
          const px = cx + Math.cos(ang) * 165;
          const py = cy + Math.sin(ang) * 165;
          if (s === 0) fctx.moveTo(px, py);
          else fctx.lineTo(px, py);
        }
        fctx.closePath();
        fctx.stroke();
      } else if (mapDef.id === 'volcano') {
        // Magma Crater: dark basalt stone + glowing volcanic magma veins
        fctx.fillStyle = '#1b1414';
        fctx.fillRect(0, 0, ARENA_W, ARENA_H);
        for (let i = 0; i < 28; i++) {
          fctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 106, 43, 0.34)' : 'rgba(255, 200, 70, 0.22)';
          fctx.lineWidth = 3 + rand() * 3;
          let vx = WALL_MARGIN + rand() * (ARENA_W - WALL_MARGIN * 2);
          let vy = WALL_MARGIN + rand() * (ARENA_H - WALL_MARGIN * 2);
          fctx.beginPath();
          fctx.moveTo(vx, vy);
          for (let seg = 0; seg < 4; seg++) {
            vx += (rand() - 0.5) * 150;
            vy += (rand() - 0.5) * 150;
            fctx.lineTo(vx, vy);
          }
          fctx.stroke();
        }
        fctx.strokeStyle = 'rgba(255, 120, 50, 0.28)';
        fctx.lineWidth = 5;
        fctx.beginPath();
        fctx.arc(cx, cy, 150, 0, Math.PI * 2);
        fctx.stroke();
      } else {
        // Emerald Sunburst (default)
        fctx.fillStyle = '#0e2813';
        fctx.fillRect(0, 0, ARENA_W, ARENA_H);
        const rayCount = 24;
        const rayRadius = 1100;
        const rayOffset = Math.PI / rayCount;
        for (let i = 0; i < rayCount; i++) {
          const a0 = rayOffset + (i / rayCount) * Math.PI * 2;
          const a1 = rayOffset + ((i + 1) / rayCount) * Math.PI * 2;
          fctx.fillStyle = i % 2 === 0 ? '#1b4b24' : '#245f2e';
          fctx.beginPath();
          fctx.moveTo(cx, cy);
          fctx.arc(cx, cy, rayRadius, a0, a1);
          fctx.closePath();
          fctx.fill();
        }
        fctx.strokeStyle = 'rgba(134, 242, 87, 0.14)';
        fctx.lineWidth = 6;
        fctx.beginPath();
        fctx.arc(cx, cy, 165, 0, Math.PI * 2);
        fctx.stroke();
      }

      // Retro comic-outlined leaf silhouettes across all maps (more prominent on grove/maze)
      const drawLeafMotif = (lx, ly, sc, rot, alpha) => {
        fctx.save();
        fctx.translate(lx, ly);
        fctx.rotate(rot);
        fctx.scale(sc, sc);
        fctx.globalAlpha = alpha;
        fctx.fillStyle = '#7de854';
        fctx.strokeStyle = '#09170b';
        fctx.lineWidth = 2.4;
        fctx.lineJoin = 'round';
        fctx.beginPath();
        fctx.moveTo(0, -24);
        fctx.quadraticCurveTo(6, -10, 0, 6);
        fctx.quadraticCurveTo(-6, -10, 0, -24);
        fctx.fill();
        fctx.stroke();
        for (const dir of [-1, 1]) {
          fctx.beginPath();
          fctx.moveTo(0, 4);
          fctx.quadraticCurveTo(dir * 12, -10, dir * 19, -15);
          fctx.quadraticCurveTo(dir * 12, -2, 0, 7);
          fctx.fill();
          fctx.stroke();
          fctx.beginPath();
          fctx.moveTo(0, 7);
          fctx.quadraticCurveTo(dir * 10, 4, dir * 15, 3);
          fctx.quadraticCurveTo(dir * 9, 9, 0, 10);
          fctx.fill();
          fctx.stroke();
        }
        fctx.beginPath();
        fctx.moveTo(0, 9);
        fctx.lineTo(0, 19);
        fctx.stroke();
        fctx.restore();
      };

      const leafCount = mapDef.id === 'grove' ? 34 : 18;
      for (let i = 0; i < leafCount; i++) {
        const lx = WALL_MARGIN + 40 + rand() * (ARENA_W - WALL_MARGIN * 2 - 80);
        const ly = WALL_MARGIN + 40 + rand() * (ARENA_H - WALL_MARGIN * 2 - 80);
        drawLeafMotif(lx, ly, 0.7 + rand() * 0.65, (rand() - 0.5) * 1.4, mapDef.id === 'grove' ? 0.22 : 0.14);
      }

      // Faint retro sparkles & swirls
      for (let i = 0; i < 22; i++) {
        const sx = WALL_MARGIN + 30 + rand() * (ARENA_W - WALL_MARGIN * 2 - 60);
        const sy = WALL_MARGIN + 30 + rand() * (ARENA_H - WALL_MARGIN * 2 - 60);
        const sr = 5 + rand() * 5;
        fctx.save();
        fctx.globalAlpha = 0.15;
        if (i % 2 === 0) {
          fctx.fillStyle = '#ffd447';
          fctx.beginPath();
          fctx.moveTo(sx, sy - sr);
          fctx.lineTo(sx + sr * 0.3, sy - sr * 0.3);
          fctx.lineTo(sx + sr, sy);
          fctx.lineTo(sx + sr * 0.3, sy + sr * 0.3);
          fctx.lineTo(sx, sy + sr);
          fctx.lineTo(sx - sr * 0.3, sy + sr * 0.3);
          fctx.lineTo(sx - sr, sy);
          fctx.lineTo(sx - sr * 0.3, sy - sr * 0.3);
          fctx.closePath();
          fctx.fill();
        } else {
          fctx.strokeStyle = '#d4f7a3';
          fctx.lineWidth = 2;
          fctx.beginPath();
          fctx.arc(sx, sy, sr * 0.85, 0, Math.PI * 1.45);
          fctx.stroke();
        }
        fctx.restore();
      }

      // Draw Map Obstacles (pillars, hedge walls, logs, bunkers, obsidian rocks)
      for (const ob of mapDef.obstacles) {
        fctx.fillStyle = 'rgba(4, 12, 6, 0.52)';
        roundedRectPath(fctx, ob.x + 6, ob.y + 8, ob.w, ob.h, 12);
        fctx.fill();

        fctx.fillStyle = mapDef.id === 'cyber'
          ? '#123e36'
          : mapDef.id === 'maze'
            ? '#133b1a'
            : mapDef.id === 'swamp'
              ? '#4a301e'
              : mapDef.id === 'volcano'
                ? '#2d1c22'
                : '#284a2f';
        roundedRectPath(fctx, ob.x, ob.y, ob.w, ob.h, 12);
        fctx.fill();
        fctx.lineWidth = 4;
        fctx.strokeStyle = '#071209';
        fctx.stroke();

        fctx.strokeStyle = mapDef.id === 'cyber'
          ? 'rgba(127, 224, 208, 0.5)'
          : mapDef.id === 'volcano'
            ? 'rgba(255, 118, 60, 0.45)'
            : mapDef.id === 'swamp'
              ? 'rgba(165, 124, 82, 0.45)'
              : 'rgba(134, 242, 87, 0.35)';
        fctx.lineWidth = 2.5;
        roundedRectPath(fctx, ob.x + 6, ob.y + 6, ob.w - 12, ob.h - 12, 8);
        fctx.stroke();
      }

      // Outer mossy hedge/stone perimeter border
      fctx.fillStyle = '#0d2311';
      fctx.fillRect(0, 0, ARENA_W, WALL_MARGIN);
      fctx.fillRect(0, ARENA_H - WALL_MARGIN, ARENA_W, WALL_MARGIN);
      fctx.fillRect(0, 0, WALL_MARGIN, ARENA_H);
      fctx.fillRect(ARENA_W - WALL_MARGIN, 0, WALL_MARGIN, ARENA_H);

      // Crisp comic ink + lime rim along arena boundary
      fctx.strokeStyle = '#071209';
      fctx.lineWidth = 6;
      fctx.strokeRect(
        WALL_MARGIN,
        WALL_MARGIN,
        ARENA_W - WALL_MARGIN * 2,
        ARENA_H - WALL_MARGIN * 2
      );
      fctx.strokeStyle = 'rgba(134, 242, 87, 0.45)';
      fctx.lineWidth = 2.5;
      fctx.strokeRect(
        WALL_MARGIN + 2,
        WALL_MARGIN + 2,
        ARENA_W - WALL_MARGIN * 2 - 4,
        ARENA_H - WALL_MARGIN * 2 - 4
      );

      // Soft canopy shadows along all four walls
      const shadowDepth = 58;
      const topG = fctx.createLinearGradient(0, WALL_MARGIN, 0, WALL_MARGIN + shadowDepth);
      topG.addColorStop(0, 'rgba(6, 18, 8, 0.62)');
      topG.addColorStop(1, 'rgba(6, 18, 8, 0)');
      fctx.fillStyle = topG;
      fctx.fillRect(WALL_MARGIN, WALL_MARGIN, ARENA_W - WALL_MARGIN * 2, shadowDepth);

      const botG = fctx.createLinearGradient(0, ARENA_H - WALL_MARGIN, 0, ARENA_H - WALL_MARGIN - shadowDepth);
      botG.addColorStop(0, 'rgba(6, 18, 8, 0.66)');
      botG.addColorStop(1, 'rgba(6, 18, 8, 0)');
      fctx.fillStyle = botG;
      fctx.fillRect(WALL_MARGIN, ARENA_H - WALL_MARGIN - shadowDepth, ARENA_W - WALL_MARGIN * 2, shadowDepth);

      const leftG = fctx.createLinearGradient(WALL_MARGIN, 0, WALL_MARGIN + shadowDepth, 0);
      leftG.addColorStop(0, 'rgba(6, 18, 8, 0.62)');
      leftG.addColorStop(1, 'rgba(6, 18, 8, 0)');
      fctx.fillStyle = leftG;
      fctx.fillRect(WALL_MARGIN, WALL_MARGIN, shadowDepth, ARENA_H - WALL_MARGIN * 2);

      const rightG = fctx.createLinearGradient(ARENA_W - WALL_MARGIN, 0, ARENA_W - WALL_MARGIN - shadowDepth, 0);
      rightG.addColorStop(0, 'rgba(6, 18, 8, 0.62)');
      rightG.addColorStop(1, 'rgba(6, 18, 8, 0)');
      fctx.fillStyle = rightG;
      fctx.fillRect(ARENA_W - WALL_MARGIN - shadowDepth, WALL_MARGIN, shadowDepth, ARENA_H - WALL_MARGIN * 2);

      fctx.restore();
    }

    addShake(amount) {
      this.shakeMag = Math.min(20, Math.max(this.shakeMag, amount));
    }

    spawnParticles(x, y, color, count, speed = 170, size = 3.5) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = speed * (0.35 + Math.random() * 0.85);
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.28 + Math.random() * 0.35,
          maxLife: 0.63,
          color,
          size: size * (0.7 + Math.random() * 0.7)
        });
      }
    }

    spawnFloatingText(x, y, text, color = '#ffffff', size = 15) {
      this.floatingTexts.push({
        x: x + (Math.random() - 0.5) * 16,
        y: y - 14,
        vy: -48,
        text,
        color,
        size,
        life: 0.75,
        maxLife: 0.75
      });
    }

    updateEffects(dt) {
      if (this.shakeMag > 0) {
        this.shakeMag = Math.max(0, this.shakeMag - dt * 32);
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.92;
        pt.vy *= 0.92;
        pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y += ft.vy * dt;
        ft.life -= dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
    }

    render(state, nowSec) {
      const ctx = this.ctx;
      ctx.save();

      const localP = state.players.find((p) => p.i === state.localPlayerId);
      if (this.isMobileCam) {
        const tx = localP ? localP.x : ARENA_W / 2;
        const ty = localP ? localP.y : ARENA_H / 2;
        const targetX = Math.max(0, Math.min(Math.max(0, ARENA_W - this.viewW), tx - this.viewW / 2));
        const targetY = Math.max(0, Math.min(Math.max(0, ARENA_H - this.viewH), ty - this.viewH / 2));
        this.camX += (targetX - this.camX) * 0.22;
        this.camY += (targetY - this.camY) * 0.22;
      } else {
        this.camX = 0;
        this.camY = 0;
      }

      // Apply logical scale + camera pan + screen shake
      const sx = this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag : 0;
      const sy = this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag : 0;
      ctx.scale(this.scale, this.scale);
      ctx.translate(-this.camX + sx, -this.camY + sy);

      // Blit pre-rendered 1600x900 floor inside camera space
      ctx.drawImage(this.floorCanvas, 0, 0, ARENA_W, ARENA_H);

      // Draw interactive animated map zones (boost pads, healing springs, hazards, warp portals)
      this.drawMapZones(ctx, nowSec);

      // Draw torch brackets/flames on walls before actors
      this.drawTorchFlames(ctx, nowSec);

      // Draw expanding frost / shockwave burst rings
      if (state.burstRings && state.burstRings.length > 0) {
        this.drawBurstRings(ctx, state.burstRings);
      }

      // Draw hearts
      for (const h of state.hearts) {
        this.drawHeart(ctx, h.x, h.y, nowSec);
      }

      // Draw battlefield weapon drops
      if (state.weaponDrops && state.weaponDrops.length > 0) {
        for (const d of state.weaponDrops) {
          this.drawWeaponDrop(ctx, d, nowSec);
        }
      }

      // Draw enemy bullets
      for (const eb of state.enemyBullets) {
        this.drawEnemyBullet(ctx, eb.x, eb.y, eb.isBoss);
      }

      // Draw player bullets with glowing trails
      this.drawPlayerBullets(ctx, state.playerBullets, nowSec);

      // Draw lightning bolts
      if (state.lightningBolts && state.lightningBolts.length > 0) {
        this.drawLightningBolts(ctx, state.lightningBolts);
      }

      // Draw enemies
      let activeBoss = null;
      for (const e of state.enemies) {
        if (e.tp === 4) activeBoss = e;
        this.drawEnemy(ctx, e, nowSec);
      }

      // Draw players (downed ghosts first, then alive)
      for (const p of state.players) {
        if (p.d) this.drawPlayer(ctx, p, p.i === state.localPlayerId, nowSec);
      }
      for (const p of state.players) {
        if (!p.d) this.drawPlayer(ctx, p, p.i === state.localPlayerId, nowSec);
      }

      // Draw particles (additive glow sparks)
      this.drawParticles(ctx);

      // Draw floating damage numbers
      for (const ft of this.floatingTexts) {
        const alpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
        ctx.save();
        ctx.globalAlpha = alpha;
        label(ctx, ft.text, ft.x, ft.y, ft.color, ft.size);
        ctx.restore();
      }

      // Darkness vignette centered on local player
      const vx = localP ? localP.x : ARENA_W / 2;
      const vy = localP ? localP.y : ARENA_H / 2;
      this.drawVignette(ctx, vx, vy);

      // Draw torch glow AFTER vignette so torches brighten the darkness
      this.drawTorchGlows(ctx, nowSec);

      // Draw offscreen edge pointers when zoomed in on phone
      if (this.isMobileCam) {
        this.drawOffscreenIndicators(ctx, state, activeBoss, nowSec);
      }

      // Draw smoke clouds & full-screen blinding fog for other players inside smoke
      if (state.smokeClouds && state.smokeClouds.length > 0) {
        this.drawSmokeClouds(ctx, state.smokeClouds, localP, nowSec);
      }

      // Draw frozen status screen edge & timer when local player is frozen
      if (localP && localP.fr > 0) {
        this.drawFrozenScreenOverlay(ctx, localP.fr);
      }

      // Boss health bar at top center of visible viewport
      if (activeBoss) {
        this.drawBossBar(ctx, activeBoss);
      }

      // Wave start banner centered in visible viewport
      if (state.waveBannerAlpha > 0) {
        this.drawWaveBanner(ctx, state.wave, state.waveBannerAlpha);
      }

      ctx.restore();
    }

    drawMapZones(ctx, nowSec) {
      const mapDef = MAPS.find((m) => m.id === this.mapId) || MAPS[0];
      if (!mapDef.zones || mapDef.zones.length === 0) return;

      for (let i = 0; i < mapDef.zones.length; i++) {
        const z = mapDef.zones[i];
        const pulse = 1 + Math.sin(nowSec * 4 + i) * 0.06;

        if (z.type === 'boost') {
          glow(ctx, z.x, z.y, z.r * 1.45, '134, 242, 87', 0.28);
          ctx.save();
          ctx.fillStyle = 'rgba(110, 228, 71, 0.22)';
          ctx.strokeStyle = '#86f257';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(z.x, z.y, z.r * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Animated chevron arrows
          const off = (nowSec * 16) % 10;
          ctx.strokeStyle = '#e9f9c8';
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          for (const dy of [-8, 6]) {
            ctx.beginPath();
            ctx.moveTo(z.x - 11, z.y + dy - off * 0.5);
            ctx.lineTo(z.x, z.y + dy - 9 - off * 0.5);
            ctx.lineTo(z.x + 11, z.y + dy - off * 0.5);
            ctx.stroke();
          }
          ctx.restore();
          label(ctx, 'SPEED', z.x, z.y + z.r + 12, '#98f76b', 10);
        } else if (z.type === 'heal') {
          glow(ctx, z.x, z.y, z.r * 1.5, '92, 230, 160', 0.32);
          ctx.save();
          ctx.fillStyle = 'rgba(56, 214, 184, 0.28)';
          ctx.strokeStyle = '#6cf2d8';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(z.x, z.y, z.r * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Plus emblem
          ctx.fillStyle = '#d4fff5';
          ctx.fillRect(z.x - 12, z.y - 4, 24, 8);
          ctx.fillRect(z.x - 4, z.y - 12, 8, 24);
          ctx.restore();
          label(ctx, 'HEAL POOL', z.x, z.y + z.r + 12, '#7fe0d0', 10);
        } else if (z.type === 'hazard') {
          const isLava = this.mapId === 'volcano';
          const rgb = isLava ? '255, 100, 40' : '150, 235, 60';
          const fillCol = isLava ? 'rgba(255, 86, 34, 0.45)' : 'rgba(138, 224, 42, 0.36)';
          const rimCol = isLava ? '#ff7b3b' : '#b2f74a';
          glow(ctx, z.x, z.y, z.r * 1.4, rgb, 0.32);
          ctx.save();
          ctx.fillStyle = fillCol;
          ctx.strokeStyle = rimCol;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Bubbling hazard circles
          for (let b = 0; b < 4; b++) {
            const ang = b * 1.6 + nowSec * 1.3;
            const br = 4 + Math.abs(Math.sin(nowSec * 3 + b)) * 6;
            ctx.fillStyle = rimCol;
            ctx.beginPath();
            ctx.arc(z.x + Math.cos(ang) * (z.r * 0.45), z.y + Math.sin(ang) * (z.r * 0.45), br, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
          label(ctx, isLava ? 'LAVA' : 'ACID', z.x, z.y + z.r + 12, rimCol, 10);
        } else if (z.type === 'portal') {
          glow(ctx, z.x, z.y, z.r * 1.6, '192, 132, 252', 0.42);
          ctx.save();
          ctx.translate(z.x, z.y);
          ctx.rotate(nowSec * 2.4);
          ctx.fillStyle = 'rgba(168, 85, 247, 0.35)';
          ctx.strokeStyle = '#d8b4fe';
          ctx.lineWidth = 3;
          ctx.setLineDash([10, 6]);
          ctx.beginPath();
          ctx.arc(0, 0, z.r * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#f3e8ff';
          ctx.beginPath();
          ctx.arc(0, 0, z.r * 0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          label(ctx, 'WARP', z.x, z.y + z.r + 12, '#e9d5ff', 10);
        }
      }
    }

    drawTorchFlames(ctx, nowSec) {
      for (let i = 0; i < TORCHES.length; i++) {
        const t = TORCHES[i];
        const flicker = Math.sin(nowSec * 14 + i * 2.1) * 1.4 + Math.cos(nowSec * 23 + i) * 0.8;
        ctx.fillStyle = '#09170b';
        ctx.beginPath();
        ctx.arc(t.x, t.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#86f257';
        ctx.beginPath();
        ctx.ellipse(t.x + flicker * 0.25, t.y - 2, 5 + flicker * 0.2, 7.5 + flicker * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff59d';
        ctx.beginPath();
        ctx.arc(t.x + flicker * 0.15, t.y - 2, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawTorchGlows(ctx, nowSec) {
      for (let i = 0; i < TORCHES.length; i++) {
        const t = TORCHES[i];
        const pulse = 1 + Math.sin(nowSec * 11 + i * 1.7) * 0.08;
        glow(ctx, t.x, t.y, 125 * pulse, '134, 242, 87', 0.22);
      }
    }

    drawVignette(ctx, cx, cy) {
      const grad = ctx.createRadialGradient(cx, cy, 320, cx, cy, 1240);
      grad.addColorStop(0, 'rgba(7, 22, 10, 0)');
      grad.addColorStop(0.6, 'rgba(7, 22, 10, 0.24)');
      grad.addColorStop(1, 'rgba(5, 16, 7, 0.62)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
    }

    drawHeart(ctx, x, y, nowSec) {
      const bob = Math.sin(nowSec * 4.5 + x) * 3;
      const hy = y + bob;
      shad(ctx, x, y + 14, 10, 4);
      glow(ctx, x, hy, 26, '255, 61, 127', 0.45 + Math.sin(nowSec * 6) * 0.15);

      ctx.save();
      ctx.translate(x, hy);
      ctx.fillStyle = '#ff3d7f';
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.bezierCurveTo(-12, -2, -11, -11, -5, -11);
      ctx.bezierCurveTo(-1, -11, 0, -7, 0, -6);
      ctx.bezierCurveTo(0, -7, 1, -11, 5, -11);
      ctx.bezierCurveTo(11, -11, 12, -2, 0, 8);
      ctx.fill();
      ctx.strokeStyle = '#08140a';
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 220, 235, 0.7)';
      ctx.beginPath();
      ctx.arc(-4, -5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawPlayerBullets(ctx, bullets, nowSec) {
      const activeIds = new Set();
      for (const b of bullets) {
        activeIds.add(b.id);
        if (b.boom) {
          // Spinning Sawblade boomerang
          glow(ctx, b.x, b.y, 24, '216, 180, 254', 0.55);
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(nowSec * 18);
          ctx.fillStyle = '#e9d5ff';
          ctx.strokeStyle = '#08140a';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          const teeth = 8;
          for (let t = 0; t < teeth * 2; t++) {
            const ang = (t / (teeth * 2)) * Math.PI * 2;
            const r = t % 2 === 0 ? 15 : 9;
            if (t === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
            else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#7e22ce';
          ctx.beginPath();
          ctx.arc(0, 0, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          continue;
        }
        let trail = this.bulletTrails.get(b.id);
        if (!trail) {
          trail = [];
          this.bulletTrails.set(b.id, trail);
        }
        trail.push({ x: b.x, y: b.y });
        if (trail.length > 5) trail.shift();

        const color = PLAYER_COLORS[b.c] || PLAYER_COLORS[0];
        const rgb = hexToRgbTuple(color);

        // Additive trail
        if (trail.length > 1) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < trail.length - 1; i++) {
            const p0 = trail[i];
            const p1 = trail[i + 1];
            const alpha = ((i + 1) / trail.length) * 0.55;
            ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
            ctx.lineWidth = (i + 1) * 1.4;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
          ctx.restore();
        }

        glow(ctx, b.x, b.y, 16, '255, 138, 61', 0.45);
        glow(ctx, b.x, b.y, 12, rgb, 0.55);
        ball(ctx, b.x, b.y, 5.5, '#fff5e0', color);
      }

      // Prune expired trails
      for (const id of this.bulletTrails.keys()) {
        if (!activeIds.has(id)) this.bulletTrails.delete(id);
      }
    }

    drawEnemyBullet(ctx, x, y, isBoss) {
      const r = isBoss ? 8 : 5.5;
      glow(ctx, x, y, isBoss ? 24 : 16, '255, 61, 127', 0.65);
      ball(ctx, x, y, r, '#ffd6e6', '#ff3d7f');
    }

    drawPlayer(ctx, p, isLocal, nowSec) {
      const color = PLAYER_COLORS[p.c] || PLAYER_COLORS[0];
      const darkColor = PLAYER_DARK_COLORS[p.c] || PLAYER_DARK_COLORS[0];
      const rgb = hexToRgbTuple(color);

      if (p.d) {
        // Downed faded gray ghost with pulsing revive ring
        shad(ctx, p.x, p.y + 16, 13, 5);
        ctx.save();
        ctx.globalAlpha = 0.55;
        ball(ctx, p.x, p.y, 16, '#c4c4d4', '#56566a');
        ctx.fillStyle = '#1b1626';
        ctx.beginPath();
        ctx.arc(p.x - 4, p.y - 2, 2.5, 0, Math.PI * 2);
        ctx.arc(p.x + 4, p.y - 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Pulsing revive ring
        const pulseR = 26 + Math.sin(nowSec * 5) * 4;
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 138, 61, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, pulseR, 0, Math.PI * 2);
        ctx.stroke();

        // Circular progress arc when teammate is reviving
        if (p.rp > 0) {
          ctx.strokeStyle = '#5ce6a0';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 30, -Math.PI / 2, -Math.PI / 2 + p.rp * Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();

        label(ctx, `${p.n} (Down)`, p.x, p.y - 28, '#ffb3c1', 12);
        return;
      }

      // Ground shadow & soft colored aura
      shad(ctx, p.x, p.y + 18, 15, 6);
      glow(ctx, p.x, p.y, 36, rgb, isLocal ? 0.34 : 0.22);

      // Subtle floor ring marker for local player
      if (isLocal) {
        ctx.save();
        ctx.strokeStyle = `rgba(${rgb}, 0.68)`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 14, 21, 9, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Shield dashed rotating ring
      if (p.sh > 0) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(nowSec * 2.2);
        ctx.strokeStyle = '#6ec8ff';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, 25, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Wooden staff pointing at aimAngle
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.strokeStyle = '#6e472b';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4, 9);
      ctx.lineTo(25, 5);
      ctx.stroke();
      ctx.restore();

      const tipX = p.x + Math.cos(p.a) * 25 - Math.sin(p.a) * 5;
      const tipY = p.y + Math.sin(p.a) * 25 + Math.cos(p.a) * 5;
      glow(ctx, tipX, tipY, 14, rgb, 0.75);
      ball(ctx, tipX, tipY, 4, '#ffffff', color);

      // Player shaded body
      ball(ctx, p.x, p.y, 17, color, darkColor);

      // Dark hood
      ctx.fillStyle = '#181024';
      ctx.beginPath();
      ctx.arc(p.x, p.y - 3, 12.5, Math.PI * 0.9, Math.PI * 2.1);
      ctx.quadraticCurveTo(p.x + 12, p.y + 5, p.x, p.y + 3);
      ctx.quadraticCurveTo(p.x - 12, p.y + 5, p.x - 12, p.y - 2);
      ctx.fill();

      // Glowing eyes facing aim direction
      const ex = Math.cos(p.a) * 2.5;
      const ey = Math.sin(p.a) * 2;
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      ctx.arc(p.x - 3.8 + ex, p.y - 1.5 + ey, 2.1, 0, Math.PI * 2);
      ctx.arc(p.x + 3.8 + ex, p.y - 1.5 + ey, 2.1, 0, Math.PI * 2);
      ctx.fill();

      // Frozen ice crystal cage
      if (p.fr > 0) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.fillStyle = 'rgba(130, 232, 255, 0.55)';
        ctx.strokeStyle = '#08140a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-18, 12);
        ctx.lineTo(-22, -6);
        ctx.lineTo(-9, -24);
        ctx.lineTo(0, -18);
        ctx.lineTo(10, -25);
        ctx.lineTo(22, -5);
        ctx.lineTo(18, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Nameplate & mini HP bar above head
      label(ctx, p.fr > 0 ? `${p.n} (Frozen)` : p.n, p.x, p.y - 34, p.fr > 0 ? '#8be9ff' : color, 12);
      const hpRatio = Math.max(0, Math.min(1, p.h / Math.max(1, p.m)));
      const barW = 34;
      const barH = 4;
      ctx.fillStyle = 'rgba(8, 4, 14, 0.85)';
      ctx.fillRect(p.x - barW / 2, p.y - 24, barW, barH);
      ctx.fillStyle = hpRatio > 0.35 ? color : '#ff4d6d';
      ctx.fillRect(p.x - barW / 2, p.y - 24, barW * hpRatio, barH);
    }

    drawEnemy(ctx, e, nowSec) {
      if (e.tp === 0) {
        // Slime: green gradient body squishing in/out, white shine, googly eyes
        const squish = 1 + Math.sin(nowSec * 7 + e.i) * 0.11;
        const rx = 18 * squish;
        const ry = 16 / squish;
        shad(ctx, e.x, e.y + 14, rx * 0.9, 5);

        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.scale(squish, 1 / squish);
        ball(ctx, 0, 0, 17, '#7cf29c', '#207846');
        // White shine
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.ellipse(-6, -6, 4.5, 2.5, -0.5, 0, Math.PI * 2);
        ctx.fill();
        // Googly eyes looking at target
        const lx = Math.cos(e.a) * 2.2;
        const ly = Math.sin(e.a) * 2.2;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-5, -2, 4.2, 0, Math.PI * 2);
        ctx.arc(5, -2, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111118';
        ctx.beginPath();
        ctx.arc(-5 + lx, -2 + ly, 2, 0, Math.PI * 2);
        ctx.arc(5 + lx, -2 + ly, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (e.tp === 1) {
        // Bat: purple body with flapping wing triangles & red eyes
        const flap = Math.sin(nowSec * 18 + e.i) * 9;
        shad(ctx, e.x, e.y + 18, 12, 4);

        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.fillStyle = '#5a2d82';
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(-22, -8 + flap);
        ctx.lineTo(-14, 7);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(22, -8 + flap);
        ctx.lineTo(14, 7);
        ctx.closePath();
        ctx.fill();

        ball(ctx, 0, 0, 11, '#b07cff', '#421d63');
        ctx.fillStyle = '#ff3d7f';
        ctx.beginPath();
        ctx.arc(-3.5, -2, 2, 0, Math.PI * 2);
        ctx.arc(3.5, -2, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (e.tp === 2) {
        // Skeleton archer: bone skull, dark sockets with red pupils, bow facing target
        shad(ctx, e.x, e.y + 17, 14, 5);
        ball(ctx, e.x, e.y, 16, '#f4efe6', '#9b9182');

        // Dark eye sockets + red pupils
        ctx.fillStyle = '#1b1420';
        ctx.beginPath();
        ctx.arc(e.x - 4.8, e.y - 2, 3.6, 0, Math.PI * 2);
        ctx.arc(e.x + 4.8, e.y - 2, 3.6, 0, Math.PI * 2);
        ctx.fill();
        const px = Math.cos(e.a) * 1.3;
        const py = Math.sin(e.a) * 1.3;
        ctx.fillStyle = '#ff3d5a';
        ctx.beginPath();
        ctx.arc(e.x - 4.8 + px, e.y - 2 + py, 1.6, 0, Math.PI * 2);
        ctx.arc(e.x + 4.8 + px, e.y - 2 + py, 1.6, 0, Math.PI * 2);
        ctx.fill();

        // Bow facing target
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(e.a);
        ctx.strokeStyle = '#9e683a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(10, 0, 14, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(14, -13);
        ctx.lineTo(14, 13);
        ctx.stroke();
        ctx.restore();
      } else if (e.tp === 3) {
        // Orc: red-brown gradient body, angry brow, yellow eyes, white tusks, rounded health bar
        shad(ctx, e.x, e.y + 23, 21, 7);
        ball(ctx, e.x, e.y, 24, '#c75c46', '#612219');

        // Yellow eyes
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(e.x - 7, e.y - 4, 3.2, 0, Math.PI * 2);
        ctx.arc(e.x + 7, e.y - 4, 3.2, 0, Math.PI * 2);
        ctx.fill();

        // Angry brow
        ctx.strokeStyle = '#2d0c09';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(e.x - 12, e.y - 10);
        ctx.lineTo(e.x - 3, e.y - 6);
        ctx.moveTo(e.x + 12, e.y - 10);
        ctx.lineTo(e.x + 3, e.y - 6);
        ctx.stroke();

        // White tusks
        ctx.fillStyle = '#f8f4e8';
        ctx.beginPath();
        ctx.moveTo(e.x - 9, e.y + 10);
        ctx.lineTo(e.x - 5, e.y + 3);
        ctx.lineTo(e.x - 2, e.y + 10);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(e.x + 9, e.y + 10);
        ctx.lineTo(e.x + 5, e.y + 3);
        ctx.lineTo(e.x + 2, e.y + 10);
        ctx.closePath();
        ctx.fill();

        // Rounded health bar
        const hpRatio = Math.max(0, Math.min(1, e.h / Math.max(1, e.m)));
        const bw = 44;
        const bh = 6;
        const bx = e.x - bw / 2;
        const by = e.y - 35;
        ctx.fillStyle = 'rgba(8, 4, 14, 0.85)';
        roundedRectPath(ctx, bx, by, bw, bh, 3);
        ctx.fill();
        ctx.fillStyle = '#ff6b4a';
        roundedRectPath(ctx, bx, by, bw * hpRatio, bh, 3);
        ctx.fill();
      } else if (e.tp === 4) {
        // Boss: pulsing pink aura, 10 rotating spikes, large glowing angry eyes
        shad(ctx, e.x, e.y + 42, 38, 12);
        const pulse = 1 + Math.sin(nowSec * 5) * 0.14;
        glow(ctx, e.x, e.y, 82 * pulse, '255, 61, 127', 0.48);

        // 10 rotating spikes
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(nowSec * 1.1);
        ctx.fillStyle = '#ff3d7f';
        for (let s = 0; s < 10; s++) {
          const ang = (s / 10) * Math.PI * 2;
          ctx.save();
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(36, -7);
          ctx.lineTo(54, 0);
          ctx.lineTo(36, 7);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();

        ball(ctx, e.x, e.y, 42, '#ff6a9e', '#591032');

        // Large glowing angry eyes
        glow(ctx, e.x - 13, e.y - 6, 16, '255, 220, 100', 0.6);
        glow(ctx, e.x + 13, e.y - 6, 16, '255, 220, 100', 0.6);
        ctx.fillStyle = '#ffe566';
        ctx.beginPath();
        ctx.arc(e.x - 13, e.y - 6, 6, 0, Math.PI * 2);
        ctx.arc(e.x + 13, e.y - 6, 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#240513';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(e.x - 23, e.y - 16);
        ctx.lineTo(e.x - 6, e.y - 10);
        ctx.moveTo(e.x + 23, e.y - 16);
        ctx.lineTo(e.x + 6, e.y - 10);
        ctx.stroke();
      }
    }

    drawParticles(ctx) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const pt of this.particles) {
        const alpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawBossBar(ctx, boss) {
      const w = Math.min(440, this.viewW - 40);
      const h = 18;
      const centerX = this.camX + this.viewW / 2;
      const x = centerX - w / 2;
      const y = this.camY + (this.isMobileCam ? 96 : 60);
      const ratio = Math.max(0, Math.min(1, boss.h / Math.max(1, boss.m)));

      ctx.save();
      ctx.fillStyle = 'rgba(11, 26, 14, 0.9)';
      roundedRectPath(ctx, x - 3, y - 3, w + 6, h + 6, 10);
      ctx.fill();
      ctx.strokeStyle = '#071209';
      ctx.lineWidth = 3;
      ctx.stroke();

      const grad = ctx.createLinearGradient(x, y, x + w, y);
      grad.addColorStop(0, '#ff4d79');
      grad.addColorStop(1, '#ffd447');
      ctx.fillStyle = grad;
      roundedRectPath(ctx, x, y, w * ratio, h, 8);
      ctx.fill();

      label(ctx, `OVERLORD  ${boss.h} / ${boss.m}`, centerX, y - 14, '#ffd447', 14);
      ctx.restore();
    }

    drawWaveBanner(ctx, wave, alpha) {
      const isBoss = wave % 5 === 0;
      const text = isBoss ? `WAVE ${wave}: BOSS` : `WAVE ${wave}`;
      const centerX = this.camX + this.viewW / 2;
      const centerY = this.camY + (this.isMobileCam ? 155 : 165);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      glow(ctx, centerX, centerY, 160, isBoss ? '255, 77, 121' : '110, 228, 71', 0.34);
      label(
        ctx,
        text,
        centerX,
        centerY,
        isBoss ? '#ff8ea2' : '#e9f9c8',
        this.isMobileCam ? 34 : 44
      );
      ctx.restore();
    }

    drawOffscreenIndicators(ctx, state, activeBoss, nowSec) {
      const pad = 26;
      const left = this.camX + pad;
      const right = this.camX + this.viewW - pad;
      const top = this.camY + pad + 60;
      const bot = this.camY + this.viewH - pad;
      const centerX = this.camX + this.viewW / 2;
      const centerY = this.camY + this.viewH / 2;

      const drawMarker = (tx, ty, color) => {
        if (tx >= this.camX && tx <= this.camX + this.viewW && ty >= this.camY && ty <= this.camY + this.viewH) {
          return;
        }
        const ang = Math.atan2(ty - centerY, tx - centerX);
        const mx = Math.max(left, Math.min(right, tx));
        const my = Math.max(top, Math.min(bot, ty));
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.globalAlpha = 0.78 + Math.sin(nowSec * 6) * 0.2;
        ctx.fillStyle = color;
        ctx.strokeStyle = '#08140a';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-7, -7);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-7, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };

      if (state.weaponDrops) {
        for (const d of state.weaponDrops) {
          const meta = WEAPON_META[d.w] || WEAPON_META[0];
          drawMarker(d.x, d.y, meta.color);
        }
      }
      if (activeBoss) {
        drawMarker(activeBoss.x, activeBoss.y, '#ff4d79');
      }
      for (const p of state.players) {
        if (p.d && p.i !== state.localPlayerId) {
          drawMarker(p.x, p.y, '#ff9eb0');
        }
      }
    }

    drawWeaponDrop(ctx, d, nowSec) {
      const meta = WEAPON_META[d.w] || WEAPON_META[0];
      const bob = Math.sin(nowSec * 4 + d.id) * 4;
      const wy = d.y + bob;
      const rgb = hexToRgbTuple(meta.color);

      shad(ctx, d.x, d.y + 18, 16, 6);
      glow(ctx, d.x, wy, 38, rgb, 0.48 + Math.sin(nowSec * 5 + d.id) * 0.14);

      // Pulsing pickup ring on ground
      ctx.save();
      ctx.strokeStyle = `rgba(${rgb}, 0.55)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y + 14, 21 + Math.sin(nowSec * 4) * 2, 8, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Comic-outlined weapon crate
      const size = 28;
      roundedRectPath(ctx, d.x - size / 2, wy - size / 2, size, size, 7);
      ctx.fillStyle = '#152e1b';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#08140a';
      ctx.stroke();

      roundedRectPath(ctx, d.x - 10, wy - 10, 20, 20, 4);
      ctx.fillStyle = meta.color;
      ctx.fill();
      ctx.restore();

      label(ctx, meta.tag, d.x, wy + 0.5, '#08140a', 10);
      label(ctx, meta.name, d.x, wy - 24, meta.color, 11);
    }

    drawLightningBolts(ctx, bolts) {
      for (const b of bolts) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, b.lifeRatio);
        const midX = (b.x1 + b.x2) / 2 + (Math.random() - 0.5) * 34;
        const midY = (b.y1 + b.y2) / 2 + (Math.random() - 0.5) * 34;

        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.lineTo(midX, midY);
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
      }
    }

    drawBurstRings(ctx, rings) {
      for (const r of rings) {
        const progress = 1 - Math.max(0, Math.min(1, r.lifeRatio));
        const curR = r.radius * (0.25 + progress * 0.75);
        const isFrost = r.kind === 0;
        ctx.save();
        ctx.globalAlpha = Math.max(0, r.lifeRatio);
        ctx.strokeStyle = isFrost ? '#7ae8ff' : '#ffd447';
        ctx.lineWidth = 8 * r.lifeRatio + 2;
        ctx.beginPath();
        ctx.arc(r.x, r.y, curR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = isFrost ? 'rgba(122, 232, 255, 0.2)' : 'rgba(255, 212, 71, 0.18)';
        ctx.fill();
        ctx.restore();
      }
    }

    drawSmokeClouds(ctx, clouds, localP, nowSec) {
      let blindedByOther = false;
      for (const s of clouds) {
        const isOwner = localP && s.ownerId === localP.i;
        const fade = Math.min(1, s.life / 0.8);
        if (!isOwner && localP && !localP.d) {
          const dist = Math.hypot(localP.x - s.x, localP.y - s.y);
          if (dist <= s.radius + 45) {
            blindedByOther = true;
          }
        }

        // Swirling comic-outlined smoke cloud puffs (outline pass then fill pass so no inner Venn seams show)
        ctx.save();
        ctx.globalAlpha = (isOwner ? 0.36 : 0.96) * fade;
        const puffs = 10;
        const puffPos = [];
        for (let i = 0; i < puffs; i++) {
          const ang = (i / puffs) * Math.PI * 2 + nowSec * (i % 2 === 0 ? 0.45 : -0.35);
          const distFrac = i === 0 ? 0 : 0.48;
          puffPos.push({
            x: s.x + Math.cos(ang) * s.radius * distFrac,
            y: s.y + Math.sin(ang) * s.radius * distFrac,
            r: s.radius * (i === 0 ? 0.68 : 0.52)
          });
        }
        // Pass 1: dark ink silhouette
        ctx.fillStyle = '#0c180e';
        ctx.beginPath();
        for (const pf of puffPos) {
          ctx.moveTo(pf.x + pf.r + 3, pf.y);
          ctx.arc(pf.x, pf.y, pf.r + 3, 0, Math.PI * 2);
        }
        ctx.fill();
        // Pass 2: billowing smoke fill covering inner borders
        ctx.fillStyle = '#384f3d';
        ctx.beginPath();
        for (const pf of puffPos) {
          ctx.moveTo(pf.x + pf.r, pf.y);
          ctx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.restore();
      }

      // Full-screen smoke blind overlay when another player's smoke covers the local player
      if (blindedByOther) {
        const centerX = this.camX + this.viewW / 2;
        const centerY = this.camY + this.viewH / 2;
        ctx.save();
        ctx.fillStyle = 'rgba(18, 30, 20, 0.97)';
        ctx.fillRect(this.camX, this.camY, this.viewW, this.viewH);
        for (let i = 0; i < 14; i++) {
          const bx = this.camX + ((i * 211 + nowSec * 45) % (this.viewW + 200)) - 100;
          const by = this.camY + ((i * 157 + Math.sin(nowSec + i) * 40) % this.viewH);
          ctx.fillStyle = i % 2 === 0 ? 'rgba(46, 68, 50, 0.85)' : 'rgba(62, 88, 66, 0.8)';
          ctx.beginPath();
          ctx.arc(bx, by, 160 + (i % 3) * 45, 0, Math.PI * 2);
          ctx.fill();
        }
        label(ctx, 'BLINDED BY SMOKE!', centerX, centerY, '#d5f2cb', this.isMobileCam ? 26 : 34);
        ctx.restore();
      }
    }

    drawFrozenScreenOverlay(ctx, secsLeft) {
      const centerX = this.camX + this.viewW / 2;
      const centerY = this.camY + this.viewH / 2;
      ctx.save();
      const grad = ctx.createRadialGradient(
        centerX,
        centerY,
        140,
        centerX,
        centerY,
        Math.max(this.viewW, this.viewH) * 0.72
      );
      grad.addColorStop(0, 'rgba(120, 228, 255, 0.06)');
      grad.addColorStop(1, 'rgba(70, 196, 255, 0.42)');
      ctx.fillStyle = grad;
      ctx.fillRect(this.camX, this.camY, this.viewW, this.viewH);
      label(ctx, `FROZEN (${secsLeft.toFixed(1)}s)`, centerX, this.camY + 125, '#8be9ff', 22);
      ctx.restore();
    }
  }

  window.EmberRenderer = ArenaRenderer;
})();
