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

  let reactState = "idle"; // idle | waiting | go
  let reactTimer = null;
  let reactGoAt = 0;
  let isBusy = false;
  let lastRenderKey = "";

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
            <button type="button" class="priv-power-btn" data-priv="priv_radar">📡 كشف مواقع الألغام</button>`,
      reaction: `<span class="priv-power-title">👑 قدرات المسؤول:</span>
            <button type="button" class="priv-power-btn" data-priv="priv_boost">⚡ زمن فائق (15ms)</button>`,
      wordle: `<span class="priv-power-title">👑 قدرات المسؤول:</span>
            <button type="button" class="priv-power-btn" data-priv="priv_peek">👁️ كشف الكلمة السرية</button>`,
      dice: `<span class="priv-power-title">👑 قدرات المسؤول:</span>
            <button type="button" class="priv-power-btn" data-priv="priv_lucky">🎯 نرد محظوظ (6 + 6)</button>`,
    };
    privBar.innerHTML = MAP[gt] || "";

    if (privSecret) {
      if (gt === "rps" && st.priv_opp_pick) {
        privSecret.classList.remove("hidden");
        privSecret.textContent = `👁️ اختيار الخصم الآن: ${st.priv_opp_pick}`;
      } else if (gt === "wordle" && st.priv_secret) {
        privSecret.classList.remove("hidden");
        privSecret.textContent = `👁️ الكلمة السرية هي: «${st.priv_secret}»`;
      } else {
        privSecret.classList.add("hidden");
      }
    }
  }

  function renderAll(force) {
    const renderKey = JSON.stringify([room.status, room.players.length, room.state, reactState]);
    if (!force && renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const gt = room.game_type;
    const st = room.state || {};
    const active = room.status === "active";
    const finished = st.winner_seat !== null && st.winner_seat !== undefined || !!st.is_draw;

    if (playersEl) {
      const scores = st.scores || [];
      playersEl.innerHTML = room.players.map((p) => {
        const isTurn = active && !finished && st.turn_seat === p.seat;
        const badge = window.roleBadgeHtml ? window.roleBadgeHtml(p.role_badge, p.role_is_gold) : "";
        const sc = scores[p.seat] !== undefined ? ` <span class="badge badge-points">${scores[p.seat]}</span>` : "";
        return `<div class="xo-p-pill ${isTurn ? "active" : ""}">${p.seat === room.my_seat ? "👤" : (p.is_bot ? "🤖" : "👥")} ${esc(p.username)}${badge}${sc}</div>`;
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
      stageEl.innerHTML = `
        <div class="mg-rps-grid">
          <button type="button" class="mg-big-btn ${st.my_pick === "rock" ? "is-picked" : ""}" data-act="pick" data-val="rock" ${finished ? "disabled" : ""}>🪨<span>حجر</span></button>
          <button type="button" class="mg-big-btn ${st.my_pick === "paper" ? "is-picked" : ""}" data-act="pick" data-val="paper" ${finished ? "disabled" : ""}>📄<span>ورقة</span></button>
          <button type="button" class="mg-big-btn ${st.my_pick === "scissors" ? "is-picked" : ""}" data-act="pick" data-val="scissors" ${finished ? "disabled" : ""}>✂️<span>مقص</span></button>
        </div>`;
    } else if (gt === "connect4") {
      const myTurn = !finished && st.turn_seat === room.my_seat;
      const board = st.board || Array(42).fill(null);
      stageEl.innerHTML = `
        <div class="mg-c4-cols" dir="ltr">${[0,1,2,3,4,5,6].map((c) => `<button type="button" class="btn btn-outline btn-sm" data-act="drop" data-col="${c}" ${myTurn ? "" : "disabled"}>⬇️</button>`).join("")}</div>
        <div class="mg-c4-grid" dir="ltr">${board.map((v, i) => `<div class="mg-c4-cell ${v === 0 ? "p0" : v === 1 ? "p1" : ""}" data-act="drop" data-col="${i % 7}">${v === 0 ? "🔴" : v === 1 ? "🟡" : ""}</div>`).join("")}</div>`;
    } else if (gt === "memory") {
      const myTurn = !finished && st.turn_seat === room.my_seat;
      const deck = st.visible_deck || Array(16).fill(null);
      const matched = st.matched || [];
      stageEl.innerHTML = `
        <div class="mg-mem-grid" dir="ltr">${deck.map((emo, i) => `
          <button type="button" class="mg-mem-card ${emo ? "is-open" : ""} ${matched[i] ? "is-done" : ""}" data-act="flip" data-idx="${i}" ${(!myTurn || matched[i]) ? "disabled" : ""}>${emo || "❓"}</button>`).join("")}
        </div>`;
    } else if (gt === "mines") {
      const myTurn = !finished && st.turn_seat === room.my_seat;
      const opened = st.opened || Array(25).fill(false);
      const visMines = new Set(st.visible_mines || []);
      const hitMines = new Set(st.hit_mines || []);
      stageEl.innerHTML = `
        <div class="mg-mines-grid" dir="ltr">${opened.map((op, i) => {
          const isHit = hitMines.has(i);
          const isWarn = !op && visMines.has(i);
          const ico = isHit ? "💥" : op ? "💎" : isWarn ? "⚠️" : "";
          return `<button type="button" class="mg-mine-cell ${op ? "is-open" : ""} ${isHit ? "is-boom" : ""} ${isWarn ? "is-warn" : ""}" data-act="open" data-idx="${i}" ${(!myTurn || op) ? "disabled" : ""}>${ico}</button>`;
        }).join("")}</div>`;
    } else if (gt === "reaction") {
      const cls = reactState === "go" ? "is-go" : reactState === "waiting" ? "is-wait" : "";
      const txt = reactState === "go" ? "⚡ اضغط الآن!" : reactState === "waiting" ? "⏳ استعد..." : "▶️ اضغط للبدء (الجولة " + (st.round || 1) + "/5)";
      stageEl.innerHTML = `<button type="button" id="mg-react-btn" class="mg-react-box ${cls}" ${finished ? "disabled" : ""}>${txt}</button>`;
    } else if (gt === "wordle") {
      const guesses = st.my_guesses || [];
      const rowsHtml = guesses.map((g) => `<div class="mg-wordle-row">${g.word.split("").map((ch, i) => `<span class="mg-w-tile is-${g.colors[i]}">${esc(ch)}</span>`).join("")}</div>`).join("");
      stageEl.innerHTML = `
        <div class="mg-wordle-board">${rowsHtml || '<div class="muted small-note">اكتب كلمة عربية من 5 حروف للبدء...</div>'}</div>
        ${finished ? "" : `<form id="mg-wordle-form" class="inline-form" style="justify-content:center; margin-top:0.75rem;">
          <input type="text" id="mg-wordle-input" maxlength="5" minlength="5" placeholder="كلمة من 5 حروف" required style="max-width:220px; text-align:center; font-weight:800;">
          <button type="submit" class="btn btn-primary btn-sm">تخمين ⬅</button>
        </form>`}`;
    } else if (gt === "dice") {
      const myTurn = !finished && st.turn_seat === room.my_seat;
      const d = st.last_dice || [0, 0];
      stageEl.innerHTML = `
        <div class="mg-dice-box">
          <div class="mg-dice-vals">🎲 ${d[0] || "?"} &nbsp; • &nbsp; 🎲 ${d[1] || "?"}</div>
          <div class="badge badge-points" style="font-size:1rem;">نقاط الجولة الحالية: ${st.round_pts || 0}</div>
          <div class="inline-form" style="justify-content:center; margin-top:0.85rem;">
            <button type="button" class="btn btn-primary" data-act="roll" ${myTurn ? "" : "disabled"}>🎲 رمي النرد</button>
            <button type="button" class="btn btn-outline" data-act="hold" ${(myTurn && (st.round_pts || 0) > 0) ? "" : "disabled"}>🏦 تثبيت النقاط</button>
          </div>
        </div>`;
    }
  }

  if (privBar) {
    privBar.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-priv]");
      if (btn) sendAction({ type: btn.dataset.priv });
    });
  }

  if (stageEl) {
    stageEl.addEventListener("click", (e) => {
      const reactBtn = e.target.closest("#mg-react-btn");
      if (reactBtn) {
        if (reactState === "idle") {
          reactState = "waiting";
          renderAll();
          reactTimer = setTimeout(() => {
            reactState = "go";
            reactGoAt = performance.now();
            renderAll();
          }, 1200 + Math.random() * 2000);
        } else if (reactState === "go") {
          const ms = Math.round(performance.now() - reactGoAt);
          reactState = "idle";
          sendAction({ type: "tap", ms });
        } else if (reactState === "waiting") {
          clearTimeout(reactTimer);
          reactState = "idle";
          sendAction({ type: "tap", ms: 999 });
        }
        return;
      }
      const el = e.target.closest("[data-act]");
      if (!el || el.disabled) return;
      const act = el.dataset.act;
      if (act === "pick") sendAction({ type: "pick", choice: el.dataset.val });
      else if (act === "drop") sendAction({ type: "drop", col: Number(el.dataset.col) });
      else if (act === "flip") sendAction({ type: "flip", idx: Number(el.dataset.idx) });
      else if (act === "open") sendAction({ type: "open", idx: Number(el.dataset.idx) });
      else if (act === "roll" || act === "hold") sendAction({ type: act });
    });
    stageEl.addEventListener("submit", (e) => {
      if (e.target.id === "mg-wordle-form") {
        e.preventDefault();
        const inp = document.getElementById("mg-wordle-input");
        if (inp && inp.value.trim().length === 5) {
          sendAction({ type: "guess", word: inp.value.trim() });
        }
      }
    });
  }

  if (rematchBtn) rematchBtn.addEventListener("click", () => sendAction({ type: "rematch" }));

  renderAll(true);
  async function pollLoop() {
    if (!isBusy && !(room.game_type === "reaction" && reactState !== "idle")) {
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
