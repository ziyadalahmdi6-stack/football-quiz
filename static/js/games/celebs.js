(function () {
  "use strict";

  let room = window.ARCADE_INIT;
  const roster = window.CELEBS_ROSTER || [];
  if (!room || !roster.length) return;

  const playersEl = document.getElementById("cl-players");
  const eventEl = document.getElementById("cl-event");
  const pickStatusRow = document.getElementById("cl-pick-status-row");
  const pickSection = document.getElementById("cl-pick-section");
  const pickLeagueInput = document.getElementById("cl-pick-league");
  const pickCountrySel = document.getElementById("cl-pick-country");
  const pickPositionSel = document.getElementById("cl-pick-position");
  const pickLeagueChips = document.getElementById("cl-pick-league-chips");
  const pickSearch = document.getElementById("cl-pick-search");
  const pickResults = document.getElementById("cl-pick-results");
  const playSection = document.getElementById("cl-play-section");
  const mySecretCard = document.getElementById("cl-my-secret-card");
  const oppSecretCard = document.getElementById("cl-opp-secret-card");
  const ziadRevealBtn = document.getElementById("cl-ziad-reveal-btn");
  const duelControls = document.getElementById("cl-duel-controls");
  const replyBubble = document.getElementById("cl-reply-bubble");
  const pendingBox = document.getElementById("cl-pending-box");
  const pendingText = document.getElementById("cl-pending-text");
  const pendingYesBtn = document.getElementById("cl-pending-yes");
  const pendingNoBtn = document.getElementById("cl-pending-no");
  const askTextInput = document.getElementById("cl-ask-text");
  const askTextBtn = document.getElementById("cl-ask-text-btn");
  const askAttrSel = document.getElementById("cl-ask-attr");
  const askLeagueInput = document.getElementById("cl-ask-league-input");
  const askValSel = document.getElementById("cl-ask-val");
  const askBtn = document.getElementById("cl-ask-btn");
  const guessLeagueInput = document.getElementById("cl-guess-league");
  const guessLeagueBtn = document.getElementById("cl-guess-league-btn");
  const guessSearch = document.getElementById("cl-guess-search");
  const guessResults = document.getElementById("cl-guess-results");
  const historyList = document.getElementById("cl-history-list");
  const rematchBtn = document.getElementById("cl-rematch-btn");
  const waitBanner = document.getElementById("arcade-wait-banner");
  const waitCountEl = document.getElementById("wait-player-count");
  const fillBotsBtn = document.getElementById("btn-fill-bots");
  const copyBtn = document.getElementById("copy-room-code-btn");

  let ziadRevealedOn = false;
  let lastAnnouncedReplySeq = ((room.state || {}).last_reply || {}).seq || 0;
  let activeTtsAudio = null;

  function escHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function normAr(s) {
    return String(s || "")
      .trim()
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670]/g, "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/[ىئ]/g, "ي");
  }

  function playReplyFeedback(replyObj) {
    if (!replyObj) return;
    const isYes = !!replyObj.match;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        const ctx = new Ctx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isYes ? "triangle" : "sine";
        osc.frequency.setValueAtTime(isYes ? 660 : 300, ctx.currentTime);
        if (isYes) osc.frequency.exponentialRampToValueAtTime(990, ctx.currentTime + 0.14);
        gain.gain.setValueAtTime(0.14, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.23);
      }
    } catch (_) {}

    const word = replyObj.reply || (isYes ? "نعم" : "لا");
    try {
      if (activeTtsAudio) {
        activeTtsAudio.pause();
        activeTtsAudio = null;
      }
      const audio = new Audio(`/api/tts?text=${encodeURIComponent(word)}`);
      activeTtsAudio = audio;
      const fallback = () => {
        try {
          if ("speechSynthesis" in window) {
            window.speechSynthesis.cancel();
            const u = new SpeechSynthesisUtterance(word);
            u.lang = "ar-SA";
            window.speechSynthesis.speak(u);
          }
        } catch (_) {}
      };
      audio.onerror = fallback;
      const p = audio.play();
      if (p && typeof p.catch === "function") p.catch(fallback);
    } catch (_) {}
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
      if (res.ok) { room = await res.json(); renderAll(); }
    });
  }

  const LEAGUE_ALIASES = {
    "دوري روشن السعودي": ["دوري روشن السعودي", "دوري روشن", "الدوري السعودي", "السعودي", "روشن"],
    "الدوري الإنجليزي الممتاز": ["الدوري الإنجليزي الممتاز", "الدوري الإنجليزي", "الانجليزي", "بريميرليغ", "بريميرليج"],
    "الدوري الإسباني": ["الدوري الإسباني", "الاسباني", "لاليغا", "لاليجا"],
    "الدوري الإيطالي": ["الدوري الإيطالي", "الايطالي", "الكالتشيو"],
    "الدوري الألماني": ["الدوري الألماني", "الالماني", "البوندسليغا"],
    "الدوري الفرنسي": ["الدوري الفرنسي", "الفرنسي"],
    "الدوري الأمريكي": ["الدوري الأمريكي", "الامريكي"],
    "الدوري المصري": ["الدوري المصري", "المصري"],
    "أساطير المعتزلين": ["أساطير المعتزلين", "اساطير", "معتزلين", "معتزل"],
  };

  function resolveLeagueQuery(raw) {
    const q = normAr(raw);
    if (!q) return "";
    for (const [canon, variants] of Object.entries(LEAGUE_ALIASES)) {
      if (normAr(canon) === q || variants.some((v) => normAr(v) === q)) {
        return canon;
      }
    }
    for (const [canon, variants] of Object.entries(LEAGUE_ALIASES)) {
      if (normAr(canon).includes(q) || variants.some((v) => normAr(v).includes(q))) {
        return canon;
      }
    }
    return "";
  }

  function filterRoster(query, leagueQuery, limit, countryQuery, posQuery) {
    const q = normAr(query);
    const lq = normAr(leagueQuery);
    const cq = normAr(countryQuery);
    const pq = normAr(posQuery);
    const canonLeague = resolveLeagueQuery(leagueQuery);
    let list = roster;
    if (lq) {
      list = list.filter((p) => {
        if (canonLeague) return p.league === canonLeague;
        return normAr(p.league).includes(lq);
      });
    }
    if (cq) {
      list = list.filter((p) => normAr(p.country) === cq);
    }
    if (pq) {
      list = list.filter((p) => normAr(p.position) === pq);
    }
    if (q) {
      list = list.filter((p) => {
        const hay = normAr(`${p.name} ${p.aliases} ${p.club} ${p.league} ${p.country} ${p.position}`);
        return hay.includes(q);
      });
    }
    const maxItems = limit || ((lq || cq || pq) && !q ? 40 : 18);
    if (!q && !lq && !cq && !pq) return list.slice(0, 12);
    return list.slice(0, maxItems);
  }

  function playerCardHTML(p, btnClass, btnLabel) {
    return `
      <div class="celeb-card-item">
        <img src="${p.photo}" alt="${p.name}" class="celeb-avatar" loading="lazy">
        <div class="celeb-meta">
          <div class="celeb-name">${p.name}</div>
          <div class="celeb-tags">
            <span class="celeb-tag league">🏆 ${p.league}</span>
            <span class="celeb-tag club">🛡️ ${p.club}</span>
            <span class="celeb-tag country">${p.flag} ${p.country}</span>
          </div>
        </div>
        ${btnLabel ? `<button type="button" class="btn btn-sm btn-primary ${btnClass}" data-pid="${p.id}">${btnLabel}</button>` : ""}
      </div>
    `;
  }

  const PICK_QUICK_LEAGUES = [
    { label: "🇸🇦 الدوري السعودي", val: "الدوري السعودي" },
    { label: "🏴󠁧󠁢󠁥󠁮󠁧󠁿 الدوري الإنجليزي", val: "الدوري الإنجليزي" },
    { label: "🇪🇸 الدوري الإسباني", val: "الدوري الإسباني" },
    { label: "🇮🇹 الدوري الإيطالي", val: "الدوري الإيطالي" },
    { label: "🇩🇪 الدوري الألماني", val: "الدوري الألماني" },
    { label: "🇫🇷 الدوري الفرنسي", val: "الدوري الفرنسي" },
    { label: "🇪🇬 الدوري المصري", val: "الدوري المصري" },
    { label: "⭐ أساطير المعتزلين", val: "أساطير المعتزلين" },
  ];
  if (pickLeagueChips) {
    pickLeagueChips.innerHTML = PICK_QUICK_LEAGUES.map(
      (lg) => `<button type="button" class="btn btn-xs btn-outline cl-league-chip" data-lg="${lg.val}">${lg.label}</button>`
    ).join("");
    pickLeagueChips.addEventListener("click", (e) => {
      const btn = e.target.closest(".cl-league-chip");
      if (!btn || !pickLeagueInput) return;
      pickLeagueInput.value = btn.dataset.lg;
      renderSearchLists();
    });
  }

  // Populate League, Country, and Position dropdowns automatically from roster
  const uniqueLeagues = [...new Set(roster.map((p) => p.league).filter(Boolean))];
  const uniqueCountries = [...new Set(roster.map((p) => p.country).filter(Boolean))];
  const uniquePositions = [...new Set(roster.map((p) => p.position).filter(Boolean))];
  if (pickLeagueInput && pickLeagueInput.tagName === "SELECT") {
    pickLeagueInput.innerHTML = `<option value="">🏆 كل الدوريات (${uniqueLeagues.length})</option>` +
      uniqueLeagues.map((v) => `<option value="${escHtml(v)}">${escHtml(v)}</option>`).join("");
    pickLeagueInput.addEventListener("change", () => renderSearchLists());
  }
  if (pickCountrySel) {
    pickCountrySel.innerHTML = `<option value="">🌍 كل الدول (${uniqueCountries.length})</option>` +
      uniqueCountries.map((v) => `<option value="${escHtml(v)}">${escHtml(v)}</option>`).join("");
    pickCountrySel.addEventListener("change", () => renderSearchLists());
  }
  if (pickPositionSel) {
    pickPositionSel.innerHTML = `<option value="">📍 كل المراكز (${uniquePositions.length})</option>` +
      uniquePositions.map((v) => `<option value="${escHtml(v)}">${escHtml(v)}</option>`).join("");
    pickPositionSel.addEventListener("change", () => renderSearchLists());
  }
  if (guessLeagueInput && guessLeagueInput.tagName === "SELECT") {
    guessLeagueInput.innerHTML = `<option value="">🏆 اختر الدوري لتخمينه...</option>` +
      uniqueLeagues.map((v) => `<option value="${escHtml(v)}">${escHtml(v)}</option>`).join("");
  }

  function renderAskValues() {
    if (!askAttrSel || !askValSel) return;
    const attr = askAttrSel.value;
    const unique = [...new Set(roster.map((p) => p[attr]).filter(Boolean))];
    askValSel.classList.remove("hidden");
    askValSel.innerHTML = unique.map((v) => `<option value="${escHtml(v)}">${escHtml(v)}</option>`).join("");
  }
  if (askAttrSel) {
    askAttrSel.addEventListener("change", renderAskValues);
    renderAskValues();
  }

  function renderSearchLists() {
    const st = room.state || {};
    const canPick = room.status === "active" && st.phase === "picking" && room.my_seat in { 0: 1, 1: 1 } && !(st.picked || [])[room.my_seat];
    if (pickResults && canPick) {
      const lq = pickLeagueInput ? pickLeagueInput.value : "";
      const cq = pickCountrySel ? pickCountrySel.value : "";
      const pq = pickPositionSel ? pickPositionSel.value : "";
      const nq = pickSearch ? pickSearch.value : "";
      const list = filterRoster(nq, lq, 45, cq, pq);
      pickResults.innerHTML = list.length
        ? list.map((p) => playerCardHTML(p, "cl-pick-btn", "✅ اختر")).join("")
        : '<div class="muted small-note">لا يوجد لاعب مطابق — اكتب اسم دوري مثل «الدوري السعودي» أو «الدوري الإنجليزي».</div>';
    }

    const isMyTurn = room.status === "active" && st.phase === "playing" && st.winner_seat == null && st.turn_seat === room.my_seat;
    if (guessResults) {
      const gq = guessSearch ? guessSearch.value : "";
      const glq = guessLeagueInput ? guessLeagueInput.value : "";
      const list = (gq.trim() || glq.trim()) ? filterRoster(gq, glq, 25) : roster.slice(0, 6);
      guessResults.innerHTML = list.length
        ? list.map((p) => {
            const html = playerCardHTML(p, "cl-guess-btn", "🎯 تخمين");
            return isMyTurn ? html : html.replace("btn-primary cl-guess-btn", "btn-outline cl-guess-btn\" disabled=\"disabled");
          }).join("")
        : '<div class="muted small-note">لا يوجد لاعب مطابق للدوري أو الاسم المكتوب.</div>';
    }
  }

  function renderAll() {
    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const st = room.state || {};
    const picked = st.picked || [false, false];

    if (playersEl) {
      playersEl.innerHTML = room.players.map((p) => {
        const isTurn = room.status === "active" && st.phase === "playing" && st.turn_seat === p.seat && st.winner_seat == null;
        const donePick = picked[p.seat] ? "✅ اختار لاعبه" : "⏳ يختار...";
        return `
          <div class="xo-p-pill ${isTurn ? 'active' : ''}">
            ${p.seat === room.my_seat ? '👤' : (p.is_bot ? '🤖' : '👥')} ${p.username}${window.roleBadgeHtml ? window.roleBadgeHtml(p.role_badge, p.role_is_gold) : ''}
            <span class="badge ${picked[p.seat] ? 'badge-ok' : 'badge-category'}">${donePick}</span>
          </div>
        `;
      }).join("");
    }

    if (pickStatusRow) {
      if (room.status === "active" && st.phase === "picking") {
        pickStatusRow.innerHTML = room.players.map((p) => {
          return picked[p.seat]
            ? `<div class="badge badge-ok">✅ ${p.username} خلّص واختار لاعبه السري!</div>`
            : `<div class="badge badge-category">⏳ ${p.username} يبحث عن لاعب الآن...</div>`;
        }).join("");
      } else {
        pickStatusRow.innerHTML = "";
      }
    }

    if (eventEl) eventEl.textContent = st.last_event || "بانتظار اكتمال اللاعبين...";

    const showPick = room.status === "active" && st.phase === "picking" && room.my_seat in { 0: 1, 1: 1 } && !picked[room.my_seat];
    if (pickSection) pickSection.classList.toggle("hidden", !showPick);

    const showPlay = room.status === "active" && (st.phase === "playing" || st.phase === "finished" || picked[room.my_seat]);
    if (playSection) playSection.classList.toggle("hidden", !showPlay);

    if (mySecretCard) {
      mySecretCard.innerHTML = st.my_secret
        ? playerCardHTML(st.my_secret)
        : '<div class="muted small-note">لم تختر بعد.</div>';
    }

    // Opponent secret card: revealed on game end OR ONLY to Ziad if Ziad toggled Reveal (and Admin enabled it)
    const canZiadReveal = !!(st.ziad_can_reveal && st.ziad_opp_secret);
    if (ziadRevealBtn) {
      ziadRevealBtn.classList.toggle("hidden", !(canZiadReveal && st.winner_seat == null));
      ziadRevealBtn.classList.toggle("is-active", ziadRevealedOn);
      ziadRevealBtn.textContent = ziadRevealedOn ? "🙈 إخفاء اللاعب" : "👁️ كشف اللاعب";
    }

    if (oppSecretCard) {
      if (st.opp_secret) {
        oppSecretCard.innerHTML = playerCardHTML(st.opp_secret);
      } else if (canZiadReveal && ziadRevealedOn && st.ziad_opp_secret) {
        oppSecretCard.innerHTML = `<div class="ziad-revealed-wrap">${playerCardHTML(st.ziad_opp_secret)}<div class="badge badge-points" style="margin-top:0.35rem;">👁️ كشف خاص بالحسابات المميزة</div></div>`;
      } else if (picked[1 - (room.my_seat ?? 0)]) {
        oppSecretCard.innerHTML = '<div class="celeb-hidden-card">🕵️‍♂️ اختار خصمك لاعبه السري وخلص — ابحث وخمّن من هو!</div>';
      } else {
        oppSecretCard.innerHTML = '<div class="celeb-hidden-card">⏳ خصمك ما زال يختار لاعبه...</div>';
      }
    }

    const pending = st.pending_question;
    const isMyPendingReply = !!(pending && pending.responder_seat === room.my_seat);
    if (pendingBox) {
      pendingBox.classList.toggle("hidden", !isMyPendingReply);
      if (isMyPendingReply && pendingText) {
        pendingText.innerHTML = `❓ <strong>${escHtml(pending.actor)}</strong> يسألك: «<strong>${escHtml(pending.question)}</strong>»`;
      }
    }

    const lr = st.last_reply;
    if (replyBubble) {
      if (lr && st.phase !== "picking") {
        replyBubble.classList.remove("hidden", "is-yes", "is-no");
        replyBubble.classList.add(lr.match ? "is-yes" : "is-no");
        const toAsker = lr.asker_seat === room.my_seat ? "عليك" : `على ${escHtml(lr.actor)}`;
        const aboutNote = lr.about_player ? ` <span class="muted">(${escHtml(lr.about_player)})</span>` : "";
        replyBubble.innerHTML = `
          <div class="celeb-reply-main">
            <span>💬 <strong>${escHtml(lr.responder)}</strong> يرد ${toAsker}:</span>
            <span class="celeb-reply-word">${lr.match ? "✅ نعم!" : "❌ لا"}</span>
          </div>
          <div class="celeb-reply-q">«${escHtml(lr.question)}»${aboutNote}</div>
        `;
      } else {
        replyBubble.classList.add("hidden");
      }
    }

    if (lr && lr.seq && lr.seq > lastAnnouncedReplySeq) {
      lastAnnouncedReplySeq = lr.seq;
      if (lr.asker_seat === room.my_seat || lr.match) {
        playReplyFeedback(lr);
      }
    }

    const isMyTurn = room.status === "active" && st.phase === "playing" && st.winner_seat == null && st.turn_seat === room.my_seat && !pending;
    if (duelControls) {
      duelControls.classList.toggle("hidden", st.phase !== "playing" || st.winner_seat != null);
    }
    if (askBtn) askBtn.disabled = !isMyTurn;
    if (askLeagueInput) askLeagueInput.disabled = !isMyTurn;
    if (guessLeagueBtn) guessLeagueBtn.disabled = !isMyTurn;
    if (askTextBtn) askTextBtn.disabled = !isMyTurn;
    if (askTextInput) askTextInput.disabled = !isMyTurn;

    if (historyList) {
      const hist = st.history || [];
      if (!hist.length) {
        historyList.innerHTML = '<div class="muted small-note">لم تبدأ الأسئلة أو التخمينات بعد.</div>';
      } else {
        historyList.innerHTML = hist.slice().reverse().map((h) => {
          if (h.kind === "ask") {
            const qLabel = h.question
              ? `<strong>${escHtml(h.actor)}</strong> سأل: «${escHtml(h.question)}»`
              : `<strong>${escHtml(h.actor)}</strong> سأل عن ${escHtml(h.attr_ar)} «${escHtml(h.value)}»`;
            const respTag = h.responder ? `<span class="muted small-note">رد ${escHtml(h.responder)}:</span> ` : "";
            return `
              <div class="celeb-hist-row ${h.match ? 'is-yes' : 'is-no'}">
                <span>${qLabel}</span>
                <span>${respTag}<span class="badge ${h.match ? 'badge-ok' : 'badge-err'}">${h.match ? '✅ نعم' : '❌ لا'}</span></span>
              </div>
            `;
          }
          const p = h.player;
          return `
            <div class="celeb-hist-row guess ${h.is_win ? 'is-win' : ''}">
              <div style="display:flex; align-items:center; gap:0.55rem;">
                <img src="${p.photo}" alt="${p.name}" class="celeb-mini-avatar">
                <div>
                  <div><strong>${escHtml(h.actor)}</strong> خمّن: <strong>${escHtml(p.name)}</strong></div>
                  <div class="celeb-tags">
                    <span class="celeb-tag ${h.eq_league ? 'match-ok' : 'match-no'}">${h.eq_league ? '✅' : '❌'} ${p.league}</span>
                    <span class="celeb-tag ${h.eq_club ? 'match-ok' : 'match-no'}">${h.eq_club ? '✅' : '❌'} ${p.club}</span>
                    <span class="celeb-tag ${h.eq_country ? 'match-ok' : 'match-no'}">${h.eq_country ? '✅' : '❌'} ${p.flag} ${p.country}</span>
                  </div>
                </div>
              </div>
              ${h.is_win ? '<span class="badge badge-ok">🏆 صحيح!</span>' : ''}
            </div>
          `;
        }).join("");
      }
    }

    if (rematchBtn) {
      rematchBtn.classList.toggle("hidden", !(room.status === "active" && st.winner_seat != null));
    }

    renderSearchLists();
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

  if (pickLeagueInput) pickLeagueInput.addEventListener("input", renderSearchLists);
  if (pickSearch) pickSearch.addEventListener("input", renderSearchLists);
  if (guessLeagueInput) guessLeagueInput.addEventListener("input", renderSearchLists);
  if (guessSearch) guessSearch.addEventListener("input", renderSearchLists);

  if (guessLeagueBtn && guessLeagueInput) {
    guessLeagueBtn.addEventListener("click", () => {
      const val = guessLeagueInput.value.trim();
      if (!val) return;
      sendAction({ type: "ask", attr: "league", value: val });
    });
  }

  if (pickResults) {
    pickResults.addEventListener("click", (e) => {
      const btn = e.target.closest(".cl-pick-btn");
      if (!btn) return;
      sendAction({ type: "pick", player_id: btn.dataset.pid });
    });
  }

  if (guessResults) {
    guessResults.addEventListener("click", (e) => {
      const btn = e.target.closest(".cl-guess-btn");
      if (!btn || btn.disabled) return;
      sendAction({ type: "guess", player_id: btn.dataset.pid });
    });
  }

  async function submitFreeQuestion() {
    if (!askTextInput) return;
    const q = askTextInput.value.trim();
    if (!q) return;
    const ok = await sendAction({ type: "ask_text", question: q });
    if (ok) askTextInput.value = "";
  }

  if (askTextBtn) {
    askTextBtn.addEventListener("click", submitFreeQuestion);
  }
  if (askTextInput) {
    askTextInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submitFreeQuestion();
      }
    });
  }

  if (pendingYesBtn) {
    pendingYesBtn.addEventListener("click", () => sendAction({ type: "answer_pending", answer: "yes" }));
  }
  if (pendingNoBtn) {
    pendingNoBtn.addEventListener("click", () => sendAction({ type: "answer_pending", answer: "no" }));
  }

  if (askBtn) {
    askBtn.addEventListener("click", () => {
      if (!askAttrSel) return;
      const attr = askAttrSel.value;
      const val = attr === "league" && askLeagueInput
        ? askLeagueInput.value.trim()
        : (askValSel ? askValSel.value : "");
      if (!val) return;
      sendAction({ type: "ask", attr, value: val });
    });
  }

  if (ziadRevealBtn) {
    ziadRevealBtn.addEventListener("click", () => {
      ziadRevealedOn = !ziadRevealedOn;
      renderAll();
    });
  }

  if (rematchBtn) {
    rematchBtn.addEventListener("click", () => {
      ziadRevealedOn = false;
      lastAnnouncedReplySeq = 0;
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
