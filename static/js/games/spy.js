(function () {
  "use strict";

  let room = window.ARCADE_INIT;
  if (!room) return;

  const playersEl = document.getElementById("spy-players");
  const eventEl = document.getElementById("spy-event");
  const privBar = document.getElementById("spy-priv-bar");
  const privPeekBtn = document.getElementById("spy-priv-peek-btn");
  const privDoubleBtn = document.getElementById("spy-priv-double-btn");
  const privForceBtn = document.getElementById("spy-priv-force-btn");
  const privSecretBox = document.getElementById("spy-priv-secret-box");

  const envelopeStage = document.getElementById("spy-envelope-stage");
  const envelopeBtn = document.getElementById("spy-envelope-btn");
  const letterCard = document.getElementById("spy-letter-card");
  const letterContent = document.getElementById("spy-letter-content");
  const toggleHideBtn = document.getElementById("spy-toggle-hide-btn");

  const discussLayout = document.getElementById("spy-discuss-layout");
  const cluesCountEl = document.getElementById("spy-clues-count");
  const cluesListEl = document.getElementById("spy-clues-list");
  const clueForm = document.getElementById("spy-clue-form");
  const clueInput = document.getElementById("spy-clue-input");

  const wantVoteBtn = document.getElementById("spy-want-vote-btn");
  const voteProgressEl = document.getElementById("spy-vote-progress");
  const wantVoteListEl = document.getElementById("spy-want-vote-list");

  const votePanel = document.getElementById("spy-vote-panel");
  const voteTargetsEl = document.getElementById("spy-vote-targets");
  const voteWaitNote = document.getElementById("spy-vote-wait-note");

  const resultPanel = document.getElementById("spy-result-panel");
  const resultBanner = document.getElementById("spy-result-banner");
  const resultTally = document.getElementById("spy-result-tally");
  const rematchBtn = document.getElementById("spy-rematch-btn");

  const waitBanner = document.getElementById("arcade-wait-banner");
  const waitCountEl = document.getElementById("wait-player-count");
  const fillBotsBtn = document.getElementById("btn-fill-bots");
  const copyBtn = document.getElementById("copy-room-code-btn");

  let paperHidden = false;
  let lastClueKey = "";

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

  function playEnvelopeChime() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ac = new Ctx();
      [523, 659].forEach((freq, i) => {
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, ac.currentTime + i * 0.08);
        g.gain.setValueAtTime(0.08, ac.currentTime + i * 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + i * 0.08 + 0.16);
        osc.connect(g);
        g.connect(ac.destination);
        osc.start(ac.currentTime + i * 0.08);
        osc.stop(ac.currentTime + i * 0.08 + 0.17);
      });
    } catch (_) {}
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

  function renderAll() {
    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const st = room.state || {};
    const phase = st.phase || "reveal";
    const finished = phase === "finished";
    const openedArr = st.opened || [];
    const wantArr = st.want_vote || [];
    const votesSub = st.votes_submitted || [];

    if (playersEl) {
      playersEl.innerHTML = room.players.map((p) => {
        const badge = window.roleBadgeHtml ? window.roleBadgeHtml(p.role_badge, p.role_is_gold) : "";
        let tag = "";
        if (room.status === "active") {
          if (phase === "reveal") {
            tag = openedArr[p.seat]
              ? `<span class="badge badge-ok">📩 فتح الظرف</span>`
              : `<span class="badge badge-wait">✉️ مغلق</span>`;
          } else if (phase === "discuss") {
            tag = wantArr[p.seat]
              ? `<span class="badge badge-points">🗳️ يطلب التصويت</span>`
              : `<span class="badge badge-category">💬 يناقش</span>`;
          } else if (phase === "vote") {
            tag = votesSub[p.seat]
              ? `<span class="badge badge-ok">✅ صوّت</span>`
              : `<span class="badge badge-wait">⏳ يصوّت</span>`;
          } else if (finished && st.spy_seat === p.seat) {
            tag = `<span class="badge badge-err">🕵️ الجاسوس</span>`;
          }
        }
        return `
          <div class="xo-p-pill ${p.seat === room.my_seat ? "active" : ""}">
            ${p.seat === room.my_seat ? "👤" : (p.is_bot ? "🤖" : "👥")} ${esc(p.username)}${badge} ${tag}
          </div>
        `;
      }).join("");
    }

    if (eventEl) eventEl.textContent = st.last_event || "بانتظار اكتمال اللاعبين الـ 4 لبدء اللعبة...";

    const active = room.status === "active";
    const isPriv = !!(st.is_privileged && active && !finished);
    if (privBar) privBar.classList.toggle("hidden", !isPriv);
    if (privDoubleBtn) {
      privDoubleBtn.disabled = !!st.priv_double_vote;
      privDoubleBtn.textContent = st.priv_double_vote ? "✅ صوتك مضاعف (×2)" : "🎯 صوت مضاعف (×2)";
    }
    if (privForceBtn) {
      privForceBtn.disabled = phase === "vote";
    }
    if (privSecretBox) {
      if (isPriv && st.priv_peeked && st.priv_spy_seat !== null && st.priv_word) {
        const spyPl = room.players.find((p) => p.seat === st.priv_spy_seat);
        privSecretBox.classList.remove("hidden");
        privSecretBox.innerHTML = `👁️ <strong>كشف المسؤول السري:</strong> الجاسوس هو <span class="badge badge-err">🕵️ ${esc(spyPl ? spyPl.username : "")}</span> والشيء السري هو <span class="badge badge-ok">«${esc(st.priv_word)}»</span>`;
      } else {
        privSecretBox.classList.add("hidden");
      }
    }

    // Envelope & Secret Paper Card
    const showEnv = active && !finished;
    if (envelopeStage) envelopeStage.classList.toggle("hidden", !showEnv);
    if (showEnv) {
      const openedMe = !!st.opened_me;
      if (envelopeBtn) envelopeBtn.classList.toggle("hidden", openedMe);
      if (letterCard) letterCard.classList.toggle("hidden", !openedMe);
      if (openedMe && letterContent && toggleHideBtn) {
        toggleHideBtn.textContent = paperHidden ? "👁️ إظهار الورقة" : "🙈 إخفاء الورقة";
        if (paperHidden) {
          letterContent.innerHTML = `<div class="muted small-note" style="padding:0.4rem 0;">تم إخفاء الورقة مؤقتاً عن الشاشة — اضغط «إظهار الورقة» لرؤيتها.</div>`;
        } else if (st.am_i_spy) {
          letterContent.innerHTML = `
            <div class="spy-role-banner is-spy">
              <div class="spy-role-big">🕵️ أنت الجاسوس!</div>
              <p>لا تعلم ما هو الشيء السري! اقرأ مواصفات الباقين وحاول التمويه بدون أن يكتشفوك.</p>
            </div>
          `;
        } else {
          letterContent.innerHTML = `
            <div class="spy-role-banner is-citizen">
              <div class="spy-role-big">🏠 أنت مواطن!</div>
              <div class="spy-word-pill">الشيء السري: <strong>${esc(st.word || "...")}</strong></div>
              <p class="small-note">اكتب مواصفات تلمّح لهذا الشيء بدون أن تكشفه بوضوح للجاسوس!</p>
            </div>
          `;
        }
      }
    }

    // Discussion + Side Vote Button
    const inDiscuss = active && phase === "discuss";
    if (discussLayout) discussLayout.classList.toggle("hidden", !inDiscuss);
    if (inDiscuss) {
      const clues = st.clues || [];
      if (cluesCountEl) cluesCountEl.textContent = `${clues.length} رسالة`;
      const cKey = JSON.stringify(clues);
      if (cluesListEl && cKey !== lastClueKey) {
        lastClueKey = cKey;
        if (!clues.length) {
          cluesListEl.innerHTML = `<div class="muted small-note">اكتب مواصفات الشيء (بدون فضح الاسم) لتعرفوا من الجاسوس...</div>`;
        } else {
          cluesListEl.innerHTML = clues.map((c) => `
            <div class="spy-clue-msg ${c.seat === room.my_seat ? "is-me" : ""}">
              <span class="spy-clue-author">${esc(c.actor)}:</span>
              <span class="spy-clue-text">${esc(c.text)}</span>
            </div>
          `).join("");
          cluesListEl.scrollTop = cluesListEl.scrollHeight;
        }
      }

      const wantCnt = wantArr.filter(Boolean).length;
      const myWant = !!wantArr[room.my_seat];
      if (voteProgressEl) {
        voteProgressEl.textContent = `${wantCnt} / ${room.players.length} موافقون على التصويت`;
      }
      if (wantVoteBtn) {
        wantVoteBtn.classList.toggle("is-armed", myWant);
        wantVoteBtn.textContent = myWant
          ? "✅ طلبت التصويت (اضغط لإلغاء الطلب)"
          : "🗳️ زر التصويت";
      }
      if (wantVoteListEl) {
        wantVoteListEl.innerHTML = room.players.map((p) => {
          const w = !!wantArr[p.seat];
          return `<div class="spy-vote-chip ${w ? "is-yes" : ""}">${esc(p.username)}: ${w ? "🗳️ تصويت" : "💬 نقاش"}</div>`;
        }).join("");
      }
    }

    // Voting Phase
    const inVote = active && phase === "vote";
    if (votePanel) votePanel.classList.toggle("hidden", !inVote);
    if (inVote && voteTargetsEl) {
      const myVote = st.my_vote;
      if (voteWaitNote) {
        voteWaitNote.textContent = myVote !== null && myVote !== undefined
          ? "✅ تم تسجيل تصويتك! بانتظار بقية اللاعبين (أو يمكنك تغيير اختيارك قبل اكتمال الأصوات):"
          : "اختر اللاعب الذي تشك أنه الجاسوس:";
      }
      voteTargetsEl.innerHTML = room.players.map((p) => {
        if (p.seat === room.my_seat) return "";
        const picked = myVote === p.seat;
        return `
          <button type="button" class="spy-target-btn ${picked ? "is-picked" : ""}" data-target-seat="${p.seat}">
            <span class="spy-target-ico">${p.is_bot ? "🤖" : "👤"}</span>
            <span class="spy-target-name">${esc(p.username)}</span>
            <span class="badge ${picked ? "badge-err" : "badge-category"}">${picked ? "🎯 متّهم" : "صوّت ضده"}</span>
          </button>
        `;
      }).join("");
    }

    // Finished Result ("كشفت الجاسوس")
    if (resultPanel) resultPanel.classList.toggle("hidden", !(active && finished));
    if (active && finished) {
      const spyPl = room.players.find((p) => p.seat === st.spy_seat);
      const caught = st.winner_team === "citizens";
      if (resultBanner) {
        resultBanner.className = `spy-result-banner ${caught ? "is-caught" : "is-escaped"}`;
        resultBanner.innerHTML = caught
          ? `<h3>🕵️‍♂️ كشفت الجاسوس!</h3><p>فاز المواطنون! الجاسوس كان <strong>${esc(spyPl ? spyPl.username : "")}</strong> — والشيء السري هو <strong>«${esc(st.word || "")}»</strong>.</p>`
          : `<h3>🎭 فلت الجاسوس!</h3><p>فاز الجاسوس <strong>${esc(spyPl ? spyPl.username : "")}</strong> وخدع الفريق! الشيء السري كان <strong>«${esc(st.word || "")}»</strong>.</p>`;
      }
      if (resultTally) {
        const tally = st.vote_tally || [];
        resultTally.innerHTML = room.players.map((p) => {
          const isSpy = p.seat === st.spy_seat;
          return `
            <div class="spy-tally-row ${isSpy ? "is-spy-row" : ""}">
              <span>${isSpy ? "🕵️" : "🏠"} <strong>${esc(p.username)}</strong> ${isSpy ? "(الجاسوس)" : "(مواطن)"}</span>
              <span class="badge badge-points">${tally[p.seat] || 0} أصوات ضده</span>
            </div>
          `;
        }).join("");
      }
    }
  }

  if (envelopeBtn) {
    envelopeBtn.addEventListener("click", () => {
      playEnvelopeChime();
      sendAction({ type: "open_envelope" });
    });
  }
  if (toggleHideBtn) {
    toggleHideBtn.addEventListener("click", () => {
      paperHidden = !paperHidden;
      renderAll();
    });
  }
  if (clueForm && clueInput) {
    clueForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const txt = clueInput.value.trim();
      if (!txt) return;
      clueInput.value = "";
      sendAction({ type: "send_clue", text: txt });
    });
  }
  if (wantVoteBtn) wantVoteBtn.addEventListener("click", () => sendAction({ type: "toggle_vote_ready" }));
  if (voteTargetsEl) {
    voteTargetsEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".spy-target-btn[data-target-seat]");
      if (!btn) return;
      sendAction({ type: "cast_vote", target_seat: Number(btn.dataset.targetSeat) });
    });
  }
  if (rematchBtn) rematchBtn.addEventListener("click", () => sendAction({ type: "rematch" }));
  if (privPeekBtn) privPeekBtn.addEventListener("click", () => sendAction({ type: "priv_peek" }));
  if (privDoubleBtn) privDoubleBtn.addEventListener("click", () => sendAction({ type: "priv_double_vote" }));
  if (privForceBtn) privForceBtn.addEventListener("click", () => sendAction({ type: "priv_force_vote" }));

  let lastPollKey = "";
  renderAll();
  async function spyPollLoop() {
    try {
      const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/state`);
      if (res.ok) {
        const next = await res.json();
        const k = JSON.stringify([next.status, next.players.length, next.state]);
        if (k !== lastPollKey) {
          lastPollKey = k;
          room = next;
          renderAll();
        }
      }
    } catch (_) {}
    setTimeout(spyPollLoop, 1400);
  }
  setTimeout(spyPollLoop, 1400);
})();
