(function () {
  "use strict";

  let room = window.ARCADE_INIT;
  if (!room) return;

  const SUIT_SYM = { S: "♠", H: "♥", D: "♦", C: "♣" };
  const playersEl = document.getElementById("bl-players");
  const s0El = document.getElementById("bl-score0");
  const s1El = document.getElementById("bl-score1");
  const contractEl = document.getElementById("bl-contract");
  const flippedBox = document.getElementById("bl-flipped-box");
  const flippedCardEl = document.getElementById("bl-flipped-card");
  const trickBox = document.getElementById("bl-trick-box");
  const eventEl = document.getElementById("bl-event");
  const bidBar = document.getElementById("bl-bid-controls");
  const bidSun = document.getElementById("bl-bid-sun");
  const bidHokom = document.getElementById("bl-bid-hokom");
  const hokomSuitSel = document.getElementById("bl-hokom-suit");
  const bidPass = document.getElementById("bl-bid-pass");
  const rematchBtn = document.getElementById("bl-rematch-btn");
  const handEl = document.getElementById("bl-hand");
  const handCountEl = document.getElementById("bl-hand-count");
  const roundPtsEl = document.getElementById("bl-round-pts");
  const waitBanner = document.getElementById("arcade-wait-banner");
  const waitCountEl = document.getElementById("wait-player-count");
  const fillBotsBtn = document.getElementById("btn-fill-bots");
  const copyBtn = document.getElementById("copy-room-code-btn");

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

  function cardHtml(c, idxAttr) {
    if (window.CardArt) {
      return window.CardArt.renderCardHTML(c, { game: "baloot", attrs: idxAttr || "" });
    }
    const red = c.s === "H" || c.s === "D" ? "is-red" : "";
    return `
      <button type="button" class="play-card ${red}" ${idxAttr || ""}>
        <span class="pc-rank">${c.r}</span>
        <span class="pc-suit">${SUIT_SYM[c.s] || c.s}</span>
      </button>
    `;
  }

  function render() {
    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const st = room.state || {};
    const scores = st.team_scores || [0, 0];
    if (s0El) s0El.textContent = scores[0];
    if (s1El) s1El.textContent = scores[1];

    const tp = st.trick_points || [0, 0];
    if (roundPtsEl) roundPtsEl.textContent = `أبناط الصكة: فريق 1 (${tp[0]}) — فريق 2 (${tp[1]})`;

    if (contractEl) {
      if (st.phase === "bidding") {
        contractEl.textContent = `المزايدة (الدور ${st.bid_round || 1})`;
      } else if (st.contract_type === "sun") {
        contractEl.textContent = "☀️ اللعب: صن";
      } else if (st.contract_type === "hokom") {
        contractEl.textContent = `👑 اللعب: حكم (${SUIT_SYM[st.trump_suit] || ""})`;
      } else {
        contractEl.textContent = "بانتظار البدء";
      }
    }

    const counts = st.hand_counts || [];
    if (playersEl) {
      playersEl.innerHTML = room.players.map((p) => {
        const isTurn = room.status === "active" && st.turn_seat === p.seat && !st.winner_text;
        const team = p.seat % 2 === 0 ? "فريق 1" : "فريق 2";
        return `
          <div class="xo-p-pill ${isTurn ? 'active' : ''}">
            ${p.seat === room.my_seat ? '👤' : (p.is_bot ? '🤖' : '👥')} ${p.username}${window.roleBadgeHtml ? window.roleBadgeHtml(p.role_badge, p.role_is_gold) : ''}
            <small class="muted">(${team})</small>
            <span class="badge badge-points">${counts[p.seat] ?? 0}</span>
          </div>
        `;
      }).join("");
    }

    if (flippedBox && flippedCardEl) {
      const showFlipped = room.status === "active" && st.phase === "bidding" && st.flipped_card;
      flippedBox.classList.toggle("hidden", !showFlipped);
      if (showFlipped) flippedCardEl.innerHTML = cardHtml(st.flipped_card);
    }

    if (trickBox) {
      const trick = st.trick || [];
      trickBox.innerHTML = trick.map((t) => {
        const pname = room.players[t.seat] ? room.players[t.seat].username : "";
        return `<div class="trick-slot">${cardHtml(t.card)}<span class="muted small-note">${pname}</span></div>`;
      }).join("");
    }

    if (eventEl) eventEl.textContent = st.winner_text || st.last_event || "بانتظار اكتمال اللاعبين...";

    const isMyTurn = room.status === "active" && !st.winner_text && st.turn_seat === room.my_seat;
    if (bidBar) {
      bidBar.classList.toggle("hidden", !(isMyTurn && st.phase === "bidding"));
      if (hokomSuitSel) hokomSuitSel.classList.toggle("hidden", st.bid_round !== 2);
    }
    if (rematchBtn) rematchBtn.classList.toggle("hidden", !(room.status === "active" && !!st.winner_text));

    const hand = st.my_hand || [];
    if (handCountEl) handCountEl.textContent = hand.length;
    if (handEl) {
      handEl.innerHTML = hand.map((c, idx) => cardHtml(c, `data-idx="${idx}"`)).join("");
    }
  }

  async function sendAction(payload) {
    const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "حركة غير مسموحة.");
      return;
    }
    room = data;
    render();
  }

  if (bidSun) bidSun.addEventListener("click", () => sendAction({ type: "bid", kind: "sun" }));
  if (bidPass) bidPass.addEventListener("click", () => sendAction({ type: "bid", kind: "pass" }));
  if (bidHokom) {
    bidHokom.addEventListener("click", () => {
      const st = room.state || {};
      const suit = st.bid_round === 2 && hokomSuitSel ? hokomSuitSel.value : (st.flipped_card ? st.flipped_card.s : "S");
      sendAction({ type: "bid", kind: "hokom", suit });
    });
  }
  if (rematchBtn) rematchBtn.addEventListener("click", () => sendAction({ type: "rematch" }));

  if (handEl) {
    handEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".play-card[data-idx]");
      if (!btn) return;
      const st = room.state || {};
      if (room.status !== "active" || st.phase !== "playing" || st.turn_seat !== room.my_seat) return;
      sendAction({ type: "play_card", card_idx: Number(btn.dataset.idx) });
    });
  }

  render();
  async function refreshRoomNow() {
    try {
      const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/state`);
      if (res.ok) { room = await res.json(); render(); }
    } catch (_) {}
  }
  window.addEventListener("arcade-force-refresh", refreshRoomNow);
  setInterval(refreshRoomNow, 450);
})();
