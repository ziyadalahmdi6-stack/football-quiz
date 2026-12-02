(function () {
  "use strict";

  let room = window.ARCADE_INIT;
  if (!room) return;

  const SUIT_SYM = { S: "♠", H: "♥", D: "♦", C: "♣" };
  const playersEl = document.getElementById("liars-players");
  const pileEl = document.getElementById("liars-pile-count");
  const rankEl = document.getElementById("liars-rank-badge");
  const eventEl = document.getElementById("liars-event");
  const handEl = document.getElementById("liars-hand");
  const handCountEl = document.getElementById("liars-hand-count");
  const claimSel = document.getElementById("liars-claim-rank");
  const playBtn = document.getElementById("liars-play-btn");
  const callBtn = document.getElementById("liars-call-btn");
  const acceptBtn = document.getElementById("liars-accept-btn");
  const rematchBtn = document.getElementById("liars-rematch-btn");
  const waitBanner = document.getElementById("arcade-wait-banner");
  const waitCountEl = document.getElementById("wait-player-count");
  const fillBotsBtn = document.getElementById("btn-fill-bots");
  const copyBtn = document.getElementById("copy-room-code-btn");
  const wheelCanvas = document.getElementById("liars-wheel-canvas");
  const tableCardsEl = document.getElementById("liars-table-cards");
  const tableCaptionEl = document.getElementById("liars-table-last-caption");
  const ziadHackBtn = document.getElementById("liars-ziad-hack-btn");
  const ziadPeekEl = document.getElementById("liars-ziad-hands-peek");

  let selectedIndices = new Set();
  let ziadHackOn = false;
  let lastRoundId = null;
  let wheelAngle = 0;
  let wheelAnimRaf = null;

  const WHEEL_SLICES = ["A", "K", "Q", "J"];
  const WHEEL_COLORS = ["#f59e0b", "#10b981", "#0284c7", "#e11d48"];

  function drawWheel(angle) {
    if (!wheelCanvas) return;
    const ctx = wheelCanvas.getContext("2d");
    const cx = wheelCanvas.width / 2;
    const cy = wheelCanvas.height / 2;
    const rad = cx - 5;
    const sliceArc = (Math.PI * 2) / WHEEL_SLICES.length;
    ctx.clearRect(0, 0, wheelCanvas.width, wheelCanvas.height);

    for (let i = 0; i < WHEEL_SLICES.length; i++) {
      const a0 = angle + i * sliceArc;
      const a1 = a0 + sliceArc;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, rad, a0, a1);
      ctx.closePath();
      ctx.fillStyle = WHEEL_COLORS[i];
      ctx.fill();
      ctx.strokeStyle = "#0b1726";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a0 + sliceArc / 2);
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 20px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(WHEEL_SLICES[i], rad * 0.6, 0);
      ctx.restore();
    }

    // Center hub
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function spinWheelToRank(rank) {
    if (!wheelCanvas || !rank) return;
    const idx = WHEEL_SLICES.indexOf(rank);
    if (idx === -1) {
      drawWheel(wheelAngle);
      return;
    }
    if (wheelAnimRaf) cancelAnimationFrame(wheelAnimRaf);
    const sliceArc = (Math.PI * 2) / WHEEL_SLICES.length;
    const stopAngleBase = -Math.PI / 2 - (idx + 0.5) * sliceArc;
    const startAngle = wheelAngle;
    const normCurrent = ((startAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const normStop = ((stopAngleBase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let delta = normStop - normCurrent;
    if (delta <= 0) delta += Math.PI * 2;
    const targetAngle = startAngle + delta + Math.PI * 2 * 4;
    const started = performance.now();
    const DUR = 1200;

    function tick(now) {
      const t = Math.min(1, (now - started) / DUR);
      const ease = 1 - Math.pow(1 - t, 3);
      wheelAngle = startAngle + (targetAngle - startAngle) * ease;
      drawWheel(wheelAngle);
      if (t < 1) {
        wheelAnimRaf = requestAnimationFrame(tick);
      } else {
        wheelAnimRaf = null;
      }
    }
    wheelAnimRaf = requestAnimationFrame(tick);
  }

  if (ziadHackBtn) {
    ziadHackBtn.addEventListener("click", () => {
      ziadHackOn = !ziadHackOn;
      ziadHackBtn.classList.toggle("is-active", ziadHackOn);
      ziadHackBtn.textContent = ziadHackOn
        ? "👁️ كشف الأوراق: مفعّل (مكشوف)"
        : "👁️ كشف الأوراق";
      render();
    });
  }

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
      if (res.ok) { room = await res.json(); selectedIndices.clear(); render(); }
    });
  }

  function render() {
    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const st = room.state || {};
    const counts = st.hand_counts || [];

    if (playersEl) {
      const losers = new Set(st.losers || []);
      playersEl.innerHTML = room.players.map((p) => {
        const isTurn = room.status === "active" && st.turn_seat === p.seat && st.winner_seat == null;
        const isMe = p.seat === room.my_seat;
        const isLoser = losers.has(p.seat);
        return `
          <div class="xo-p-pill ${isTurn ? 'active' : ''} ${isLoser ? 'is-loser' : ''}">
            ${isMe ? '👤' : (p.is_bot ? '🤖' : '👥')} ${p.username}${window.roleBadgeHtml ? window.roleBadgeHtml(p.role_badge, p.role_is_gold) : ''}
            ${isLoser ? '<span class="badge badge-err">❌ خسران</span>' : ''}
            <span class="badge badge-points">${counts[p.seat] ?? 0} ورقة</span>
          </div>
        `;
      }).join("");
    }

    if (pileEl) pileEl.textContent = st.pile_count || 0;
    const targetRank = st.current_rank || st.wheel_rank || "A";
    if (rankEl) {
      rankEl.textContent = st.current_rank
        ? `الرقم المطلوب حالياً: «${st.current_rank}»`
        : "الرقم المطلوب: يحدده اللاعب الحالي";
    }
    if (st.round_id && st.round_id !== lastRoundId) {
      lastRoundId = st.round_id;
      spinWheelToRank(st.wheel_rank || targetRank);
    } else if (!wheelAnimRaf) {
      drawWheel(wheelAngle);
    }

    // Render cards visibly thrown onto the table
    const lp = st.last_play;
    const hack = st.ziad_hack && ziadHackOn ? st.ziad_hack : null;
    if (tableCardsEl) {
      const totalPile = st.pile_count || 0;
      if (totalPile === 0 && !lp) {
        tableCardsEl.innerHTML = '<div class="muted small-note">الطاولة فارغة — ارمِ أول ورقة لتنحط هنا</div>';
      } else {
        const lastCount = lp ? lp.count : 0;
        const olderCount = Math.max(0, totalPile - lastCount);
        let html = "";
        if (olderCount > 0) {
          html += `<div class="liars-old-stack" title="${olderCount} أوراق سابقة على الطاولة">🂠 × ${olderCount}</div>`;
        }
        if (lp && lastCount > 0) {
          const revealCards = hack && Array.isArray(hack.last_cards) ? hack.last_cards : [];
          for (let i = 0; i < lastCount; i++) {
            const rot = ((i - (lastCount - 1) / 2) * 8).toFixed(1);
            const rc = revealCards[i];
            if (rc) {
              const isMatch = rc.r === (lp.claimed_rank || targetRank);
              if (window.CardArt) {
                html += window.CardArt.renderCardHTML(rc, {
                  asDiv: true,
                  tagClass: "liars-table-card is-revealed",
                  extraClass: isMatch ? "hack-ok" : "hack-lie",
                  hint: isMatch ? "صادق" : "كذب",
                  style: `transform: rotate(${rot}deg);`,
                });
              } else {
                const red = rc.s === "H" || rc.s === "D" ? "is-red" : "";
                html += `
                  <div class="liars-table-card is-revealed ${red} ${isMatch ? 'hack-ok' : 'hack-lie'}" style="transform: rotate(${rot}deg);">
                    <span class="pc-rank">${rc.r}</span>
                    <span class="pc-suit">${SUIT_SYM[rc.s] || rc.s}</span>
                  </div>
                `;
              }
            } else {
              html += `<div class="liars-table-card is-facedown" style="transform: rotate(${rot}deg);">🂠</div>`;
            }
          }
        }
        tableCardsEl.innerHTML = html;
      }
    }
    if (tableCaptionEl) {
      if (lp) {
        const actor = room.players[lp.seat] ? room.players[lp.seat].username : "لاعب";
        let hackBadge = "";
        if (hack && Array.isArray(hack.last_cards) && hack.last_cards.length > 0) {
          const allMatch = hack.last_cards.every((c) => c.r === (lp.claimed_rank || targetRank));
          hackBadge = allMatch
            ? ' <span class="badge badge-ok">👁️ صادق!</span>'
            : ' <span class="badge badge-err">👁️ كذاب!</span>';
        }
        tableCaptionEl.innerHTML = `وضع <strong>${actor}</strong> ${lp.count} ورقة على الطاولة (يدّعي «${lp.claimed_rank}»)${hackBadge}`;
      } else {
        tableCaptionEl.textContent = `🎡 بداية جديدة — الرقم المطلوب: «${targetRank}»`;
      }
    }
    if (ziadPeekEl) {
      if (hack && Array.isArray(hack.all_hands)) {
        ziadPeekEl.classList.remove("hidden");
        ziadPeekEl.innerHTML = hack.all_hands
          .filter((h) => h.seat !== room.my_seat)
          .map((h) => {
            const pname = room.players[h.seat] ? room.players[h.seat].username : `لاعب ${h.seat + 1}`;
            const cardsStr = h.cards.map((c) => `${c.r}${SUIT_SYM[c.s] || c.s}`).join(" ");
            return `<div><strong>${pname}:</strong> <span dir="ltr">${cardsStr || "—"}</span></div>`;
          })
          .join("");
      } else {
        ziadPeekEl.classList.add("hidden");
      }
    }
    if (eventEl) eventEl.textContent = st.last_event || "بانتظار بدء الجولة...";

    const hand = st.my_hand || [];
    if (handCountEl) handCountEl.textContent = hand.length;

    // Clean stale selected indices
    selectedIndices = new Set([...selectedIndices].filter((i) => i < hand.length));

    if (handEl) {
      handEl.innerHTML = hand.map((c, idx) => {
        if (window.CardArt) {
          return window.CardArt.renderCardHTML(c, {
            game: "liars",
            selected: selectedIndices.has(idx),
            attrs: `data-idx="${idx}"`,
          });
        }
        const red = c.s === "H" || c.s === "D" ? "is-red" : "";
        const sel = selectedIndices.has(idx) ? "selected" : "";
        return `
          <button type="button" class="play-card ${red} ${sel}" data-idx="${idx}">
            <span class="pc-rank">${c.r}</span>
            <span class="pc-suit">${SUIT_SYM[c.s] || c.s}</span>
          </button>
        `;
      }).join("");
    }

    const isMyTurn = room.status === "active" && st.winner_seat == null && st.turn_seat === room.my_seat;
    if (claimSel) {
      if (st.current_rank) {
        claimSel.value = st.current_rank;
        claimSel.disabled = true;
      } else {
        claimSel.disabled = !isMyTurn;
      }
    }
    if (playBtn) playBtn.disabled = !isMyTurn || selectedIndices.size === 0 || selectedIndices.size > 4;

    const canCallLiar =
      room.status === "active" &&
      st.winner_seat == null &&
      st.last_play &&
      st.last_play.seat !== room.my_seat &&
      room.my_seat !== null;
    if (callBtn) callBtn.disabled = !canCallLiar;

    if (acceptBtn) {
      const showAccept = canCallLiar && st.last_play_emptied;
      acceptBtn.classList.toggle("hidden", !showAccept);
    }
    if (rematchBtn) {
      rematchBtn.classList.toggle("hidden", !(room.status === "active" && st.winner_seat !== null && st.winner_seat !== undefined));
    }
  }

  if (handEl) {
    handEl.addEventListener("click", (e) => {
      const cardBtn = e.target.closest(".play-card");
      if (!cardBtn) return;
      const idx = Number(cardBtn.dataset.idx);
      if (selectedIndices.has(idx)) selectedIndices.delete(idx);
      else if (selectedIndices.size < 4) selectedIndices.add(idx);
      render();
    });
  }

  async function sendAction(payload) {
    const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "تعذر تنفيذ الإجراء.");
      return;
    }
    room = data;
    selectedIndices.clear();
    render();
  }

  if (playBtn) {
    playBtn.addEventListener("click", () => {
      sendAction({
        type: "play",
        card_indices: Array.from(selectedIndices),
        claimed_rank: claimSel ? claimSel.value : "A",
      });
    });
  }
  if (callBtn) callBtn.addEventListener("click", () => sendAction({ type: "call_liar" }));
  if (acceptBtn) acceptBtn.addEventListener("click", () => sendAction({ type: "pass_accept" }));
  if (rematchBtn) rematchBtn.addEventListener("click", () => sendAction({ type: "rematch" }));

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
