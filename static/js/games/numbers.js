(function () {
  "use strict";

  let room = window.ARCADE_INIT;
  if (!room) return;

  const playersEl = document.getElementById("nm-players");
  const eventEl = document.getElementById("nm-event");
  const pickSection = document.getElementById("nm-pick-section");
  const pickInput = document.getElementById("nm-pick-input");
  const pickBtn = document.getElementById("nm-pick-btn");
  const pickRandomBtn = document.getElementById("nm-pick-random-btn");
  const playSection = document.getElementById("nm-play-section");
  const mySecretVal = document.getElementById("nm-my-secret-val");
  const oppSecretVal = document.getElementById("nm-opp-secret-val");
  const revealBtn = document.getElementById("nm-reveal-btn");
  const guessControls = document.getElementById("nm-guess-controls");
  const rangeBanner = document.getElementById("nm-range-banner");
  const guessInput = document.getElementById("nm-guess-input");
  const guessBtn = document.getElementById("nm-guess-btn");
  const gridEl = document.getElementById("nm-grid");
  const historyList = document.getElementById("nm-history-list");
  const rematchBtn = document.getElementById("nm-rematch-btn");
  const waitBanner = document.getElementById("arcade-wait-banner");
  const waitCountEl = document.getElementById("wait-player-count");
  const fillBotsBtn = document.getElementById("btn-fill-bots");
  const copyBtn = document.getElementById("copy-room-code-btn");

  let revealedOn = false;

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

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildGrid(low, high, myGuessedSet, isMyTurn) {
    if (!gridEl) return;
    const cells = [];
    for (let n = 1; n <= 100; n++) {
      const elim = n < low || n > high || myGuessedSet.has(n);
      const cls = `nm-cell${elim ? " is-eliminated" : ""}`;
      const dis = !isMyTurn || elim ? " disabled" : "";
      cells.push(`<button type="button" class="${cls}" data-num="${n}"${dis}>${n}</button>`);
    }
    gridEl.innerHTML = cells.join("");
  }

  function renderAll() {
    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const st = room.state || {};
    const picked = st.picked || [false, false];

    if (playersEl) {
      playersEl.innerHTML = room.players.map((p) => {
        const isTurn = room.status === "active" && st.phase === "playing" && st.turn_seat === p.seat && st.winner_seat == null;
        const statusLbl = picked[p.seat] ? "✅ اختار رقمه" : "⏳ يختار...";
        return `
          <div class="xo-p-pill ${isTurn ? "active" : ""}">
            ${p.seat === room.my_seat ? "👤" : (p.is_bot ? "🤖" : "👥")} ${esc(p.username)}${window.roleBadgeHtml ? window.roleBadgeHtml(p.role_badge, p.role_is_gold) : ""}
            <span class="badge ${picked[p.seat] ? "badge-ok" : "badge-category"}">${statusLbl}</span>
          </div>
        `;
      }).join("");
    }

    if (eventEl) eventEl.textContent = st.last_event || "بانتظار اكتمال اللاعبين...";

    const canPick = room.status === "active" && st.phase === "picking" && room.my_seat in { 0: 1, 1: 1 } && !picked[room.my_seat];
    if (pickSection) pickSection.classList.toggle("hidden", !canPick);

    const showPlay = room.status === "active" && (st.phase === "playing" || st.phase === "finished" || picked[room.my_seat]);
    if (playSection) playSection.classList.toggle("hidden", !showPlay);

    if (mySecretVal) {
      mySecretVal.textContent = st.my_secret != null ? st.my_secret : "--";
    }

    const canReveal = !!(st.priv_can_reveal && st.priv_opp_secret != null);
    if (revealBtn) {
      revealBtn.classList.toggle("hidden", !(canReveal && st.winner_seat == null));
      revealBtn.classList.toggle("is-active", revealedOn);
      revealBtn.textContent = revealedOn ? "🙈 إخفاء الرقم" : "👁️ كشف الرقم";
    }

    if (oppSecretVal) {
      if (st.opp_secret != null) {
        oppSecretVal.innerHTML = `<span class="num-revealed">${st.opp_secret}</span>`;
      } else if (canReveal && revealedOn && st.priv_opp_secret != null) {
        oppSecretVal.innerHTML = `<span class="num-revealed">${st.priv_opp_secret}</span><div class="badge badge-points" style="font-size:0.7rem; margin-top:0.25rem;">👁️ كشف خاص</div>`;
      } else if (picked[1 - (room.my_seat ?? 0)]) {
        oppSecretVal.textContent = "🔐؟";
      } else {
        oppSecretVal.textContent = "⏳";
      }
    }

    const isMyTurn = room.status === "active" && st.phase === "playing" && st.winner_seat == null && st.turn_seat === room.my_seat;
    if (guessControls) {
      guessControls.classList.toggle("hidden", st.phase !== "playing" || st.winner_seat != null);
    }
    if (guessBtn) guessBtn.disabled = !isMyTurn;
    if (guessInput) guessInput.disabled = !isMyTurn;

    const mySeat = room.my_seat in { 0: 1, 1: 1 } ? room.my_seat : 0;
    const myBounds = (st.bounds && st.bounds[mySeat]) || [1, 100];
    const low = Number(myBounds[0] || 1);
    const high = Number(myBounds[1] || 100);
    if (rangeBanner) {
      rangeBanner.textContent = `🎯 النطاق المتبقي لرقم خصمك: من ${low} إلى ${high}`;
    }

    const hist = st.history || [];
    const myGuessedSet = new Set(hist.filter((h) => h.seat === mySeat).map((h) => Number(h.guess)));
    buildGrid(low, high, myGuessedSet, isMyTurn);

    if (historyList) {
      if (!hist.length) {
        historyList.innerHTML = '<div class="muted small-note">لم تبدأ التخمينات بعد.</div>';
      } else {
        historyList.innerHTML = hist.slice().reverse().map((h) => {
          const isWin = h.hint === "exact";
          const cls = isWin ? "is-win" : (h.hint === "higher" ? "is-yes" : "is-no");
          const bCls = isWin ? "badge-ok" : "badge-category";
          return `
            <div class="celeb-hist-row ${cls}">
              <span><strong>${esc(h.actor)}</strong> خمّن الرقم <strong>${h.guess}</strong></span>
              <span class="badge ${bCls}">${esc(h.hint_ar)}</span>
            </div>
          `;
        }).join("");
      }
    }

    if (rematchBtn) {
      rematchBtn.classList.toggle("hidden", !(room.status === "active" && st.winner_seat != null));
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
      if (eventEl && data.error) eventEl.textContent = `⚠️ ${data.error}`;
      return false;
    }
    room = data;
    renderAll();
    return true;
  }

  if (pickBtn) {
    pickBtn.addEventListener("click", async () => {
      const val = parseInt(pickInput?.value || "", 10);
      if (await sendAction({ type: "pick", number: val })) {
        if (pickInput) pickInput.value = "";
      }
    });
  }
  if (pickInput) {
    pickInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); pickBtn?.click(); }
    });
  }
  if (pickRandomBtn) {
    pickRandomBtn.addEventListener("click", () => {
      const rnd = Math.floor(Math.random() * 100) + 1;
      if (pickInput) pickInput.value = rnd;
      sendAction({ type: "pick", number: rnd });
    });
  }

  async function submitGuess(n) {
    const val = parseInt(n, 10);
    if (await sendAction({ type: "guess", number: val })) {
      if (guessInput) guessInput.value = "";
    }
  }

  if (guessBtn) {
    guessBtn.addEventListener("click", () => submitGuess(guessInput?.value || ""));
  }
  if (guessInput) {
    guessInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); submitGuess(guessInput.value); }
    });
  }
  if (gridEl) {
    gridEl.addEventListener("click", (e) => {
      const cell = e.target.closest(".nm-cell");
      if (!cell || cell.disabled) return;
      submitGuess(cell.dataset.num);
    });
  }

  if (revealBtn) {
    revealBtn.addEventListener("click", () => {
      revealedOn = !revealedOn;
      renderAll();
    });
  }

  if (rematchBtn) {
    rematchBtn.addEventListener("click", () => {
      revealedOn = false;
      sendAction({ type: "rematch" });
    });
  }

  renderAll();
  setInterval(async () => {
    try {
      const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/state`);
      if (res.ok) {
        room = await res.json();
        renderAll();
      }
    } catch (_) {}
  }, 600);
})();
