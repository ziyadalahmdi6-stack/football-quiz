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
  let lastWonCounts = {};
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
      function renderCarPhotoScene(p, bySlot, empty, justAddedSlot) {
        const orderedSlots = ["lights", "engine", "spoiler", "car_body", "wheels"];
        const paint = bySlot.paint;
        const paintCls = paint ? `paint-${esc(paint.tier || "basic")}` : "";
        const piecesHtml = orderedSlots.map((slotName) => {
          const it = bySlot[slotName];
          if (!it || !it.img) return "";
          const isSwap = justAddedSlot === slotName || (justAddedSlot === "paint" && slotName === "car_body");
          const animCls = isSwap ? "is-photo-swap" : "";
          const extraCls = slotName === "car_body" ? paintCls : "";
          return `<img src="${esc(it.img)}" alt="${esc(it.name)}" class="auc-car-layer slot-${slotName} ${extraCls} ${animCls}" title="${esc(it.name)}">`;
        }).join("");
        return `<div class="auc-room-stage is-photo-room is-car-street">
          <img src="/static/images/auction/car_street_empty.png" alt="الشارع" class="auc-room-bg">
          ${piecesHtml}
          ${!bySlot.car_body ? '<div class="auc-room-empty-pill">الشارع فارغ — زايد على السيارة أولاً! 🏎️</div>' : ""}
        </div>`;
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
          <polygon points="0,0 180,22 180,165 0,206" fill="url(#aptWallL)"/>
          <polygon points="180,22 360,0 360,206 180,165" fill="url(#aptWallR)"/>
          <polygon points="0,206 180,165 360,206 360,230 0,230" fill="#7c5338"/>
          <line x1="180" y1="22" x2="180" y2="165" stroke="#475569" stroke-width="2"/>
          <polygon points="48,54 128,46 128,118 48,128" fill="#020617" stroke="#94a3b8" stroke-width="3"/>
          <circle cx="72" cy="72" r="7" fill="#fef08a" opacity="0.8"/>
          <circle cx="105" cy="84" r="1.5" fill="#fff"/><circle cx="92" cy="64" r="1.5" fill="#fff"/>
          ${interior}
          ${empty ? '<rect x="78" y="106" width="204" height="28" rx="14" fill="rgba(15,23,42,0.84)" stroke="#64748b"/><text x="180" y="124" text-anchor="middle" fill="#cbd5e1" font-size="12" font-weight="700">شقة فارغة تماماً — ابدأ التأثيث!</text>' : ""}
        </svg>`;
      }

      function renderSetupPhotoScene(p, bySlot, empty, justAddedSlot) {
        const orderedSlots = ["decor", "desk", "pc_tower", "monitor", "peripherals", "chair"];
        const piecesHtml = orderedSlots.map((slotName) => {
          const it = bySlot[slotName];
          if (!it || !it.img) return "";
          const animCls = justAddedSlot === slotName ? "is-photo-swap" : "";
          return `<img src="${esc(it.img)}" alt="${esc(it.name)}" class="auc-room-layer slot-${slotName} ${animCls}" title="${esc(it.name)}">`;
        }).join("");
        return `<div class="auc-room-stage is-photo-room">
          <img src="/static/images/auction/room_empty.png" alt="زاوية الغرفة" class="auc-room-bg">
          ${piecesHtml}
          ${empty ? '<div class="auc-room-empty-pill">غرفة فارغة — ابدأ المزايدة!</div>' : ""}
        </div>`;
      }

      function renderAuctionSilhouette(slotName) {
        const S = {
          desk: '<rect x="10" y="24" width="44" height="5" rx="1.5"/><path d="M14 29v19M50 29v19M18 35h28" stroke="#0f172a" stroke-width="3.2" fill="none" stroke-linecap="round"/>',
          chair: '<rect x="22" y="12" width="20" height="22" rx="4"/><rect x="19" y="34" width="26" height="5" rx="2"/><path d="M32 39v9M22 48h20" stroke="#0f172a" stroke-width="3.2" fill="none" stroke-linecap="round"/>',
          monitor: '<rect x="12" y="14" width="40" height="25" rx="3" fill="none" stroke="#0f172a" stroke-width="3.5"/><path d="M32 39v8M22 47h20" stroke="#0f172a" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
          pc_tower: '<rect x="19" y="11" width="26" height="42" rx="3" fill="none" stroke="#0f172a" stroke-width="3.3"/><circle cx="32" cy="24" r="5" fill="none" stroke="#0f172a" stroke-width="2.5"/><circle cx="32" cy="37" r="5" fill="none" stroke="#0f172a" stroke-width="2.5"/><line x1="25" y1="47" x2="39" y2="47" stroke="#0f172a" stroke-width="2.5"/>',
          peripherals: '<rect x="10" y="26" width="30" height="12" rx="2.5" fill="none" stroke="#0f172a" stroke-width="3"/><rect x="44" y="24" width="10" height="15" rx="5" fill="none" stroke="#0f172a" stroke-width="3"/>',
          decor: '<path d="M32 13l-8 10h16zM32 23v18M25 41h14" fill="none" stroke="#0f172a" stroke-width="2.8" stroke-linejoin="round"/><rect x="12" y="29" width="9" height="15" rx="1.5" fill="none" stroke="#0f172a" stroke-width="2.5"/><rect x="43" y="28" width="10" height="14" rx="1.5" fill="none" stroke="#0f172a" stroke-width="2.5"/>',
          car_body: '<path d="M10 36l6-11h24l10 7 4 4v6H10z" fill="none" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/><circle cx="20" cy="43" r="5"/><circle cx="44" cy="43" r="5"/>',
          wheels: '<circle cx="32" cy="32" r="17" fill="none" stroke="#0f172a" stroke-width="3.5"/><circle cx="32" cy="32" r="7" fill="none" stroke="#0f172a" stroke-width="2.8"/>',
          paint: '<path d="M16 36l16-16 10 10-16 16H16zM36 16l6-4 4 4-4 6z" fill="none" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/>',
          spoiler: '<path d="M12 24h40l-4 7H16zM22 31v13M42 31v13" fill="none" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/>',
          lights: '<ellipse cx="32" cy="32" rx="18" ry="10" fill="none" stroke="#0f172a" stroke-width="3.2"/><path d="M22 32h20" stroke="#0f172a" stroke-width="2.5"/>',
          engine: '<rect x="14" y="20" width="36" height="24" rx="4" fill="none" stroke="#0f172a" stroke-width="3"/><path d="M22 14h20M22 44v6M42 44v6" stroke="#0f172a" stroke-width="3"/>',
          bed: '<rect x="10" y="26" width="44" height="16" rx="3" fill="none" stroke="#0f172a" stroke-width="3"/><rect x="13" y="20" width="14" height="6" rx="2"/>',
          sofa: '<path d="M12 26v-6h40v6M10 26h44v14H10z" fill="none" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/>',
          tv: '<rect x="10" y="16" width="44" height="26" rx="3" fill="none" stroke="#0f172a" stroke-width="3.2"/><line x1="22" y1="47" x2="42" y2="47" stroke="#0f172a" stroke-width="3"/>',
          ac: '<rect x="10" y="20" width="44" height="16" rx="3" fill="none" stroke="#0f172a" stroke-width="3"/><path d="M18 42l-2 6M32 42v6M46 42l2 6" stroke="#0f172a" stroke-width="2.5"/>',
          carpet: '<rect x="12" y="18" width="40" height="28" rx="2" fill="none" stroke="#0f172a" stroke-width="3"/><rect x="19" y="24" width="26" height="16" rx="1" fill="none" stroke="#0f172a" stroke-width="2"/>',
        };
        const path = S[slotName] || S.decor;
        return `<svg viewBox="0 0 64 64" width="44" height="44" fill="#0f172a" aria-hidden="true">${path}</svg>`;
      }

      function renderAuctionRoomCard(p, items, cash, score, isMe, isTurn, category, banner, justAdded, justAddedSlot) {
        const bySlot = {};
        items.forEach((it) => { if (it.slot) bySlot[it.slot] = it; });
        const empty = items.length === 0;

        let sceneHtml = "";
        if (category === "cars") {
          sceneHtml = renderCarPhotoScene(p, bySlot, empty, justAddedSlot);
        } else if (category === "houses") {
          sceneHtml = renderApartmentSvg(p, bySlot, empty);
        } else if (category === "pc") {
          sceneHtml = renderSetupPhotoScene(p, bySlot, empty, justAddedSlot);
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

        const frameCls = p.seat === 0 ? "auc-frame-blue" : "auc-frame-orange";
        const spentCls = cash < 100 ? "is-spent" : "is-full";

        return `
          <div class="card auc-room-box ${isTurn ? "is-turn" : ""} ${isMe ? "is-mine" : ""}">
            <div class="auc-room-head">
              <strong>${isMe ? "👤" : (p.is_bot ? "🤖" : "👥")} ${esc(p.username)}</strong>
              <span class="badge badge-points">🏆 ${score}$</span>
            </div>
            <div class="auc-scene-wrap ${frameCls}">
              ${sceneHtml}
              ${floatTag}
            </div>
            <div class="auc-big-budget ${spentCls}" dir="ltr">${formatCash(cash)}</div>
            <div class="auc-room-chips">${chipsHtml}</div>
          </div>`;
      }

      const phase = st.phase || "pick_category";
      if (phase === "pick_category") {
        lastWonCounts = {};
        stageEl.innerHTML = `
          <div class="card auc-stage-card">
            <h2 style="margin-bottom:0.35rem;">🔨 اختر نوع المزاد اليوم!</h2>
            <p class="muted small-note" style="margin-bottom:0.9rem;">تبدأ بمبلغ <strong>100$</strong> — كل جولة تطلع قطعة عشوائية، ومن لم يفز بالمزايدة يروح يشتري لنفسه قطعة من رصيده!</p>
            <div class="auc-cat-grid">
              <button type="button" class="auc-cat-card" data-act="auction_cat" data-cat="pc">
                <span class="auc-cat-ico">🖥️</span>
                <strong>سيت أب قيمنق كامل RGB</strong>
                <span class="muted small-note">نفس الغرفة الواقعية تبدأ بالطاولة ثم الكرسي والشاشة والبي سي!</span>
              </button>
              <button type="button" class="auc-cat-card" data-act="auction_cat" data-cat="cars">
                <span class="auc-cat-ico">🏎️</span>
                <strong>اختيار وتعديل سيارة بالشارع</strong>
                <span class="muted small-note">تختار السيارة أولاً في الشارع ثم جنوط وبوية وجناح وأنوار ومحرك!</span>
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
        const isSelfBuy = phase === "self_buy";
        const myTurn = !finished && (isSelfBuy ? st.turn_seat === room.my_seat : (st.turn_seat === room.my_seat && !(st.passed || [])[room.my_seat]));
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
        const turnPlayer = (st.turn_seat !== null && st.turn_seat !== undefined && room.players[st.turn_seat]) ? room.players[st.turn_seat] : null;
        const turnPlayerName = turnPlayer ? turnPlayer.username : "الخصم";
        const roomsHtml = room.players.map((p) => {
          const items = wonAll[p.seat] || [];
          const prevCnt = lastWonCounts[p.seat] || 0;
          const justAdded = items.length > prevCnt;
          const justAddedSlot = justAdded && items.length ? (items[items.length - 1].slot || "") : "";
          lastWonCounts[p.seat] = items.length;
          return renderAuctionRoomCard(
            p,
            items,
            budgets[p.seat] ?? 100,
            scores[p.seat] ?? 0,
            p.seat === room.my_seat,
            !finished && st.turn_seat === p.seat,
            st.category || "",
            banner,
            justAdded,
            justAddedSlot
          );
        }).join("");

        const tierLabel = curItem ? ({ basic: "⚪ عادي", mid: "🔵 متوسط", pro: "🌟 فاخر" }[curItem.tier] || "") : "";
        const vsClass = room.players.length === 2 ? "auc-vs-rooms" : "";
        const centerHubHtml = curItem
          ? `<div class="auc-center-hub ${vsClass ? "is-floating" : ""}">
               <div class="auc-yellow-bid" dir="ltr">${curBid}$</div>
               <div class="auc-center-circle" title="${esc(curItem.name || "")}">
                 ${renderAuctionSilhouette(curItem.slot || "")}
               </div>
             </div>`
          : "";

        let bottomPanelHtml = "";
        if (isSelfBuy && !finished) {
          const sbOpts = st.self_buy_options || [];
          const minSbPrice = sbOpts.length ? Math.min(...sbOpts.map((o) => o.price || 0)) : 0;
          if (myTurn) {
            const tierTag = { basic: "⚪ اقتصادي", mid: "🔵 متوسط", pro: "🌟 فاخر" };
            const cardsHtml = sbOpts.map((o, idx) => {
              const canBuy = myBudget >= o.price || (myBudget < minSbPrice && idx === 0);
              const showPrice = myBudget < o.price && myBudget < minSbPrice && idx === 0 ? myBudget : o.price;
              return `<button type="button" class="auc-selfbuy-card is-${esc(o.tier || "basic")}" data-act="auction_self_buy" data-opt-idx="${idx}" ${!canBuy ? "disabled" : ""}>
                <span class="auc-sb-tier">${tierTag[o.tier] || "🛒"}</span>
                <span class="auc-sb-ico">${o.icon || "🛒"}</span>
                <strong class="auc-sb-name">${esc(o.name || "")}</strong>
                <span class="auc-sb-price">${showPrice > 0 ? `${showPrice}$` : "🎁 مجاني (رصيد 0$)"}</span>
              </button>`;
            }).join("");
            bottomPanelHtml = `
              <div class="card auc-stage-card auc-selfbuy-stage" style="margin-top:0.65rem;">
                <h2 style="margin-bottom:0.25rem;">🛒 الآن دورك تروح تشتري لنفسك!</h2>
                <p class="muted small-note" style="margin-bottom:0.8rem;">اختر القطعة المناسبة لميزانيتك (رصيدك المتبقي: <strong class="emerald">${formatCash(myBudget)}</strong>)</p>
                <div class="auc-selfbuy-grid">${cardsHtml}</div>
              </div>`;
          } else {
            bottomPanelHtml = `
              <div class="card auc-stage-card" style="margin-top:0.65rem;">
                <h3>🛒 بانتظار <strong>${esc(turnPlayerName)}</strong> يروح يشتري لنفسه قطعة من هذا القسم...</h3>
              </div>`;
          }
        } else if (curItem) {
          bottomPanelHtml = `
            <div class="card auc-stage-card" style="margin-top:0.65rem;">
              <div class="auc-top-meta">
                <span class="badge badge-category">${esc(st.category_label || "مزاد")}</span>
                ${tierLabel ? `<span class="badge auc-tier-pill is-${esc(curItem.tier || "basic")}">${tierLabel}</span>` : ""}
                <span class="badge badge-points">القطعة ${(st.item_idx || 0) + 1} / ${st.items_total || 6}</span>
              </div>
              ${!vsClass ? centerHubHtml : ""}
              <h2 class="auc-item-title">${esc(curItem.name || "")}</h2>
              <p class="muted small-note">${esc(curItem.hint || "")}</p>
              <div class="auc-bid-bar">
                <div><span class="muted small-note">السعر الحالي</span><strong class="gold" style="font-size:1.35rem; display:block;">${curBid}$</strong></div>
                <div><span class="muted small-note">أعلى مزايد</span><strong style="display:block;">${esc(hbName)}</strong></div>
                <div><span class="muted small-note">رصيدك المتبقي</span><strong class="emerald" style="font-size:1.2rem; display:block;">${formatCash(myBudget)}</strong></div>
              </div>
              <div class="auc-actions">
                <button type="button" class="btn btn-primary auc-btn" data-act="auction_bid" data-amt="1" ${(!myTurn || myBudget < curBid + 1) ? "disabled" : ""}>💵 +1$</button>
                <button type="button" class="btn btn-primary auc-btn auc-btn-5" data-act="auction_bid" data-amt="5" ${(!myTurn || myBudget < curBid + 5) ? "disabled" : ""}>💰 +5$</button>
                <button type="button" class="btn btn-primary auc-btn" data-act="auction_bid" data-amt="10" ${(!myTurn || myBudget < curBid + 10) ? "disabled" : ""}>🔥 +10$</button>
                <button type="button" class="btn btn-primary auc-btn" data-act="auction_bid" data-amt="25" ${(!myTurn || myBudget < curBid + 25) ? "disabled" : ""}>💎 +25$</button>
                <button type="button" class="btn btn-danger-outline auc-btn" data-act="auction_pass" ${!myTurn ? "disabled" : ""}>⏭️ روح (انسحب)</button>
              </div>
              <div class="auc-custom-bid-row">
                <input type="number" id="auc-custom-bid-input" class="input-sm" min="1" max="${Math.max(1, myBudget - curBid)}" placeholder="اكتب أي مبلغ زيادة ($)" ${(!myTurn || myBudget < curBid + 1) ? "disabled" : ""}>
                <button type="button" class="btn btn-primary btn-sm" data-act="auction_custom_bid" ${(!myTurn || myBudget < curBid + 1) ? "disabled" : ""}>💸 زايد بالمبلغ</button>
              </div>
            </div>`;
        }

        stageEl.innerHTML = `
          <div class="auc-challenge-title">تحدي مين الأفضل؟</div>
          ${bannerHtml}
          <div class="auc-vs-arena">
            <div class="auc-rooms-grid ${vsClass}">
              ${roomsHtml}
            </div>
            ${vsClass ? centerHubHtml : ""}
          </div>
          ${myTurn ? `<div class="turn-now-pill" style="margin-top:0.75rem;">${isSelfBuy ? "🛒 دورك الآن: اختر قطعة تشتريها لنفسك!" : "⚡ دورك للمزايدة الآن!"}</div>` : ""}
          ${bottomPanelHtml}`;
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
      else if (act === "auction_custom_bid") {
        const inp = document.getElementById("auc-custom-bid-input");
        const amt = inp ? parseInt(inp.value, 10) : NaN;
        if (!Number.isFinite(amt) || amt < 1) {
          if (eventEl) eventEl.textContent = "⚠️ اكتب مبلغ زيادة صحيح (1$ فأكثر).";
          return;
        }
        sendAction({ type: "bid", amount: amt });
      }
      else if (act === "auction_pass") sendAction({ type: "pass" });
      else if (act === "auction_self_buy") sendAction({ type: "self_buy", opt_idx: Number(el.dataset.optIdx) });
    });

    stageEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target && e.target.id === "auc-custom-bid-input") {
        e.preventDefault();
        const amt = parseInt(e.target.value, 10);
        if (!Number.isFinite(amt) || amt < 1) {
          if (eventEl) eventEl.textContent = "⚠️ اكتب مبلغ زيادة صحيح (1$ فأكثر).";
          return;
        }
        sendAction({ type: "bid", amount: amt });
      }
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
