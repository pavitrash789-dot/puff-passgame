// WebSocket networking client for Puff & Pass.
// Handles connection lifecycle, auto-reconnect with sessionStorage token,
// ping/pong latency measurement, and 30Hz input throttling.

(function () {
  const SESSION_KEY = 'puff_and_pass_session';

  class NetworkClient {
    constructor(handlers) {
      this.handlers = handlers;
      this.ws = null;
      this.pingInterval = null;
      this.reconnectTimer = null;
      this.manualClose = false;
      this.inActiveMatch = false;
      this.reconnectStartedAt = 0;

      // Input throttling state (max 30Hz, send on change + keep-alive)
      this.lastSentTh = 0;
      this.lastSentSt = 0;
      this.lastSentDr = false;
      this.lastSentFr = false;
      this.queuedJump = false;
      this.lastInputSentAt = 0;
      this.inputSeq = 0;

      // Read-only diagnostic counters (for F3 debug overlay)
      this.bytesWindowStart = performance.now();
      this.bytesInWindow = 0;
      this.bytesPerSec = 0;
    }

    getBytesPerSec() {
      const now = performance.now();
      const elapsed = now - this.bytesWindowStart;
      if (elapsed >= 1000) {
        this.bytesPerSec = Math.round((this.bytesInWindow * 1000) / elapsed);
        this.bytesInWindow = 0;
        this.bytesWindowStart = now;
      }
      return this.bytesPerSec;
    }

    getWsUrl() {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${window.location.host}`;
    }

    saveSession(roomId, sessionToken) {
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({ roomId, sessionToken }));
      } catch (_) {}
    }

    getSession() {
      try {
        const raw = sessionStorage.getItem(SESSION_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    }

    clearSession() {
      try {
        sessionStorage.removeItem(SESSION_KEY);
      } catch (_) {}
    }

    setInActiveMatch(active) {
      this.inActiveMatch = active;
    }

    connect(onOpenAction) {
      this.manualClose = false;
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }

      if (this.ws) {
        try {
          this.ws.onclose = null;
          this.ws.close();
        } catch (_) {}
        this.ws = null;
      }

      this.handlers.onStatus('Connecting...', false);
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectStartedAt = 0;
        this.handlers.onStatus('', false);
        this.startPingLoop();
        if (onOpenAction) onOpenAction();
      };

      ws.onmessage = (event) => {
        const rawStr = typeof event.data === 'string' ? event.data : '';
        this.bytesInWindow += rawStr.length || (event.data && event.data.byteLength) || 0;
        const nowPerf = performance.now();
        if (nowPerf - this.bytesWindowStart >= 1000) {
          this.bytesPerSec = Math.round((this.bytesInWindow * 1000) / (nowPerf - this.bytesWindowStart));
          this.bytesInWindow = 0;
          this.bytesWindowStart = nowPerf;
        }
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch (_) {
          return;
        }
        if (!msg) return;

        if (msg.type === 'pong') {
          if (typeof msg.t === 'number') {
            const rtt = Math.max(0, Math.round(performance.now() - msg.t));
            this.handlers.onPing(rtt);
          }
          return;
        }

        if (msg.type === 'joined') {
          this.saveSession(msg.roomId, msg.sessionToken);
        } else if (msg.type === 'game_started' && msg.roomId && msg.sessionToken) {
          this.saveSession(msg.roomId, msg.sessionToken);
        } else if (msg.type === 'left_room' || msg.type === 'reconnect_failed' || msg.type === 'join_error') {
          this.clearSession();
        }

        this.handlers.onMessage(msg);
      };

      ws.onclose = () => {
        this.stopPingLoop();
        if (this.manualClose) {
          this.handlers.onStatus('', false);
          return;
        }

        const session = this.getSession();
        if (this.inActiveMatch && session && session.roomId && session.sessionToken) {
          this.scheduleReconnect(session);
        } else {
          this.clearSession();
          this.handlers.onStatus('Disconnected. Back to menu', true);
          this.handlers.onDisconnectToMenu();
        }
      };

      ws.onerror = () => {
        // Error is followed by onclose
      };
    }

    scheduleReconnect(session) {
      if (!this.reconnectStartedAt) {
        this.reconnectStartedAt = Date.now();
      }
      if (Date.now() - this.reconnectStartedAt > 30000) {
        this.clearSession();
        this.inActiveMatch = false;
        this.handlers.onStatus('Disconnected. Back to menu', true);
        this.handlers.onDisconnectToMenu();
        return;
      }

      this.handlers.onStatus('Reconnecting...', false);
      this.reconnectTimer = setTimeout(() => {
        this.connect(() => {
          this.send({
            type: 'reconnect',
            roomId: session.roomId,
            sessionToken: session.sessionToken
          });
        });
      }, 1200);
    }

    tryResumeFromSession() {
      const session = this.getSession();
      if (!session || !session.roomId || !session.sessionToken) return false;
      this.inActiveMatch = true;
      this.connect(() => {
        this.send({
          type: 'reconnect',
          roomId: session.roomId,
          sessionToken: session.sessionToken
        });
      });
      return true;
    }

    startPingLoop() {
      this.stopPingLoop();
      this.send({ type: 'ping', t: Math.round(performance.now()) });
      this.pingInterval = setInterval(() => {
        this.send({ type: 'ping', t: Math.round(performance.now()) });
      }, 2000);
    }

    stopPingLoop() {
      if (this.pingInterval) {
        clearInterval(this.pingInterval);
        this.pingInterval = null;
      }
    }

    send(payload) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
      try {
        this.ws.send(JSON.stringify(payload));
        return true;
      } catch (_) {
        return false;
      }
    }

    sendInput(throttle, steer, drift = false, jump = false, fire = false) {
      if (jump) this.queuedJump = true;
      const now = performance.now();
      const th = Math.round(throttle * 1000) / 1000;
      const st = Math.round(steer * 1000) / 1000;
      const dr = Boolean(drift);
      const fr = Boolean(fire);
      const changed =
        Math.abs(th - this.lastSentTh) > 0.001 ||
        Math.abs(st - this.lastSentSt) > 0.001 ||
        dr !== this.lastSentDr ||
        fr !== this.lastSentFr ||
        this.queuedJump;
      const elapsed = now - this.lastInputSentAt;

      // Max 30Hz (33ms), and only when changed or 1000ms keep-alive
      if (elapsed < 33) return null;
      if (!changed && elapsed < 1000) return null;

      const sendJump = this.queuedJump;
      this.queuedJump = false;
      this.lastSentTh = th;
      this.lastSentSt = st;
      this.lastSentDr = dr;
      this.lastSentFr = fr;
      this.lastInputSentAt = now;
      this.inputSeq += 1;

      this.send({
        type: 'input',
        th,
        st,
        dr: dr ? 1 : 0,
        jp: sendJump ? 1 : 0,
        fr: fr ? 1 : 0,
        seq: this.inputSeq
      });

      return this.inputSeq;
    }

    disconnect() {
      this.manualClose = true;
      this.inActiveMatch = false;
      this.clearSession();
      this.stopPingLoop();
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      if (this.ws) {
        try { this.ws.close(1000, 'Client disconnect'); } catch (_) {}
        this.ws = null;
      }
    }
  }

  window.EmberNet = NetworkClient;
})();
