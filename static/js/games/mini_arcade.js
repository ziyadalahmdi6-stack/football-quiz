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

  function formatCash(val) {
    const num = Number(val || 0);
    if (num >= 1000000000) return `${(num / 1000000000).toFixed(num % 1000000000 === 0 ? 0 : 1)} مليار$`;
    return `${num.toLocaleString("en-US")}$`;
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
      auction: `<span class="priv-power-title">👑 قدرات المسؤول:</span>
            <button type="button" class="priv-power-btn" data-priv="priv_peek">👁️ كشف القيمة الحقيقية</button>
            <button type="button" class="priv-power-btn" data-priv="priv_add_1000">💵 +1,000$ (سري)</button>
            <button type="button" class="priv-power-btn" data-priv="priv_add_billion">💰 +مليار$ (سري)</button>`,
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
      } else if (gt === "auction" && (st.priv_true_value !== null && st.priv_true_value !== undefined || st.my_secret_cash)) {
        const parts = [];
        if (st.my_secret_cash) parts.push(`🤫 رصيدك السري الفعلي: ${formatCash(st.my_secret_cash)} (المعروض للخصوم طبيعي!)`);
        if (st.priv_true_value !== null && st.priv_true_value !== undefined) parts.push(`👁️ قيمة القطعة بالسوق: ${st.priv_true_value}$`);
        privSecret.classList.remove("hidden");
        privSecret.textContent = parts.join(" • ");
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
      const budgets = st.budgets || [];
      const passed = st.passed || [];
      playersEl.innerHTML = room.players.map((p) => {
        const isTurn = active && !finished && st.turn_seat === p.seat;
        const badge = window.roleBadgeHtml ? window.roleBadgeHtml(p.role_badge, p.role_is_gold) : "";
        let sc = "";
        if (gt === "auction") {
          const bCash = budgets[p.seat] !== undefined ? budgets[p.seat] : 100;
          const bVal = scores[p.seat] !== undefined ? scores[p.seat] : 0;
          const pTag = passed[p.seat] ? ' <span class="badge badge-warn">روح ⏭️</span>' : "";
          sc = ` <span class="badge badge-ok">💵 ${formatCash(bCash)}</span> <span class="badge badge-points">🏆 ${bVal}$</span>${pTag}`;
        } else {
          sc = scores[p.seat] !== undefined ? ` <span class="badge badge-points">${scores[p.seat]}</span>` : "";
        }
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
    } else if (gt === "auction") {
      function renderStreetCarSvg(p, bySlot, empty) {
        const paint = bySlot.paint;
        const wheels = bySlot.wheels;
        const spoiler = bySlot.spoiler;
        const lights = bySlot.lights;
        const engine = bySlot.engine;

        let bodyGrad = "#475569";
        let roofGrad = "#334155";
        let carGlow = "";
        if (paint) {
          if (paint.tier === "pro") {
            bodyGrad = "url(#carGoldGrad)"; roofGrad = "#f59e0b";
            carGlow = '<ellipse cx="180" cy="178" rx="125" ry="12" fill="rgba(250,204,21,0.22)"/>';
          } else if (paint.tier === "mid") {
            bodyGrad = "url(#carBlueGrad)"; roofGrad = "#0284c7";
          } else if (paint.tier === "basic") {
            bodyGrad = "#e2e8f0"; roofGrad = "#cbd5e1";
          } else {
            bodyGrad = "#64748b"; roofGrad = "#475569";
          }
        }

        const rimColor = wheels ? (wheels.tier === "pro" ? "#facc15" : (wheels.tier === "mid" ? "#38bdf8" : "#cbd5e1")) : "#64748b";
        const caliperColor = (wheels && wheels.tier === "pro") ? "#ef4444" : "#334155";

        let underglow = "";
        let headlightBeam = "";
        if (lights) {
          headlightBeam = `<polygon points="282,146 360,126 360,174 282,158" fill="${lights.tier === "pro" ? "rgba(56,189,248,0.28)" : "rgba(254,240,138,0.22)"}"/>`;
          if (lights.tier === "pro") {
            underglow = `<ellipse cx="180" cy="176" rx="115" ry="9" fill="#22d3ee" opacity="0.55"/>
              <ellipse cx="180" cy="176" rx="85" ry="6" fill="#e879f9" opacity="0.55"/>`;
          }
        }

        let spoilerSvg = "";
        if (spoiler) {
          if (spoiler.tier === "pro") {
            spoilerSvg = `<path d="M56,125 L40,98 L72,102 L68,125 Z" fill="#0f172a" stroke="#facc15" stroke-width="2"/>
              <rect x="34" y="95" width="44" height="6" rx="2" fill="#1e293b" stroke="#facc15" stroke-width="1.5"/>`;
          } else if (spoiler.tier === "mid") {
            spoilerSvg = `<polygon points="56,126 48,108 70,110 66,126" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
              <rect x="44" y="106" width="32" height="5" rx="2" fill="#334155"/>`;
          } else {
            spoilerSvg = `<rect x="52" y="118" width="22" height="5" rx="2" fill="#94a3b8"/>`;
          }
        }

        let engineSvg = "";
        if (engine) {
          if (engine.tier === "pro") {
            engineSvg = `<polygon points="48,158 10,152 24,162 12,168 48,164" fill="#38bdf8"/>
              <polygon points="48,159 22,158 26,163 48,162" fill="#fde047"/>
              <rect x="206" y="114" width="28" height="10" rx="3" fill="#0f172a" stroke="#facc15" stroke-width="1.5"/>`;
          } else if (engine.tier === "mid") {
            engineSvg = `<polygon points="48,158 22,154 28,163 48,163" fill="#f97316" opacity="0.85"/>
              <circle cx="54" cy="161" r="4" fill="#cbd5e1"/><circle cx="62" cy="161" r="4" fill="#cbd5e1"/>`;
          } else {
            engineSvg = `<rect x="49" y="158" width="12" height="5" rx="2" fill="#94a3b8"/>`;
          }
        }

        return `<svg class="auc-room-svg" viewBox="0 0 360 230" role="img" aria-label="سيارة ${esc(p.username)} في الشارع">
          <defs>
            <linearGradient id="carSkyGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#020617"/><stop offset="100%" stop-color="#1e1b4b"/></linearGradient>
            <linearGradient id="carBlueGrad" x1="0" y1="0" x2="1" y2="0.4"><stop offset="0%" stop-color="#0369a1"/><stop offset="50%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#0284c7"/></linearGradient>
            <linearGradient id="carGoldGrad" x1="0" y1="0" x2="1" y2="0.4"><stop offset="0%" stop-color="#b45309"/><stop offset="50%" stop-color="#facc15"/><stop offset="100%" stop-color="#a855f7"/></linearGradient>
          </defs>
          <!-- Night Sky + City Skyline -->
          <rect width="360" height="145" fill="url(#carSkyGrad)"/>
          <polygon points="0,145 0,92 32,92 32,70 68,70 68,104 95,104 95,60 135,60 135,98 175,98 175,78 215,78 215,108 255,108 255,64 298,64 298,95 360,95 360,145" fill="#0f172a"/>
          <!-- Streetlights -->
          <line x1="60" y1="145" x2="60" y2="52" stroke="#475569" stroke-width="3"/><circle cx="68" cy="54" r="5" fill="#fde047"/>
          <line x1="300" y1="145" x2="300" y2="52" stroke="#475569" stroke-width="3"/><circle cx="292" cy="54" r="5" fill="#fde047"/>
          <!-- Asphalt Street & Lane Markings -->
          <rect y="145" width="360" height="85" fill="#1e293b"/>
          <rect y="145" width="360" height="5" fill="#64748b"/>
          <line x1="15" y1="195" x2="75" y2="195" stroke="#facc15" stroke-width="4" stroke-dasharray="36 24"/>
          <line x1="95" y1="195" x2="345" y2="195" stroke="#facc15" stroke-width="4" stroke-dasharray="36 24"/>
          ${carGlow}
          ${underglow}
          ${headlightBeam}
          ${spoilerSvg}
          ${engineSvg}
          <!-- Sleek Sports Coupe Silhouette -->
          <path d="M56,158 L62,130 L108,125 L148,96 L230,96 L268,126 L304,136 L308,158 Z" fill="${bodyGrad}" stroke="#0f172a" stroke-width="2"/>
          <path d="M120,124 L152,101 L222,101 L252,124 Z" fill="#0f172a" stroke="${roofGrad}" stroke-width="1.5" opacity="0.88"/>
          <line x1="184" y1="101" x2="184" y2="124" stroke="#334155" stroke-width="2"/>
          <!-- Headlight & Taillight -->
          <polygon points="288,136 306,140 304,148 286,145" fill="${lights ? "#7dd3fc" : "#fef08a"}"/>
          <rect x="57" y="136" width="12" height="7" rx="2" fill="#ef4444"/>
          <!-- Front & Rear Wheels -->
          <circle cx="110" cy="160" r="21" fill="#020617" stroke="#334155" stroke-width="3"/>
          <circle cx="110" cy="160" r="13" fill="none" stroke="${rimColor}" stroke-width="3"/>
          <circle cx="110" cy="160" r="5" fill="${caliperColor}"/>
          <circle cx="255" cy="160" r="21" fill="#020617" stroke="#334155" stroke-width="3"/>
          <circle cx="255" cy="160" r="13" fill="none" stroke="${rimColor}" stroke-width="3"/>
          <circle cx="255" cy="160" r="5" fill="${caliperColor}"/>
          ${empty ? '<rect x="65" y="34" width="230" height="28" rx="14" fill="rgba(15,23,42,0.82)" stroke="#64748b"/><text x="180" y="53" text-anchor="middle" fill="#cbd5e1" font-size="12" font-weight="700">سيارة عادية في الشارع — ابدأ التعديل!</text>' : ""}
        </svg>`;
      }

      function renderApartmentSvg(p, bySlot, empty) {
        const carpet = bySlot.carpet;
        const bed = bySlot.bed;
        const sofa = bySlot.sofa;
        const tv = bySlot.tv;
        const ac = bySlot.ac;

        let interior = "";
        if (carpet) {
          const rugCol = carpet.tier === "pro" ? "#be185d" : (carpet.tier === "mid" ? "#0f766e" : "#78350f");
          interior += `<polygon points="78,195 282,195 316,222 44,222" fill="${rugCol}" stroke="#fde68a" stroke-width="1.5" opacity="0.9"/>`;
          if (carpet.tier === "pro") {
            interior += `<line x1="180" y1="0" x2="180" y2="26" stroke="#facc15" stroke-width="2"/>
              <ellipse cx="180" cy="34" rx="22" ry="9" fill="#fef08a" stroke="#facc15" stroke-width="2"/>`;
          }
        }
        if (ac) {
          if (ac.tier === "pro" || ac.tier === "mid") {
            interior += `<rect x="218" y="42" width="84" height="24" rx="6" fill="#f8fafc" stroke="#38bdf8" stroke-width="2"/>
              <line x1="226" y1="58" x2="294" y2="58" stroke="#0ea5e9" stroke-width="2"/>`;
            if (ac.tier === "pro") {
              interior += `<path d="M235,70 Q242,80 235,88 M260,70 Q267,80 260,88 M282,70 Q289,80 282,88" fill="none" stroke="#7dd3fc" stroke-width="2"/>`;
            }
          } else {
            interior += `<line x1="315" y1="145" x2="315" y2="185" stroke="#94a3b8" stroke-width="3"/>
              <circle cx="315" cy="135" r="14" fill="rgba(56,189,248,0.2)" stroke="#cbd5e1" stroke-width="2"/>`;
          }
        }
        if (tv) {
          const tvW = tv.tier === "pro" ? 96 : (tv.tier === "mid" ? 78 : 56);
          const tvX = 248 - tvW / 2;
          interior += `<rect x="${tvX}" y="84" width="${tvW}" height="46" rx="4" fill="#020617" stroke="${tv.tier === "pro" ? "#38bdf8" : "#64748b"}" stroke-width="2.5"/>
            <rect x="${tvX + 4}" y="88" width="${tvW - 8}" height="38" fill="${tv.tier === "pro" ? "#0284c7" : "#1e293b"}" opacity="0.55"/>`;
          if (tv.tier === "pro") {
            interior += `<rect x="${tvX + 10}" y="134" width="${tvW - 20}" height="7" rx="3" fill="#0f172a" stroke="#facc15" stroke-width="1"/>`;
          }
        }
        if (bed) {
          const bedFrame = bed.tier === "pro" ? "#4c1d95" : (bed.tier === "mid" ? "#1e3a8a" : "#78350f");
          const sheetCol = bed.tier === "pro" ? "#facc15" : (bed.tier === "mid" ? "#38bdf8" : "#cbd5e1");
          interior += `<rect x="28" y="132" width="126" height="58" rx="6" fill="${bedFrame}" stroke="#1e293b" stroke-width="2"/>
            <rect x="34" y="148" width="114" height="36" rx="4" fill="${sheetCol}"/>
            <rect x="36" y="138" width="34" height="14" rx="4" fill="#ffffff"/>
            <rect x="76" y="138" width="34" height="14" rx="4" fill="#ffffff"/>`;
        }
        if (sofa) {
          const sofaCol = sofa.tier === "pro" ? "#9f1239" : (sofa.tier === "mid" ? "#0284c7" : "#64748b");
          interior += `<rect x="196" y="146" width="114" height="44" rx="8" fill="${sofaCol}" stroke="#0f172a" stroke-width="2"/>
            <rect x="206" y="164" width="94" height="20" rx="4" fill="rgba(255,255,255,0.18)"/>`;
          if (sofa.tier === "pro") {
            interior += `<ellipse cx="253" cy="202" rx="34" ry="9" fill="#f8fafc" stroke="#facc15" stroke-width="2"/>`;
          }
        }

        return `<svg class="auc-room-svg" viewBox="0 0 360 230" role="img" aria-label="شقة ${esc(p.username)}">
          <defs>
            <linearGradient id="aptWallL" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#334155"/><stop offset="100%" stop-color="#1e293b"/></linearGradient>
            <linearGradient id="aptWallR" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/></linearGradient>
          </defs>
          <!-- Warm Modern Apartment Corner -->
          <polygon points="0,0 180,22 180,165 0,206" fill="url(#aptWallL)"/>
          <polygon points="180,22 360,0 360,206 180,165" fill="url(#aptWallR)"/>
          <polygon points="0,206 180,165 360,206 360,230 0,230" fill="#7c5338"/>
          <line x1="180" y1="22" x2="180" y2="165" stroke="#475569" stroke-width="2"/>
          <!-- Apartment Window -->
          <polygon points="48,54 128,46 128,118 48,128" fill="#020617" stroke="#94a3b8" stroke-width="3"/>
          <circle cx="72" cy="72" r="7" fill="#fef08a" opacity="0.8"/>
          <circle cx="105" cy="84" r="1.5" fill="#fff"/><circle cx="92" cy="64" r="1.5" fill="#fff"/>
          ${interior}
          ${empty ? '<rect x="78" y="106" width="204" height="28" rx="14" fill="rgba(15,23,42,0.84)" stroke="#64748b"/><text x="180" y="124" text-anchor="middle" fill="#cbd5e1" font-size="12" font-weight="700">شقة فارغة تماماً — ابدأ التأثيث!</text>' : ""}
        </svg>`;
      }

      function renderSetupCornerSvg(p, bySlot, empty) {
        const decor = bySlot.decor;
        const desk = bySlot.desk;
        const mon = bySlot.monitor;
        const pc = bySlot.pc_tower;
        const per = bySlot.peripherals;
        const chair = bySlot.chair;

        let interior = "";
        if (decor) {
          if (decor.tier === "junk") {
            interior += `<line x1="180" y1="0" x2="180" y2="30" stroke="#94a3b8" stroke-width="2"/><circle cx="180" cy="36" r="9" fill="#fde047"/>`;
          } else if (decor.tier === "pro") {
            interior += `<polyline points="22,36 180,20 338,36" fill="none" stroke="#22d3ee" stroke-width="4" stroke-linecap="round"/>
              <polyline points="22,36 180,20 338,36" fill="none" stroke="#e879f9" stroke-width="2" stroke-dasharray="12 8"/>
              <polygon points="56,52 72,44 88,52 88,68 72,76 56,68" fill="#a855f7" opacity="0.7" stroke="#e879f9" stroke-width="1.5"/>
              <polygon points="274,48 290,40 306,48 306,64 290,72 274,64" fill="#0ea5e9" opacity="0.7" stroke="#22d3ee" stroke-width="1.5"/>`;
          } else {
            interior += `<rect x="44" y="48" width="42" height="30" rx="4" fill="#334155" stroke="#94a3b8" stroke-width="1.5"/>`;
          }
        }
        if (desk) {
          if (desk.tier === "junk") {
            interior += `<polygon points="88,128 272,128 286,144 74,144" fill="#b45309" stroke="#78350f" stroke-width="2"/>
              <rect x="78" y="144" width="204" height="46" rx="2" fill="#92400e" stroke="#78350f" stroke-width="2"/>
              <line x1="145" y1="144" x2="145" y2="190" stroke="#f59e0b" stroke-width="2" stroke-dasharray="6 4"/>`;
          } else if (desk.tier === "pro") {
            interior += `<polygon points="62,126 298,126 312,142 48,142" fill="#0f172a" stroke="#22d3ee" stroke-width="2.5"/>
              <rect x="52" y="142" width="256" height="8" rx="2" fill="#1e293b"/>
              <rect x="70" y="150" width="12" height="44" fill="#020617" stroke="#38bdf8" stroke-width="1.2"/>
              <rect x="278" y="150" width="12" height="44" fill="#020617" stroke="#a855f7" stroke-width="1.2"/>`;
          } else {
            interior += `<rect x="68" y="128" width="224" height="13" rx="3" fill="${desk.tier === "mid" ? "#cbd5e1" : "#92400e"}" stroke="#475569" stroke-width="1.5"/>
              <rect x="82" y="141" width="10" height="48" fill="#475569"/><rect x="268" y="141" width="10" height="48" fill="#475569"/>`;
          }
        }
        if (mon) {
          if (mon.tier === "junk") {
            interior += `<rect x="148" y="80" width="60" height="44" rx="6" fill="#94a3b8" stroke="#475569" stroke-width="2"/>
              <rect x="155" y="86" width="42" height="30" rx="4" fill="#0f172a"/>`;
          } else if (mon.tier === "pro") {
            interior += `<rect x="118" y="72" width="114" height="52" rx="6" fill="#020617" stroke="#22d3ee" stroke-width="2.5"/>
              <rect x="124" y="77" width="102" height="42" rx="3" fill="url(#setupScreenGrad)"/>
              <polygon points="168,124 182,124 188,131 162,131" fill="#38bdf8"/>`;
          } else {
            interior += `<rect x="142" y="82" width="72" height="42" rx="4" fill="#0f172a" stroke="#64748b" stroke-width="2"/>
              <rect x="146" y="86" width="64" height="34" fill="#0284c7" opacity="0.4"/>
              <rect x="172" y="124" width="12" height="6" fill="#64748b"/>`;
          }
        }
        if (pc) {
          if (pc.tier === "pro") {
            interior += `<rect x="248" y="78" width="40" height="52" rx="4" fill="#090d16" stroke="#a855f7" stroke-width="2"/>
              <circle cx="268" cy="95" r="7" fill="#22d3ee" opacity="0.88"/>
              <circle cx="268" cy="114" r="7" fill="#e879f9" opacity="0.88"/>`;
          } else if (pc.tier === "mid") {
            interior += `<rect x="250" y="84" width="34" height="46" rx="4" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
              <line x1="256" y1="94" x2="278" y2="94" stroke="#38bdf8" stroke-width="2"/>`;
          } else {
            interior += `<rect x="250" y="88" width="32" height="42" rx="2" fill="#cbd5e1" stroke="#64748b" stroke-width="1.5"/>`;
          }
        }
        if (per) {
          const pCol = per.tier === "pro" ? "#facc15" : (per.tier === "mid" ? "#38bdf8" : "#94a3b8");
          interior += `<rect x="142" y="132" width="54" height="8" rx="2" fill="#1e293b" stroke="${pCol}" stroke-width="1.5"/>
            <rect x="204" y="132" width="14" height="8" rx="3" fill="${pCol}"/>`;
          if (per.tier === "pro") {
            interior += `<path d="M98,128 C98,113 114,113 114,128" fill="none" stroke="#34d399" stroke-width="3"/>`;
          }
        }
        if (chair) {
          if (chair.tier === "junk" || chair.tier === "basic") {
            interior += `<rect x="156" y="156" width="44" height="24" rx="4" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.5"/>
              <rect x="152" y="178" width="52" height="8" rx="2" fill="#cbd5e1"/>
              <line x1="158" y1="186" x2="156" y2="210" stroke="#94a3b8" stroke-width="3"/>
              <line x1="198" y1="186" x2="200" y2="210" stroke="#94a3b8" stroke-width="3"/>`;
          } else {
            const chStroke = chair.tier === "pro" ? "#ef4444" : "#38bdf8";
            interior += `<rect x="152" y="142" width="52" height="42" rx="10" fill="#0f172a" stroke="${chStroke}" stroke-width="2.5"/>
              <rect x="146" y="178" width="64" height="12" rx="5" fill="#1e293b" stroke="${chStroke}" stroke-width="2"/>
              <line x1="178" y1="190" x2="178" y2="208" stroke="#64748b" stroke-width="5"/>
              <line x1="154" y1="208" x2="202" y2="208" stroke="#94a3b8" stroke-width="3.5" stroke-linecap="round"/>`;
          }
        }

        return `<svg class="auc-room-svg" viewBox="0 0 360 230" role="img" aria-label="غرفة ${esc(p.username)}">
          <defs>
            <linearGradient id="setupScreenGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0ea5e9"/><stop offset="100%" stop-color="#a855f7"/></linearGradient>
          </defs>
          <!-- Empty Dark Gaming Room Corner -->
          <polygon points="0,0 180,22 180,165 0,206" fill="#1e293b"/>
          <polygon points="180,22 360,0 360,206 180,165" fill="#17253b"/>
          <polygon points="0,206 180,165 360,206 360,230 0,230" fill="#3b2f26"/>
          <line x1="180" y1="22" x2="180" y2="165" stroke="#334155" stroke-width="2"/>
          <line x1="0" y1="206" x2="180" y2="165" stroke="#475569" stroke-width="2"/>
          <line x1="180" y1="165" x2="360" y2="206" stroke="#475569" stroke-width="2"/>
          ${interior}
          ${empty ? '<rect x="78" y="106" width="204" height="28" rx="14" fill="rgba(15,23,42,0.84)" stroke="#64748b"/><text x="180" y="124" text-anchor="middle" fill="#cbd5e1" font-size="12" font-weight="700">زاوية غرفة فارغة — نبدأ بالطاولة!</text>' : ""}
        </svg>`;
      }

      function renderAuctionRoomCard(p, items, cash, score, isMe, isTurn, category, banner) {
        const bySlot = {};
        items.forEach((it) => { if (it.slot) bySlot[it.slot] = it; });
        const empty = items.length === 0;

        let sceneHtml = "";
        if (category === "cars") {
          sceneHtml = renderStreetCarSvg(p, bySlot, empty);
        } else if (category === "houses") {
          sceneHtml = renderApartmentSvg(p, bySlot, empty);
        } else if (category === "pc") {
          sceneHtml = renderSetupCornerSvg(p, bySlot, empty);
        } else {
          const showroomBadges = items.slice(0, 6).map((it) =>
            `<span class="auc-showroom-badge ${it.is_free ? "is-free" : ""}">${it.icon || "🎁"}</span>`
          ).join("");
          sceneHtml = `<div class="auc-room-stage auc-showroom-stage">
            <div class="auc-showroom-items">${showroomBadges}</div>
            ${empty ? '<div class="auc-room-empty-pill">صالة عرض فارغة — ابدأ المزايدة!</div>' : ""}
          </div>`;
        }

        let floatTag = "";
        if (banner && banner.seat === p.seat) {
          let fText = "";
          if (banner.kind === "bid") fText = `🔥 زايد +${banner.amount}$!`;
          else if (banner.kind === "pass") fText = "⏭️ روح!";
          else if (banner.kind === "sold") fText = `🔨 اشترى بـ ${banner.total}$!`;
          if (fText) floatTag = `<div class="auc-room-float-tag is-${esc(banner.kind)}" data-seq="${banner.seq || 0}">${fText}</div>`;
        }

        const chipsHtml = items.length
          ? items.map((it) => `<span class="auc-won-chip ${it.is_free ? "is-free" : ""}">${it.icon} ${esc(it.name)} (${it.is_free ? "🎁 مجاني" : `${it.paid}$`} | قيمة ${it.value}$)</span>`).join("")
          : '<span class="muted small-note">لا توجد مقتنيات بعد</span>';

        return `
          <div class="card auc-room-box ${isTurn ? "is-turn" : ""} ${isMe ? "is-mine" : ""}">
            <div class="auc-room-head">
              <strong>${isMe ? "👤" : (p.is_bot ? "🤖" : "👥")} ${esc(p.username)}</strong>
              <div>
                <span class="badge badge-ok">💵 ${formatCash(cash)}</span>
                <span class="badge badge-points">🏆 ${score}$</span>
              </div>
            </div>
            <div class="auc-scene-wrap">
              ${sceneHtml}
              ${floatTag}
            </div>
            <div class="auc-room-chips">${chipsHtml}</div>
          </div>`;
      }

      const phase = st.phase || "pick_category";
      if (phase === "pick_category") {
        stageEl.innerHTML = `
          <div class="card auc-stage-card">
            <h2 style="margin-bottom:0.35rem;">🔨 اختر نوع المزاد اليوم!</h2>
            <p class="muted small-note" style="margin-bottom:0.9rem;">تبدأ بمبلغ <strong>100$</strong> — كل جولة تطلع قطعة عشوائية (عادية أو متوسطة أو فاخرة)، والخاسر يأخذ هدية عشوائية!</p>
            <div class="auc-cat-grid">
              <button type="button" class="auc-cat-card" data-act="auction_cat" data-cat="pc">
                <span class="auc-cat-ico">🖥️</span>
                <strong>سيت أب قيمنق كامل</strong>
                <span class="muted small-note">غرفة فارغة تبدأ بالطاولة ثم الكرسي والشاشة والبي سي!</span>
              </button>
              <button type="button" class="auc-cat-card" data-act="auction_cat" data-cat="cars">
                <span class="auc-cat-ico">🏎️</span>
                <strong>تعديل سيارة في الشارع</strong>
                <span class="muted small-note">سيارة بالشارع تركّب لها جنوط وبوية وجناح وأنوار ومحرك!</span>
              </button>
              <button type="button" class="auc-cat-card" data-act="auction_cat" data-cat="houses">
                <span class="auc-cat-ico">🏢</span>
                <strong>تأثيث شقة كاملة</strong>
                <span class="muted small-note">شقة فارغة تشتري لها سرير وكنب وشاشة ومكيف وسجادة!</span>
              </button>
              <button type="button" class="auc-cat-card" data-act="auction_cat" data-cat="mixed">
                <span class="auc-cat-ico">🎁</span>
                <strong>مزاد مختلط</strong>
                <span class="muted small-note">تشكيلة عشوائية من السيت أب والسيارات والشقة!</span>
              </button>
            </div>
          </div>`;
      } else {
        const curItem = st.current_item;
        const myTurn = !finished && st.turn_seat === room.my_seat && !(st.passed || [])[room.my_seat];
        const myBudget = (st.budgets || [])[room.my_seat] ?? 100;
        const curBid = st.current_bid || 0;
        const hb = st.highest_bidder;
        const hbName = (hb !== null && hb !== undefined && room.players[hb]) ? room.players[hb].username : "لا يوجد مزايد بعد";
        const wonAll = st.won_items || [];
        const budgets = st.budgets || [];
        const scores = st.scores || [];
        const banner = st.last_bid_banner;
        const bannerHtml = banner && banner.text
          ? `<div class="auc-live-banner is-${esc(banner.kind || "bid")}" data-seq="${banner.seq || 0}">${esc(banner.text)}</div>`
          : "";
        const roomsHtml = room.players.map((p) =>
          renderAuctionRoomCard(
            p,
            wonAll[p.seat] || [],
            budgets[p.seat] ?? 100,
            scores[p.seat] ?? 0,
            p.seat === room.my_seat,
            !finished && st.turn_seat === p.seat,
            st.category || "",
            banner
          )
        ).join("");

        const tierLabel = curItem ? ({ basic: "⚪ عادي", mid: "🔵 متوسط", pro: "🌟 فاخر" }[curItem.tier] || "") : "";

        stageEl.innerHTML = `
          ${bannerHtml}
          ${myTurn ? '<div class="turn-now-pill">⚡ دورك للمزايدة الآن!</div>' : ""}
          ${curItem ? `
            <div class="card auc-stage-card">
              <div class="auc-top-meta">
                <span class="badge badge-category">${esc(st.category_label || "مزاد")}</span>
                ${tierLabel ? `<span class="badge auc-tier-pill is-${esc(curItem.tier || "basic")}">${tierLabel}</span>` : ""}
                <span class="badge badge-points">القطعة ${(st.item_idx || 0) + 1} / ${st.items_total || 5}</span>
              </div>
              <div class="auc-item-ico">${curItem.icon || "🎁"}</div>
              <h2 class="auc-item-title">${esc(curItem.name || "")}</h2>
              <p class="muted small-note">${esc(curItem.hint || "")}</p>
              <div class="auc-bid-bar">
                <div><span class="muted small-note">السعر الحالي</span><strong class="gold" style="font-size:1.35rem; display:block;">${curBid}$</strong></div>
                <div><span class="muted small-note">أعلى مزايد</span><strong style="display:block;">${esc(hbName)}</strong></div>
                <div><span class="muted small-note">رصيدك المتبقي</span><strong class="emerald" style="font-size:1.2rem; display:block;">${formatCash(myBudget)}</strong></div>
              </div>
              <div class="auc-actions">
                <button type="button" class="btn btn-primary auc-btn" data-act="auction_bid" data-amt="1" ${(!myTurn || myBudget < curBid + 1) ? "disabled" : ""}>💵 زايد +1$</button>
                <button type="button" class="btn btn-primary auc-btn auc-btn-5" data-act="auction_bid" data-amt="5" ${(!myTurn || myBudget < curBid + 5) ? "disabled" : ""}>💰 زايد +5$</button>
                <button type="button" class="btn btn-danger-outline auc-btn" data-act="auction_pass" ${!myTurn ? "disabled" : ""}>⏭️ روح (انسحب)</button>
              </div>
            </div>` : ""}
          <div class="auc-rooms-grid">
            ${roomsHtml}
          </div>`;
      }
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
      else if (act === "auction_cat") sendAction({ type: "select_category", category: el.dataset.cat });
      else if (act === "auction_bid") sendAction({ type: "bid", amount: Number(el.dataset.amt) });
      else if (act === "auction_pass") sendAction({ type: "pass" });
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
