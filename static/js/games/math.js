(function () {
  "use strict";

  let room = window.ARCADE_INIT;
  if (!room) return;

  const playersEl = document.getElementById("mt-players");
  const roundBadge = document.getElementById("mt-round-badge");
  const opModesBox = document.getElementById("mt-op-modes");
  const eventEl = document.getElementById("mt-event");
  const arenaEl = document.getElementById("mt-arena");
  const opPill = document.getElementById("mt-op-pill");
  const exprEl = document.getElementById("mt-expr");
  const optionsEl = document.getElementById("mt-options");
  const historyList = document.getElementById("mt-history-list");
  const rematchBtn = document.getElementById("mt-rematch-btn");
  const privBar = document.getElementById("mt-priv-bar");
  const privRevealBtn = document.getElementById("mt-priv-reveal-btn");
  const privSuperBtn = document.getElementById("mt-priv-super-btn");
  const waitBanner = document.getElementById("arcade-wait-banner");
  const waitCountEl = document.getElementById("wait-player-count");
  const fillBotsBtn = document.getElementById("btn-fill-bots");
  const copyBtn = document.getElementById("copy-room-code-btn");

  let lastHistLen = ((room.state || {}).history || []).length;
  let privRevealOn = false;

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

  function playAnswerBeep(ok) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = ok ? "triangle" : "sawtooth";
      osc.frequency.setValueAtTime(ok ? 640 : 220, ctx.currentTime);
      if (ok) osc.frequency.exponentialRampToValueAtTime(960, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.11, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.23);
    } catch (_) {}
  }

  function renderAll() {
    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const st = room.state || {};
    const scores = st.scores || [0, 0];
    const finished = st.winner_seat != null || !!st.is_draw;

    if (playersEl) {
      playersEl.innerHTML = room.players.map((p) => {
        const isTurn = room.status === "active" && !finished && st.turn_seat === p.seat;
        const badgeHtml = window.roleBadgeHtml ? window.roleBadgeHtml(p.role_badge, p.role_is_gold) : "";
        const bankPts = !p.is_bot && p.math_points != null ? ` <span class="badge badge-category">رصيد الضرب: ${p.math_points}</span>` : "";
        return `
          <div class="xo-p-pill ${isTurn ? "active" : ""}">
            ${p.seat === room.my_seat ? "👤" : (p.is_bot ? "🤖" : "👥")} ${esc(p.username)}${badgeHtml}
            <span class="badge badge-points">${scores[p.seat] ?? 0} نقطة</span>${bankPts}
          </div>
        `;
      }).join("");
    }

    const tc = Number(st.turn_count || 0);
    const mt = Number(st.max_turns || 20);
    if (roundBadge) {
      roundBadge.textContent = finished ? "🏁 انتهى التحدي" : `السؤال ${Math.min(mt, tc + 1)} / ${mt}`;
    }

    if (opModesBox) {
      const canSwitchOp = room.status === "active" && tc === 0 && !finished;
      opModesBox.querySelectorAll(".mt-op-btn").forEach((b) => {
        const active = b.dataset.op === (st.op_mode || "mix");
        b.classList.toggle("btn-primary", active);
        b.classList.toggle("btn-outline", !active);
        b.disabled = !canSwitchOp;
      });
    }

    if (eventEl) eventEl.textContent = st.last_event || "بانتظار بدء المباراة...";

    if (arenaEl) {
      arenaEl.classList.toggle("hidden", room.status !== "active" || finished);
    }

    const q = st.question || {};
    const isMyTurn = room.status === "active" && !finished && st.turn_seat === room.my_seat;
    const isPriv = !!(st.is_privileged && room.status === "active" && !finished);
    if (privBar) {
      privBar.classList.toggle("hidden", !isPriv);
    }
    if (privRevealBtn) {
      privRevealBtn.classList.toggle("is-active", privRevealOn);
      privRevealBtn.textContent = privRevealOn && q.priv_answer !== undefined
        ? `👁️ الناتج: ${q.priv_answer}`
        : "👁️ كشف الناتج";
    }
    if (privSuperBtn) {
      privSuperBtn.disabled = !isMyTurn;
    }
    if (opPill) {
      opPill.textContent = q.op === "div" ? "➗ مسألة قسمة" : "✖️ مسألة ضرب";
    }
    if (exprEl) {
      exprEl.textContent = q.expr || "---";
    }
    if (optionsEl) {
      const opts = q.options || [];
      optionsEl.innerHTML = opts.map((val, idx) => {
        const hintCls = privRevealOn && q.priv_correct_idx === idx ? " priv-hint" : "";
        return `
          <button type="button" class="math-opt-btn${hintCls}" data-idx="${idx}" ${isMyTurn ? "" : "disabled"}>
            ${val}
          </button>
        `;
      }).join("");
    }

    const hist = st.history || [];
    if (hist.length > lastHistLen) {
      const latest = hist[hist.length - 1];
      if (latest && latest.seat === room.my_seat) {
        playAnswerBeep(!!latest.is_ok);
      }
      lastHistLen = hist.length;
    }

    if (historyList) {
      if (!hist.length) {
        historyList.innerHTML = '<div class="muted small-note">لم تبدأ الإجابات بعد.</div>';
      } else {
        historyList.innerHTML = hist.slice().reverse().map((h) => `
          <div class="celeb-hist-row ${h.is_ok ? "is-yes" : "is-no"}">
            <span><strong>${esc(h.actor)}</strong>: <span dir="ltr" class="bold">${esc((h.expr || "").replace("?", String(h.correct)))}</span></span>
            <span class="badge ${h.is_ok ? "badge-ok" : "badge-err"}">${h.is_ok ? "✅ صحيح (+10)" : `❌ اخترت ${h.picked}`}</span>
          </div>
        `).join("");
      }
    }

    if (rematchBtn) {
      rematchBtn.classList.toggle("hidden", !(room.status === "active" && finished));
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
      return;
    }
    room = data;
    renderAll();
  }

  if (privRevealBtn) {
    privRevealBtn.addEventListener("click", () => {
      privRevealOn = !privRevealOn;
      renderAll();
    });
  }

  if (privSuperBtn) {
    privSuperBtn.addEventListener("click", () => {
      if (privSuperBtn.disabled) return;
      sendAction({ type: "priv_super_answer" });
    });
  }

  if (optionsEl) {
    optionsEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".math-opt-btn");
      if (!btn || btn.disabled) return;
      sendAction({ type: "answer", option_idx: Number(btn.dataset.idx) });
    });
  }

  if (opModesBox) {
    opModesBox.addEventListener("click", (e) => {
      const btn = e.target.closest(".mt-op-btn");
      if (!btn || btn.disabled) return;
      sendAction({ type: "set_op", op_mode: btn.dataset.op });
    });
  }

  if (rematchBtn) {
    rematchBtn.addEventListener("click", () => {
      lastHistLen = 0;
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
