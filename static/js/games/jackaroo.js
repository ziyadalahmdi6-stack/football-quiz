(function () {
  "use strict";

  let room = window.ARCADE_INIT;
  const canvas = document.getElementById("jk-canvas");
  if (!canvas || !room) return;
  const ctx = canvas.getContext("2d");

  const SUIT_SYM = { S: "♠", H: "♥", D: "♦", C: "♣" };
  const SEAT_COLORS = ["#dc2626", "#0284c7", "#eab308", "#16a34a"];
  const SEAT_HIGHLIGHTS = ["#fca5a5", "#7dd3fc", "#fef08a", "#86efac"];
  const W = 640, H = 640, CX = W / 2, CY = H / 2;

  const playersEl = document.getElementById("jk-players");
  const eventEl = document.getElementById("jk-event");
  const turnBadge = document.getElementById("jk-turn-badge");
  const handEl = document.getElementById("jk-hand");
  const aceBox = document.getElementById("jk-ace-choice");
  const twoBox = document.getElementById("jk-two-choice");
  const kingBox = document.getElementById("jk-king-choice");
  const kingOutBtn = document.getElementById("jk-king-out-btn");
  const jokerBox = document.getElementById("jk-joker-choice");
  const jokerSel = document.getElementById("jk-joker-action");
  const jokerOutBtn = document.getElementById("jk-joker-out-btn");
  const burnBtn = document.getElementById("jk-burn-btn");
  const rematchBtn = document.getElementById("jk-rematch-btn");
  const waitBanner = document.getElementById("arcade-wait-banner");
  const waitCountEl = document.getElementById("wait-player-count");
  const fillBotsBtn = document.getElementById("btn-fill-bots");
  const copyBtn = document.getElementById("copy-room-code-btn");

  let selectedCardIdx = null;
  let aceSteps = 1;
  let pendingSwapMarble = null;
  let clickableMarbles = []; // {seat, marbleIdx, zone, x, y}
  let lastCardTap = { idx: null, at: 0 };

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
      if (res.ok) { room = await res.json(); renderAll(); }
    });
  }

  function bringOutFirstBaseMarble() {
    const st = room.state || {};
    if (room.status !== "active" || st.winner_text || st.turn_seat !== room.my_seat) return;
    if (selectedCardIdx === null) return;
    const effSeat = st.effective_seat ?? room.my_seat;
    const myMarbles = (st.marbles || [])[effSeat] || [];
    const baseIdx = myMarbles.findIndex((m) => m.zone === "base");
    if (baseIdx === -1) {
      if (eventEl) eventEl.textContent = "⚠️ كل كورك نزلت من القاعدة بالفعل! اختر حجراً على المسار أو بدّل الكرت.";
      return;
    }
    sendAction({
      type: "play",
      card_idx: selectedCardIdx,
      marble_idx: baseIdx,
      bring_out: true,
    });
  }

  if (aceBox) {
    aceBox.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-ace]");
      if (!btn) return;
      aceBox.querySelectorAll("button").forEach((b) => b.classList.remove("active-hk-mode"));
      btn.classList.add("active-hk-mode");
      if (btn.dataset.ace === "out") {
        bringOutFirstBaseMarble();
        return;
      }
      aceSteps = Number(btn.dataset.ace);
    });
  }
  if (twoBox) {
    twoBox.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-two]");
      if (!btn) return;
      twoBox.querySelectorAll("button").forEach((b) => b.classList.remove("active-hk-mode"));
      btn.classList.add("active-hk-mode");
      if (btn.dataset.two === "out") {
        bringOutFirstBaseMarble();
      }
    });
  }
  if (kingOutBtn) {
    kingOutBtn.addEventListener("click", bringOutFirstBaseMarble);
  }
  if (jokerOutBtn) {
    jokerOutBtn.addEventListener("click", bringOutFirstBaseMarble);
  }

  // Precompute authentic 64-hole wooden octagon star track + 4 Home lanes + 4 Base pockets
  const BOARD_GEOM = (function buildBoardGeom() {
    const q0Track = [
      [-24, -118], [-24, -144], [-24, -170], [-24, -196], [-24, -222],
      [-12, -242], [12, -242],
      [24, -222], [24, -196], [24, -170], [24, -144], [24, -118],
    ];
    const pA = [24, -118];
    const pB = [118, -24];
    for (let k = 1; k <= 4; k++) {
      const t = k / 5;
      q0Track.push([
        pA[0] + (pB[0] - pA[0]) * t + 10 * Math.sin(Math.PI * t),
        pA[1] + (pB[1] - pA[1]) * t - 10 * Math.sin(Math.PI * t),
      ]);
    }
    const q0Home = [[0, -194], [0, -170], [0, -146], [0, -122]];
    const q0Base = [[-72, -148], [-82, -168], [-92, -188], [-102, -208]];

    function rot(x, y, angRad) {
      const c = Math.cos(angRad), s = Math.sin(angRad);
      return { x: CX + x * c - y * s, y: CY + x * s + y * c };
    }

    const track = [];
    const homes = [[], [], [], []];
    const bases = [[], [], [], []];

    for (let q = 0; q < 4; q++) {
      const ang = ((q * 90 - 45) * Math.PI) / 180;
      q0Track.forEach(([x, y]) => track.push(rot(x, y, ang)));
      q0Home.forEach(([x, y]) => homes[q].push(rot(x, y, ang)));
      q0Base.forEach(([x, y]) => bases[q].push(rot(x, y, ang)));
    }
    return { track, homes, bases };
  })();

  function startPosToQuadrant(startPos) {
    if (startPos === 0) return 0;
    if (startPos === 16) return 1;
    if (startPos === 32) return 2;
    if (startPos === 48) return 3;
    return Math.min(3, Math.round(startPos / 16));
  }

  function trackCoord(pos) {
    return BOARD_GEOM.track[((pos % 64) + 64) % 64];
  }

  function homeCoord(startPos, slot) {
    const q = startPosToQuadrant(startPos);
    return BOARD_GEOM.homes[q][Math.max(0, Math.min(3, slot))];
  }

  function baseCoord(startPos, marbleIdx) {
    const q = startPosToQuadrant(startPos);
    return BOARD_GEOM.bases[q][Math.max(0, Math.min(3, marbleIdx))];
  }

  function drawOctagonPath(cx, cy, radius) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = ((i * 45 + 22.5) * Math.PI) / 180;
      const vx = cx + Math.cos(a) * radius;
      const vy = cy + Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
  }

  function drawWoodenHole(x, y, r, accentColor) {
    ctx.save();
    // Recessed wood socket
    const g = ctx.createRadialGradient(x + 1.5, y + 1.5, 1, x, y, r);
    g.addColorStop(0, "#a88d6b");
    g.addColorStop(0.75, "#876c4c");
    g.addColorStop(1, "#695136");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Inner bottom highlight & optional color rim
    ctx.strokeStyle = accentColor || "rgba(255, 248, 232, 0.55)";
    ctx.lineWidth = accentColor ? 2.1 : 1.1;
    ctx.stroke();
    ctx.restore();
  }

  function drawMarble3D(x, y, color, lightColor, isHighlighted) {
    ctx.save();
    // Drop shadow onto board
    ctx.fillStyle = "rgba(40, 26, 12, 0.35)";
    ctx.beginPath();
    ctx.arc(x + 1.8, y + 2.6, 10.5, 0, Math.PI * 2);
    ctx.fill();

    if (isHighlighted) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
    }

    const g = ctx.createRadialGradient(x - 3.5, y - 3.5, 1.5, x, y, 10.5);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.28, lightColor);
    g.addColorStop(0.82, color);
    g.addColorStop(1, "#1e1b18");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, isHighlighted ? 11.8 : 10.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = isHighlighted ? 2.5 : 1;
    ctx.strokeStyle = isHighlighted ? "#ffffff" : "rgba(0,0,0,0.3)";
    ctx.stroke();
    ctx.restore();
  }

  function drawBoard() {
    ctx.clearRect(0, 0, W, H);
    const st = room.state || {};
    const starts = st.starts || [0, 32];
    const marbles = st.marbles || [];
    clickableMarbles = [];

    // 1. Cream wooden octagon silhouette + drop shadow
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    drawOctagonPath(CX, CY, 304);
    const woodGrad = ctx.createLinearGradient(0, 20, W, H - 20);
    woodGrad.addColorStop(0, "#f5ede0");
    woodGrad.addColorStop(0.5, "#ece0cb");
    woodGrad.addColorStop(1, "#dfd0b4");
    ctx.fillStyle = woodGrad;
    ctx.fill();
    ctx.restore();

    // Chamfered wood bevel outline
    ctx.save();
    drawOctagonPath(CX, CY, 304);
    ctx.clip();

    // Subtle wood grain horizontal texture
    ctx.strokeStyle = "rgba(160, 132, 96, 0.08)";
    ctx.lineWidth = 1;
    for (let y = 24; y < H; y += 7) {
      ctx.beginPath();
      ctx.moveTo(0, y + Math.sin(y * 0.05) * 2);
      ctx.lineTo(W, y - Math.sin(y * 0.05) * 2);
      ctx.stroke();
    }

    // Center foldable wooden board seam
    ctx.strokeStyle = "rgba(120, 95, 65, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(CX, 16);
    ctx.lineTo(CX, H - 16);
    ctx.stroke();

    // Outer engraved frame bevel
    drawOctagonPath(CX, CY, 294);
    ctx.strokeStyle = "rgba(148, 120, 86, 0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Two carved carry handles on Left & Right edges
    [-254, 254].forEach((ox) => {
      ctx.save();
      ctx.fillStyle = "#182420";
      ctx.strokeStyle = "#b99f7c";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(CX + ox - 11, CY - 34, 22, 68, 11);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Subtle laser-etched card suit emblems on board (Top-Right Club & Bottom-Left Spade)
    ctx.save();
    ctx.font = "54px Georgia";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "rgba(138, 108, 72, 0.38)";
    ctx.lineWidth = 1.6;
    ctx.strokeText("♣", CX + 64, CY - 220);
    ctx.strokeText("♠", CX - 64, CY + 224);
    ctx.restore();

    // Recessed center circle tray
    ctx.save();
    const trayGrad = ctx.createRadialGradient(CX, CY, 20, CX, CY, 78);
    trayGrad.addColorStop(0, "#dfcaa8");
    trayGrad.addColorStop(1, "#cbb18b");
    ctx.fillStyle = trayGrad;
    ctx.beginPath();
    ctx.arc(CX, CY, 78, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(110, 84, 54, 0.4)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    // Engraved capsule outlines around the 4 base hole pockets
    for (let q = 0; q < 4; q++) {
      const bPts = BOARD_GEOM.bases[q];
      const seatIdx = starts.findIndex((sp) => startPosToQuadrant(sp) === q);
      const seatColor = seatIdx >= 0 ? SEAT_COLORS[seatIdx] : "rgba(138, 108, 72, 0.42)";
      const p0 = bPts[0], p3 = bPts[3];
      const midX = (p0.x + p3.x) / 2;
      const midY = (p0.y + p3.y) / 2;
      const len = Math.hypot(p3.x - p0.x, p3.y - p0.y) + 28;
      const ang = Math.atan2(p3.y - p0.y, p3.x - p0.x);

      ctx.save();
      ctx.translate(midX, midY);
      ctx.rotate(ang);
      ctx.strokeStyle = seatIdx >= 0 ? seatColor : "rgba(138, 108, 72, 0.42)";
      ctx.lineWidth = seatIdx >= 0 ? 2 : 1.4;
      ctx.fillStyle = "rgba(160, 130, 92, 0.12)";
      ctx.beginPath();
      ctx.roundRect(-len / 2, -14, len, 28, 14);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      for (let m = 0; m < 4; m++) {
        drawWoodenHole(bPts[m].x, bPts[m].y, 8.2, seatIdx >= 0 ? SEAT_COLORS[seatIdx] : null);
      }
    }

    // Center card stack / discarded card
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.8;
    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.roundRect(CX - 30, CY - 42, 60, 84, 8);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (st.top_discard) {
      const c = st.top_discard;
      ctx.fillStyle = c.r === "JOKER" || c.s === "H" || c.s === "D" ? "#dc2626" : "#0f172a";
      ctx.font = c.r === "JOKER" ? "bold 17px Segoe UI" : "bold 24px Segoe UI";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(c.r === "JOKER" ? "★ جوكر" : `${c.r}${SUIT_SYM[c.s] || ""}`, CX, CY);
    } else {
      ctx.fillStyle = "#b91c1c";
      ctx.font = "bold 14px Segoe UI";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("جاكارو", CX, CY);
    }

    // 64 wooden track holes
    for (let pos = 0; pos < 64; pos++) {
      const pt = trackCoord(pos);
      const startSeat = starts.indexOf(pos);
      drawWoodenHole(pt.x, pt.y, startSeat >= 0 ? 9.5 : 8.0, startSeat >= 0 ? SEAT_COLORS[startSeat] : null);
    }

    // 4-hole Home lanes inside the diagonal spokes
    starts.forEach((sp, seat) => {
      for (let slot = 0; slot < 4; slot++) {
        const pt = homeCoord(sp, slot);
        drawWoodenHole(pt.x, pt.y, 8.6, SEAT_COLORS[seat]);
      }
    });

    // Subtle wooden engraved numbers (classic Jackaroo markings)
    ctx.save();
    ctx.fillStyle = "rgba(128, 98, 66, 0.5)";
    ctx.font = "bold 9px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let q = 0; q < 4; q++) {
      const basePos = q * 16;
      [0, 3, 7, 11].forEach((offset, idx) => {
        const pt = trackCoord(basePos + offset);
        const ux = (pt.x - CX) / Math.max(1, Math.hypot(pt.x - CX, pt.y - CY));
        const uy = (pt.y - CY) / Math.max(1, Math.hypot(pt.x - CX, pt.y - CY));
        ctx.fillText(String([1, 5, 8, 12][idx]), pt.x + ux * 15, pt.y + uy * 15);
      });
    }
    ctx.restore();

    // Draw all player marbles as glossy 3D glass spheres
    marbles.forEach((playerMarbles, seat) => {
      const sp = starts[seat] ?? 0;
      playerMarbles.forEach((m, mi) => {
        let pt;
        if (m.zone === "base") pt = baseCoord(sp, mi);
        else if (m.zone === "home") pt = homeCoord(sp, m.slot);
        else pt = trackCoord(m.pos);

        const isSwapHighlight = pendingSwapMarble && pendingSwapMarble.seat === seat && pendingSwapMarble.marbleIdx === mi;
        drawMarble3D(pt.x, pt.y, SEAT_COLORS[seat], SEAT_HIGHLIGHTS[seat], isSwapHighlight);
        clickableMarbles.push({ seat, marbleIdx: mi, zone: m.zone, x: pt.x, y: pt.y });
      });
    });

    ctx.restore();
  }

  function renderUI() {
    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const st = room.state || {};
    const counts = st.hand_counts || [];

    if (playersEl) {
      playersEl.innerHTML = room.players.map((p) => {
        const teamTxt = st.num_players === 4 ? (p.seat % 2 === 0 ? "فريق 1" : "فريق 2") : "";
        const isTurn = room.status === "active" && st.turn_seat === p.seat && !st.winner_text;
        return `
          <div class="xo-p-pill ${isTurn ? 'active' : ''}" style="border-color:${SEAT_COLORS[p.seat]}">
            <span style="color:${SEAT_COLORS[p.seat]}">●</span> ${p.username}${window.roleBadgeHtml ? window.roleBadgeHtml(p.role_badge, p.role_is_gold) : ''}
            ${teamTxt ? `<small class="muted">(${teamTxt})</small>` : ""}
            <span class="badge badge-points">${counts[p.seat] ?? 0}</span>
          </div>
        `;
      }).join("");
    }

    if (eventEl) eventEl.textContent = st.winner_text || st.last_event || "بانتظار بدء المباراة...";

    const isMyTurn = room.status === "active" && !st.winner_text && st.turn_seat === room.my_seat;
    if (turnBadge) {
      if (st.winner_text) turnBadge.textContent = "🏆 انتهت اللعبة";
      else if (room.status === "waiting") turnBadge.textContent = "⏳ بانتظار اللاعبين";
      else turnBadge.textContent = isMyTurn ? "🟢 دورك الآن" : "⚪ انتظر دورك";
    }

    const hand = st.my_hand || [];
    if (selectedCardIdx !== null && selectedCardIdx >= hand.length) selectedCardIdx = null;
    if (handEl) {
      handEl.innerHTML = hand.map((c, idx) => {
        if (window.CardArt) {
          return window.CardArt.renderCardHTML(c, {
            game: "jackaroo",
            selected: selectedCardIdx === idx,
            attrs: `data-idx="${idx}"`,
          });
        }
        const isRed = c.r === "JOKER" || c.s === "H" || c.s === "D";
        const rankTxt = c.r === "JOKER" ? "★" : c.r;
        const suitTxt = c.r === "JOKER" ? "جوكر" : (SUIT_SYM[c.s] || c.s);
        return `
          <button type="button" class="play-card ${isRed ? "is-red" : ""} ${selectedCardIdx === idx ? "selected" : ""}" data-idx="${idx}">
            <span class="pc-rank">${rankTxt}</span>
            <span class="pc-suit">${suitTxt}</span>
          </button>
        `;
      }).join("");
    }

    const selCard = selectedCardIdx !== null ? hand[selectedCardIdx] : null;
    if (aceBox) aceBox.classList.toggle("hidden", !(isMyTurn && selCard && selCard.r === "A"));
    if (twoBox) twoBox.classList.toggle("hidden", !(isMyTurn && selCard && selCard.r === "2"));
    if (kingBox) kingBox.classList.toggle("hidden", !(isMyTurn && selCard && selCard.r === "K"));
    if (jokerBox) jokerBox.classList.toggle("hidden", !(isMyTurn && selCard && selCard.r === "JOKER"));
    if (burnBtn) burnBtn.disabled = !(isMyTurn && selectedCardIdx !== null);
    if (rematchBtn) rematchBtn.classList.toggle("hidden", !(room.status === "active" && st.winner_text));
  }

  function renderAll() {
    drawBoard();
    renderUI();
  }

  async function sendAction(payload) {
    const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      if (eventEl && data.error) eventEl.textContent = `⚠️ ${data.error}`;
      return;
    }
    room = data;
    selectedCardIdx = null;
    pendingSwapMarble = null;
    renderAll();
  }

  if (handEl) {
    handEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".play-card[data-idx]");
      if (!btn) return;
      const idx = Number(btn.dataset.idx);
      const now = performance.now();
      const isDoubleTap = lastCardTap.idx === idx && (now - lastCardTap.at) < 480;
      lastCardTap = { idx, at: now };

      const st = room.state || {};
      const isMyTurn = room.status === "active" && !st.winner_text && st.turn_seat === room.my_seat;
      const hand = st.my_hand || [];
      const card = hand[idx];

      if (isDoubleTap && isMyTurn && card) {
        selectedCardIdx = idx;
        pendingSwapMarble = null;
        const effSeat = st.effective_seat ?? room.my_seat;
        const myMarbles = (st.marbles || [])[effSeat] || [];
        const baseIdx = myMarbles.findIndex((m) => m.zone === "base");
        if ((card.r === "A" || card.r === "2" || card.r === "K" || card.r === "JOKER") && baseIdx !== -1) {
          sendAction({ type: "play", card_idx: idx, marble_idx: baseIdx, bring_out: true });
          return;
        }
        const trackIndices = myMarbles
          .map((m, mi) => (m.zone === "track" ? mi : -1))
          .filter((mi) => mi !== -1);
        if (trackIndices.length === 1 && card.r !== "K") {
          sendAction({
            type: "play",
            card_idx: idx,
            marble_idx: trackIndices[0],
            steps: card.r === "A" ? aceSteps : undefined,
          });
          return;
        }
      }

      selectedCardIdx = selectedCardIdx === idx ? null : idx;
      pendingSwapMarble = null;
      renderAll();
    });
  }

  canvas.addEventListener("click", (e) => {
    const st = room.state || {};
    if (room.status !== "active" || st.winner_text || st.turn_seat !== room.my_seat) return;
    if (selectedCardIdx === null) {
      if (eventEl) eventEl.textContent = "اختر كرتاً من يدك أولاً ثم اضغط على حجرك.";
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;

    let hit = null;
    let bestD = 22;
    clickableMarbles.forEach((m) => {
      const d = Math.hypot(m.x - x, m.y - y);
      if (d < bestD) { bestD = d; hit = m; }
    });
    if (!hit) return;

    const hand = st.my_hand || [];
    const card = hand[selectedCardIdx];
    if (!card) return;
    const effSeat = st.effective_seat;

    if (card.r === "JOKER" && pendingSwapMarble) {
      if (hit.seat !== effSeat) {
        sendAction({
          type: "play",
          card_idx: selectedCardIdx,
          marble_idx: pendingSwapMarble.marbleIdx,
          swap_seat: hit.seat,
          swap_marble_idx: hit.marbleIdx,
        });
      }
      return;
    }

    if (hit.seat !== effSeat) {
      if (eventEl) eventEl.textContent = "اضغط على أحد أحجارك أولاً.";
      return;
    }

    if (hit.zone === "base") {
      if (card.r === "A" || card.r === "2" || card.r === "K" || card.r === "JOKER") {
        sendAction({
          type: "play",
          card_idx: selectedCardIdx,
          marble_idx: hit.marbleIdx,
          bring_out: true,
        });
      } else if (eventEl) {
        eventEl.textContent = "⚠️ فقط الآكة (A) و(2) والشيخ (K) والجوكر (★) تنزل كورة من القاعدة!";
      }
      return;
    }

    if (card.r === "JOKER") {
      const choice = jokerSel ? jokerSel.value : "11";
      if (choice === "out") {
        bringOutFirstBaseMarble();
        return;
      }
      if (choice === "swap" && hit.zone === "track") {
        pendingSwapMarble = { seat: hit.seat, marbleIdx: hit.marbleIdx };
        if (eventEl) eventEl.textContent = "🃏 الآن اضغط على حجر الخصم للتبديل بالجوكر!";
        drawBoard();
        return;
      }
      sendAction({
        type: "play",
        card_idx: selectedCardIdx,
        marble_idx: hit.marbleIdx,
        steps: Number(choice) || 11,
      });
      return;
    }

    sendAction({
      type: "play",
      card_idx: selectedCardIdx,
      marble_idx: hit.marbleIdx,
      steps: card.r === "A" ? aceSteps : undefined,
    });
  });

  if (burnBtn) {
    burnBtn.addEventListener("click", () => {
      if (selectedCardIdx === null) return;
      sendAction({ type: "burn", card_idx: selectedCardIdx });
    });
  }
  if (rematchBtn) {
    rematchBtn.addEventListener("click", () => sendAction({ type: "rematch" }));
  }

  renderAll();
  async function refreshRoomNow() {
    try {
      const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/state`);
      if (res.ok) { room = await res.json(); renderAll(); }
    } catch (_) {}
  }
  window.addEventListener("arcade-force-refresh", refreshRoomNow);
  setInterval(refreshRoomNow, 450);
})();
