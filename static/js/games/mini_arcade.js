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
      auction: `<span class="priv-power-title">👑 قدرات المسؤول:</span>
            <button type="button" class="priv-power-btn" data-priv="priv_peek">👁️ كشف القيمة الحقيقية للقطعة</button>`,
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
      } else if (gt === "auction" && st.priv_true_value !== null && st.priv_true_value !== undefined) {
        privSecret.classList.remove("hidden");
        privSecret.textContent = `👁️ القيمة الحقيقية لهذه القطعة في السوق: ${st.priv_true_value}$!`;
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
          sc = ` <span class="badge badge-ok">💵 ${bCash}$</span> <span class="badge badge-points">🏆 ${bVal}$</span>${pTag}`;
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
      function renderAuctionRoomCard(p, items, cash, score, isMe, isTurn, category) {
        const bySlot = {};
        items.forEach((it) => { if (it.slot) bySlot[it.slot] = it; });
        const empty = items.length === 0;

        let interior = "";
        if (category === "pc") {
          const decor = bySlot.decor;
          const desk = bySlot.desk;
          const mon = bySlot.monitor;
          const pc = bySlot.pc_tower;
          const per = bySlot.peripherals;
          const chair = bySlot.chair;

          // 1) Wall decor (LED strip + wall poster / bulb)
          if (decor) {
            if (decor.tier === "junk") {
              interior += `<line x1="160" y1="0" x2="160" y2="28" stroke="#64748b" stroke-width="2"/>
                <circle cx="160" cy="34" r="9" fill="#fde047" opacity="0.85"/>`;
            } else if (!decor.is_free) {
              interior += `<polyline points="18,32 160,18 302,32" fill="none" stroke="#38bdf8" stroke-width="4" stroke-linecap="round"/>
                <polyline points="18,32 160,18 302,32" fill="none" stroke="#e879f9" stroke-width="2" stroke-dasharray="10 8"/>
                <rect x="34" y="42" width="38" height="28" rx="4" fill="#1e1b4b" stroke="#a855f7" stroke-width="2"/>
                <rect x="242" y="44" width="38" height="26" rx="4" fill="#0f172a" stroke="#22d3ee" stroke-width="2"/>`;
            } else {
              interior += `<rect x="42" y="44" width="34" height="26" rx="3" fill="#334155" stroke="#94a3b8" stroke-width="1.5"/>`;
            }
          }

          // 2) Desk first! (Carries Monitor, PC, Peripherals)
          if (desk) {
            if (desk.tier === "junk") {
              interior += `<polygon points="75,112 245,112 258,128 62,128" fill="#b45309" stroke="#78350f" stroke-width="2"/>
                <rect x="66" y="128" width="188" height="44" rx="2" fill="#92400e" stroke="#78350f" stroke-width="2"/>
                <line x1="120" y1="128" x2="120" y2="172" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3"/>`;
            } else if (desk.is_free) {
              interior += `<rect x="64" y="114" width="192" height="12" rx="3" fill="#cbd5e1" stroke="#64748b" stroke-width="1.5"/>
                <rect x="74" y="126" width="8" height="44" fill="#94a3b8"/><rect x="238" y="126" width="8" height="44" fill="#94a3b8"/>`;
            } else {
              interior += `<polygon points="56,112 264,112 276,126 44,126" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
                <rect x="48" y="126" width="224" height="7" rx="2" fill="#1e293b"/>
                <rect x="64" y="133" width="10" height="40" fill="#0f172a" stroke="#38bdf8" stroke-width="1"/>
                <rect x="246" y="133" width="10" height="40" fill="#0f172a" stroke="#38bdf8" stroke-width="1"/>`;
            }
          }

          // 3) Monitor on desk
          if (mon) {
            if (mon.tier === "junk") {
              interior += `<rect x="130" y="70" width="56" height="40" rx="5" fill="#475569" stroke="#94a3b8" stroke-width="2"/>
                <rect x="137" y="76" width="38" height="28" rx="3" fill="#0f172a"/>
                <rect x="148" y="110" width="20" height="5" fill="#334155"/>`;
            } else if (mon.is_free) {
              interior += `<rect x="128" y="74" width="60" height="36" rx="3" fill="#1e293b" stroke="#64748b" stroke-width="2"/>
                <rect x="132" y="78" width="52" height="28" fill="#0284c7" opacity="0.35"/>
                <rect x="153" y="110" width="10" height="5" fill="#64748b"/>`;
            } else {
              interior += `<rect x="108" y="64" width="96" height="45" rx="5" fill="#020617" stroke="#22d3ee" stroke-width="2.5"/>
                <rect x="113" y="69" width="86" height="35" rx="3" fill="#0ea5e9" opacity="0.4"/>
                <polygon points="150,109 162,109 166,115 146,115" fill="#38bdf8"/>`;
            }
          }

          // 4) PC Tower on right side of desk
          if (pc) {
            if (!pc.is_free) {
              interior += `<rect x="220" y="70" width="34" height="45" rx="4" fill="#090d16" stroke="#a855f7" stroke-width="2"/>
                <circle cx="237" cy="84" r="6" fill="#22d3ee" opacity="0.85"/>
                <circle cx="237" cy="100" r="6" fill="#f43f5e" opacity="0.85"/>`;
            } else {
              interior += `<rect x="222" y="78" width="28" height="36" rx="2" fill="#cbd5e1" stroke="#64748b" stroke-width="1.5"/>
                <line x1="227" y1="86" x2="245" y2="86" stroke="#475569" stroke-width="2"/>`;
            }
          }

          // 5) Peripherals (Keyboard + Mousepad + Headset)
          if (per) {
            const pCol = per.is_free ? "#94a3b8" : "#facc15";
            interior += `<rect x="126" y="117" width="48" height="7" rx="2" fill="#1e293b" stroke="${pCol}" stroke-width="1.5"/>
              <rect x="182" y="117" width="12" height="7" rx="3" fill="${pCol}"/>`;
            if (!per.is_free) {
              interior += `<path d="M90,112 C90,100 104,100 104,112" fill="none" stroke="#34d399" stroke-width="2.5"/>`;
            }
          }

          // 6) Chair in foreground!
          if (chair) {
            if (chair.tier === "junk") {
              interior += `<rect x="136" y="156" width="48" height="22" rx="2" fill="#64748b" stroke="#475569" stroke-width="2"/>
                <rect x="144" y="162" width="12" height="10" fill="#334155"/><rect x="164" y="162" width="12" height="10" fill="#334155"/>`;
            } else if (chair.is_free) {
              interior += `<rect x="142" y="138" width="36" height="22" rx="4" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.5"/>
                <rect x="138" y="158" width="44" height="8" rx="2" fill="#cbd5e1"/>
                <line x1="144" y1="166" x2="142" y2="188" stroke="#94a3b8" stroke-width="3"/>
                <line x1="176" y1="166" x2="178" y2="188" stroke="#94a3b8" stroke-width="3"/>`;
            } else {
              interior += `<rect x="138" y="128" width="44" height="36" rx="8" fill="#0f172a" stroke="#ef4444" stroke-width="2.5"/>
                <rect x="134" y="160" width="52" height="10" rx="4" fill="#1e293b" stroke="#ef4444" stroke-width="2"/>
                <line x1="160" y1="170" x2="160" y2="186" stroke="#64748b" stroke-width="4"/>
                <line x1="142" y1="186" x2="178" y2="186" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"/>`;
            }
          }
        } else {
          // Showroom corner grid for cars / houses / mixed
          interior = items.slice(0, 6).map((it, idx) => {
            const col = idx % 3;
            const row = Math.floor(idx / 3);
            const cx = 72 + col * 88;
            const cy = 112 + row * 48;
            const strokeCol = it.is_free ? "#f59e0b" : "#34d399";
            return `<g>
              <rect x="${cx - 32}" y="${cy - 20}" width="64" height="40" rx="8" fill="rgba(15,23,42,0.85)" stroke="${strokeCol}" stroke-width="1.8"/>
              <text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="24">${it.icon || "🎁"}</text>
            </g>`;
          }).join("");
        }

        const chipsHtml = items.length
          ? items.map((it) => `<span class="auc-won-chip ${it.is_free ? "is-free" : ""}">${it.icon} ${esc(it.name)} (${it.is_free ? "🎁 مجاني" : `${it.paid}$`} | قيمة ${it.value}$)</span>`).join("")
          : '<span class="muted small-note">الغرفة فارغة تماماً — لا يوجد فيها أي شيء بعد</span>';

        return `
          <div class="card auc-room-box ${isTurn ? "is-turn" : ""} ${isMe ? "is-mine" : ""}">
            <div class="auc-room-head">
              <strong>${isMe ? "👤" : (p.is_bot ? "🤖" : "👥")} ${esc(p.username)}</strong>
              <div>
                <span class="badge badge-ok">💵 ${cash}$</span>
                <span class="badge badge-points">🏆 ${score}$</span>
              </div>
            </div>
            <svg class="auc-room-svg" viewBox="0 0 320 205" role="img" aria-label="غرفة ${esc(p.username)}">
              <!-- Empty 3D Room Corner -->
              <polygon points="0,0 160,18 160,145 0,188" fill="#1e293b"/>
              <polygon points="160,18 320,0 320,188 160,145" fill="#17253b"/>
              <polygon points="0,188 160,145 320,188 320,205 0,205" fill="#0f172a"/>
              <line x1="160" y1="18" x2="160" y2="145" stroke="#334155" stroke-width="2"/>
              <line x1="0" y1="188" x2="160" y2="145" stroke="#475569" stroke-width="2"/>
              <line x1="160" y1="145" x2="320" y2="188" stroke="#475569" stroke-width="2"/>
              ${interior}
              ${empty ? '<text x="160" y="108" text-anchor="middle" fill="#64748b" font-size="13" font-weight="700">زاوية غرفة فارغة تماماً</text>' : ""}
            </svg>
            <div class="auc-room-chips">${chipsHtml}</div>
          </div>`;
      }

      const phase = st.phase || "pick_category";
      if (phase === "pick_category") {
        stageEl.innerHTML = `
          <div class="card auc-stage-card">
            <h2 style="margin-bottom:0.35rem;">🔨 اختر موضوع المزاد اليوم!</h2>
            <p class="muted small-note" style="margin-bottom:0.9rem;">كل لاعب يبدأ بغرفة زاوية فارغة و<strong>100$</strong> — ومن يخسر المزاد يأخذ هدية عشوائية مجاناً!</p>
            <div class="auc-cat-grid">
              <button type="button" class="auc-cat-card" data-act="auction_cat" data-cat="pc">
                <span class="auc-cat-ico">🖥️</span>
                <strong>سيت أب قيمنق كامل</strong>
                <span class="muted small-note">نبدأ بالطاولة أولاً ثم الكرسي والشاشة والبي سي!</span>
              </button>
              <button type="button" class="auc-cat-card" data-act="auction_cat" data-cat="cars">
                <span class="auc-cat-ico">🚗</span>
                <strong>سيارات فاخرة</strong>
                <span class="muted small-note">بورش، جي كلاس، فيراري...</span>
              </button>
              <button type="button" class="auc-cat-card" data-act="auction_cat" data-cat="houses">
                <span class="auc-cat-ico">🏠</span>
                <strong>بيوت وعقارات</strong>
                <span class="muted small-note">قصور، شاليهات، فلل، استراحات...</span>
              </button>
              <button type="button" class="auc-cat-card" data-act="auction_cat" data-cat="mixed">
                <span class="auc-cat-ico">🎁</span>
                <strong>مزاد مختلط</strong>
                <span class="muted small-note">سيارات + سيت أب + بيوت معاً!</span>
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
        const roomsHtml = room.players.map((p) =>
          renderAuctionRoomCard(
            p,
            wonAll[p.seat] || [],
            budgets[p.seat] ?? 100,
            scores[p.seat] ?? 0,
            p.seat === room.my_seat,
            !finished && st.turn_seat === p.seat,
            st.category || ""
          )
        ).join("");

        stageEl.innerHTML = `
          ${myTurn ? '<div class="turn-now-pill">⚡ دورك للمزايدة الآن!</div>' : ""}
          ${curItem ? `
            <div class="card auc-stage-card">
              <div class="auc-top-meta">
                <span class="badge badge-category">${esc(st.category_label || "مزاد")}</span>
                <span class="badge badge-points">القطعة ${(st.item_idx || 0) + 1} / ${st.items_total || 6}</span>
              </div>
              <div class="auc-item-ico">${curItem.icon || "🎁"}</div>
              <h2 class="auc-item-title">${esc(curItem.name || "")}</h2>
              <p class="muted small-note">${esc(curItem.hint || "")}</p>
              <div class="auc-bid-bar">
                <div><span class="muted small-note">السعر الحالي</span><strong class="gold" style="font-size:1.35rem; display:block;">${curBid}$</strong></div>
                <div><span class="muted small-note">أعلى مزايد</span><strong style="display:block;">${esc(hbName)}</strong></div>
                <div><span class="muted small-note">رصيدك المتبقي</span><strong class="emerald" style="font-size:1.2rem; display:block;">${myBudget}$</strong></div>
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
