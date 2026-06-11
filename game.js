(function () {
  'use strict';

  // ─── Telegram Web App ───────────────────────────────────────────────
  const tg = window.Telegram?.WebApp;
  if (tg) {
    tg.ready();
    tg.expand();
    if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
  }

  function getPlayerName() {
    if (tg?.initDataUnsafe?.user) {
      const u = tg.initDataUnsafe.user;
      return u.username || u.first_name || 'Player';
    }
    return localStorage.getItem('c1ymba_name') || 'Player';
  }

  // ─── Canvas ───────────────────────────────────────────────────────
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const overlay = document.getElementById('ui-overlay');

  const W = 800;
  const H = 450;
  canvas.width = W;
  canvas.height = H;

  function resize() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = W * scale + 'px';
    canvas.style.height = H * scale + 'px';
  }
  window.addEventListener('resize', resize);
  resize();

  // ─── Constants ──────────────────────────────────────────────────────
  const GROUND_Y = H - 80;
  const GRAVITY = 0.55;
  const JUMP_VEL = -11.5;
  const CHAR_X = 120;
  const CHAR_W = 44;
  const CHAR_H = 64;
  const STONE_W = 36;
  const STONE_H = 32;

  const STATE = {
    SPLASH: 'splash',
    MENU: 'menu',
    PLAYING: 'playing',
    LEADERBOARD: 'leaderboard',
    GAME_OVER: 'game_over',
  };

  // ─── Game state ─────────────────────────────────────────────────────
  let state = STATE.SPLASH;
  let splashStart = 0;
  let speed = 1.0;
  let speedTimer = 0;
  let gameTime = 0;
  let score = 0;
  let stonesJumped = 0;
  let animFrame = 0;
  let animTimer = 0;

  let charY = GROUND_Y - CHAR_H;
  let charVelY = 0;
  let isJumping = false;
  let onGround = true;

  let worldOffset = 0;
  let obstacles = [];
  let distSinceStone = 0;
  let nextStoneGap = 300;
  let clouds = [];
  let blimpTimer = 0;
  let nextBlimpTime = 8;
  let blimps = [];

  let menuHover = -1;
  let pointer = { x: 0, y: 0, down: false };

  let leaderboardData = [];
  let leaderboardLoading = false;

  // ─── Init clouds ────────────────────────────────────────────────────
  function initClouds() {
    clouds = [];
    for (let i = 0; i < 5; i++) {
      clouds.push({
        x: Math.random() * W * 1.5,
        y: 40 + Math.random() * 100,
        w: 60 + Math.random() * 50,
        speed: 0.15 + Math.random() * 0.25,
      });
    }
  }
  initClouds();

  // ─── Leaderboard (Supabase REST) ────────────────────────────────────
  const cfg = window.C1YMBA_CONFIG || {};

  function isLeaderboardConfigured() {
    return cfg.SUPABASE_URL && cfg.SUPABASE_URL !== 'YOUR_SUPABASE_URL';
  }

  async function fetchLeaderboard() {
    if (!isLeaderboardConfigured()) {
      leaderboardData = JSON.parse(localStorage.getItem('c1ymba_local_lb') || '[]');
      return;
    }
    leaderboardLoading = true;
    try {
      const url = `${cfg.SUPABASE_URL}/rest/v1/${cfg.TABLE_NAME}?select=nickname,score&order=score.desc&limit=10`;
      const res = await fetch(url, {
        headers: {
          apikey: cfg.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${cfg.SUPABASE_ANON_KEY}`,
        },
      });
      if (res.ok) {
        leaderboardData = await res.json();
      }
    } catch (e) {
      console.warn('Leaderboard fetch failed', e);
      leaderboardData = JSON.parse(localStorage.getItem('c1ymba_local_lb') || '[]');
    }
    leaderboardLoading = false;
  }

  async function submitScore(nickname, finalScore) {
    const entry = { nickname, score: finalScore };

    // Local fallback always
    let local = JSON.parse(localStorage.getItem('c1ymba_local_lb') || '[]');
    local.push(entry);
    local.sort((a, b) => b.score - a.score);
    local = local.slice(0, 50);
    localStorage.setItem('c1ymba_local_lb', JSON.stringify(local));

    if (!isLeaderboardConfigured()) return;

    try {
      await fetch(`${cfg.SUPABASE_URL}/rest/v1/${cfg.TABLE_NAME}`, {
        method: 'POST',
        headers: {
          apikey: cfg.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${cfg.SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(entry),
      });
    } catch (e) {
      console.warn('Score submit failed', e);
    }
  }

  // ─── Drawing helpers ────────────────────────────────────────────────
  function drawSky() {
    const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    grad.addColorStop(0, '#4da6ff');
    grad.addColorStop(0.6, '#87ceeb');
    grad.addColorStop(1, '#b8e0f0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, GROUND_Y);
  }

  function drawCloud(cx, cy, cw) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const r = cw * 0.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.2, 0, Math.PI * 2);
    ctx.arc(cx + r * 1.5, cy - r * 0.5, r * 1.4, 0, Math.PI * 2);
    ctx.arc(cx + r * 3, cy, r * 1.1, 0, Math.PI * 2);
    ctx.arc(cx + r * 2, cy + r * 0.3, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBlimp(b) {
  const bx = b.x;
  const by = b.y;
  ctx.fillStyle = '#e8e8e8';
  ctx.beginPath();
  ctx.ellipse(bx, by, 50, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#aaa';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#cc3333';
  ctx.fillRect(bx - 8, by - 6, 16, 10);
  ctx.strokeStyle = '#666';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(bx, by + 18);
  ctx.lineTo(bx - 12, by + 35);
  ctx.lineTo(bx + 12, by + 35);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#888';
  ctx.fillRect(bx - 14, by + 33, 28, 4);
}

  function drawGrass() {
    ctx.fillStyle = '#5cb85c';
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
    ctx.fillStyle = '#4a9e4a';
    for (let i = 0; i < W; i += 8) {
      const gx = (i - worldOffset % 8);
      ctx.beginPath();
      ctx.moveTo(gx, GROUND_Y);
      ctx.lineTo(gx + 3, GROUND_Y - 6);
      ctx.lineTo(gx + 6, GROUND_Y);
      ctx.fill();
    }
    ctx.fillStyle = '#3d8b3d';
    ctx.fillRect(0, GROUND_Y + 20, W, H - GROUND_Y - 20);
  }

  function drawStone(sx, sy) {
    ctx.fillStyle = '#7a7a7a';
    ctx.beginPath();
    ctx.moveTo(sx + 4, sy);
    ctx.lineTo(sx + STONE_W - 4, sy + 2);
    ctx.lineTo(sx + STONE_W, sy + STONE_H - 4);
    ctx.lineTo(sx + STONE_W - 6, sy + STONE_H);
    ctx.lineTo(sx + 4, sy + STONE_H - 2);
    ctx.lineTo(sx, sy + STONE_H - 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5a5a5a';
    ctx.beginPath();
    ctx.moveTo(sx + 8, sy + 4);
    ctx.lineTo(sx + 20, sy + 2);
    ctx.lineTo(sx + 28, sy + 10);
    ctx.lineTo(sx + 12, sy + 14);
    ctx.closePath();
    ctx.fill();
  }

  // Character run frames (8 frames) - side view runner
  // Leg offsets for animation
  const LEG_OFFSETS = [
    { l: 0, r: 8 }, { l: 4, r: 4 }, { l: 8, r: 0 }, { l: 4, r: -4 },
    { l: 0, r: -8 }, { l: -4, r: -4 }, { l: -8, r: 0 }, { l: -4, r: 4 },
  ];

  function drawCharacter(x, y, frame, jumping) {
    const f = frame % 8;
    const legs = LEG_OFFSETS[f];
    const bob = jumping ? 0 : Math.sin(f * Math.PI / 4) * 2;

    const cx = x;
    const cy = y + bob;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath();
    ctx.ellipse(cx + CHAR_W / 2, GROUND_Y + 2, 18, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Legs (blue pants)
    ctx.fillStyle = '#2563b0';
    const legW = 10;
    const legH = 22;
    const legY = cy + CHAR_H - legH - 8;
    if (jumping) {
      ctx.fillRect(cx + 8, legY + 4, legW, legH - 4);
      ctx.fillRect(cx + 24, legY + 2, legW, legH - 2);
    } else {
      ctx.fillRect(cx + 10 + legs.l, legY + legs.l * 0.5, legW, legH - legs.l * 0.3);
      ctx.fillRect(cx + 24 + legs.r, legY + legs.r * 0.5, legW, legH - legs.r * 0.3);
    }

    // Shoes
    ctx.fillStyle = '#222';
    ctx.fillRect(cx + 8 + (jumping ? 0 : legs.l), cy + CHAR_H - 12, 14, 8);
    ctx.fillRect(cx + 26 + (jumping ? 0 : legs.r), cy + CHAR_H - 10, 14, 8);

    // Body (black t-shirt)
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.roundRect(cx + 6, cy + 22, CHAR_W - 12, 28, 4);
    ctx.fill();

    // Arms
    ctx.fillStyle = '#f5c9a8';
    const armSwing = jumping ? -6 : legs.l;
    ctx.fillRect(cx - 2, cy + 26 + armSwing, 10, 16);
    ctx.fillRect(cx + CHAR_W - 8, cy + 26 - armSwing, 10, 16);

    // Head
    ctx.fillStyle = '#f5c9a8';
    ctx.beginPath();
    ctx.arc(cx + CHAR_W / 2, cy + 16, 14, 0, Math.PI * 2);
    ctx.fill();

    // Hair (brown)
    ctx.fillStyle = '#4a3728';
    ctx.beginPath();
    ctx.arc(cx + CHAR_W / 2, cy + 12, 14, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx + CHAR_W / 2 - 2, cy + 4, 8, 8);

    // Headphones (black)
    ctx.fillStyle = '#111';
    ctx.fillRect(cx + CHAR_W / 2 - 16, cy + 10, 32, 6);
    ctx.beginPath();
    ctx.arc(cx + CHAR_W / 2 - 14, cy + 16, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + CHAR_W / 2 + 14, cy + 16, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.arc(cx + CHAR_W / 2 - 14, cy + 16, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + CHAR_W / 2 + 14, cy + 16, 4, 0, Math.PI * 2);
    ctx.fill();

    // Eye
    ctx.fillStyle = '#333';
    ctx.fillRect(cx + CHAR_W / 2 + 4, cy + 14, 3, 3);
  }

  // ─── UI Drawing ─────────────────────────────────────────────────────
  function drawText(text, x, y, size, color, align) {
    ctx.font = `bold ${size}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }

  function drawButton(text, x, y, w, h, hovered) {
    ctx.fillStyle = hovered ? '#ffcc00' : '#ffffff';
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.fill();
    ctx.stroke();
    drawText(text, x + w / 2, y + h / 2, 22, '#222');
  }

  function drawSplash() {
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, W, H);

    const elapsed = (performance.now() - splashStart) / 1000;
    const progress = Math.min(elapsed / 5, 1);

    drawText('C1YMBA RUN', W / 2, H / 2 - 40, 48, '#ffcc00');

    const barW = 400;
    const barX = (W - barW) / 2;
    const barY = H / 2 + 20;
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 16, 8);
    ctx.fill();
    ctx.fillStyle = '#4da6ff';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW * progress, 16, 8);
    ctx.fill();

    if (progress >= 1) {
      state = STATE.MENU;
    }
  }

  function drawMenu() {
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, W, H);

    drawText('C1YMBA RUN', W / 2, 80, 42, '#ffcc00');
    drawText('Беги, перепрыгивай камни!', W / 2, 130, 16, '#aaa');

    const btnW = 280;
    const btnH = 50;
    const btnX = (W - btnW) / 2;
    const buttons = [
      { text: 'Играть', y: 180 },
      { text: 'Рейтинг', y: 250 },
      { text: 'Создано VarHastra в Cursor', y: 320 },
    ];

    buttons.forEach((btn, i) => {
      const isHover = menuHover === i;
      if (i === 2) {
        drawText(btn.text, W / 2, btn.y + 25, 14, isHover ? '#ffcc00' : '#888');
      } else {
        drawButton(btn.text, btnX, btn.y, btnW, btnH, isHover);
      }
    });
  }

  function drawLeaderboard() {
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, W, H);

    drawText('РЕЙТИНГ', W / 2, 50, 36, '#ffcc00');
    drawText('Топ-10 игроков', W / 2, 85, 16, '#aaa');

    if (leaderboardLoading) {
      drawText('Загрузка...', W / 2, H / 2, 20, '#fff');
    } else if (leaderboardData.length === 0) {
      drawText('Пока нет результатов', W / 2, H / 2, 18, '#888');
    } else {
      const startY = 120;
      leaderboardData.slice(0, 10).forEach((entry, i) => {
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
        const line = `${medal} ${entry.nickname} — ${entry.score}`;
        drawText(line, W / 2, startY + i * 32, 18, '#fff');
      });
    }

    drawButton('Назад', (W - 200) / 2, H - 70, 200, 44, menuHover === 0);
  }

  function drawGameOver() {
    drawSky();
    drawGrass();

    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, 0, W, H);

    drawText('GAME OVER', W / 2, H / 2 - 50, 52, '#ff4444');
    drawText(`Очки: ${score}`, W / 2, H / 2, 28, '#fff');
    drawText(`Камней: ${stonesJumped}`, W / 2, H / 2 + 35, 20, '#ccc');

    drawButton('Меню', (W - 200) / 2, H / 2 + 80, 200, 44, menuHover === 0);
  }

  function drawHUD() {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.roundRect(10, 10, 140, 36, 8);
    ctx.fill();
    drawText(`Очки: ${score}`, 80, 28, 18, '#fff');

    ctx.beginPath();
    ctx.roundRect(W - 150, 10, 140, 36, 8);
    ctx.fill();
    drawText(`Скорость: ${speed.toFixed(1)}`, W - 80, 28, 16, '#fff');
  }

  // ─── Game logic ─────────────────────────────────────────────────────
  function resetGame() {
    speed = 1.0;
    speedTimer = 0;
    gameTime = 0;
    score = 0;
    stonesJumped = 0;
    animFrame = 0;
    animTimer = 0;
    charY = GROUND_Y - CHAR_H;
    charVelY = 0;
    isJumping = false;
    onGround = true;
    worldOffset = 0;
    obstacles = [];
    distSinceStone = 0;
    nextStoneGap = 250 + Math.random() * 200;
    blimpTimer = 0;
    nextBlimpTime = 6 + Math.random() * 4;
    blimps = [];
    initClouds();
  }

  function startGame() {
    resetGame();
    state = STATE.PLAYING;
  }

  function jump() {
    if (state !== STATE.PLAYING) return;
    if (onGround) {
      charVelY = JUMP_VEL;
      onGround = false;
      isJumping = true;
    }
  }

  function spawnStone() {
    obstacles.push({
      worldX: worldOffset + W + 30,
      jumped: false,
    });
    nextStoneGap = Math.max(120, 180 + Math.random() * 280 - speed * 10);
  }

  function checkCollision() {
    const charBox = {
      x: CHAR_X + 8,
      y: charY + 20,
      w: CHAR_W - 16,
      h: CHAR_H - 20,
    };

    for (const obs of obstacles) {
      const screenX = obs.worldX - worldOffset;
      const stoneBox = {
        x: screenX,
        y: GROUND_Y - STONE_H,
        w: STONE_W,
        h: STONE_H,
      };

      if (
        charBox.x < stoneBox.x + stoneBox.w &&
        charBox.x + charBox.w > stoneBox.x &&
        charBox.y < stoneBox.y + stoneBox.h &&
        charBox.y + charBox.h > stoneBox.y
      ) {
        return true;
      }

      // Count jumped stone
      if (!obs.jumped && screenX + STONE_W < CHAR_X) {
        obs.jumped = true;
        stonesJumped++;
      }
    }
    return false;
  }

  function updatePlaying(dt) {
    gameTime += dt;
    speedTimer += dt;

    if (speedTimer >= 10) {
      speedTimer -= 10;
      speed += 0.1;
    }

  // Score: 1 per second
    score = Math.floor(gameTime) + stonesJumped * 3;

    const moveSpeed = speed * 3;
    worldOffset += moveSpeed;

    // Animation
    animTimer += dt;
    if (animTimer > 0.08) {
      animTimer -= 0.08;
      if (!isJumping) animFrame++;
    }

    // Physics
    charVelY += GRAVITY;
    charY += charVelY;

    if (charY >= GROUND_Y - CHAR_H) {
      charY = GROUND_Y - CHAR_H;
      charVelY = 0;
      onGround = true;
      isJumping = false;
    }

    // Stones
    distSinceStone += moveSpeed;
    if (distSinceStone >= nextStoneGap) {
      spawnStone();
      distSinceStone = 0;
    }

    obstacles = obstacles.filter(o => o.worldX - worldOffset > -100);

    // Clouds
    clouds.forEach(c => {
      c.x -= c.speed;
      if (c.x + c.w < 0) {
        c.x = W + Math.random() * 200;
        c.y = 40 + Math.random() * 100;
      }
    });

    // Blimp
    blimpTimer += dt;
    if (blimpTimer >= nextBlimpTime) {
      blimpTimer = 0;
      nextBlimpTime = 6 + Math.random() * 4;
      blimps.push({ x: W + 60, y: 50 + Math.random() * 60, speed: 0.8 + Math.random() * 0.4 });
    }
    blimps.forEach(b => { b.x -= b.speed; });
    blimps = blimps.filter(b => b.x > -120);

    if (checkCollision()) {
      state = STATE.GAME_OVER;
      submitScore(getPlayerName(), score);
    }
  }

  function drawPlaying() {
    drawSky();

    clouds.forEach(c => drawCloud(c.x, c.y, c.w));
    blimps.forEach(b => drawBlimp(b));

    drawGrass();

    obstacles.forEach(o => {
      const sx = o.worldX - worldOffset;
      if (sx > -60 && sx < W + 60) {
        drawStone(sx, GROUND_Y - STONE_H);
      }
    });

    drawCharacter(CHAR_X, charY, animFrame, isJumping);
    drawHUD();
  }

  // ─── Input ──────────────────────────────────────────────────────────
  function canvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / rect.width;
    const scaleY = H / rect.height;
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;
    return { x: cx, y: cy };
  }

  function getMenuButton(cx, cy) {
    const btnW = 280;
    const btnH = 50;
    const btnX = (W - btnW) / 2;

    if (state === STATE.MENU) {
      if (cx >= btnX && cx <= btnX + btnW) {
        if (cy >= 180 && cy <= 230) return 0;
        if (cy >= 250 && cy <= 300) return 1;
      }
      if (cy >= 320 && cy <= 360) return 2;
    }

    if (state === STATE.LEADERBOARD || state === STATE.GAME_OVER) {
      const bx = (W - 200) / 2;
      const by = state === STATE.GAME_OVER ? H / 2 + 80 : H - 70;
      if (cx >= bx && cx <= bx + 200 && cy >= by && cy <= by + 44) return 0;
    }

    return -1;
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const { x, y } = canvasCoords(e);
    pointer.down = true;

    if (state === STATE.PLAYING) {
      jump();
      return;
    }

    const btn = getMenuButton(x, y);
    if (btn === -1) return;

    if (state === STATE.MENU) {
      if (btn === 0) startGame();
      else if (btn === 1) {
        state = STATE.LEADERBOARD;
        fetchLeaderboard();
      }
    } else if (state === STATE.LEADERBOARD || state === STATE.GAME_OVER) {
      if (btn === 0) state = STATE.MENU;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const { x, y } = canvasCoords(e);
    pointer.x = x;
    pointer.y = y;
    if (state === STATE.MENU || state === STATE.LEADERBOARD || state === STATE.GAME_OVER) {
      menuHover = getMenuButton(x, y);
    }
  });

  canvas.addEventListener('pointerup', () => { pointer.down = false; });

  // Keyboard fallback
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      if (state === STATE.PLAYING) jump();
      else if (state === STATE.MENU && menuHover === 0) startGame();
    }
  });

  // ─── Main loop ──────────────────────────────────────────────────────
  let lastTime = performance.now();

  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    ctx.clearRect(0, 0, W, H);

    switch (state) {
      case STATE.SPLASH:
        drawSplash();
        break;
      case STATE.MENU:
        drawMenu();
        break;
      case STATE.PLAYING:
        updatePlaying(dt);
        drawPlaying();
        break;
      case STATE.LEADERBOARD:
        drawLeaderboard();
        break;
      case STATE.GAME_OVER:
        drawGameOver();
        break;
    }

    requestAnimationFrame(loop);
  }

  splashStart = performance.now();
  requestAnimationFrame(loop);
})();
