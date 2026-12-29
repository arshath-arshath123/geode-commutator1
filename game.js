(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const hudElements = {
    state: document.getElementById("hudState"),
    resonance: document.getElementById("hudResonance"),
    charge: document.getElementById("hudCharge"),
    stability: document.getElementById("hudStability"),
  };

  // --- Game States ---
  const GAME_STATES = Object.freeze({
    MENU: "MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    GAME_OVER: "GAME_OVER",
  });

  // --- Core Simulation & Custom State Variables ---
  const state = {
    gameState: GAME_STATES.MENU,
    width: 0,
    height: 0,
    dpr: 1,
    lastTime: 0,
    elapsed: 0,

    // Custom simulation variables
    resonance: 0, // 0..100
    charge: 0, // accumulated energy
    stability: 100, // 0..100
    commutatorAngle: 0,
    angularVelocity: 0,
    pulseRadius: 0,
    pulseAlpha: 0,

    // Player-controlled core node
    player: {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 18,
      speed: 260,
      rotSpeed: 2.8,
    },

    // Input state
    keys: new Set(),
    pointer: {
      x: 0,
      y: 0,
      down: false,
    },
  };

  // --- Canvas Initialization & Resize ---
  function resizeCanvas() {
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.width = window.innerWidth;
    state.height = window.innerHeight;

    canvas.width = Math.floor(state.width * state.dpr);
    canvas.height = Math.floor(state.height * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

    if (state.gameState === GAME_STATES.MENU) {
      state.player.x = state.width / 2;
      state.player.y = state.height / 2;
    } else {
      state.player.x = clamp(state.player.x, state.player.radius, state.width - state.player.radius);
      state.player.y = clamp(state.player.y, state.player.radius, state.height - state.player.radius);
    }
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  // --- State Transitions ---
  function startGame() {
    state.gameState = GAME_STATES.PLAYING;
    state.resonance = 15;
    state.charge = 0;
    state.stability = 100;
    state.commutatorAngle = 0;
    state.angularVelocity = 0.6;
    state.player.x = state.width / 2;
    state.player.y = state.height / 2;
    state.player.vx = 0;
    state.player.vy = 0;
    triggerPulse();
    syncHud();
  }

  function togglePause() {
    if (state.gameState === GAME_STATES.PLAYING) {
      state.gameState = GAME_STATES.PAUSED;
    } else if (state.gameState === GAME_STATES.PAUSED) {
      state.gameState = GAME_STATES.PLAYING;
    }
    syncHud();
  }

  function triggerPulse() {
    state.pulseRadius = state.player.radius;
    state.pulseAlpha = 0.9;
    if (state.gameState === GAME_STATES.PLAYING) {
      state.charge += 5;
      state.resonance = clamp(state.resonance + 4, 0, 100);
    }
  }

  // --- Input Listeners ---
  function bindEvents() {
    window.addEventListener("resize", resizeCanvas);

    window.addEventListener("keydown", (e) => {
      const key = e.key.toLowerCase();
      state.keys.add(key);

      if (key === " " || key === "enter") {
        if (state.gameState === GAME_STATES.MENU || state.gameState === GAME_STATES.GAME_OVER) {
          startGame();
        } else if (state.gameState === GAME_STATES.PLAYING && key === " ") {
          triggerPulse();
        }
      } else if (key === "p" || key === "escape") {
        togglePause();
      }
    });

    window.addEventListener("keyup", (e) => {
      state.keys.delete(e.key.toLowerCase());
    });

    canvas.addEventListener("pointermove", (e) => {
      const rect = canvas.getBoundingClientRect();
      state.pointer.x = e.clientX - rect.left;
      state.pointer.y = e.clientY - rect.top;
    });

    canvas.addEventListener("pointerdown", (e) => {
      state.pointer.down = true;
      const rect = canvas.getBoundingClientRect();
      state.pointer.x = e.clientX - rect.left;
      state.pointer.y = e.clientY - rect.top;

      if (state.gameState === GAME_STATES.MENU || state.gameState === GAME_STATES.GAME_OVER) {
        startGame();
      } else if (state.gameState === GAME_STATES.PLAYING) {
        triggerPulse();
      }
    });

    window.addEventListener("pointerup", () => {
      state.pointer.down = false;
    });
  }

  // --- Update Logic ---
  function update(dt) {
    state.elapsed += dt;

    if (state.pulseAlpha > 0) {
      state.pulseRadius += 220 * dt;
      state.pulseAlpha = Math.max(0, state.pulseAlpha - 1.4 * dt);
    }

    if (state.gameState !== GAME_STATES.PLAYING) {
      // Gentle idle rotation in menu/paused
      state.commutatorAngle += 0.35 * dt;
      return;
    }

    // Player movement (WASD / Arrow keys)
    let moveX = 0;
    let moveY = 0;
    if (state.keys.has("w") || state.keys.has("arrowup")) moveY -= 1;
    if (state.keys.has("s") || state.keys.has("arrowdown")) moveY += 1;
    if (state.keys.has("a") || state.keys.has("arrowleft")) moveX -= 1;
    if (state.keys.has("d") || state.keys.has("arrowright")) moveX += 1;

    if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY);
      moveX /= len;
      moveY /= len;
    }

    state.player.vx = moveX * state.player.speed;
    state.player.vy = moveY * state.player.speed;
    state.player.x = clamp(
      state.player.x + state.player.vx * dt,
      state.player.radius,
      state.width - state.player.radius
    );
    state.player.y = clamp(
      state.player.y + state.player.vy * dt,
      state.player.radius,
      state.height - state.player.radius
    );

    // Commutator rotation & custom state drift
    if (state.keys.has("q")) state.angularVelocity -= state.player.rotSpeed * dt;
    if (state.keys.has("e")) state.angularVelocity += state.player.rotSpeed * dt;
    state.angularVelocity = clamp(state.angularVelocity, -4, 4);
    state.commutatorAngle += state.angularVelocity * dt;

    // Gentle resonance decay
    state.resonance = clamp(state.resonance - 1.5 * dt, 0, 100);

    syncHud();
  }

  function syncHud() {
    hudElements.state.textContent = state.gameState;
    hudElements.resonance.textContent = `${Math.round(state.resonance)}%`;
    hudElements.charge.textContent = Math.floor(state.charge);
    hudElements.stability.textContent = `${Math.round(state.stability)}%`;
  }

  // --- Rendering System ---
  function render() {
    const { width, height } = state;
    ctx.clearRect(0, 0, width, height);

    drawGrid(width, height);
    drawCommutatorRing();
    drawPulse();
    drawPlayer();

    if (state.gameState !== GAME_STATES.PLAYING) {
      drawOverlay(width, height);
    }
  }

  function drawGrid(width, height) {
    const step = 48;
    ctx.save();
    ctx.strokeStyle = "rgba(110, 231, 255, 0.06)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = (width / 2) % step; x < width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = (height / 2) % step; y < height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawCommutatorRing() {
    const { x, y } = state.player;
    const ringRadius = 64;
    const segments = 6;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(state.commutatorAngle);

    ctx.strokeStyle = "rgba(110, 231, 255, 0.45)";
    ctx.lineWidth = 3;
    for (let i = 0; i < segments; i++) {
      const start = (i * Math.PI * 2) / segments + 0.12;
      const end = ((i + 1) * Math.PI * 2) / segments - 0.12;
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius, start, end);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawPulse() {
    if (state.pulseAlpha <= 0) return;
    ctx.save();
    ctx.strokeStyle = `rgba(110, 231, 255, ${state.pulseAlpha.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(state.player.x, state.player.y, state.pulseRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawPlayer() {
    const { x, y, radius } = state.player;
    ctx.save();
    ctx.translate(x, y);

    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, radius);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.45, "#6ee7ff");
    grad.addColorStop(1, "rgba(56, 189, 248, 0.15)");

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#a5f3fc";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function drawOverlay(width, height) {
    ctx.save();
    ctx.fillStyle = "rgba(7, 10, 18, 0.55)";
    ctx.fillRect(0, 0, width, height);

    ctx.textAlign = "center";
    ctx.fillStyle = "#e6f1ff";
    ctx.font = "700 36px 'Segoe UI', system-ui, sans-serif";

    const title =
      state.gameState === GAME_STATES.PAUSED
        ? "SIMULATION PAUSED"
        : state.gameState === GAME_STATES.GAME_OVER
        ? "CORE DESTABILIZED"
        : "GEODE COMMUTATOR";
    ctx.fillText(title, width / 2, height / 2 - 20);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "400 15px 'Segoe UI', system-ui, sans-serif";
    const subtitle =
      state.gameState === GAME_STATES.PAUSED
        ? "Press P or Esc to resume"
        : "Press SPACE or Click to initialize  •  WASD / Arrows to move  •  Q / E to spin";
    ctx.fillText(subtitle, width / 2, height / 2 + 18);
    ctx.restore();
  }

  // --- Game Loop ---
  function loop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min((timestamp - state.lastTime) / 1000, 0.1);
    state.lastTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // --- Boot ---
  resizeCanvas();
  bindEvents();
  syncHud();
  requestAnimationFrame(loop);
})();
