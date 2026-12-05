(function () {
  "use strict";

  let room = window.ARCADE_INIT;
  if (!room) return;

  const playersEl = document.getElementById("mg-players");
  const eventEl = document.getElementById("mg-event");
  const privBar = document.getElementById("mg-priv-bar");
  const privSecret = document.getElementById("mg-priv-secret");
  const stageEl = document.getElementById("mg-stage");
  const rematchBtn = document.getElementById("mg-rematch-btn");
  const waitBanner = document.getElementById("arcade-wait-banner");
  const waitCountEl = document.getElementById("wait-player-count");
  const fillBotsBtn = document.getElementById("btn-fill-bots");
  const copyBtn = document.getElementById("copy-room-code-btn");

  let isBusy = false;
  let lastRenderKey = "";
  let defuseMode = false;
  const RPS_EMOJI = { rock: "🪨", paper: "📄", scissors: "✂️" };
  const RPS_NAME = { rock: "حجر", paper: "ورقة", scissors: "مقص" };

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
      if (res.ok) { room = await res.json(); renderAll(true); }
    });
  }

  function esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  async function sendAction(payload) {
    if (isBusy) return;
    isBusy = true;
    try {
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
      renderAll(true);
    } catch (_) {
      if (eventEl) eventEl.textContent = "⚠️ تعذر الاتصال بالسيرفر، حاول مرة أخرى.";
    } finally {
      isBusy = false;
    }
  }

  function renderPrivBar(gt, st, active, finished) {
    const show = !!(st.is_privileged && active && !finished);
    if (privBar) privBar.classList.toggle("hidden", !show);
    if (!show || !privBar) {
      if (privSecret) privSecret.classList.add("hidden");
      return;
    }
    const MAP = {
      rps: `<span class="priv-power-title">👑 قدرات المسؤول:</span>
            <button type="button" class="priv-power-btn" data-priv="priv_peek">👁️ كشف اختيار الخصم</button>
            <button type="button" class="priv-power-btn" data-priv="priv_win_round">⚡ فوز فوري بالجولة</button>`,
      connect4: `<span class="priv-power-title">👑 قدرات المسؤول:</span>
            <button type="button" class="priv-power-btn" data-priv="priv_bomb">💣 مسح قطعة خصم</button>
            <button type="button" class="priv-power-btn" data-priv="priv_extra_turn">⚡ استحواذ على الدور</button>`,
      memory: `<span class="priv-power-title">👑 قدرات المسؤول:</span>
            <button type="button" class="priv-power-btn" data-priv="priv_xray">👁️ كشف جميع البطاقات</button>`,
      mines: `<span class="priv-power-title">👑 قدرات المسؤول:</span>
            <button type="button" class="priv-power-btn" data-priv="priv_radar">📡 كشف مواقع الألغام</button>
            <button type="button" class="priv-power-btn ${defuseMode ? "is-active" : ""}" id="mg-defuse-toggle">${defuseMode ? "🛠️ اضغط على لغم لإلغائه!" : "🛠️ إلغاء لغم"}</button>`,
      quiz_duel: `<span class="priv-power-title">👑 قدرات المسؤول:</span>
            <button type="button" class="priv-power-btn" data-priv="priv_peek">👁️ كشف الجواب الصحيح</button>`,
    };
    privBar.innerHTML = MAP[gt] || "";

    if (privSecret) {
      if (gt === "rps" && st.priv_opp_pick) {
        privSecret.classList.remove("hidden");
        privSecret.textContent = `👁️ اختيار الخصم الآن: ${st.priv_opp_pick}`;
      } else if (gt === "quiz_duel" && st.priv_correct_idx !== null && st.priv_correct_idx !== undefined) {
        const opts = (st.question || {}).options || [];
        privSecret.classList.remove("hidden");
        privSecret.textContent = `👁️ الجواب الصحيح هو: «${opts[st.priv_correct_idx] || ""}»`;
      } else {
        privSecret.classList.add("hidden");
      }
    }
  }

  function renderAll(force) {
    const renderKey = JSON.stringify([room.status, room.players.length, room.state, defuseMode]);
    if (!force && renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const gt = room.game_type;
    const st = room.state || {};
    const active = room.status === "active";
    const finished = (st.winner_seat !== null && st.winner_seat !== undefined) || !!st.is_draw;

    if (playersEl) {
      const scores = st.scores || [];
      const hearts = st.hearts || [];
      playersEl.innerHTML = room.players.map((p) => {
        const isTurn = active && !finished && st.turn_seat === p.seat;
        const badge = window.roleBadgeHtml ? window.roleBadgeHtml(p.role_badge, p.role_is_gold) : "";
        const sc = scores[p.seat] !== undefined ? ` <span class="badge badge-points">${scores[p.seat]}</span>` : "";
        const hStr = gt === "mines" && hearts[p.seat] !== undefined
          ? ` <span class="mg-hearts">${"❤️".repeat(Math.max(0, hearts[p.seat]))}${"🖤".repeat(Math.max(0, 3 - hearts[p.seat]))}</span>`
          : "";
        return `<div class="xo-p-pill ${isTurn ? "active" : ""}">${p.seat === room.my_seat ? "👤" : (p.is_bot ? "🤖" : "👥")} ${esc(p.username)}${badge}${hStr}${sc}</div>`;
      }).join("");
    }

    if (eventEl) {
      if (active && finished) {
        if (st.is_draw) {
          eventEl.className = "flash flash-info";
          eventEl.textContent = "🤝 انتهت المباراة بالتعادل!";
        } else {
          const wp = room.players.find((p) => p.seat === st.winner_seat);
          const wname = wp ? wp.username : "اللاعب";
          eventEl.className = "flash flash-success";
          eventEl.textContent = `🏆 ${wname} فاز بالمباراة! 🎉`;
        }
      } else {
        eventEl.className = "flash flash-info";
        eventEl.textContent = st.last_event || "بانتظار اكتمال اللاعبين...";
      }
    }
    if (rematchBtn) rematchBtn.classList.toggle("hidden", !(active && finished));
    renderPrivBar(gt, st, active, finished);

    if (!stageEl || !active) return;

    if (gt === "rps") {
      const lr = st.last_round;
      let cinemaHtml = "";
      if (lr) {
        const p0 = lr.p0, p1 = lr.p1, w = lr.winner;
        const winMove = w === 0 ? p0 : (w === 1 ? p1 : null);
        const loseMove = w === 0 ? p1 : (w === 1 ? p0 : null);
        let battleClass = "rps-battle-draw";
        if (winMove === "scissors" && loseMove === "paper") battleClass = "rps-battle-cut";
        else if (winMove === "rock" && loseMove === "scissors") battleClass = "rps-battle-smash";
        else if (winMove === "paper" && loseMove === "rock") battleClass = "rps-battle-wrap";
        const dirClass = w === 0 ? "win-left" : (w === 1 ? "win-right" : "win-draw");

        const renderFighterIcon = (move, isLoser) => {
          const ico = RPS_EMOJI[move] || "❓";
          if (isLoser && battleClass === "rps-battle-cut") {
            return `<div class="rps-f-ico rps-split-wrap">
              <span class="rps-half rps-half-l">${ico}</span>
              <span class="rps-half rps-half-r">${ico}</span>
              <span class="rps-slash-line"></span>
            </div>`;
          }
          if (isLoser && battleClass === "rps-battle-smash") {
            return `<div class="rps-f-ico rps-shatter-wrap">
              <span class="rps-shard rps-shard-1">${ico}</span>
              <span class="rps-shard rps-shard-2">${ico}</span>
              <span class="rps-impact-boom">💥</span>
            </div>`;
          }
          if (isLoser && battleClass === "rps-battle-wrap") {
            return `<div class="rps-f-ico rps-crushed-rock">${ico}</div>`;
          }
          return `<div class="rps-f-ico">${ico}</div>`;
        };

        cinemaHtml = `
          <div class="rps-cinema-stage ${battleClass} ${dirClass}" data-seq="${lr.seq || 0}">
            <div class="rps-fighter rps-side-left ${w === 0 ? "is-win" : (w === 1 ? "is-lose" : "is-draw")}">
              ${renderFighterIcon(p0, w === 1)}
              <div class="rps-f-name">${esc(lr.p0_name)}</div>
              <div class="badge badge-category">${RPS_NAME[p0] || ""}</div>
            </div>
            <div class="rps-vs-clash">${w === null || w === undefined ? "⚡" : "💥"}</div>
            <div class="rps-fighter rps-side-right ${w === 1 ? "is-win" : (w === 0 ? "is-lose" : "is-draw")}">
              ${renderFighterIcon(p1, w === 0)}
              <div class="rps-f-name">${esc(lr.p1_name)}</div>
              <div class="badge badge-category">${RPS_NAME[p1] || ""}</div>
            </div>
          </div>
          <div class="rps-scene-caption">${esc(lr.scene || "")}</div>`;
      }
      stageEl.innerHTML = `
        ${cinemaHtml}
        <div class="mg-rps-grid">
          <button type="button" class="mg-big-btn ${st.my_pick === "rock" ? "is-picked" : ""}" data-act="pick" data-val="rock" ${finished ? "disabled" : ""}>🪨<span>حجر</span></button>
          <button type="button" class="mg-big-btn ${st.my_pick === "paper" ? "is-picked" : ""}" data-act="pick" data-val="paper" ${finished ? "disabled" : ""}>📄<span>ورقة</span></button>
          <button type="button" class="mg-big-btn ${st.my_pick === "scissors" ? "is-picked" : ""}" data-act="pick" data-val="scissors" ${finished ? "disabled" : ""}>✂️<span>مقص</span></button>
        </div>`;
    } else if (gt === "connect4") {
      const myTurn = !finished && st.turn_seat === room.my_seat;
      const board = st.board || Array(42).fill(null);
      stageEl.innerHTML = `
        ${myTurn ? '<div class="turn-now-pill">⚡ دورك الآن!</div>' : ""}
        <div class="mg-c4-cols" dir="ltr">${[0,1,2,3,4,5,6].map((c) => `<button type="button" class="btn btn-outline btn-sm" data-act="drop" data-col="${c}" ${myTurn ? "" : "disabled"}>⬇️</button>`).join("")}</div>
        <div class="mg-c4-grid" dir="ltr">${board.map((v, i) => `<div class="mg-c4-cell ${v === 0 ? "p0" : v === 1 ? "p1" : ""}" data-act="drop" data-col="${i % 7}">${v === 0 ? "🔴" : v === 1 ? "🟡" : ""}</div>`).join("")}</div>`;
    } else if (gt === "memory") {
      const myTurn = !finished && st.turn_seat === room.my_seat;
      const deck = st.visible_deck || Array(16).fill(null);
      const matched = st.matched || [];
      let gridEl = stageEl.querySelector(".mg-mem-grid");
      let turnEl = stageEl.querySelector(".turn-now-pill");
      if (!gridEl) {
        stageEl.innerHTML = `
          <div class="turn-now-pill ${myTurn ? "" : "hidden"}">⚡ دورك الآن!</div>
          <div class="mg-mem-grid" dir="ltr">${deck.map((_, i) => `
            <button type="button" class="mg-mem-card" data-act="flip" data-idx="${i}">
              <span class="mg-mem-inner">
                <span class="mg-mem-front">❓</span>
                <span class="mg-mem-back"></span>
              </span>
            </button>`).join("")}
          </div>`;
        gridEl = stageEl.querySelector(".mg-mem-grid");
        turnEl = stageEl.querySelector(".turn-now-pill");
      }
      if (turnEl) turnEl.classList.toggle("hidden", !myTurn);
      const cards = gridEl.querySelectorAll(".mg-mem-card");
      cards.forEach((btn, i) => {
        const emo = deck[i];
        const isOpen = !!emo;
        const isDone = !!matched[i];
        btn.classList.toggle("is-flipped", isOpen);
        btn.classList.toggle("is-done", isDone);
        btn.disabled = !myTurn || isDone;
        const back = btn.querySelector(".mg-mem-back");
        if (back && emo) back.textContent = emo;
      });
    } else if (gt === "mines") {
      const myTurn = !finished && st.turn_seat === room.my_seat;
      const opened = st.opened || Array(64).fill(false);
      const visMines = new Set(st.visible_mines || []);
      const hitMines = new Set(st.hit_mines || []);
      stageEl.innerHTML = `
        ${myTurn ? '<div class="turn-now-pill">⚡ دورك الآن!</div>' : ""}
        <div class="mg-mines-grid is-8x8" dir="ltr">${opened.map((op, i) => {
          const isHit = hitMines.has(i);
          const isWarn = !op && visMines.has(i);
          const ico = isHit ? "💥" : op ? "💎" : isWarn ? "💣" : "";
          const canClick = defuseMode ? isWarn : (myTurn && !op);
          return `<button type="button" class="mg-mine-cell ${op ? "is-open" : ""} ${isHit ? "is-boom" : ""} ${isWarn ? "is-warn" : ""}" data-act="${defuseMode ? "defuse" : "open"}" data-idx="${i}" ${canClick ? "" : "disabled"}>${ico}</button>`;
        }).join("")}</div>`;
    } else if (gt === "quiz_duel") {
      const q = st.question || {};
      const opts = q.options || [];
      const myWrong = (st.answered_wrong || [])[room.my_seat];
      stageEl.innerHTML = `
        <div class="card" style="max-width:600px; margin:0 auto; text-align:center;">
          <div class="badge badge-category" style="margin-bottom:0.5rem;">الجولة ${st.round || 1} — الأول إلى ${st.target || 5} نقاط</div>
          <h3 style="margin:0.4rem 0 0.85rem;">${esc(q.text || "")}</h3>
          <div class="mg-quiz-opts">${opts.map((o, idx) => `
            <button type="button" class="btn btn-outline mg-quiz-opt-btn ${st.priv_correct_idx === idx ? "priv-hint" : ""}" data-act="answer" data-opt="${idx}" ${(finished || myWrong) ? "disabled" : ""}>${esc(o)}</button>
          `).join("")}</div>
        </div>`;
    }
  }

  if (privBar) {
    privBar.addEventListener("click", (e) => {
      if (e.target.closest("#mg-defuse-toggle")) {
        defuseMode = !defuseMode;
        renderAll(true);
        return;
      }
      const btn = e.target.closest("[data-priv]");
      if (btn) sendAction({ type: btn.dataset.priv });
    });
  }

  if (stageEl) {
    stageEl.addEventListener("click", (e) => {
      const el = e.target.closest("[data-act]");
      if (!el || el.disabled) return;
      const act = el.dataset.act;
      if (act === "pick") sendAction({ type: "pick", choice: el.dataset.val });
      else if (act === "drop") sendAction({ type: "drop", col: Number(el.dataset.col) });
      else if (act === "flip") sendAction({ type: "flip", idx: Number(el.dataset.idx) });
      else if (act === "open") sendAction({ type: "open", idx: Number(el.dataset.idx) });
      else if (act === "defuse") {
        defuseMode = false;
        sendAction({ type: "priv_defuse", idx: Number(el.dataset.idx) });
      }
      else if (act === "answer") sendAction({ type: "answer", opt: Number(el.dataset.opt) });
    });
  }

  if (rematchBtn) rematchBtn.addEventListener("click", () => sendAction({ type: "rematch" }));

  renderAll(true);
  async function pollLoop() {
    if (!isBusy) {
      try {
        const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/state`);
        if (res.ok && !isBusy) {
          room = await res.json();
          renderAll(false);
        }
      } catch (_) {}
    }
    setTimeout(pollLoop, 1400);
  }
  setTimeout(pollLoop, 1400);
})();
