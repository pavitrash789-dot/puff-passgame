# Puff & Pass

An endless real-time multiplayer co-op dungeon survival game for 1–5 players, backed by a server-authoritative Node.js + Express + WebSocket (`ws`) server and a plain HTML5 Canvas client.

## Features

- **Private Rooms (1–5 players):** Cryptographically random 6-character room IDs (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), shareable invite links (`/?room=ABC123`), host promotion, lobby chat, and 30-second mid-game reconnect grace via `sessionStorage`.
- **Server-Authoritative Simulation (30Hz ticks / 20Hz snapshots):** Client-side prediction & reconciliation for instant local movement, 100ms entity interpolation for smooth remote motion, and strict server validation/rate limiting.
- **Co-op Survival:** Auto-aimed staffs, wave scaling by team size, 5 enemy archetypes (Slimes, Bats, Skeleton Archers, Orcs, and every-5th-wave Bosses), downed ghost state with 3-second teammate revives, shared heart drops, and per-player rarity-scaled upgrade cards.
- **Atmospheric Canvas Graphics & WebAudio:** Cached procedural stone dungeon floor, flickering wall torches brightening a player-centered darkness vignette, glowing additive trails, particles, floating damage numbers, screen shake, mobile touch joystick, and synthesized WebAudio SFX (`M` to mute).

## Project Structure

```text
/server
  config.js     All tuning & networking constants
  game.js       Authoritative 30Hz game simulation (waves, enemies, upgrades)
  room.js       Room lifecycle, lobby, chat, reconnect timers, game loop
  index.js      Express static server, /health endpoint, WebSocket manager
/client
  index.html    Home, Lobby, Game HUD, Upgrade & Game Over overlays
  style.css     Dark purple/ember theme, responsive layout, focus & reduced-motion styles
  net.js        WebSocket client, auto wss:// on https://, reconnect, ping/pong
  render.js     Offscreen stone tile cache, lighting, characters, enemies, FX
  game.js       UI controller, prediction/reconciliation, interpolation, audio, touch joystick
/test
  bots.js       5-bot load test (60s random movement, snapshot & tick diagnostics)
  verify.js     Automated integration & unit verification suite
Dockerfile
package.json
```

## Run Locally

```bash
npm install
npm start
```

Open `http://localhost:3001` in your browser. To test multiplayer locally, open multiple browser tabs at `http://localhost:3001` (or share the room link copied from the lobby).

### Health Check

`GET /health` returns HTTP `200` with body `ok`.

### Tests

```bash
# Run integration & unit verification tests
npm test

# Run 60-second 5-bot full-room load test
npm run bots
```

## Controls

- **Desktop:** `W A S D` or Arrow Keys to move, `1` / `2` / `3` to pick upgrade cards, `M` to mute audio. Weapons auto-fire at the nearest enemy in range.
- **Mobile:** Touch and drag anywhere on the arena to steer with the virtual joystick; tap an upgrade card to choose.

## Deployment

Puff & Pass requires a host that supports **long-lived Node.js processes and WebSocket connections** (such as **Render**, **Railway**, or **Fly.io**).

> **Important:** Static-only hosts (e.g., **GitHub Pages**) and stateless serverless platforms cannot run the persistent WebSocket game server.

The client automatically connects with `wss://` when served over `https://` and `ws://` on `http://localhost`. The server binds to `process.env.PORT || 3001`.

### Deploy with Docker (Render / Railway / Fly.io)

1. Push this repository to GitHub (or deploy directly with `flyctl launch`).
2. Select **Docker** (or Node.js build with `npm install` and start command `npm start`).
3. Set health check path to `/health`.
4. Once deployed, share your `https://...` URL — players can create rooms and invite friends with `https://your-app/?room=ROOMID`.
