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

    // Phase 2: Geode hollow environment
    env: {
      caveWallInner: [],
      crystals: [],
      motes: [],
      arcs: [],
      arcTimer: 0,
      poolY: 0,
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

    buildGeodeEnvironment();
  }

  function buildGeodeEnvironment() {
    const { width, height } = state;
    const cx = width / 2;
    const cy = height / 2;
    const rx = width * 0.46;
    const ry = height * 0.44;
    const segments = 36;

    // 1. Rocky cave wall inner perimeter
    const wall = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const jitter = 0.88 + Math.sin(i * 3.7) * 0.06 + Math.cos(i * 2.3) * 0.05;
      wall.push({
        x: cx + Math.cos(a) * rx * jitter,
        y: cy + Math.sin(a) * ry * jitter,
        angle: a,
      });
    }
    state.env.caveWallInner = wall;
    state.env.poolY = height * 0.78;

    // 2. Purple & blue glowing quartz crystal formations anchored to cave walls
    const crystals = [];
    for (let i = 0; i < segments; i += 2) {
      const p = wall[i];
      const inwardAngle = Math.atan2(cy - p.y, cx - p.x);
      const isPurple = i % 4 === 0;
      const clusterCount = 2 + (i % 3);
      for (let c = 0; c < clusterCount; c++) {
        const spread = (c - (clusterCount - 1) / 2) * 0.28;
        crystals.push({
          x: p.x + (Math.cos(inwardAngle + 1.57) * (c - 1) * 10),
          y: p.y + (Math.sin(inwardAngle + 1.57) * (c - 1) * 10),
          angle: inwardAngle + spread,
          length: 28 + ((i * 13 + c * 17) % 34),
          width: 9 + ((i + c * 5) % 8),
          hue: isPurple ? 275 + (c * 10) : 198 + (c * 8),
          phase: (i * 0.7 + c * 1.3) % (Math.PI * 2),
        });
      }
    }
    state.env.crystals = crystals;

    // 3. Ambient floating quartz dust motes
    const motes = [];
    for (let i = 0; i < 45; i++) {
      motes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1 + Math.random() * 2,
        vx: (Math.random() - 0.5) * 14,
        vy: -6 - Math.random() * 14,
        hue: i % 2 === 0 ? 275 : 198,
        alpha: 0.25 + Math.random() * 0.5,
      });
    }
    state.env.motes = motes;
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

    updateEnvironment(dt);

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

  function updateEnvironment(dt) {
    const { width, height, env } = state;

    for (const m of env.motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < -10) m.y = height + 10;
      if (m.x < -10) m.x = width + 10;
      if (m.x > width + 10) m.x = -10;
    }

    env.arcTimer -= dt;
    if (env.arcTimer <= 0 && env.crystals.length > 2) {
      env.arcTimer = 0.25 + Math.random() * 0.45;
      const idx = Math.floor(Math.random() * env.crystals.length);
      const c1 = env.crystals[idx];
      const c2 = env.crystals[(idx + 1 + Math.floor(Math.random() * 3)) % env.crystals.length];
      if (Math.hypot(c1.x - c2.x, c1.y - c2.y) < 260) {
        env.arcs.push({
          x1: c1.x + Math.cos(c1.angle) * c1.length * 0.75,
          y1: c1.y + Math.sin(c1.angle) * c1.length * 0.75,
          x2: c2.x + Math.cos(c2.angle) * c2.length * 0.75,
          y2: c2.y + Math.sin(c2.angle) * c2.length * 0.75,
          life: 0.18 + Math.random() * 0.14,
          maxLife: 0.32,
          hue: Math.random() < 0.5 ? 275 : 195,
          seed: Math.random() * 100,
        });
      }
    }

    for (let i = env.arcs.length - 1; i >= 0; i--) {
      env.arcs[i].life -= dt;
      if (env.arcs[i].life <= 0) {
        env.arcs.splice(i, 1);
      }
    }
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
    drawReflectiveSurface(width, height);
    drawCaveWalls(width, height);
    drawCrystals();
    drawElectricalArcs();
    drawMotes();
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
    ctx.strokeStyle = "rgba(139, 92, 246, 0.05)";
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

  function drawReflectiveSurface(width, height) {
    const poolY = state.env.poolY;
    ctx.save();

    // Glossy subterranean crystal pool gradient
    const poolGrad = ctx.createLinearGradient(0, poolY, 0, height);
    poolGrad.addColorStop(0, "rgba(14, 22, 48, 0.65)");
    poolGrad.addColorStop(0.4, "rgba(24, 18, 56, 0.8)");
    poolGrad.addColorStop(1, "rgba(6, 8, 18, 0.95)");
    ctx.fillStyle = poolGrad;
    ctx.fillRect(0, poolY, width, height - poolY);

    // Subtle specular horizon line
    ctx.strokeStyle = "rgba(125, 211, 252, 0.22)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, poolY);
    ctx.lineTo(width, poolY);
    ctx.stroke();

    // Reflected player core glow on the pool surface
    const px = state.player.x;
    const distFromPool = Math.max(0, poolY - state.player.y);
    const reflectAlpha = clamp(0.35 - distFromPool / 900, 0.05, 0.35);
    const reflectY = poolY + Math.min(80, distFromPool * 0.25 + 16);

    const refGrad = ctx.createRadialGradient(px, reflectY, 2, px, reflectY, 90);
    refGrad.addColorStop(0, `rgba(110, 231, 255, ${reflectAlpha})`);
    refGrad.addColorStop(0.5, `rgba(168, 85, 247, ${(reflectAlpha * 0.55).toFixed(3)})`);
    refGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = refGrad;
    ctx.beginPath();
    ctx.ellipse(px, reflectY, 90, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shimmer ripples
    ctx.strokeStyle = "rgba(165, 243, 252, 0.12)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const rx = px + Math.sin(state.elapsed * 1.4 + i * 2) * 35;
      const ry = poolY + 14 + i * 16;
      const rw = 26 + Math.sin(state.elapsed * 2 + i) * 10;
      ctx.beginPath();
      ctx.moveTo(rx - rw, ry);
      ctx.lineTo(rx + rw, ry);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawCaveWalls(width, height) {
    const wall = state.env.caveWallInner;
    if (!wall.length) return;

    ctx.save();
    ctx.beginPath();
    // Outer screen rectangle (clockwise)
    ctx.moveTo(0, 0);
    ctx.lineTo(width, 0);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();

    // Inner hollow cutout (counter-clockwise)
    ctx.moveTo(wall[wall.length - 1].x, wall[wall.length - 1].y);
    for (let i = wall.length - 2; i >= 0; i--) {
      ctx.lineTo(wall[i].x, wall[i].y);
    }
    ctx.closePath();

    const rockGrad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.28,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72
    );
    rockGrad.addColorStop(0, "#181a2e");
    rockGrad.addColorStop(0.6, "#0f101e");
    rockGrad.addColorStop(1, "#05060c");

    ctx.fillStyle = rockGrad;
    ctx.fill("evenodd");

    // Rim highlight along the rocky inner edge
    ctx.strokeStyle = "rgba(139, 92, 246, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wall[0].x, wall[0].y);
    for (let i = 1; i < wall.length; i++) {
      ctx.lineTo(wall[i].x, wall[i].y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function drawCrystals() {
    for (const c of state.env.crystals) {
      const pulse = 0.75 + Math.sin(state.elapsed * 2.2 + c.phase) * 0.25;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);

      // Soft outer glow
      ctx.shadowColor = `hsla(${c.hue}, 95%, 65%, ${0.65 * pulse})`;
      ctx.shadowBlur = 16;

      // Crystal body
      const grad = ctx.createLinearGradient(0, 0, c.length, 0);
      grad.addColorStop(0, `hsla(${c.hue}, 70%, 28%, 0.95)`);
      grad.addColorStop(0.6, `hsla(${c.hue}, 88%, 55%, 0.9)`);
      grad.addColorStop(1, `hsla(${c.hue}, 100%, 82%, 0.95)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -c.width * 0.5);
      ctx.lineTo(c.length * 0.72, -c.width * 0.42);
      ctx.lineTo(c.length, 0);
      ctx.lineTo(c.length * 0.72, c.width * 0.42);
      ctx.lineTo(0, c.width * 0.5);
      ctx.closePath();
      ctx.fill();

      // Inner facet highlight
      ctx.shadowBlur = 0;
      ctx.strokeStyle = `hsla(${c.hue}, 100%, 88%, ${0.55 * pulse})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(c.length, 0);
      ctx.stroke();

      ctx.restore();
    }
  }

  function drawElectricalArcs() {
    for (const arc of state.env.arcs) {
      const alpha = clamp(arc.life / arc.maxLife, 0, 1);
      ctx.save();
      ctx.strokeStyle = `hsla(${arc.hue}, 100%, 75%, ${alpha})`;
      ctx.shadowColor = `hsla(${arc.hue}, 100%, 65%, ${alpha})`;
      ctx.shadowBlur = 10;
      ctx.lineWidth = 1.6;

      const steps = 6;
      ctx.beginPath();
      ctx.moveTo(arc.x1, arc.y1);
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const jitter = Math.sin(arc.seed + i * 7.3 + state.elapsed * 40) * 10;
        const x = arc.x1 + (arc.x2 - arc.x1) * t + jitter;
        const y = arc.y1 + (arc.y2 - arc.y1) * t - jitter * 0.7;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(arc.x2, arc.y2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawMotes() {
    ctx.save();
    for (const m of state.env.motes) {
      ctx.fillStyle = `hsla(${m.hue}, 95%, 78%, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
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
