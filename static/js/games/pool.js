(function () {
  "use strict";

  let room = window.ARCADE_INIT;
  const canvas = document.getElementById("pool-canvas");
  if (!canvas || !room) return;
  const ctx = canvas.getContext("2d");

  const W = 800, H = 420, PAD = 28, BALL_R = 12, POCKET_R = 26;
  let isPortraitMobile = false;

  function updatePoolOrientation() {
    const portrait = window.innerWidth <= 768 && window.innerHeight > window.innerWidth;
    if (portrait !== isPortraitMobile || (portrait && canvas.width !== 420) || (!portrait && canvas.width !== 800)) {
      isPortraitMobile = portrait;
      canvas.width = portrait ? 420 : 800;
      canvas.height = portrait ? 800 : 420;
    }
    canvas.style.aspectRatio = portrait ? "420 / 800" : "800 / 420";
  }
  updatePoolOrientation();
  window.addEventListener("resize", updatePoolOrientation);
  const POCKETS = [
    { x: PAD + 2, y: PAD + 2 },
    { x: W / 2, y: PAD - 2 },
    { x: W - PAD - 2, y: PAD + 2 },
    { x: PAD + 2, y: H - PAD - 2 },
    { x: W / 2, y: H - PAD + 2 },
    { x: W - PAD - 2, y: H - PAD - 2 },
  ];

  const BALL_COLORS = {
    0: "#f8fafc",
    1: "#eab308", 2: "#2563eb", 3: "#dc2626", 4: "#7c3aed",
    5: "#ea580c", 6: "#16a34a", 7: "#991b1b", 8: "#111827",
    9: "#eab308", 10: "#2563eb", 11: "#dc2626", 12: "#7c3aed",
    13: "#ea580c", 14: "#16a34a", 15: "#991b1b",
  };

  const statusEl = document.getElementById("pool-status");
  const p0El = document.getElementById("pool-p0");
  const p1El = document.getElementById("pool-p1");
  const rematchBtn = document.getElementById("pool-rematch-btn");
  const waitBanner = document.getElementById("arcade-wait-banner");
  const waitCountEl = document.getElementById("wait-player-count");
  const fillBotsBtn = document.getElementById("btn-fill-bots");
  const copyBtn = document.getElementById("copy-room-code-btn");

  const powerStrip = document.getElementById("pool-power-strip");
  const powerFill = document.getElementById("pool-power-fill");
  const powerHandle = document.getElementById("pool-power-handle");
  const powerPctEl = document.getElementById("pool-power-pct");

  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(copyBtn.dataset.code); } catch (_) {}
      copyBtn.textContent = "✅ تم النسخ!";
      setTimeout(() => (copyBtn.textContent = `📋 نسخ الكود (${copyBtn.dataset.code})`), 1500);
    });
  }
  if (fillBotsBtn) {
    fillBotsBtn.addEventListener("click", async () => {
      const diff = document.getElementById("fill-bot-difficulty")?.value || "medium";
      const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/fill-bots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ difficulty: diff }),
      });
      if (res.ok) { room = await res.json(); syncFromRoom(); }
    });
  }

  let balls = [];
  let isSimulating = false;
  let isSubmittingShot = false;
  let hasInitializedAim = false;
  let lastKnownTurnSeat = null;
  let aimAngle = 0;
  let aimPower = 0; // 0..1 when pulling power bar
  let draggingAim = false;
  let pullingBar = false;
  let placingCue = false;
  let botQueued = false;
  let spinX = 0; // -1..1 (side spin / English)
  let spinY = 0; // -1..1 (-1 topspin/follow, +1 backspin/draw)
  let botCuePreviewAngle = null;

  function setSpin(sx, sy) {
    const mag = Math.hypot(sx, sy);
    if (mag > 0.92) {
      sx = (sx / mag) * 0.92;
      sy = (sy / mag) * 0.92;
    }
    spinX = Number(sx.toFixed(2));
    spinY = Number(sy.toFixed(2));
  }
  setSpin(0, 0);

  function initOrientation(id, prev) {
    if (prev && typeof prev.rx === "number") {
      return { rx: prev.rx, ry: prev.ry, rz: prev.rz };
    }
    // Slight varied initial orientations so numbers aren't frozen identically upright
    const seed = (id * 1.7 + 0.35);
    const rx = Math.sin(seed) * 0.25;
    const ry = Math.cos(seed * 1.3) * 0.25;
    const rz = Math.sqrt(Math.max(0.1, 1 - rx * rx - ry * ry));
    return { rx, ry, rz };
  }

  function rotateBall3D(b, dx, dy) {
    const dist = Math.hypot(dx, dy);
    if (dist < 0.0005) return;
    const ux = -dy / dist;
    const uy = dx / dist;
    const ang = dist / BALL_R;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const rx = b.rx ?? 0;
    const ry = b.ry ?? 0;
    const rz = b.rz ?? 1;
    const k = ux * rx + uy * ry;
    const px = rx - k * ux;
    const py = ry - k * uy;
    const pz = rz;
    let nx = k * ux + px * c + (uy * pz) * s;
    let ny = k * uy + py * c + (-ux * pz) * s;
    let nz = pz * c + (ux * py - uy * px) * s;
    const norm = Math.hypot(nx, ny, nz) || 1;
    b.rx = nx / norm;
    b.ry = ny / norm;
    b.rz = nz / norm;
  }

  function updatePowerUI(pct) {
    aimPower = Math.max(0, Math.min(1, pct));
    const pRound = Math.round(aimPower * 100);
    if (powerPctEl) powerPctEl.textContent = `${pRound}%`;
    if (powerFill) powerFill.style.height = `${pRound}%`;
    if (powerHandle) {
      powerHandle.style.top = `${Math.max(4, Math.min(82, aimPower * 78))}%`;
      powerHandle.textContent = pRound >= 6 ? `💥 ${pRound}% — أفلت للضرب` : "⬇️ اسحب وأفلت";
    }
  }

  function defaultAimTowardRack() {
    const cue = balls.find((b) => b.id === 0 && !b.potted);
    if (!cue) return;
    const st = room.state || {};
    const grp = (st.groups || [null, null])[room.my_seat];
    let targets = balls.filter((b) => !b.potted && b.id !== 0 && b.id !== 8);
    if (grp === "solids") targets = targets.filter((b) => b.id >= 1 && b.id <= 7);
    if (grp === "stripes") targets = targets.filter((b) => b.id >= 9 && b.id <= 15);
    if (targets.length === 0) targets = balls.filter((b) => !b.potted && b.id !== 0);
    if (targets.length > 0) {
      let nearest = targets[0];
      let bestD = Infinity;
      targets.forEach((t) => {
        const d = Math.hypot(t.x - cue.x, t.y - cue.y);
        if (d < bestD) { bestD = d; nearest = t; }
      });
      aimAngle = Math.atan2(nearest.y - cue.y, nearest.x - cue.x);
    } else {
      aimAngle = 0;
    }
  }

  function syncFromRoom(forceAimReset) {
    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const st = room.state || {};
    const turnChanged = st.turn_seat !== lastKnownTurnSeat;
    lastKnownTurnSeat = st.turn_seat;
    if (!isSimulating && !isSubmittingShot && Array.isArray(st.balls)) {
      const prevById = new Map(balls.map((pb) => [pb.id, pb]));
      balls = st.balls.map((b) => {
        const ori = initOrientation(b.id, prevById.get(b.id));
        return { id: b.id, x: b.x, y: b.y, vx: 0, vy: 0, potted: !!b.potted, rx: ori.rx, ry: ori.ry, rz: ori.rz };
      });
      if (!hasInitializedAim || turnChanged || forceAimReset) {
        hasInitializedAim = true;
        defaultAimTowardRack();
      }
    }

    const groups = st.groups || [null, null];
    function groupText(g) {
      if (g === "solids") return " (كاملة 1-7)";
      if (g === "stripes") return " (مخططة 9-15)";
      return "";
    }
    const n0 = room.players[0] ? `${room.players[0].username}${window.roleBadgeHtml ? window.roleBadgeHtml(room.players[0].role_badge, room.players[0].role_is_gold) : ""}` : "اللاعب 1";
    const n1 = room.players[1] ? `${room.players[1].username}${window.roleBadgeHtml ? window.roleBadgeHtml(room.players[1].role_badge, room.players[1].role_is_gold) : ""}` : "بانتظار...";
    if (p0El) {
      p0El.innerHTML = `🎱 ${n0}${groupText(groups[0])}`;
      p0El.classList.toggle("active", room.status === "active" && st.turn_seat === 0);
    }
    if (p1El) {
      p1El.innerHTML = `🎱 ${n1}${groupText(groups[1])}`;
      p1El.classList.toggle("active", room.status === "active" && st.turn_seat === 1);
    }

    if (room.status === "waiting") {
      statusEl.textContent = "⏳ بانتظار الخصم...";
    } else if (st.winner_seat !== null && st.winner_seat !== undefined) {
      const wn = room.players[st.winner_seat] ? room.players[st.winner_seat].username : "";
      statusEl.textContent = `🏆 فاز ${wn}! ${st.last_event || ""}`;
    } else {
      const tn = room.players[st.turn_seat] ? room.players[st.turn_seat].username : "";
      const prefix = st.turn_seat === room.my_seat ? "🟢 دورك الآن" : `🤖 دور ${tn}`;
      const handNote = st.turn_seat === room.my_seat && st.ball_in_hand
        ? " — المس أي مكان لوضع الكرة البيضاء ثم صوّب واسحب الشريط"
        : "";
      statusEl.textContent = `${prefix}${handNote}${st.last_event ? " • " + st.last_event : ""}`;
    }

    if (rematchBtn) {
      rematchBtn.classList.toggle("hidden", !(room.status === "active" && st.winner_seat !== null && st.winner_seat !== undefined));
    }

    placingCue = room.status === "active" && st.turn_seat === room.my_seat && !!st.ball_in_hand && st.winner_seat == null;

    // Bot visibly selects aim location and shot power over 3 seconds, then suddenly strikes
    if (
      !isSimulating &&
      !botQueued &&
      room.status === "active" &&
      st.winner_seat == null &&
      room.players[st.turn_seat] &&
      room.players[st.turn_seat].is_bot &&
      room.my_seat === 0
    ) {
      botQueued = true;
      runBotShot();
    }
  }

  function toCanvas(e) {
    const rect = canvas.getBoundingClientRect();
    const ptObj = e.touches && e.touches.length ? e.touches[0] : (e.changedTouches && e.changedTouches.length ? e.changedTouches[0] : e);
    const cx = ((ptObj.clientX - rect.left) / rect.width) * canvas.width;
    const cy = ((ptObj.clientY - rect.top) / rect.height) * canvas.height;
    if (isPortraitMobile) {
      return { x: W - cy, y: cx };
    }
    return { x: cx, y: cy };
  }

  function canShootNow() {
    const st = room.state || {};
    return room.status === "active" && !isSimulating && !isSubmittingShot && st.winner_seat == null && st.turn_seat === room.my_seat;
  }

  function placeCueSafely(px, py) {
    const cue = balls.find((b) => b.id === 0);
    if (!cue) return;
    cue.potted = false;
    let x = Math.max(PAD + BALL_R + 4, Math.min(W - PAD - BALL_R - 4, px));
    let y = Math.max(PAD + BALL_R + 4, Math.min(H - PAD - BALL_R - 4, py));
    // Nudge out of any overlapping ball
    for (let iter = 0; iter < 8; iter++) {
      let pushed = false;
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (b.id === 0 || b.potted) continue;
        const dx = x - b.x, dy = y - b.y;
        const d = Math.hypot(dx, dy);
        const minD = BALL_R * 2 + 2;
        if (d < minD) {
          const ang = d > 0.01 ? Math.atan2(dy, dx) : 0;
          x = Math.max(PAD + BALL_R + 2, Math.min(W - PAD - BALL_R - 2, b.x + Math.cos(ang) * minD));
          y = Math.max(PAD + BALL_R + 2, Math.min(H - PAD - BALL_R - 2, b.y + Math.sin(ang) * minD));
          pushed = true;
        }
      }
      if (!pushed) break;
    }
    cue.x = x;
    cue.y = y;
    placingCue = false;
    defaultAimTowardRack();
  }

  function aimAtPoint(pt) {
    const cue = balls.find((b) => b.id === 0 && !b.potted);
    if (!cue) return;
    const dx = pt.x - cue.x;
    const dy = pt.y - cue.y;
    if (Math.hypot(dx, dy) > 4) {
      aimAngle = Math.atan2(dy, dx);
    }
  }

  // Easy direct table aiming: click or drag anywhere on the table to point your aim line!
  function onTableDown(e) {
    if (!canShootNow()) return;
    const pt = toCanvas(e);
    if (placingCue) {
      placeCueSafely(pt.x, pt.y);
      return;
    }
    draggingAim = true;
    aimAtPoint(pt);
  }
  function onTableMove(e) {
    if (!draggingAim || !canShootNow()) return;
    e.preventDefault();
    aimAtPoint(toCanvas(e));
  }
  function onTableUp() {
    draggingAim = false;
  }

  canvas.addEventListener("mousedown", onTableDown);
  window.addEventListener("mousemove", onTableMove);
  window.addEventListener("mouseup", onTableUp);
  canvas.addEventListener("touchstart", (e) => { e.preventDefault(); onTableDown(e); }, { passive: false });
  window.addEventListener("touchmove", onTableMove, { passive: false });
  window.addEventListener("touchend", onTableUp);

  // Fine-angle controls
  function bindAimBtn(id, degDelta) {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("click", () => {
        if (!canShootNow()) return;
        placingCue = false;
        aimAngle += (degDelta * Math.PI) / 180;
      });
    }
  }
  bindAimBtn("pool-aim-l5", -5);
  bindAimBtn("pool-aim-l1", -0.5);
  bindAimBtn("pool-aim-r1", 0.5);
  bindAimBtn("pool-aim-r5", 5);

  // Interactive Pull-Back Power Strip
  if (powerStrip) {
    function calcStripRatio(e) {
      const rect = powerStrip.getBoundingClientRect();
      const ptObj = e.touches && e.touches.length ? e.touches[0] : (e.changedTouches && e.changedTouches.length ? e.changedTouches[0] : e);
      return Math.max(0, Math.min(1, (ptObj.clientY - rect.top) / rect.height));
    }
    function startPull(e) {
      if (!canShootNow()) return;
      if (placingCue) placingCue = false;
      e.preventDefault();
      pullingBar = true;
      updatePowerUI(calcStripRatio(e));
    }
    function movePull(e) {
      if (!pullingBar) return;
      e.preventDefault();
      updatePowerUI(calcStripRatio(e));
    }
    function releasePull() {
      if (!pullingBar) return;
      pullingBar = false;
      const pwr = aimPower;
      updatePowerUI(0);
      if (pwr >= 0.06 && canShootNow()) {
        const speed = pwr * 29.0 + 3.5;
        executeShot(Math.cos(aimAngle) * speed, Math.sin(aimAngle) * speed, room.my_seat, { x: spinX, y: spinY });
      }
    }
    powerStrip.addEventListener("mousedown", startPull);
    window.addEventListener("mousemove", movePull);
    window.addEventListener("mouseup", releasePull);
    powerStrip.addEventListener("touchstart", startPull, { passive: false });
    window.addEventListener("touchmove", movePull, { passive: false });
    window.addEventListener("touchend", releasePull);
  }

  function runBotShot() {
    const st = room.state || {};
    const botSeat = st.turn_seat;
    const diff = st.bot_difficulty || "medium";
    const cue = balls.find((b) => b.id === 0);
    if (!cue) return;
    if (st.ball_in_hand || cue.potted) {
      placeCueSafely(210, 210);
    }
    const grp = (st.groups || [null, null])[botSeat];
    let targets = balls.filter((b) => !b.potted && b.id !== 0 && b.id !== 8);
    if (grp === "solids") targets = targets.filter((b) => b.id >= 1 && b.id <= 7);
    if (grp === "stripes") targets = targets.filter((b) => b.id >= 9 && b.id <= 15);
    if (targets.length === 0) targets = balls.filter((b) => !b.potted && b.id === 8);

    let aimX = 560, aimY = 210, speed = 13;
    if (targets.length > 0) {
      if (diff === "hard") {
        let bestScore = -1e9;
        targets.forEach((t) => {
          POCKETS.forEach((pk) => {
            const pDx = pk.x - t.x, pDy = pk.y - t.y;
            const pLen = Math.max(1, Math.hypot(pDx, pDy));
            const ghostX = t.x - (pDx / pLen) * (BALL_R * 2);
            const ghostY = t.y - (pDy / pLen) * (BALL_R * 2);
            const cDx = ghostX - cue.x, cDy = ghostY - cue.y;
            const cLen = Math.max(1, Math.hypot(cDx, cDy));
            const dot = (cDx / cLen) * (pDx / pLen) + (cDy / cLen) * (pDy / pLen);
            const score = dot * 100 - (pLen + cLen) * 0.08;
            if (dot > 0.25 && score > bestScore) {
              bestScore = score;
              aimX = ghostX;
              aimY = ghostY;
            }
          });
        });
        if (bestScore < -1e8) { aimX = targets[0].x; aimY = targets[0].y; }
        speed = 21.5;
      } else {
        const target = targets[Math.floor(Math.random() * targets.length)];
        aimX = target.x;
        aimY = target.y;
        speed = diff === "easy" ? (13.5 + Math.random() * 6.5) : (18.5 + Math.random() * 5.0);
      }
    }

    let targetAngle = Math.atan2(aimY - cue.y, aimX - cue.x);
    if (diff === "easy") targetAngle += (Math.random() - 0.5) * 0.42;
    else if (diff === "medium") targetAngle += (Math.random() - 0.5) * 0.11;
    else targetAngle += (Math.random() - 0.5) * 0.02;

    const targetPower = Math.max(0.18, Math.min(0.95, (speed - 3.5) / 29.0));
    const startAngle = targetAngle + (Math.random() > 0.5 ? 0.85 : -0.85);
    const botSpinX = diff === "hard" ? 0 : Number(((Math.random() - 0.5) * 0.3).toFixed(2));
    const botSpinY = diff === "hard" ? -0.15 : 0;
    setSpin(botSpinX, botSpinY);

    const tStart = performance.now();
    const TOTAL_MS = 3000;
    const AIM_PHASE_MS = 1350;

    function animateBotPrep(now) {
      if (isSimulating || room.status !== "active") {
        botCuePreviewAngle = null;
        botQueued = false;
        updatePowerUI(0);
        return;
      }
      const elapsed = now - tStart;
      if (elapsed < AIM_PHASE_MS) {
        const p = Math.min(1, elapsed / AIM_PHASE_MS);
        const ease = 1 - Math.pow(1 - p, 3);
        botCuePreviewAngle = startAngle + (targetAngle - startAngle) * ease;
        updatePowerUI(0);
        if (statusEl) statusEl.textContent = "🤖 البوت يحدد مكان الضربة...";
        requestAnimationFrame(animateBotPrep);
      } else if (elapsed < TOTAL_MS) {
        botCuePreviewAngle = targetAngle;
        const p = Math.min(1, (elapsed - AIM_PHASE_MS) / (TOTAL_MS - AIM_PHASE_MS));
        const ease = 1 - Math.pow(1 - p, 2);
        updatePowerUI(targetPower * ease);
        if (statusEl) statusEl.textContent = `🤖 البوت يحدد القوة (${Math.round(targetPower * ease * 100)}%) — انتظر...`;
        requestAnimationFrame(animateBotPrep);
      } else {
        botCuePreviewAngle = null;
        botQueued = false;
        updatePowerUI(0);
        executeShot(Math.cos(targetAngle) * speed, Math.sin(targetAngle) * speed, botSeat, { x: botSpinX, y: botSpinY });
      }
    }
    requestAnimationFrame(animateBotPrep);
  }

  function executeShot(vx, vy, shooterSeat, spinCfg) {
    const cue = balls.find((b) => b.id === 0);
    if (!cue) return;
    cue.potted = false;
    cue.vx = vx;
    cue.vy = vy;
    isSimulating = true;

    const initSpd = Math.max(0.01, Math.hypot(vx, vy));
    const shotDirX = vx / initSpd;
    const shotDirY = vy / initSpd;
    const spin = {
      x: spinCfg ? (spinCfg.x || 0) : 0,
      y: spinCfg ? (spinCfg.y || 0) : 0,
      ballHitDone: false,
    };

    const newlyPotted = [];
    let firstHitBallId = null;
    const simStartedAt = performance.now();

    function simStep() {
      let moving = false;
      const timedOut = performance.now() - simStartedAt > 4400;
      const damp = timedOut ? 0.96 : 0.9986;

      for (let sub = 0; sub < 8; sub++) {
        for (let i = 0; i < balls.length; i++) {
          const b = balls[i];
          if (b.potted) continue;
          const stepDx = b.vx * 0.125;
          const stepDy = b.vy * 0.125;
          b.x += stepDx;
          b.y += stepDy;
          rotateBall3D(b, stepDx, stepDy);
          b.vx *= damp;
          b.vy *= damp;
          if (Math.hypot(b.vx, b.vy) < (timedOut ? 0.35 : 0.08)) {
            b.vx = 0; b.vy = 0;
          } else {
            moving = true;
          }

          // Generous pocket entry check
          let nearPocketMouth = false;
          for (let p = 0; p < POCKETS.length; p++) {
            const dP = Math.hypot(b.x - POCKETS[p].x, b.y - POCKETS[p].y);
            if (dP < POCKET_R) {
              b.potted = true;
              b.vx = 0; b.vy = 0;
              newlyPotted.push(b.id);
              nearPocketMouth = true;
              break;
            } else if (dP < POCKET_R + 7) {
              nearPocketMouth = true;
            }
          }
          if (b.potted) continue;

          // Rails + side English spin (don't bounce out when entering pocket jaws)
          let hitRail = null;
          if (!nearPocketMouth) {
            if (b.x - BALL_R < PAD) { b.x = PAD + BALL_R; b.vx = Math.abs(b.vx) * 0.88; hitRail = "L"; }
            if (b.x + BALL_R > W - PAD) { b.x = W - PAD - BALL_R; b.vx = -Math.abs(b.vx) * 0.88; hitRail = "R"; }
            if (b.y - BALL_R < PAD) { b.y = PAD + BALL_R; b.vy = Math.abs(b.vy) * 0.88; hitRail = "T"; }
            if (b.y + BALL_R > H - PAD) { b.y = H - PAD - BALL_R; b.vy = -Math.abs(b.vy) * 0.88; hitRail = "B"; }
          }
          if (hitRail && b.id === 0 && Math.abs(spin.x) > 0.1) {
            if (hitRail === "T" || hitRail === "B") b.vx += spin.x * 2.2 * (hitRail === "T" ? 1 : -1);
            else b.vy += spin.x * 2.2 * (hitRail === "L" ? -1 : 1);
            spin.x *= 0.4;
          }
        }

        // Elastic ball-ball collisions (8 substeps prevent high-speed tunneling)
        for (let i = 0; i < balls.length; i++) {
          const a = balls[i];
          if (a.potted) continue;
          for (let j = i + 1; j < balls.length; j++) {
            const b = balls[j];
            if (b.potted) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            const minD = BALL_R * 2;
            if (dist > 0.001 && dist < minD) {
              if ((a.id === 0 || b.id === 0) && firstHitBallId === null) {
                firstHitBallId = a.id === 0 ? b.id : a.id;
              }
              const nx = dx / dist, ny = dy / dist;
              const overlap = (minD - dist) * 0.5;
              a.x -= nx * overlap; a.y -= ny * overlap;
              b.x += nx * overlap; b.y += ny * overlap;
              const dvx = a.vx - b.vx, dvy = a.vy - b.vy;
              const dot = dvx * nx + dvy * ny;
              if (dot > 0) {
                a.vx -= dot * nx * 0.96;
                a.vy -= dot * ny * 0.96;
                b.vx += dot * nx * 0.96;
                b.vy += dot * ny * 0.96;
              }
              // Apply follow / draw spin on first cue-ball collision
              if ((a.id === 0 || b.id === 0) && !spin.ballHitDone && Math.abs(spin.y) > 0.12) {
                spin.ballHitDone = true;
                const cueObj = a.id === 0 ? a : b;
                const spinScale = (-spin.y) * Math.min(initSpd * 0.42, 6.2);
                cueObj.vx += shotDirX * spinScale;
                cueObj.vy += shotDirY * spinScale;
              }
            }
          }
        }
      }

      if (moving) {
        requestAnimationFrame(simStep);
      } else {
        finishShot(shooterSeat, newlyPotted, firstHitBallId);
      }
    }

    requestAnimationFrame(simStep);
  }

  async function finishShot(shooterSeat, newlyPotted, firstHitBallId) {
    isSimulating = false;
    isSubmittingShot = true;
    const st = room.state || {};
    const hadOpenTable = !(st.groups && st.groups[0]);
    const groups = (st.groups || [null, null]).slice();
    const scratched = newlyPotted.includes(0);
    const potted8 = newlyPotted.includes(8);
    const objPotted = newlyPotted.filter((id) => id !== 0 && id !== 8);

    if (scratched) {
      placeCueSafely(210, 210);
    }

    const prevGroup = groups[shooterSeat];
    const remainingBefore = prevGroup
      ? balls.filter((b) => !b.potted && !newlyPotted.includes(b.id) && (prevGroup === "solids" ? b.id >= 1 && b.id <= 7 : b.id >= 9 && b.id <= 15)).length
      : 7;

    // Validate first-ball contact foul
    let hitWrongBall = false;
    if (firstHitBallId === null) {
      hitWrongBall = true;
    } else if (prevGroup) {
      const hitSolid = firstHitBallId >= 1 && firstHitBallId <= 7;
      const hitStripe = firstHitBallId >= 9 && firstHitBallId <= 15;
      if (remainingBefore > 0) {
        if ((prevGroup === "solids" && !hitSolid) || (prevGroup === "stripes" && !hitStripe)) {
          hitWrongBall = true;
        }
      } else if (firstHitBallId !== 8) {
        hitWrongBall = true;
      }
    }

    const fouled = scratched || hitWrongBall;

    if (hadOpenTable && objPotted.length > 0 && !fouled) {
      const firstId = objPotted[0];
      const shooterGrp = firstId <= 7 ? "solids" : "stripes";
      groups[shooterSeat] = shooterGrp;
      groups[1 - shooterSeat] = shooterGrp === "solids" ? "stripes" : "solids";
    }

    let winnerSeat = null;
    let nextTurn = shooterSeat;
    let ballInHand = false;
    let eventText = "";

    const activeGroup = groups[shooterSeat];
    const remainingAfter = activeGroup
      ? balls.filter((b) => !b.potted && (activeGroup === "solids" ? b.id >= 1 && b.id <= 7 : b.id >= 9 && b.id <= 15)).length
      : 7;

    const myPottedCount = objPotted.filter((id) => {
      if (!activeGroup) return true;
      return activeGroup === "solids" ? (id >= 1 && id <= 7) : (id >= 9 && id <= 15);
    }).length;

    if (potted8) {
      if (!fouled && prevGroup && remainingBefore === 0) {
        winnerSeat = shooterSeat;
        eventText = "🏆 دخلت الكرة 8 بنجاح!";
      } else {
        winnerSeat = 1 - shooterSeat;
        eventText = "💥 سقطت الكرة 8 مبكراً أو مع خطأ!";
      }
    } else if (scratched) {
      nextTurn = 1 - shooterSeat;
      ballInHand = true;
      eventText = "⚠️ خطأ! دخلت الكرة البيضاء (الكرة بيد الخصم).";
    } else if (firstHitBallId === null) {
      nextTurn = 1 - shooterSeat;
      ballInHand = true;
      eventText = "⚠️ خطأ! لم تلمس الكرة البيضاء أي كرة (الكرة بيد الخصم).";
    } else if (hitWrongBall) {
      nextTurn = 1 - shooterSeat;
      ballInHand = true;
      eventText = "⚠️ خطأ! أصبت كرة الخصم أو الـ 8 أولاً (الكرة بيد الخصم).";
    } else if (myPottedCount === 0) {
      nextTurn = 1 - shooterSeat;
      eventText = objPotted.length > 0 ? "سقطت كرة الخصم — انتقل الدور." : "لم تسقط أي كرة.";
    } else {
      nextTurn = shooterSeat;
      eventText = `🎯 أحسنت! سجّلت ${myPottedCount > 1 ? myPottedCount + " كرات" : "كرة"} — العب مرة أخرى!`;
    }

    const shooterIsBot = room.players[shooterSeat] && room.players[shooterSeat].is_bot;
    try {
      if (shooterSeat === room.my_seat || (shooterIsBot && room.my_seat === 0)) {
        const payload = {
          type: "shot_result",
          balls: balls.map((b) => ({ id: b.id, x: Number(b.x.toFixed(2)), y: Number(b.y.toFixed(2)), potted: b.potted })),
          groups: groups,
          ball_in_hand: ballInHand,
          next_turn: nextTurn,
          winner_seat: winnerSeat,
          last_event: eventText,
        };
        const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (res.ok) { room = await res.json(); }
      }
    } finally {
      isSubmittingShot = false;
      syncFromRoom(true);
    }
  }

  // Raycast along aim angle to show exact ghost-ball contact & target ball line
  function computeAimRaycast(cue, angle) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let bestT = Infinity;
    let hitBall = null;

    const minDist = BALL_R * 2;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (b.id === 0 || b.potted) continue;
      const fx = cue.x - b.x;
      const fy = cue.y - b.y;
      const bProj = fx * dx + fy * dy;
      const cVal = fx * fx + fy * fy - minDist * minDist;
      const disc = bProj * bProj - cVal;
      if (disc >= 0) {
        const t = -bProj - Math.sqrt(disc);
        if (t > 0 && t < bestT) {
          bestT = t;
          hitBall = b;
        }
      }
    }

    // Cushion bounds raycast if no ball or wall closer
    let wallT = Infinity;
    if (dx > 0.0001) wallT = Math.min(wallT, (W - PAD - BALL_R - cue.x) / dx);
    if (dx < -0.0001) wallT = Math.min(wallT, (PAD + BALL_R - cue.x) / dx);
    if (dy > 0.0001) wallT = Math.min(wallT, (H - PAD - BALL_R - cue.y) / dy);
    if (dy < -0.0001) wallT = Math.min(wallT, (PAD + BALL_R - cue.y) / dy);

    if (wallT < bestT) {
      return {
        endX: cue.x + dx * wallT,
        endY: cue.y + dy * wallT,
        hitBall: null,
      };
    }
    return {
      endX: cue.x + dx * bestT,
      endY: cue.y + dy * bestT,
      hitBall: hitBall,
    };
  }

  function drawCueStick(cue, angle, pullDist) {
    const nx = Math.cos(angle);
    const ny = Math.sin(angle);
    const startOffset = 17 + pullDist;
    const endOffset = 215 + pullDist;

    ctx.save();
    // Shadow
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cue.x - nx * startOffset + 2, cue.y - ny * startOffset + 3);
    ctx.lineTo(cue.x - nx * endOffset + 2, cue.y - ny * endOffset + 3);
    ctx.stroke();

    // Main butt (dark wood)
    ctx.strokeStyle = "#3f1d0b";
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(cue.x - nx * (startOffset + 85), cue.y - ny * (startOffset + 85));
    ctx.lineTo(cue.x - nx * endOffset, cue.y - ny * endOffset);
    ctx.stroke();

    // Maple shaft
    ctx.strokeStyle = "#eab676";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cue.x - nx * (startOffset + 5), cue.y - ny * (startOffset + 5));
    ctx.lineTo(cue.x - nx * (startOffset + 90), cue.y - ny * (startOffset + 90));
    ctx.stroke();

    // Ferrule + leather blue tip
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(cue.x - nx * (startOffset + 2), cue.y - ny * (startOffset + 2));
    ctx.lineTo(cue.x - nx * (startOffset + 7), cue.y - ny * (startOffset + 7));
    ctx.stroke();

    ctx.strokeStyle = "#0ea5e9";
    ctx.lineWidth = 4.8;
    ctx.beginPath();
    ctx.moveTo(cue.x - nx * startOffset, cue.y - ny * startOffset);
    ctx.lineTo(cue.x - nx * (startOffset + 3), cue.y - ny * (startOffset + 3));
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    ctx.save();
    if (isPortraitMobile) {
      ctx.translate(0, W);
      ctx.rotate(-Math.PI / 2);
    }
    // Mahogany rails & brass corner accents
    ctx.fillStyle = "#4b2e19";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#0e5a3d";
    ctx.fillRect(PAD, PAD, W - 2 * PAD, H - 2 * PAD);

    // Rail cushion inner trim
    ctx.strokeStyle = "#063b27";
    ctx.lineWidth = 3;
    ctx.strokeRect(PAD, PAD, W - 2 * PAD, H - 2 * PAD);

    // Diamond sights along long rails
    ctx.fillStyle = "#fbbf24";
    for (let i = 1; i <= 7; i++) {
      if (i === 4) continue;
      const dx = PAD + ((W - 2 * PAD) * i) / 8;
      ctx.beginPath(); ctx.arc(dx, PAD * 0.5, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(dx, H - PAD * 0.5, 2.5, 0, Math.PI * 2); ctx.fill();
    }

    // Head string
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(210, PAD);
    ctx.lineTo(210, H - PAD);
    ctx.stroke();

    // Pockets
    POCKETS.forEach((p) => {
      ctx.fillStyle = "#06090b";
      ctx.beginPath();
      ctx.arc(p.x, p.y, POCKET_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(251, 191, 36, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });

    // Aim Raycast + Cue Stick (when player can shoot or bot previewing)
    const cue = balls.find((b) => b.id === 0 && !b.potted);
    const showHumanCue = cue && canShootNow();
    const showBotCue = cue && botCuePreviewAngle !== null;
    if (showHumanCue || showBotCue) {
      const activeAngle = showBotCue ? botCuePreviewAngle : aimAngle;
      const cast = computeAimRaycast(cue, activeAngle);

      ctx.save();
      // Main dashed aim ray
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cue.x, cue.y);
      ctx.lineTo(cast.endX, cast.endY);
      ctx.stroke();

      // Ghost ball circle
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(255,255,255,0.72)";
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cast.endX, cast.endY, BALL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Target ball deflected line
      if (cast.hitBall) {
        const tx = cast.hitBall.x - cast.endX;
        const ty = cast.hitBall.y - cast.endY;
        const tLen = Math.max(0.01, Math.hypot(tx, ty));
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cast.hitBall.x, cast.hitBall.y);
        ctx.lineTo(cast.hitBall.x + (tx / tLen) * 110, cast.hitBall.y + (ty / tLen) * 110);
        ctx.stroke();
      }
      ctx.restore();

      if (!placingCue) {
        const pullPx = aimPower * 88;
        if (aimPower >= 0.06) {
          ctx.save();
          ctx.strokeStyle = aimPower > 0.72 ? "rgba(239, 68, 68, 0.85)" : "rgba(52, 211, 153, 0.85)";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(cue.x, cue.y, BALL_R + 5 + aimPower * 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * aimPower);
          ctx.stroke();
          ctx.restore();
        }
        drawCueStick(cue, activeAngle, pullPx);
      } else {
        // Highlight ball-in-hand cue ball
        ctx.save();
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(cue.x, cue.y, BALL_R + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Balls (with true 3D rolling orientation)
    balls.forEach((b) => {
      if (b.potted) return;
      const rx = b.rx ?? 0;
      const ry = b.ry ?? 0;
      const rz = b.rz ?? 1;

      ctx.save();
      // Drop shadow
      ctx.fillStyle = "rgba(0,0,0,0.32)";
      ctx.beginPath();
      ctx.arc(b.x + 2.2, b.y + 2.4, BALL_R, 0, Math.PI * 2);
      ctx.fill();

      // Clip ball circle
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
      ctx.clip();

      if (b.id >= 9) {
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(b.x - BALL_R, b.y - BALL_R, BALL_R * 2, BALL_R * 2);
        ctx.save();
        ctx.translate(b.x, b.y);
        const stripeAngle = Math.atan2(ry, rx);
        ctx.rotate(stripeAngle);
        const bandShift = ry * 4.5;
        ctx.fillStyle = BALL_COLORS[b.id];
        ctx.fillRect(-BALL_R - 2, -5.5 + bandShift, BALL_R * 2 + 4, 11);
        ctx.restore();
      } else {
        ctx.fillStyle = BALL_COLORS[b.id] || "#fff";
        ctx.fillRect(b.x - BALL_R, b.y - BALL_R, BALL_R * 2, BALL_R * 2);
      }

      // 3D rolling number spot or cue ball spin marker
      const spotX = b.x + rx * BALL_R * 0.78;
      const spotY = b.y + ry * BALL_R * 0.78;
      if (b.id === 0) {
        if (rz > -0.1) {
          const foreshorten = Math.max(0.28, (rz + 0.1) / 1.1);
          ctx.save();
          ctx.translate(spotX, spotY);
          ctx.rotate(Math.atan2(ry, rx));
          ctx.scale(foreshorten, 1);
          ctx.fillStyle = "rgba(239, 68, 68, 0.85)";
          ctx.beginPath();
          ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (rz > -0.18) {
        const foreshorten = Math.max(0.26, (rz + 0.18) / 1.18);
        const tilt = Math.atan2(ry, rx);
        ctx.save();
        ctx.translate(spotX, spotY);
        ctx.rotate(tilt);
        ctx.scale(foreshorten, 1);
        ctx.rotate(-tilt * 0.35);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, 5.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#111827";
        ctx.font = "bold 7.5px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(b.id), 0, 0.5);
        ctx.restore();
      }

      // Glossy 3D sphere shading + specular highlight
      const sphereShade = ctx.createRadialGradient(b.x - 4, b.y - 4, 1, b.x, b.y, BALL_R);
      sphereShade.addColorStop(0, "rgba(255,255,255,0.34)");
      sphereShade.addColorStop(0.55, "rgba(255,255,255,0)");
      sphereShade.addColorStop(1, "rgba(0,0,0,0.28)");
      ctx.fillStyle = sphereShade;
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    });

    ctx.restore();
    requestAnimationFrame(draw);
  }

  if (rematchBtn) {
    rematchBtn.addEventListener("click", async () => {
      const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "rematch" }),
      });
      if (res.ok) { room = await res.json(); syncFromRoom(); }
    });
  }

  // Privileged Supervisor Pool Powers: Auto-Aim Pocket + Ball-in-Hand Move Cue
  const privAutoAimBtn = document.getElementById("priv-pool-autoaim-btn");
  const privPlaceCueBtn = document.getElementById("priv-pool-placecue-btn");
  if (privAutoAimBtn) {
    privAutoAimBtn.addEventListener("click", () => {
      if (!canShootNow()) return;
      placingCue = false;
      const cue = balls.find((b) => b.id === 0 && !b.potted);
      if (!cue) return;
      const st = room.state || {};
      const grp = (st.groups || [null, null])[room.my_seat];
      let targets = balls.filter((b) => !b.potted && b.id !== 0 && b.id !== 8);
      if (grp === "solids") targets = targets.filter((b) => b.id >= 1 && b.id <= 7);
      if (grp === "stripes") targets = targets.filter((b) => b.id >= 9 && b.id <= 15);
      if (!targets.length) targets = balls.filter((b) => !b.potted && b.id === 8);

      let bestScore = -1e9;
      let bestAng = aimAngle;
      targets.forEach((t) => {
        POCKETS.forEach((pk) => {
          const pDx = pk.x - t.x, pDy = pk.y - t.y;
          const pLen = Math.max(1, Math.hypot(pDx, pDy));
          const gx = t.x - (pDx / pLen) * (BALL_R * 2);
          const gy = t.y - (pDy / pLen) * (BALL_R * 2);
          const cDx = gx - cue.x, cDy = gy - cue.y;
          const cLen = Math.max(1, Math.hypot(cDx, cDy));
          const dot = (cDx / cLen) * (pDx / pLen) + (cDy / cLen) * (pDy / pLen);
          const sc = dot * 120 - (pLen + cLen) * 0.06;
          if (dot > 0.15 && sc > bestScore) {
            bestScore = sc;
            bestAng = Math.atan2(cDy, cDx);
          }
        });
      });
      aimAngle = bestAng;
    });
  }
  if (privPlaceCueBtn) {
    privPlaceCueBtn.addEventListener("click", () => {
      if (!canShootNow()) return;
      placingCue = true;
      if (statusEl) statusEl.textContent = "🤚 وضع المشرف: المس أي مكان على الطاولة لوضع الكرة البيضاء!";
    });
  }

  syncFromRoom();
  requestAnimationFrame(draw);

  setInterval(async () => {
    if (isSimulating || isSubmittingShot) return;
    try {
      const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/state`);
      if (res.ok) {
        const nextRoom = await res.json();
        if (!(room.players[1] && room.players[1].is_bot && room.status === "active")) {
          room = nextRoom;
          syncFromRoom(false);
        }
      }
    } catch (_) {}
  }, 750);
})();
