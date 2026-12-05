(function () {
  "use strict";

  const room = window.ARCADE_INIT;
  const canvas = document.getElementById("hockey-canvas");
  if (!canvas || !room) return;
  const ctx = canvas.getContext("2d");

  const W = 800, H = 440, GOAL_H = 164, MALLET_R = 26, PUCK_R = 16;
  const s1El = document.getElementById("hk-s1");
  const s2El = document.getElementById("hk-s2");
  const statusEl = document.getElementById("hk-status");
  const waitBanner = document.getElementById("arcade-wait-banner");
  const copyBtn = document.getElementById("copy-room-code-btn");
  const startOverlay = document.getElementById("hk-start-overlay");
  const tableStartBtn = document.getElementById("hk-table-start-btn");

  const btnLan = document.getElementById("hk-mode-lan");
  const btnBot = document.getElementById("hk-mode-bot");
  const botDiffSel = document.getElementById("hk-bot-diff");
  const btnLocal = document.getElementById("hk-mode-local");
  const btnReset = document.getElementById("hk-reset-btn");

  if (botDiffSel && room.state && room.state.bot_difficulty) {
    botDiffSel.value = room.state.bot_difficulty;
  }

  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(copyBtn.dataset.code); } catch (_) {}
      copyBtn.textContent = "✅ تم النسخ!";
      setTimeout(() => (copyBtn.textContent = `📋 نسخ الكود (${copyBtn.dataset.code})`), 1500);
    });
  }

  const hasBotSeat = Array.isArray(room.players) && room.players.some((p) => p.is_bot);
  let playMode = room.status === "active" && !hasBotSeat ? "lan" : "bot"; // lan | bot | local
  let mySeat = room.my_seat === 1 ? 1 : 0;
  let localState = {
    puck: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
    paddles: [
      { x: 110, y: H / 2, vx: 0, vy: 0 },
      { x: W - 110, y: H / 2, vx: 0, vy: 0 },
    ],
    scores: [0, 0],
    winner: null,
  };
  let pointerPos = { x: mySeat === 0 ? 110 : W - 110, y: H / 2 };
  let matchStarted = false;
  let botWaitUntil = 0;
  let goalFreezeUntil = 0;
  let startCountdownUntil = 0;
  let pendingStartLaunch = false;
  let goBannerUntil = 0;
  let lastSpokenCount = 0;
  let lanFreezeLeft = 0;
  let giantMallet = false;

  const privGiantBtn = document.getElementById("priv-hk-giant-btn");
  const privRocketBtn = document.getElementById("priv-hk-rocket-btn");
  const privFreezeBtn = document.getElementById("priv-hk-freeze-btn");
  if (privGiantBtn) {
    privGiantBtn.addEventListener("click", () => {
      giantMallet = !giantMallet;
      privGiantBtn.classList.toggle("is-active", giantMallet);
      privGiantBtn.textContent = giantMallet ? "🛡️ مضرب عملاق (مفعّل ✅)" : "🛡️ مضرب عملاق";
    });
  }
  if (privRocketBtn) {
    privRocketBtn.addEventListener("click", () => {
      if (!matchStarted || performance.now() < startCountdownUntil || playMode === "lan") return;
      const gx = W - 10;
      const gy = H / 2 + (Math.random() - 0.5) * 44;
      const dx = gx - localState.puck.x;
      const dy = gy - localState.puck.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      localState.puck.vx = (dx / len) * 980;
      localState.puck.vy = (dy / len) * 980;
      if (statusEl) statusEl.textContent = "🚀 تسديدة صاروخية ذهبية!";
    });
  }
  if (privFreezeBtn) {
    privFreezeBtn.addEventListener("click", () => {
      if (playMode !== "bot") return;
      botWaitUntil = performance.now() + 4000;
      if (statusEl) statusEl.textContent = "❄️ تم تجميد البوت لمدة 4 ثوانٍ!";
    });
  }

  function playCountdownTone(stepVal) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        const ac = new Ctx();
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = stepVal === "go" ? "triangle" : "sine";
        osc.frequency.setValueAtTime(stepVal === "go" ? 880 : 520, ac.currentTime);
        if (stepVal === "go") {
          osc.frequency.exponentialRampToValueAtTime(1180, ac.currentTime + 0.16);
        }
        g.gain.setValueAtTime(0.14, ac.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + (stepVal === "go" ? 0.28 : 0.18));
        osc.connect(g);
        g.connect(ac.destination);
        osc.start();
        osc.stop(ac.currentTime + (stepVal === "go" ? 0.3 : 0.2));
      }
    } catch (_) {}
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const word = stepVal === "go" ? "انطلق!" : String(stepVal);
        const u = new SpeechSynthesisUtterance(word);
        u.lang = "ar-SA";
        u.rate = 1.1;
        window.speechSynthesis.speak(u);
      }
    } catch (_) {}
  }

  function showStartPrompt(show) {
    matchStarted = !show;
    if (startOverlay) startOverlay.classList.toggle("hidden", !show);
    if (show) {
      startCountdownUntil = 0;
      pendingStartLaunch = false;
      goBannerUntil = 0;
      lastSpokenCount = 0;
      if (statusEl) {
        statusEl.textContent = "اضغط «▶ ابدأ اللعب» داخل الطاولة للبدء!";
      }
    }
  }

  if (tableStartBtn) {
    tableStartBtn.addEventListener("click", () => {
      showStartPrompt(false);
      botWaitUntil = 0;
      goalFreezeUntil = 0;
      localState.puck.x = W / 2;
      localState.puck.y = H / 2;
      localState.puck.vx = 0;
      localState.puck.vy = 0;
      localState.paddles[0] = { x: 110, y: H / 2, vx: 0, vy: 0 };
      localState.paddles[1] = { x: W - 110, y: H / 2, vx: 0, vy: 0 };
      startCountdownUntil = 0;
      pendingStartLaunch = false;
      goBannerUntil = 0;
      lastSpokenCount = 0;
      localState.puck.vx = (Math.random() < 0.5 ? 1 : -1) * 320;
      localState.puck.vy = (Math.random() - 0.5) * 180;
      if (statusEl) {
        statusEl.textContent = "🏒 بدأت المباراة — انطلق!";
      }
    });
  }

  function updateModeButtons() {
    [btnLan, btnBot, btnLocal].forEach((b) => b && b.classList.remove("active-hk-mode"));
    if (playMode === "lan" && btnLan) btnLan.classList.add("active-hk-mode");
    if (playMode === "bot" && btnBot) btnBot.classList.add("active-hk-mode");
    if (playMode === "local" && btnLocal) btnLocal.classList.add("active-hk-mode");
  }

  function resetLocalSim() {
    localState = {
      puck: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
      paddles: [
        { x: 110, y: H / 2, vx: 0, vy: 0 },
        { x: W - 110, y: H / 2, vx: 0, vy: 0 },
      ],
      scores: [0, 0],
      winner: null,
    };
    botWaitUntil = 0;
    goalFreezeUntil = 0;
    showStartPrompt(true);
  }

  if (btnLan) btnLan.addEventListener("click", () => { playMode = "lan"; updateModeButtons(); });
  if (btnBot) btnBot.addEventListener("click", () => { playMode = "bot"; resetLocalSim(); updateModeButtons(); });
  if (btnLocal) btnLocal.addEventListener("click", () => { playMode = "local"; resetLocalSim(); updateModeButtons(); });
  if (btnReset) {
    btnReset.addEventListener("click", async () => {
      if (playMode === "lan") {
        await fetch(`/api/hockey/${encodeURIComponent(room.room_code)}/tick`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reset: true }),
        });
      } else {
        resetLocalSim();
      }
    });
  }

  function toCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    };
  }

  function handlePointer(clientX, clientY) {
    if (!matchStarted || performance.now() < startCountdownUntil) return;
    const pt = toCanvasCoords(clientX, clientY);
    if (playMode === "local") {
      if (pt.x < W / 2) {
        const nx = Math.max(MALLET_R, Math.min(W / 2 - MALLET_R, pt.x));
        const ny = Math.max(MALLET_R, Math.min(H - MALLET_R, pt.y));
        localState.paddles[0].vx = (nx - localState.paddles[0].x) * 16;
        localState.paddles[0].vy = (ny - localState.paddles[0].y) * 16;
        localState.paddles[0].x = nx;
        localState.paddles[0].y = ny;
      } else {
        const nx = Math.max(W / 2 + MALLET_R, Math.min(W - MALLET_R, pt.x));
        const ny = Math.max(MALLET_R, Math.min(H - MALLET_R, pt.y));
        localState.paddles[1].vx = (nx - localState.paddles[1].x) * 16;
        localState.paddles[1].vy = (ny - localState.paddles[1].y) * 16;
        localState.paddles[1].x = nx;
        localState.paddles[1].y = ny;
      }
    } else {
      pointerPos = pt;
      if (playMode === "bot") {
        const nx = Math.max(MALLET_R, Math.min(W / 2 - MALLET_R, pt.x));
        const ny = Math.max(MALLET_R, Math.min(H - MALLET_R, pt.y));
        localState.paddles[0].vx = (nx - localState.paddles[0].x) * 16;
        localState.paddles[0].vy = (ny - localState.paddles[0].y) * 16;
        localState.paddles[0].x = nx;
        localState.paddles[0].y = ny;
      }
    }
  }

  canvas.addEventListener("mousemove", (e) => handlePointer(e.clientX, e.clientY));
  canvas.addEventListener("mousedown", (e) => handlePointer(e.clientX, e.clientY));
  canvas.addEventListener("touchstart", (e) => {
    e.preventDefault();
    for (let i = 0; i < e.touches.length; i++) {
      handlePointer(e.touches[i].clientX, e.touches[i].clientY);
    }
  }, { passive: false });
  canvas.addEventListener("touchmove", (e) => {
    e.preventDefault();
    for (let i = 0; i < e.touches.length; i++) {
      handlePointer(e.touches[i].clientX, e.touches[i].clientY);
    }
  }, { passive: false });

  function stepLocalPhysics(dt) {
    if (!matchStarted || localState.winner !== null) return;
    const now = performance.now();
    const puck = localState.puck;

    // 3-2-1 start countdown before players & bot launch onto the puck
    if (now < startCountdownUntil) {
      puck.x = W / 2;
      puck.y = H / 2;
      puck.vx = 0;
      puck.vy = 0;
      localState.paddles[0] = { x: 110, y: H / 2, vx: 0, vy: 0 };
      localState.paddles[1] = { x: W - 110, y: H / 2, vx: 0, vy: 0 };
      const secs = Math.max(1, Math.min(3, Math.ceil((startCountdownUntil - now) / 1000)));
      if (secs !== lastSpokenCount) {
        lastSpokenCount = secs;
        playCountdownTone(secs);
      }
      if (statusEl) statusEl.textContent = `⏳ استعد للانطلاق: ${secs}...`;
      return;
    }

    if (pendingStartLaunch) {
      pendingStartLaunch = false;
      goBannerUntil = now + 800;
      playCountdownTone("go");
      puck.vx = 250 * (Math.random() < 0.5 ? 1 : -1);
      puck.vy = (120 + Math.random() * 60) * (Math.random() < 0.5 ? 1 : -1);
      if (statusEl) statusEl.textContent = "🚀 انطلق على الكرة!";
    }

    // 3-2-1 post-goal respawn freeze before bot/players can hit the puck
    if (now < goalFreezeUntil) {
      puck.vx = 0;
      puck.vy = 0;
      localState.paddles[0].x += (110 - localState.paddles[0].x) * Math.min(1, 8 * dt);
      localState.paddles[0].y += (H / 2 - localState.paddles[0].y) * Math.min(1, 8 * dt);
      localState.paddles[1].x += (W - 110 - localState.paddles[1].x) * Math.min(1, 8 * dt);
      localState.paddles[1].y += (H / 2 - localState.paddles[1].y) * Math.min(1, 8 * dt);
      localState.paddles[0].vx = 0;
      localState.paddles[0].vy = 0;
      localState.paddles[1].vx = 0;
      localState.paddles[1].vy = 0;
      const secs = Math.ceil((goalFreezeUntil - now) / 1000);
      if (statusEl) statusEl.textContent = `⚽ هدف! تترسبن الكرة الآن — يبدأ اللعب خلال ${secs}...`;
      return;
    }

    if (playMode === "bot") {
      if (now < botWaitUntil) {
        const secs = Math.ceil((botWaitUntil - now) / 1000);
        if (statusEl) statusEl.textContent = `🤖 البوت ينتظر ${secs} ثوانٍ قبل اللعب...`;
      } else {
        if (statusEl && (statusEl.textContent.includes("ينتظر") || statusEl.textContent.includes("تترسبن"))) {
          statusEl.textContent = "حرّك الماوس أو إصبعك داخل نصف ملعبك — أول من يصل إلى 7 أهداف يفوز!";
        }
        const diff = botDiffSel ? botDiffSel.value : "medium";
        const cfg =
          diff === "easy"
            ? { maxSpd: 190, gain: 3.5, attackOffset: 38, homeX: W - 75 }
            : diff === "hard"
              ? { maxSpd: 640, gain: 12.0, attackOffset: -22, homeX: W - 125 }
              : { maxSpd: 360, gain: 6.0, attackOffset: 20, homeX: W - 95 };

        const bot = localState.paddles[1];
        const nearWallEdge = puck.x > W - MALLET_R * 2.2 - PUCK_R || puck.y < MALLET_R * 1.5 + PUCK_R || puck.y > H - MALLET_R * 1.5 - PUCK_R;
        const botPinching = nearWallEdge && (
          (puck.x > W - MALLET_R * 2.2 - PUCK_R && bot.x >= puck.x - 10) ||
          (puck.y < MALLET_R * 1.5 + PUCK_R && bot.y >= puck.y - 8) ||
          (puck.y > H - MALLET_R * 1.5 - PUCK_R && bot.y <= puck.y + 8)
        );
        let targetX, predY;
        if (botPinching) {
          // Step back cleanly toward center so Bot never traps the puck against a wall
          targetX = Math.max(W / 2 + MALLET_R + 20, Math.min(cfg.homeX, puck.x - 56));
          predY = H / 2 + (puck.y < H / 2 ? 32 : -32);
        } else {
          predY = diff === "hard" ? Math.max(MALLET_R, Math.min(H - MALLET_R, puck.y + puck.vy * 0.14)) : puck.y;
          targetX = puck.x > W / 2
            ? Math.max(W / 2 + MALLET_R, Math.min(W - MALLET_R * 1.6, puck.x + cfg.attackOffset))
            : cfg.homeX;
        }
        const dx = targetX - bot.x;
        const dy = predY - bot.y;
        bot.vx = Math.max(-cfg.maxSpd, Math.min(cfg.maxSpd, dx * cfg.gain));
        bot.vy = Math.max(-cfg.maxSpd, Math.min(cfg.maxSpd, dy * cfg.gain));
        bot.x = Math.max(W / 2 + MALLET_R, Math.min(W - MALLET_R, bot.x + bot.vx * dt));
        bot.y = Math.max(MALLET_R, Math.min(H - MALLET_R, bot.y + bot.vy * dt));
      }
    } else if (statusEl && statusEl.textContent.includes("تترسبن")) {
      statusEl.textContent = "حرّك الماوس أو إصبعك داخل نصف ملعبك — أول من يصل إلى 7 أهداف يفوز!";
    }

    // 4 substeps so fast strikes collide cleanly without wall pinching
    const substeps = 4;
    const sdt = dt / substeps;
    const hitThisFrame = [false, false];
    for (let s = 0; s < substeps; s++) {
      puck.x += puck.vx * sdt;
      puck.y += puck.vy * sdt;
      puck.vx *= 0.9975;
      puck.vy *= 0.9975;

      if (puck.y - PUCK_R < 0) { puck.y = PUCK_R; puck.vy = Math.abs(puck.vy) * 0.92; }
      if (puck.y + PUCK_R > H) { puck.y = H - PUCK_R; puck.vy = -Math.abs(puck.vy) * 0.92; }

      const inGoal = puck.y > (H - GOAL_H) / 2 && puck.y < (H + GOAL_H) / 2;
      if (puck.x - PUCK_R < 0) {
        if (inGoal) {
          localState.scores[1]++;
          puck.x = W * 0.35; puck.y = H / 2; puck.vx = 0; puck.vy = 0;
          localState.paddles[0].x = 110; localState.paddles[0].y = H / 2;
          localState.paddles[1].x = W - 110; localState.paddles[1].y = H / 2;
          if (localState.scores[1] >= 7) {
            localState.winner = 1;
          } else {
            goalFreezeUntil = now + 3000;
          }
          return;
        }
        puck.x = PUCK_R; puck.vx = Math.abs(puck.vx) * 0.92;
      } else if (puck.x + PUCK_R > W) {
        if (inGoal) {
          localState.scores[0]++;
          puck.x = W * 0.65; puck.y = H / 2; puck.vx = 0; puck.vy = 0;
          localState.paddles[0].x = 110; localState.paddles[0].y = H / 2;
          localState.paddles[1].x = W - 110; localState.paddles[1].y = H / 2;
          if (localState.scores[0] >= 7) {
            localState.winner = 0;
          } else {
            goalFreezeUntil = now + 3000;
          }
          return;
        }
        puck.x = W - PUCK_R; puck.vx = -Math.abs(puck.vx) * 0.92;
      }

      localState.paddles.forEach((pad, padIdx) => {
        const curMalletR = (padIdx === 0 && giantMallet) ? MALLET_R * 1.65 : MALLET_R;
        const dx = puck.x - pad.x;
        const dy = puck.y - pad.y;
        const dist = Math.hypot(dx, dy);
        const minD = curMalletR + PUCK_R;
        if (dist > 0.001 && dist < minD) {
          const nx = dx / dist, ny = dy / dist;
          puck.x = Math.max(PUCK_R, Math.min(W - PUCK_R, pad.x + nx * (minD + 1)));
          puck.y = Math.max(PUCK_R, Math.min(H - PUCK_R, pad.y + ny * (minD + 1)));
          // If puck got pinned against a wall, push the paddle back instead of crushing the puck
          if (Math.hypot(puck.x - pad.x, puck.y - pad.y) < minD) {
            const pMinX = padIdx === 0 ? MALLET_R : W / 2 + MALLET_R;
            const pMaxX = padIdx === 0 ? W / 2 - MALLET_R : W - MALLET_R;
            pad.x = Math.max(pMinX, Math.min(pMaxX, puck.x - nx * (minD + 2)));
            pad.y = Math.max(MALLET_R, Math.min(H - MALLET_R, puck.y - ny * (minD + 2)));
          }
          if (!hitThisFrame[padIdx]) {
            hitThisFrame[padIdx] = true;
            const rvx = puck.vx - pad.vx;
            const rvy = puck.vy - pad.vy;
            const sep = rvx * nx + rvy * ny;
            if (sep < 0) {
              puck.vx -= 1.85 * sep * nx;
              puck.vy -= 1.85 * sep * ny;
            } else {
              puck.vx += nx * 420;
              puck.vy += ny * 420;
            }
            const spd = Math.hypot(puck.vx, puck.vy);
            if (spd < 520) {
              puck.vx = nx * 520;
              puck.vy = ny * 520;
            } else if (spd > 1050) {
              puck.vx = (puck.vx / spd) * 1050;
              puck.vy = (puck.vy / spd) * 1050;
            }
          }
        }
      });
    }

    localState.paddles[0].vx *= 0.72;
    localState.paddles[0].vy *= 0.72;
  }

  function drawRink(stateObj) {
    ctx.fillStyle = "#081822";
    ctx.fillRect(0, 0, W, H);

    // Center line & circle
    ctx.strokeStyle = "rgba(56, 189, 248, 0.3)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W / 2, 0);
    ctx.lineTo(W / 2, H);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 68, 0, Math.PI * 2);
    ctx.stroke();

    // Goals
    const gy0 = (H - GOAL_H) / 2;
    ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
    ctx.fillRect(0, gy0, 10, GOAL_H);
    ctx.fillStyle = "rgba(239, 68, 68, 0.25)";
    ctx.fillRect(W - 10, gy0, 10, GOAL_H);

    // Paddles
    const p0 = stateObj.paddles[0];
    const p1 = stateObj.paddles[1];

    function drawMallet(x, y, r, fill, glow) {
      ctx.save();
      ctx.shadowColor = glow;
      ctx.shadowBlur = 18;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.arc(x, y, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawMallet(p0.x, p0.y, giantMallet && playMode !== "lan" ? MALLET_R * 1.65 : MALLET_R, "#38bdf8", giantMallet ? "rgba(251, 191, 36, 0.9)" : "rgba(56, 189, 248, 0.8)");
    drawMallet(p1.x, p1.y, MALLET_R, "#f87171", "rgba(248, 113, 113, 0.8)");

    // Puck
    const nowDraw = performance.now();
    const startLeft = matchStarted ? Math.max(0, (startCountdownUntil - nowDraw) / 1000) : 0;
    const freezeLeft = playMode === "lan"
      ? lanFreezeLeft
      : Math.max(0, (goalFreezeUntil - nowDraw) / 1000);
    const activeCd = Math.max(startLeft, freezeLeft);

    if (activeCd > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(52, 211, 153, 0.85)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(stateObj.puck.x, stateObj.puck.y, PUCK_R + 10 + (Math.sin(nowDraw * 0.012) * 3), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.shadowColor = "#fbbf24";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(stateObj.puck.x, stateObj.puck.y, PUCK_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (activeCd > 0 && stateObj.winner === null) {
      const countNum = Math.max(1, Math.min(3, Math.ceil(activeCd)));
      ctx.save();
      ctx.fillStyle = "rgba(6, 15, 25, 0.78)";
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#fde68a";
      ctx.font = "bold 52px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(countNum), W / 2, H / 2 + 2);
      ctx.restore();
    } else if (nowDraw < goBannerUntil && stateObj.winner === null) {
      ctx.save();
      ctx.fillStyle = "rgba(16, 185, 129, 0.88)";
      ctx.beginPath();
      ctx.roundRect(W / 2 - 90, H / 2 - 30, 180, 60, 18);
      ctx.fill();
      ctx.fillStyle = "#041b13";
      ctx.font = "900 28px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("انطلق! 🚀", W / 2, H / 2 + 2);
      ctx.restore();
    }
  }

  let lastFrame = performance.now();
  function loop(now) {
    const dt = Math.min(0.033, (now - lastFrame) / 1000);
    lastFrame = now;
    if (playMode === "lan" && matchStarted && now < startCountdownUntil) {
      const secs = Math.max(1, Math.min(3, Math.ceil((startCountdownUntil - now) / 1000)));
      if (secs !== lastSpokenCount) {
        lastSpokenCount = secs;
        playCountdownTone(secs);
      }
      if (statusEl) statusEl.textContent = `⏳ استعد للانطلاق: ${secs}...`;
    } else if (playMode === "lan" && pendingStartLaunch && now >= startCountdownUntil) {
      pendingStartLaunch = false;
      goBannerUntil = now + 800;
      playCountdownTone("go");
    }
    if (playMode !== "lan") {
      stepLocalPhysics(dt);
      s1El.textContent = localState.scores[0];
      s2El.textContent = localState.scores[1];
      if (localState.winner !== null) {
        statusEl.textContent = localState.winner === 0 ? "🏆 فاز اللاعب 1!" : (playMode === "bot" ? "🤖 فاز البوت!" : "🏆 فاز اللاعب 2!");
      }
    }
    drawRink(localState);
    requestAnimationFrame(loop);
  }

  // LAN 60ms sync loop when in LAN mode
  setInterval(async () => {
    if (playMode !== "lan") return;
    try {
      const res = await fetch(`/api/hockey/${encodeURIComponent(room.room_code)}/tick`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ x: pointerPos.x, y: pointerPos.y }),
      });
      if (!res.ok) return;
      const snap = await res.json();
      if (waitBanner) waitBanner.classList.toggle("hidden", snap.status !== "waiting");
      if (snap.my_seat === 0 || snap.my_seat === 1) mySeat = snap.my_seat;
      localState.puck = snap.puck;
      localState.paddles = snap.paddles;
      localState.scores = snap.scores;
      localState.winner = snap.winner_seat;
      lanFreezeLeft = Number(snap.freeze_left || 0);
      s1El.textContent = snap.scores[0];
      s2El.textContent = snap.scores[1];
      if (!matchStarted || performance.now() < startCountdownUntil) return;
      if (snap.winner_seat !== null) {
        const wn = snap.players[snap.winner_seat] ? snap.players[snap.winner_seat].username : "";
        statusEl.textContent = `🏆 فاز ${wn}!`;
      } else if (lanFreezeLeft > 0) {
        statusEl.textContent = `⚽ هدف! تترسبن الكرة الآن — يبدأ اللعب خلال ${Math.ceil(lanFreezeLeft)}...`;
      } else if (snap.status === "waiting") {
        statusEl.textContent = "⏳ بانتظار خصم على الشبكة (أو جرّب وضع «ضد البوت» فوق)";
      } else {
        statusEl.textContent = `أنت تتحكم في المضرب ${mySeat === 0 ? "الأزرق (يسار)" : "الأحمر (يمين)"}`;
      }
    } catch (_) {}
  }, 55);

  updateModeButtons();
  requestAnimationFrame(loop);
})();
