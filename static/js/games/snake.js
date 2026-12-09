(function () {
  "use strict";

  const canvas = document.getElementById("snake-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const CELL = 20;
  const GRID_X = Math.floor(canvas.width / CELL); // 24 wide columns
  const GRID_Y = Math.floor(canvas.height / CELL); // 14 rows (easy sideways field)

  const scoreEl = document.getElementById("snake-score");
  const statusEl = document.getElementById("snake-status-lbl");
  const bestEl = document.getElementById("snake-my-best");
  const speedSel = document.getElementById("snake-speed");
  const modeSel = document.getElementById("snake-bot-mode");
  const botScoreWrap = document.getElementById("snake-bot-score-wrap");
  const botScoreEl = document.getElementById("snake-bot-score");
  const wrapChk = document.getElementById("snake-wrap");
  const startBtn = document.getElementById("snake-start-btn");
  const boardBody = document.getElementById("snake-board-body");
  const phoneCard = document.getElementById("snake-phone-card");
  const rotateBtn = document.getElementById("snake-rotate-btn");
  const exitRotateBtn = document.getElementById("snake-exit-rotate-btn");
  const privGodBtn = document.getElementById("priv-snake-god-btn");
  const boardCard = document.getElementById("snake-board-card");
  const boardToggleBtn = document.getElementById("snake-board-toggle-btn");
  const boardCloseBtn = document.getElementById("snake-board-close-btn");

  let snake = [];
  let dir = { x: 1, y: 0 };
  let dirQueue = [];
  let botSnake = [];
  let botDir = { x: -1, y: 0 };
  let botAlive = false;
  let botScore = 0;
  let botFreezeUntil = 0;
  let food = { x: 16, y: 7, bonus: false };
  let score = 0;
  let timer = null;
  let alive = false;
  let isManualRotated = false;
  let privGodMode = false;

  if (privGodBtn) {
    privGodBtn.addEventListener("click", () => {
      privGodMode = !privGodMode;
      privGodBtn.classList.toggle("is-active", privGodMode);
      privGodBtn.textContent = privGodMode ? "👑 درع الخلود + ×2 (مفعّل ✅)" : "👑 درع الخلود + نقاط ×2";
    });
  }

  function updateSidewaysUI(on) {
    isManualRotated = !!on;
    if (phoneCard) phoneCard.classList.toggle("snake-sideways-mode", isManualRotated);
    document.body.classList.toggle("snake-sideways-open", isManualRotated);
    if (exitRotateBtn) exitRotateBtn.classList.toggle("hidden", !isManualRotated);
    if (rotateBtn) {
      rotateBtn.textContent = isManualRotated ? "📱 عادي" : "🔄 تدوير";
    }
  }

  if (rotateBtn) {
    rotateBtn.addEventListener("click", () => updateSidewaysUI(!isManualRotated));
  }
  if (exitRotateBtn) {
    exitRotateBtn.addEventListener("click", () => updateSidewaysUI(false));
  }

  function setBoardModal(open) {
    if (!boardCard) return;
    boardCard.classList.toggle("is-open", !!open);
  }
  if (boardToggleBtn) {
    boardToggleBtn.addEventListener("click", () => {
      if (boardCard) setBoardModal(!boardCard.classList.contains("is-open"));
    });
  }
  if (boardCloseBtn) {
    boardCloseBtn.addEventListener("click", () => setBoardModal(false));
  }
  if (boardCard) {
    boardCard.addEventListener("click", (e) => {
      if (e.target === boardCard) setBoardModal(false);
    });
  }

  function beep(freq, dur) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ac = new Ctx();
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      g.gain.value = 0.045;
      osc.connect(g);
      g.connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + dur);
    } catch (_) {}
  }

  function isOccupied(x, y) {
    if (snake.some((s) => s.x === x && s.y === y)) return true;
    if (botAlive && botSnake.some((s) => s.x === x && s.y === y)) return true;
    return false;
  }

  function spawnFood() {
    for (let guard = 0; guard < 360; guard++) {
      const fx = Math.floor(Math.random() * GRID_X);
      const fy = Math.floor(Math.random() * GRID_Y);
      if (!isOccupied(fx, fy)) {
        food = { x: fx, y: fy, bonus: Math.random() < 0.22 };
        return;
      }
    }
  }

  function getDifficulty() {
    const opt = speedSel && speedSel.options[speedSel.selectedIndex];
    return (opt && opt.dataset && opt.dataset.diff) || "easy";
  }

  function chooseBotDirection() {
    if (!botAlive || botSnake.length === 0) return botDir;
    const head = botSnake[0];
    const diff = getDifficulty();
    const wrap = !!(wrapChk && wrapChk.checked);
    const dirs = [
      { x: 1, y: 0 }, { x: -1, y: 0 },
      { x: 0, y: 1 }, { x: 0, y: -1 },
    ].filter((d) => !(d.x === -botDir.x && d.y === -botDir.y));

    function nextCell(pos, d) {
      let nx = pos.x + d.x;
      let ny = pos.y + d.y;
      if (wrap) {
        nx = (nx + GRID_X) % GRID_X;
        ny = (ny + GRID_Y) % GRID_Y;
        return { x: nx, y: ny, ok: true };
      }
      return { x: nx, y: ny, ok: nx >= 0 && nx < GRID_X && ny >= 0 && ny < GRID_Y };
    }

    const safe = dirs.filter((d) => {
      const nc = nextCell(head, d);
      return nc.ok && !isOccupied(nc.x, nc.y);
    });
    if (safe.length === 0) return botDir;

    if (diff === "easy" && Math.random() < 0.5) {
      return safe[Math.floor(Math.random() * safe.length)];
    }

    if (diff === "hard") {
      const q = [];
      const seen = new Set();
      safe.forEach((d) => {
        const nc = nextCell(head, d);
        seen.add(`${nc.x},${nc.y}`);
        q.push({ x: nc.x, y: nc.y, firstDir: d });
      });
      while (q.length > 0) {
        const cur = q.shift();
        if (cur.x === food.x && cur.y === food.y) return cur.firstDir;
        const steps = [
          { x: 1, y: 0 }, { x: -1, y: 0 },
          { x: 0, y: 1 }, { x: 0, y: -1 },
        ];
        for (let i = 0; i < steps.length; i++) {
          const nc = nextCell(cur, steps[i]);
          const key = `${nc.x},${nc.y}`;
          if (nc.ok && !seen.has(key) && !isOccupied(nc.x, nc.y)) {
            seen.add(key);
            q.push({ x: nc.x, y: nc.y, firstDir: cur.firstDir });
          }
        }
      }
    }

    return safe.reduce((best, d) => {
      const nc = nextCell(head, d);
      const nb = nextCell(head, best);
      const distD = Math.abs(nc.x - food.x) + Math.abs(nc.y - food.y);
      const distB = Math.abs(nb.x - food.x) + Math.abs(nb.y - food.y);
      return distD < distB ? d : best;
    }, safe[0]);
  }

  function draw() {
    ctx.fillStyle = "#9bbc0f";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "rgba(15, 56, 15, 0.08)";
    ctx.lineWidth = 1;
    for (let i = 1; i < GRID_X; i++) {
      ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, canvas.height); ctx.stroke();
    }
    for (let j = 1; j < GRID_Y; j++) {
      ctx.beginPath(); ctx.moveTo(0, j * CELL); ctx.lineTo(canvas.width, j * CELL); ctx.stroke();
    }

    // Food (gold star-apple for bonus, classic pixel fruit normally)
    const fx = food.x * CELL;
    const fy = food.y * CELL;
    ctx.fillStyle = food.bonus ? "#14532d" : "#0f380f";
    ctx.fillRect(fx + 4, fy + 2, CELL - 8, CELL - 4);
    ctx.fillRect(fx + 2, fy + 4, CELL - 4, CELL - 8);
    if (food.bonus) {
      ctx.fillStyle = "#fde047";
      ctx.fillRect(fx + 7, fy + 7, CELL - 14, CELL - 14);
    }

    if (botAlive) {
      botSnake.forEach((seg, idx) => {
        ctx.fillStyle = idx === 0 ? "#0f380f" : "#1b4332";
        ctx.strokeStyle = "#0f380f";
        ctx.lineWidth = 2;
        ctx.strokeRect(seg.x * CELL + 2, seg.y * CELL + 2, CELL - 4, CELL - 4);
        if (idx === 0) {
          ctx.fillRect(seg.x * CELL + 4, seg.y * CELL + 4, CELL - 8, CELL - 8);
        }
      });
    }

    snake.forEach((seg, idx) => {
      ctx.fillStyle = idx === 0 ? "#0f380f" : "#306230";
      ctx.fillRect(seg.x * CELL + 1, seg.y * CELL + 1, CELL - 2, CELL - 2);
      if (idx === 0) {
        ctx.fillStyle = "#9bbc0f";
        ctx.fillRect(seg.x * CELL + 5, seg.y * CELL + 5, 3, 3);
      }
    });
  }

  async function saveScore(finalScore) {
    try {
      const res = await fetch("/api/snake/score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ score: finalScore }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (bestEl) bestEl.textContent = data.my_best;
      if (boardBody && data.top_scores) {
        boardBody.innerHTML = data.top_scores
          .map((r, i) => `<tr><td>${i + 1}</td><td><strong>${r.username}</strong></td><td class="gold bold">${r.best_score}</td></tr>`)
          .join("");
      }
    } catch (_) {}
  }

  function step() {
    if (!alive) return;
    if (dirQueue.length > 0) {
      dir = dirQueue.shift();
    }
    const wrap = !!(wrapChk && wrapChk.checked) || privGodMode;
    let nx = snake[0].x + dir.x;
    let ny = snake[0].y + dir.y;

    if (wrap) {
      nx = (nx + GRID_X) % GRID_X;
      ny = (ny + GRID_Y) % GRID_Y;
    } else if (nx < 0 || nx >= GRID_X || ny < 0 || ny >= GRID_Y) {
      gameOver("انتهت اللعبة!");
      return;
    }

    // Forgiving tail rule: moving onto current tail cell is safe unless eating
    const willEat = nx === food.x && ny === food.y;
    const bodyCheck = willEat ? snake : snake.slice(0, -1);
    const hitSelf = bodyCheck.some((s) => s.x === nx && s.y === ny);
    const hitBot = botAlive && botSnake.some((s) => s.x === nx && s.y === ny);
    if ((hitSelf || hitBot) && !privGodMode) {
      gameOver(botAlive ? "خسرت! اصطدمت." : "انتهت اللعبة!");
      return;
    }

    snake.unshift({ x: nx, y: ny });
    if (willEat) {
      const mult = privGodMode ? 2 : 1;
      score += (food.bonus ? 20 : 10) * mult;
      scoreEl.textContent = score;
      beep(food.bonus ? 1050 : 880, 0.06);
      spawnFood();
    } else {
      snake.pop();
    }

    if (botAlive && performance.now() >= botFreezeUntil) {
      if (statusEl.textContent.includes("ينتظر")) statusEl.textContent = "شغال (ضد البوت)";
      botDir = chooseBotDirection();
      let bx = botSnake[0].x + botDir.x;
      let by = botSnake[0].y + botDir.y;
      if (wrap) {
        bx = (bx + GRID_X) % GRID_X;
        by = (by + GRID_Y) % GRID_Y;
      } else if (bx < 0 || bx >= GRID_X || by < 0 || by >= GRID_Y) {
        botAlive = false;
        score += 30;
        scoreEl.textContent = score;
        statusEl.textContent = "🏆 تحطّم البوت (+30)! استمر";
      }
      if (botAlive && isOccupied(bx, by)) {
        botAlive = false;
        score += 30;
        scoreEl.textContent = score;
        statusEl.textContent = "🏆 فزت على البوت (+30)! استمر";
      } else if (botAlive) {
        botSnake.unshift({ x: bx, y: by });
        if (bx === food.x && by === food.y) {
          botScore += food.bonus ? 20 : 10;
          if (botScoreEl) botScoreEl.textContent = botScore;
          spawnFood();
        } else {
          botSnake.pop();
        }
      }
    }

    draw();
  }

  function gameOver(msg) {
    alive = false;
    clearInterval(timer);
    statusEl.textContent = msg || "انتهت اللعبة!";
    beep(180, 0.25);
    draw();
    if (score > 0) saveScore(score);
  }

  function startGame() {
    clearInterval(timer);
    const midY = Math.floor(GRID_Y / 2);
    snake = [
      { x: 6, y: midY },
      { x: 5, y: midY },
      { x: 4, y: midY },
      { x: 3, y: midY },
    ];
    dir = { x: 1, y: 0 };
    dirQueue = [];
    const isBotMode = modeSel && modeSel.value === "bot";
    botAlive = isBotMode;
    botScore = 0;
    botSnake = isBotMode ? [
      { x: GRID_X - 7, y: midY },
      { x: GRID_X - 6, y: midY },
      { x: GRID_X - 5, y: midY },
      { x: GRID_X - 4, y: midY },
    ] : [];
    botDir = { x: -1, y: 0 };
    if (botScoreWrap) botScoreWrap.classList.toggle("hidden", !isBotMode);
    if (botScoreEl) botScoreEl.textContent = "0";

    score = 0;
    alive = true;
    scoreEl.textContent = "0";
    botFreezeUntil = isBotMode ? performance.now() + 3000 : 0;
    statusEl.textContent = isBotMode ? "شغال (البوت ينتظر 3 ثوانٍ)" : "شغال";
    spawnFood();
    draw();
    const ms = Number(speedSel.value) || 320;
    timer = setInterval(step, ms);
  }

  function setDirection(code) {
    if (!alive) return;
    const last = dirQueue.length ? dirQueue[dirQueue.length - 1] : dir;
    let next = null;
    if (code === "U" && last.y !== 1) next = { x: 0, y: -1 };
    else if (code === "D" && last.y !== -1) next = { x: 0, y: 1 };
    else if (code === "L" && last.x !== 1) next = { x: -1, y: 0 };
    else if (code === "R" && last.x !== -1) next = { x: 1, y: 0 };
    if (next && (next.x !== last.x || next.y !== last.y) && dirQueue.length < 2) {
      dirQueue.push(next);
    }
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setBoardModal(false);
      if (isManualRotated) updateSidewaysUI(false);
      return;
    }
    const map = {
      ArrowUp: "U", w: "U", W: "U",
      ArrowDown: "D", s: "D", S: "D",
      ArrowLeft: "L", a: "L", A: "L",
      ArrowRight: "R", d: "R", D: "R",
    };
    if (map[e.key]) {
      e.preventDefault();
      setDirection(map[e.key]);
    }
  });

  document.querySelectorAll(".dpad-btn[data-dir]").forEach((btn) => {
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      setDirection(btn.dataset.dir);
    });
    btn.addEventListener("click", (e) => {
      if (e.detail === 0) setDirection(btn.dataset.dir);
    });
  });

  // Swipe support (automatically compensates if user toggled 90deg CSS sideways rotation)
  let swipeStart = null;
  canvas.addEventListener("touchstart", (e) => {
    if (e.touches && e.touches[0]) {
      swipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  }, { passive: true });
  canvas.addEventListener("touchend", (e) => {
    if (!swipeStart || !e.changedTouches || !e.changedTouches[0]) return;
    let dx = e.changedTouches[0].clientX - swipeStart.x;
    let dy = e.changedTouches[0].clientY - swipeStart.y;
    swipeStart = null;
    if (Math.hypot(dx, dy) < 16) return;
    const rotated = phoneCard && phoneCard.classList.contains("snake-sideways-mode") && window.innerHeight > window.innerWidth;
    if (rotated) {
      // Container rotated +90deg clockwise
      const rdx = dy;
      const rdy = -dx;
      dx = rdx;
      dy = rdy;
    }
    if (Math.abs(dx) > Math.abs(dy)) setDirection(dx > 0 ? "R" : "L");
    else setDirection(dy > 0 ? "D" : "U");
  }, { passive: true });

  if (startBtn) startBtn.addEventListener("click", startGame);

  snake = [{ x: 10, y: 7 }, { x: 9, y: 7 }, { x: 8, y: 7 }];
  draw();
})();
