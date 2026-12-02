(function () {
  "use strict";
  let room = window.ARCADE_INIT;
  if (!room) return;

  const gridEl = document.getElementById("xo-grid");
  const statusEl = document.getElementById("xo-status-pill");
  const playersBar = document.getElementById("xo-players-bar");
  const rematchBtn = document.getElementById("xo-rematch-btn");
  const privBar = document.getElementById("xo-priv-bar");
  const privStealBtn = document.getElementById("xo-priv-steal-btn");
  const waitBanner = document.getElementById("arcade-wait-banner");
  const waitCountEl = document.getElementById("wait-player-count");
  const fillBotsBtn = document.getElementById("btn-fill-bots");
  const copyBtn = document.getElementById("copy-room-code-btn");

  let stealMode = false;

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
      if (res.ok) { room = await res.json(); render(); }
    });
  }

  function render() {
    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const st = room.state || {};
    const scores = st.scores || [0, 0];
    const p0 = room.players[0] ? `${room.players[0].username}${window.roleBadgeHtml ? window.roleBadgeHtml(room.players[0].role_badge, room.players[0].role_is_gold) : ""}` : "اللاعب 1";
    const p1 = room.players[1] ? `${room.players[1].username}${window.roleBadgeHtml ? window.roleBadgeHtml(room.players[1].role_badge, room.players[1].role_is_gold) : ""}` : "بانتظار...";

    if (playersBar) {
      playersBar.innerHTML = `
        <div class="xo-p-pill ${st.turn_seat === 0 && room.status === 'active' ? 'active' : ''}">❌ ${p0} <strong>(${scores[0]})</strong></div>
        <div class="xo-p-pill ${st.turn_seat === 1 && room.status === 'active' ? 'active' : ''}">⭕ ${p1} <strong>(${scores[1]})</strong></div>
      `;
    }

    const board = st.board || Array(9).fill("");
    const winLine = st.win_line || [];
    const myMark = room.my_seat === 0 ? "X" : "O";
    const oppMark = room.my_seat === 0 ? "O" : "X";
    const canAct = room.status === "active" && st.winner_seat === null && !st.is_draw && st.turn_seat === room.my_seat;
    const isPriv = !!(st.is_privileged && room.status === "active" && st.winner_seat === null && !st.is_draw);
    if (!isPriv || !canAct) stealMode = false;
    if (privBar) privBar.classList.toggle("hidden", !isPriv);
    if (privStealBtn) {
      privStealBtn.disabled = !canAct || !board.some((c) => c === oppMark);
      privStealBtn.classList.toggle("is-active", stealMode);
      privStealBtn.textContent = stealMode ? "👑 اختر خانة الخصم لقلبها..." : "👑 قلب خانة للخصم";
    }

    const cells = gridEl.querySelectorAll(".xo-cell");
    cells.forEach((btn, idx) => {
      const val = board[idx] || "";
      btn.textContent = val === "X" ? "✕" : val === "O" ? "◯" : "";
      btn.classList.toggle("is-x", val === "X");
      btn.classList.toggle("is-o", val === "O");
      btn.classList.toggle("is-win", winLine.includes(idx));
      const isStealTarget = stealMode && canAct && val === oppMark;
      btn.classList.toggle("is-steal-target", isStealTarget);
      btn.disabled = !canAct || (stealMode ? val !== oppMark : !!val);
    });

    if (room.status === "waiting") {
      statusEl.textContent = "⏳ بانتظار انضمام الخصم...";
    } else if (st.winner_seat !== null && st.winner_seat !== undefined) {
      const wName = room.players[st.winner_seat] ? room.players[st.winner_seat].username : "";
      statusEl.textContent = `🏆 فاز ${wName}!`;
    } else if (st.is_draw) {
      statusEl.textContent = "🤝 تعادل!";
    } else {
      const turnName = room.players[st.turn_seat] ? room.players[st.turn_seat].username : "";
      statusEl.textContent = st.turn_seat === room.my_seat ? "🟢 دورك الآن" : `⚪ دور ${turnName}`;
    }

    if (rematchBtn) {
      const over = room.status === "active" && (st.winner_seat !== null || st.is_draw);
      rematchBtn.classList.toggle("hidden", !over);
    }
  }

  if (privStealBtn) {
    privStealBtn.addEventListener("click", () => {
      if (privStealBtn.disabled) return;
      stealMode = !stealMode;
      render();
    });
  }

  gridEl.addEventListener("click", async (e) => {
    const btn = e.target.closest(".xo-cell");
    if (!btn || btn.disabled) return;
    const cell = Number(btn.dataset.cell);
    const actType = stealMode ? "priv_steal" : "move";
    stealMode = false;
    const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: actType, cell }),
    });
    if (res.ok) { room = await res.json(); render(); }
  });

  if (rematchBtn) {
    rematchBtn.addEventListener("click", async () => {
      const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "rematch" }),
      });
      if (res.ok) { room = await res.json(); render(); }
    });
  }

  render();
  setInterval(async () => {
    try {
      const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/state`);
      if (res.ok) { room = await res.json(); render(); }
    } catch (_) {}
  }, 450);
})();
