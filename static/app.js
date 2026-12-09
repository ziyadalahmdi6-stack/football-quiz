(function () {
  // Subtle animated ambient particles behind the glassmorphism UI
  const ambientCanvas = document.getElementById("ambient-canvas");
  if (ambientCanvas && ambientCanvas.getContext) {
    const ctx = ambientCanvas.getContext("2d");
    let w = 0;
    let h = 0;
    const count = 34;
    const particles = [];

    function resizeCanvas() {
      w = ambientCanvas.width = window.innerWidth;
      h = ambientCanvas.height = window.innerHeight;
    }

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * (w || 1200),
        y: Math.random() * (h || 800),
        vx: (Math.random() - 0.5) * 0.42,
        vy: (Math.random() - 0.5) * 0.42,
        r: Math.random() * 2.1 + 1.0,
        hue: i % 3 === 0 ? "rgba(251, 191, 36, 0.45)" : i % 2 === 0 ? "rgba(56, 189, 248, 0.45)" : "rgba(52, 211, 153, 0.5)",
      });
    }

    function tickBg() {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.hue;
        ctx.fill();

        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 135) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(52, 211, 153, ${0.11 * (1 - dist / 135)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }
      requestAnimationFrame(tickBg);
    }
    requestAnimationFrame(tickBg);
  }

  let soundEnabled = localStorage.getItem("quiz_sound") !== "off";
  const soundBtn = document.getElementById("sound-toggle");

  function updateSoundBtn() {
    if (!soundBtn) return;
    soundBtn.textContent = soundEnabled ? "🔊 الصوت" : "🔇 صامت";
  }

  if (soundBtn) {
    updateSoundBtn();
    soundBtn.addEventListener("click", () => {
      soundEnabled = !soundEnabled;
      localStorage.setItem("quiz_sound", soundEnabled ? "on" : "off");
      updateSoundBtn();
    });
  }

  function playTone(isCorrect) {
    if (!soundEnabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = isCorrect ? "triangle" : "sawtooth";
      const now = ctx.currentTime;
      if (isCorrect) {
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.09);
        osc.frequency.setValueAtTime(783.99, now + 0.18);
      } else {
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.setValueAtTime(175, now + 0.14);
      }
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.start(now);
      osc.stop(now + 0.35);
    } catch (_) {
      // Ignore audio restrictions
    }
  }

  // Copy LAN Share URL
  const copyBtn = document.getElementById("copy-share-btn");
  const shareInput = document.getElementById("share-url-input");
  if (copyBtn && shareInput) {
    copyBtn.addEventListener("click", async () => {
      const url = shareInput.value;
      try {
        await navigator.clipboard.writeText(url);
      } catch (_) {
        shareInput.select();
        document.execCommand("copy");
      }
      const prev = copyBtn.textContent;
      copyBtn.textContent = "✅ تم النسخ!";
      setTimeout(() => {
        copyBtn.textContent = prev;
      }, 1800);
    });
  }

  // Admin: Eye button to reveal/mask player passwords
  document.addEventListener("click", (e) => {
    const eyeBtn = e.target.closest(".btn-eye");
    if (!eyeBtn) return;
    const box = eyeBtn.closest(".pw-reveal-box");
    const maskedEl = box ? box.querySelector(".pw-masked") : null;
    if (!maskedEl) return;

    const shown = maskedEl.dataset.shown === "1";
    if (shown) {
      maskedEl.textContent = "••••••••";
      maskedEl.dataset.shown = "0";
      maskedEl.classList.remove("is-revealed");
      eyeBtn.textContent = "👁️";
    } else {
      maskedEl.textContent = maskedEl.dataset.secret || "";
      maskedEl.dataset.shown = "1";
      maskedEl.classList.add("is-revealed");
      eyeBtn.textContent = "🙈";
    }
  });

  // Live flag/map preview in admin add-question form
  const addFlagSelect = document.getElementById("add-flag-select");
  const addMapSelect = document.getElementById("add-map-select");
  const addFlagPreview = document.getElementById("add-flag-preview");
  const addFlagWrap = document.getElementById("add-flag-preview-wrap");

  function updateAddMediaPreview(sourceType) {
    if (!addFlagPreview || !addFlagWrap) return;
    if (sourceType === "flag" && addFlagSelect && addFlagSelect.value) {
      if (addMapSelect) addMapSelect.value = "";
      addFlagPreview.src = `/flag/${addFlagSelect.value}.svg`;
      addFlagWrap.classList.remove("hidden");
      return;
    }
    if (sourceType === "map" && addMapSelect && addMapSelect.value) {
      if (addFlagSelect) addFlagSelect.value = "";
      addFlagPreview.src = `/static/maps/${addMapSelect.value}.svg`;
      addFlagWrap.classList.remove("hidden");
      return;
    }
    if ((!addFlagSelect || !addFlagSelect.value) && (!addMapSelect || !addMapSelect.value)) {
      addFlagPreview.src = "";
      addFlagWrap.classList.add("hidden");
    }
  }

  if (addFlagSelect) {
    addFlagSelect.addEventListener("change", () => updateAddMediaPreview("flag"));
  }
  if (addMapSelect) {
    addMapSelect.addEventListener("change", () => updateAddMediaPreview("map"));
  }

  // Quiz stage logic (6-option picker + live same-screen category & sub-category switcher)
  const stage = document.getElementById("quiz-stage");
  if (stage) {
    let currentGroup = stage.dataset.group || "all";
    let currentCategory = stage.dataset.category || "الكل";
    const pickerScreen = document.getElementById("quiz-picker-screen");
    const stageWrap = document.getElementById("quiz-stage-wrap");
    const togglePickerBtn = document.getElementById("btn-toggle-quiz-picker");
    const inlineDrawer = document.getElementById("inline-group-drawer");
    const activeGroupBadge = document.getElementById("active-group-badge");
    const groupStrip = document.getElementById("quiz-group-strip");
    const subcatPillsWrap = document.getElementById("quiz-subcat-pills");
    const card = document.getElementById("question-card");
    const completedCard = document.getElementById("completed-card");
    const completedMsg = document.getElementById("completed-msg");
    const grid = document.getElementById("options-grid");
    const feedback = document.getElementById("feedback-banner");
    const feedbackTitle = document.getElementById("feedback-title");
    const feedbackHint = document.getElementById("feedback-hint");
    const nextBtn = document.getElementById("next-btn");
    const speakQuestionBtn = document.getElementById("btn-speak-question");
    const speakFeedbackBtn = document.getElementById("btn-speak-feedback");
    const completedSwitchBtn = document.getElementById("btn-completed-switch");

    const AR_ONES = ["", "واحد", "اثنين", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة"];
    const AR_TEENS = ["عشرة", "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر"];
    const AR_TENS = ["", "عشرة", "عشرين", "ثلاثين", "أربعين", "خمسين", "ستين", "سبعين", "ثمانين", "تسعين"];
    const AR_HUNDREDS = ["", "مئة", "مئتين", "ثلاثمئة", "أربعمئة", "خمسمئة", "ستمئة", "سبعمئة", "ثمانمئة", "تسعمئة"];
    const AR_PRONOUNCE_MAP = [
      ["أوروغواي", "أُورُغْوَايْ"],
      ["اوروغواي", "أُورُغْوَايْ"],
      ["الأوروغواي", "الأُورُغْوَايْ"],
      ["أوروجواي", "أُورُغْوَايْ"],
      ["كرواتيا", "كْرُوَاتْيَا"],
      ["كيليان مبابي", "كِيلْيَانْ مْبَابِي"],
      ["إيرلينغ هالاند", "إِيرْلِينْغْ هَالَانْدْ"],
      ["جكارو", "جَاكَارُو"],
      ["جاكارو", "جَاكَارُو"],
      ["MSN", "إم إس إن"],
      ["VAR", "فار"],
      ["FIFA", "فيفا"],
    ];

    function numberToArabicWords(n) {
      if (n < 0) return "سالب " + numberToArabicWords(-n);
      if (n === 0) return "صفر";
      if (n >= 1000000) return String(n);
      const parts = [];
      const thousands = Math.floor(n / 1000);
      const rem = n % 1000;
      if (thousands === 1) parts.push("ألف");
      else if (thousands === 2) parts.push("ألفين");
      else if (thousands >= 3 && thousands <= 10) parts.push(AR_ONES[thousands] + " آلاف");
      else if (thousands > 10) parts.push(numberToArabicWords(thousands) + " ألف");

      if (rem) {
        const sub = [];
        const hundreds = Math.floor(rem / 100);
        const rest = rem % 100;
        if (hundreds) sub.push(AR_HUNDREDS[hundreds]);
        if (rest >= 1 && rest <= 9) sub.push(AR_ONES[rest]);
        else if (rest >= 10 && rest <= 19) sub.push(AR_TEENS[rest - 10]);
        else if (rest >= 20) {
          const ones = rest % 10;
          const tens = Math.floor(rest / 10);
          sub.push(ones ? `${AR_ONES[ones]} و${AR_TENS[tens]}` : AR_TENS[tens]);
        }
        parts.push(sub.join(" و"));
      }
      return parts.join(" و");
    }

    function normalizeArabicSpeech(raw) {
      let s = String(raw || "").replace(/[✅❌🔥🎯🎙️🎤•]/g, " ");
      s = s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
      for (const [src, dst] of AR_PRONOUNCE_MAP) {
        s = s.split(src).join(dst);
      }
      s = s.replace(/\d+(?:\.\d+)?/g, (numStr) => {
        if (numStr.includes(".")) {
          const [w, f] = numStr.split(".");
          return `${numberToArabicWords(parseInt(w, 10))} فاصلة ${numberToArabicWords(parseInt(f, 10))}`;
        }
        const val = parseInt(numStr, 10);
        return val > 999999 ? numStr : numberToArabicWords(val);
      });
      return s.replace(/\s*:\s*/g, "، ").replace(/\s+/g, " ").trim();
    }

    let activeSpeakBtn = null;
    let activeAudio = null;
    let speakSeq = 0;

    function stopSpeech() {
      speakSeq += 1;
      if (activeAudio) {
        try {
          activeAudio.pause();
          activeAudio.currentTime = 0;
          activeAudio.src = "";
        } catch (_) {}
        activeAudio = null;
      }
      try {
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      } catch (_) {}
      document.querySelectorAll(".is-speaking").forEach((el) => el.classList.remove("is-speaking"));
      activeSpeakBtn = null;
    }

    function speakWithSynthesis(cleanText, triggerBtn, token) {
      if (token !== speakSeq) return;
      if (!("speechSynthesis" in window)) {
        if (triggerBtn) triggerBtn.classList.remove("is-speaking");
        if (activeSpeakBtn === triggerBtn) activeSpeakBtn = null;
        return;
      }
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.lang = "ar-SA";
      utter.rate = 0.9;
      utter.pitch = 1.02;
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      const arVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("ar"));
      if (arVoice) utter.voice = arVoice;
      utter.onend = () => {
        if (triggerBtn) triggerBtn.classList.remove("is-speaking");
        if (activeSpeakBtn === triggerBtn) activeSpeakBtn = null;
      };
      utter.onerror = () => {
        if (triggerBtn) triggerBtn.classList.remove("is-speaking");
        if (activeSpeakBtn === triggerBtn) activeSpeakBtn = null;
      };
      window.speechSynthesis.speak(utter);
    }

    function speakArabic(text, triggerBtn) {
      const isPlaying =
        (activeAudio && !activeAudio.paused) ||
        ("speechSynthesis" in window && window.speechSynthesis.speaking);
      const wasSame = activeSpeakBtn === triggerBtn && isPlaying;
      stopSpeech();
      if (wasSame || !text) return;

      const rawClean = String(text).replace(/[✅❌🔥🎯🎙️🎤•]/g, " ").trim();
      const normalizedText = normalizeArabicSpeech(rawClean);
      if (!normalizedText) return;

      const token = speakSeq;
      if (triggerBtn) {
        triggerBtn.classList.add("is-speaking");
        activeSpeakBtn = triggerBtn;
      }

      const audio = new Audio(`/api/tts?text=${encodeURIComponent(rawClean)}`);
      activeAudio = audio;
      let fellBack = false;
      const fallback = () => {
        if (fellBack || token !== speakSeq) return;
        fellBack = true;
        if (activeAudio === audio) activeAudio = null;
        speakWithSynthesis(normalizedText, triggerBtn, token);
      };

      audio.onended = () => {
        if (token !== speakSeq) return;
        if (activeAudio === audio) activeAudio = null;
        if (triggerBtn) triggerBtn.classList.remove("is-speaking");
        if (activeSpeakBtn === triggerBtn) activeSpeakBtn = null;
      };
      audio.onerror = fallback;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(fallback);
      }
    }

    if ("speechSynthesis" in window && window.speechSynthesis.getVoices) {
      window.speechSynthesis.getVoices();
    }

    if (speakQuestionBtn && grid) {
      speakQuestionBtn.addEventListener("click", () => {
        const qText = (document.getElementById("q-text")?.textContent || "").trim();
        const optNames = ["الخيار الأول", "الخيار الثاني", "الخيار الثالث", "الخيار الرابع"];
        const opts = Array.from(grid.querySelectorAll(".option-btn .option-label")).map(
          (el, idx) => `${optNames[idx] || ""}: ${(el.textContent || "").trim()}`
        );
        speakArabic(`${qText}. ${opts.join("، ")}`, speakQuestionBtn);
      });
    }

    if (speakFeedbackBtn) {
      speakFeedbackBtn.addEventListener("click", () => {
        const t = (feedbackTitle?.textContent || "").trim();
        const h = (feedbackHint?.textContent || "").trim();
        speakArabic(h ? `${t}. ${h}` : t, speakFeedbackBtn);
      });
    }

    if (grid) {
      grid.addEventListener("click", (e) => {
        const micBtn = e.target.closest(".option-mic-btn");
        if (!micBtn) return;
        e.stopPropagation();
        const row = micBtn.closest(".option-row");
        const lbl = row ? row.querySelector(".option-label")?.textContent : "";
        const letter = row ? row.querySelector(".option-letter")?.textContent : "";
        if (lbl) speakArabic(`${letter ? letter + ": " : ""}${lbl}`, micBtn);
      });
    }

    function updateStatsUI(stats) {
      if (!stats) return;
      const scoreEl = document.getElementById("stat-score");
      const correctEl = document.getElementById("stat-correct");
      const wrongEl = document.getElementById("stat-wrong");
      const streakEl = document.getElementById("stat-streak");
      const rankEl = document.getElementById("stat-rank");
      const progEl = document.getElementById("stat-progress");
      const fillEl = document.getElementById("progress-fill");

      if (scoreEl) scoreEl.textContent = stats.score;
      if (correctEl) correctEl.textContent = stats.correct_count;
      if (wrongEl) wrongEl.textContent = stats.wrong_count;
      if (streakEl) streakEl.textContent = `${stats.streak} 🔥`;
      if (rankEl) rankEl.textContent = `#${stats.rank}`;
      if (progEl) progEl.textContent = `${stats.answered_count} / ${stats.total_questions}`;
      if (fillEl) {
        const pct = stats.total_questions > 0
          ? Math.round((stats.answered_count / stats.total_questions) * 100)
          : 0;
        fillEl.style.width = `${pct}%`;
      }
    }

    if (card && grid) {
      let locked = false;
      let privDoubleActive = false;
      const privRevealBtn = document.getElementById("priv-quiz-reveal-btn");
      const privDoubleBtn = document.getElementById("priv-quiz-double-btn");

      if (privRevealBtn) {
        privRevealBtn.addEventListener("click", () => {
          if (locked) return;
          const idxRaw = card.dataset.privCorrect;
          if (idxRaw === undefined || idxRaw === "") return;
          const cIdx = Number(idxRaw);
          grid.querySelectorAll(".option-btn").forEach((b) => {
            if (Number(b.dataset.index) === cIdx) {
              b.style.borderColor = "#fbbf24";
              b.style.boxShadow = "0 0 18px rgba(251, 191, 36, 0.7)";
            }
          });
          privRevealBtn.classList.add("is-active");
        });
      }

      if (privDoubleBtn) {
        privDoubleBtn.addEventListener("click", () => {
          if (locked) return;
          privDoubleActive = !privDoubleActive;
          privDoubleBtn.classList.toggle("is-active", privDoubleActive);
          privDoubleBtn.textContent = privDoubleActive ? "⚡ نقاط ×2 (مفعّلة)" : "⚡ نقاط ×2";
        });
      }

      grid.addEventListener("click", async (e) => {
        const btn = e.target.closest(".option-btn");
        if (!btn || locked) return;
        locked = true;

        const qId = Number(card.dataset.questionId);
        const selected = Number(btn.dataset.index);
        const allBtns = grid.querySelectorAll(".option-btn");
        allBtns.forEach((b) => (b.disabled = true));

        try {
          const res = await fetch("/api/answer", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              question_id: qId,
              selected_option: selected,
              group: currentGroup,
              category: currentCategory,
              priv_double: privDoubleActive,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            alert(data.error || "حدث خطأ أثناء إرسال الإجابة.");
            locked = false;
            allBtns.forEach((b) => (b.disabled = false));
            return;
          }

          allBtns.forEach((b) => {
            const idx = Number(b.dataset.index);
            if (idx === data.correct_index) {
              b.classList.add("correct");
            } else if (idx === selected && !data.is_correct) {
              b.classList.add("wrong");
            }
          });

          playTone(data.is_correct);
          feedback.classList.remove("hidden", "is-correct", "is-wrong");
          feedback.classList.add(data.is_correct ? "is-correct" : "is-wrong");

          if (data.is_correct) {
            const bonusText = data.streak_bonus > 0 ? ` (+${data.streak_bonus} بونص سلسلة 🔥)` : "";
            feedbackTitle.textContent = `✅ إجابة صحيحة! حصلت على +${data.points_earned} نقطة${bonusText}`;
          } else {
            feedbackTitle.textContent = "❌ إجابة غير صحيحة — تم توضيح الإجابة الصحيحة باللون الأخضر";
          }
          feedbackHint.textContent = data.hint || "";
          updateStatsUI(data.stats);
          if (window._quizAutoNextTimer) clearTimeout(window._quizAutoNextTimer);
          window._quizAutoNextTimer = setTimeout(() => {
            if (nextBtn) nextBtn.click();
          }, 1150);
        } catch (_) {
          alert("تعذر الاتصال بالسيرفر. تأكد أن البرنامج ما زال يعمل.");
          locked = false;
          allBtns.forEach((b) => (b.disabled = false));
        }
      });

      function renderQuestionData(data) {
        updateStatsUI(data.stats);
        if (data.group) currentGroup = data.group;
        if (data.category) currentCategory = data.category;
        stage.dataset.group = currentGroup;
        stage.dataset.category = currentCategory;

        if (activeGroupBadge && data.group_title) {
          activeGroupBadge.textContent = `${data.group_icon || "🎯"} ${data.group_title}`;
        }
        if (groupStrip) {
          groupStrip.querySelectorAll(".quiz-group-pill").forEach((pill) => {
            pill.classList.toggle("active", (pill.dataset.group || "all") === currentGroup);
          });
        }
        if (subcatPillsWrap && Array.isArray(data.subcategories)) {
          subcatPillsWrap.innerHTML = "";
          data.subcategories.forEach((sc) => {
            const a = document.createElement("a");
            a.href = `/play?group=${encodeURIComponent(currentGroup)}&category=${encodeURIComponent(sc)}`;
            a.className = `pill ${sc === currentCategory ? "active" : ""}`;
            a.dataset.cat = sc;
            a.textContent = sc;
            subcatPillsWrap.appendChild(a);
          });
        }

        if (data.done || !data.question) {
          card.classList.add("hidden");
          if (completedCard) {
            completedCard.classList.remove("hidden");
            if (completedMsg) {
              completedMsg.textContent =
                currentCategory === "الكل"
                  ? "لقد أكملت جميع الأسئلة المتوفرة في هذا القسم حالياً."
                  : `لقد أكملت جميع الأسئلة في قسم «${currentCategory}».`;
            }
            if (data.stats) {
              const cs = document.getElementById("completed-score");
              const cc = document.getElementById("completed-correct");
              const cw = document.getElementById("completed-wrong");
              const cb = document.getElementById("completed-streak");
              if (cs) cs.textContent = data.stats.score;
              if (cc) cc.textContent = data.stats.correct_count;
              if (cw) cw.textContent = data.stats.wrong_count;
              if (cb) cb.textContent = data.stats.best_streak;
            }
          }
          locked = false;
          return;
        }

        if (completedCard) completedCard.classList.add("hidden");
        card.classList.remove("hidden");

        const q = data.question;
        card.dataset.questionId = q.id;
        if (q.priv_correct_index !== undefined && q.priv_correct_index !== null) {
          card.dataset.privCorrect = String(q.priv_correct_index);
        } else {
          delete card.dataset.privCorrect;
        }
        if (privRevealBtn) privRevealBtn.classList.remove("is-active");
        privDoubleActive = false;
        if (privDoubleBtn) {
          privDoubleBtn.classList.remove("is-active");
          privDoubleBtn.textContent = "⚡ نقاط ×2";
        }
        document.getElementById("q-category").textContent = q.category;
        document.getElementById("q-points").textContent = `+${q.points} نقطة`;
        document.getElementById("q-text").textContent = q.question_text;

        const mediaWrap = document.getElementById("q-media");
        const mediaImg = document.getElementById("q-image");
        if (mediaWrap && mediaImg) {
          if (q.image_url) {
            mediaImg.src = q.image_url;
            mediaWrap.classList.remove("hidden");
          } else {
            mediaImg.src = "";
            mediaWrap.classList.add("hidden");
          }
        }

        const allBtns = grid.querySelectorAll(".option-btn");
        allBtns.forEach((b, idx) => {
          b.disabled = false;
          b.classList.remove("correct", "wrong");
          b.style.borderColor = "";
          b.style.boxShadow = "";
          b.querySelector(".option-label").textContent = q.options[idx];
        });

        feedback.classList.add("hidden");
        feedback.classList.remove("is-correct", "is-wrong");
        locked = false;
      }

      async function loadCategoryInPlace(groupId, catName) {
        if (window._quizAutoNextTimer) {
          clearTimeout(window._quizAutoNextTimer);
          window._quizAutoNextTimer = null;
        }
        stopSpeech();
        if (pickerScreen) pickerScreen.classList.add("hidden");
        if (stageWrap) stageWrap.classList.remove("hidden");
        if (inlineDrawer) inlineDrawer.classList.add("hidden");
        if (togglePickerBtn) togglePickerBtn.setAttribute("aria-expanded", "false");

        try {
          const url = `/api/next-question?group=${encodeURIComponent(groupId || "all")}&category=${encodeURIComponent(catName || "الكل")}`;
          const res = await fetch(url);
          const data = await res.json();
          renderQuestionData(data);
          if (window.history && window.history.replaceState) {
            const nextUrl = `/play?group=${encodeURIComponent(currentGroup)}&category=${encodeURIComponent(currentCategory)}`;
            window.history.replaceState({}, "", nextUrl);
          }
        } catch (_) {
          window.location.href = `/play?group=${encodeURIComponent(groupId || "all")}&category=${encodeURIComponent(catName || "الكل")}`;
        }
      }

      if (pickerScreen) {
        pickerScreen.addEventListener("click", (e) => {
          const btn = e.target.closest(".quiz-group-card, .quiz-group-card-all");
          if (!btn) return;
          loadCategoryInPlace(btn.dataset.group || "all", btn.dataset.defaultCat || "الكل");
        });
      }

      if (togglePickerBtn && inlineDrawer) {
        togglePickerBtn.addEventListener("click", () => {
          const opening = inlineDrawer.classList.contains("hidden");
          inlineDrawer.classList.toggle("hidden");
          togglePickerBtn.setAttribute("aria-expanded", opening ? "true" : "false");
        });
        inlineDrawer.addEventListener("click", (e) => {
          const btn = e.target.closest(".quiz-group-card");
          if (!btn) return;
          loadCategoryInPlace(btn.dataset.group || "all", btn.dataset.defaultCat || "الكل");
        });
      }

      if (groupStrip) {
        groupStrip.addEventListener("click", (e) => {
          const btn = e.target.closest(".quiz-group-pill");
          if (!btn) return;
          loadCategoryInPlace(btn.dataset.group || "all", btn.dataset.defaultCat || "الكل");
        });
      }

      if (subcatPillsWrap) {
        subcatPillsWrap.addEventListener("click", (e) => {
          const pill = e.target.closest(".pill");
          if (!pill) return;
          e.preventDefault();
          loadCategoryInPlace(currentGroup, pill.dataset.cat || pill.textContent.trim());
        });
      }

      if (completedSwitchBtn) {
        completedSwitchBtn.addEventListener("click", () => {
          if (inlineDrawer) {
            inlineDrawer.classList.remove("hidden");
            if (togglePickerBtn) togglePickerBtn.setAttribute("aria-expanded", "true");
            inlineDrawer.scrollIntoView({ behavior: "smooth", block: "nearest" });
          } else if (pickerScreen && stageWrap) {
            stageWrap.classList.add("hidden");
            pickerScreen.classList.remove("hidden");
          }
        });
      }

      if (nextBtn) {
        nextBtn.addEventListener("click", async () => {
          if (window._quizAutoNextTimer) {
            clearTimeout(window._quizAutoNextTimer);
            window._quizAutoNextTimer = null;
          }
          stopSpeech();
          try {
            const res = await fetch(
              `/api/next-question?group=${encodeURIComponent(currentGroup)}&category=${encodeURIComponent(currentCategory)}`
            );
            const data = await res.json();
            renderQuestionData(data);
          } catch (_) {
            window.location.reload();
          }
        });
      }
    }
  }
})();

function startLeaderboardAutoRefresh() {
  const viewport = document.getElementById("leaderboard-viewport");
  const refreshBtn = document.getElementById("refresh-board-btn");
  const prevBtn = document.getElementById("lb-prev-btn");
  const nextBtn = document.getElementById("lb-next-btn");
  const pillsWrap = document.getElementById("lb-page-pills");
  if (!viewport) return;

  const PAGE_SIZE = 10;

  function medal(rank) {
    if (rank === 1) return "🥇";
    if (rank === 2) return "🥈";
    if (rank === 3) return "🥉";
    return `#${rank}`;
  }

  function escapeHtml(str) {
    const d = document.createElement("div");
    d.textContent = str;
    return d.innerHTML;
  }

  function presenceBadge(isOnline) {
    return isOnline
      ? '<span class="lb-status-pill is-online"><span class="lb-status-dot"></span>متصل</span>'
      : '<span class="lb-status-pill is-offline"><span class="lb-status-dot"></span>غير متصل</span>';
  }

  function getPanels() {
    return Array.from(viewport.querySelectorAll(".lb-page-panel"));
  }

  function scrollToPanel(idx) {
    const panels = getPanels();
    if (!panels.length) return;
    const clamped = Math.max(0, Math.min(panels.length - 1, idx));
    panels[clamped].scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
    updateActivePill(clamped);
  }

  function getCurrentPanelIndex() {
    const panels = getPanels();
    if (panels.length <= 1) return 0;
    const vRect = viewport.getBoundingClientRect();
    let bestIdx = 0;
    let bestDist = Infinity;
    panels.forEach((p, idx) => {
      const pRect = p.getBoundingClientRect();
      // In RTL, inline-start aligns right edge; measure distance between right edges
      const dist = Math.abs(pRect.right - vRect.right);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }

  function updateActivePill(activeIdx) {
    if (!pillsWrap) return;
    const pills = Array.from(pillsWrap.querySelectorAll(".lb-page-pill"));
    pills.forEach((b, i) => b.classList.toggle("active", i === activeIdx));
  }

  function buildPills(totalPlayers) {
    if (!pillsWrap) return;
    const panels = getPanels();
    const totalPages = Math.max(1, panels.length);
    pillsWrap.innerHTML = panels
      .map((_, idx) => {
        const start = idx * PAGE_SIZE + 1;
        const end = Math.min(totalPlayers || PAGE_SIZE, (idx + 1) * PAGE_SIZE);
        const label = totalPlayers > 0 ? `#${start}–#${end}` : "#1";
        return `<button type="button" class="lb-page-pill" data-lb-jump="${idx}">${label}</button>`;
      })
      .join("");
    pillsWrap.querySelectorAll(".lb-page-pill").forEach((btn) => {
      btn.addEventListener("click", () => scrollToPanel(Number(btn.dataset.lbJump || 0)));
    });
    if (prevBtn) prevBtn.disabled = totalPages <= 1;
    if (nextBtn) nextBtn.disabled = totalPages <= 1;
    updateActivePill(getCurrentPanelIndex());
  }

  function renderPlayers(players) {
    const prevScrollLeft = viewport.scrollLeft;
    const onlineEl = document.getElementById("lb-online-count");
    const totalEl = document.getElementById("lb-total-count");
    const onlineCount = (players || []).filter((p) => p && p.is_online).length;
    if (onlineEl) onlineEl.textContent = `🟢 ${onlineCount} متصل الآن`;
    if (totalEl) totalEl.textContent = `👥 ${(players || []).length} لاعب • 10 لكل صفحة`;
    if (!players || players.length === 0) {
      viewport.classList.remove("has-multi");
      viewport.innerHTML = `
        <div class="lb-page-panel" data-lb-page="0">
          <div class="table-wrap">
            <table class="data-table leaderboard-table" id="leaderboard-table">
              <thead>
                <tr>
                  <th>الترتيب</th>
                  <th>اللاعب</th>
                  <th>الحالة</th>
                  <th>النقاط</th>
                  <th>نقاط الضرب</th>
                  <th>صح</th>
                  <th>غلط</th>
                  <th>أفضل سلسلة</th>
                  <th>التقدم</th>
                </tr>
              </thead>
              <tbody id="leaderboard-body">
                <tr><td colspan="9" class="empty-cell">لا يوجد لاعبون مسجلون بعد.</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
      buildPills(0);
      return;
    }

    const groups = [];
    for (let i = 0; i < players.length; i += PAGE_SIZE) {
      groups.push(players.slice(i, i + PAGE_SIZE));
    }
    viewport.classList.toggle("has-multi", groups.length > 1);

    viewport.innerHTML = groups
      .map((group, gIdx) => {
        const gStart = gIdx * PAGE_SIZE + 1;
        const gEnd = gStart + group.length - 1;
        const rowsHtml = group
          .map((p) => {
            const highlight = window.CURRENT_USER_ID && p.id === window.CURRENT_USER_ID ? "highlight-row" : "";
            const badge = p.role_badge
              ? ` <span class="role-chip ${p.role_is_gold || p.role_badge === "المشرف الرئيسي" ? "role-gold" : "role-mod"}">${escapeHtml(p.role_badge)}</span>`
              : "";
            const rankChip = p.rank_label
              ? ` <span class="rank-pill rank-${escapeHtml(p.rank_tier || "bronze")}">${escapeHtml(p.rank_label)}</span>`
              : "";
            const shopTitle = p.equipped_title_label
              ? ` <span class="shop-title-chip">${escapeHtml(p.equipped_title_label)}</span>`
              : "";
            const nameCls = [p.equipped_color || "", p.equipped_frame || ""].filter(Boolean).join(" ");
            return `
              <tr class="${highlight}">
                <td>${medal(p.rank)}</td>
                <td><strong class="${escapeHtml(nameCls)}">${escapeHtml(p.username)}</strong>${rankChip}${shopTitle}${badge}</td>
                <td>${presenceBadge(!!p.is_online)}</td>
                <td><span class="gold bold">${p.score}</span></td>
                <td><span class="badge badge-points">✖️➗ ${p.math_points ?? 0}</span></td>
                <td class="emerald bold">${p.correct_count}</td>
                <td class="red bold">${p.wrong_count}</td>
                <td>${p.best_streak} 🔥</td>
                <td>${p.answered_count} / ${p.total_questions} (${p.progress_pct}%)</td>
              </tr>
            `;
          })
          .join("");

        return `
          <div class="lb-page-panel" data-lb-page="${gIdx}">
            <div class="lb-page-head">
              <span class="badge badge-category">المراكز #${gStart} إلى #${gEnd}</span>
              <span class="muted small-note">${group.length} / 10 أسماء</span>
            </div>
            <div class="table-wrap" style="margin-top:0.35rem;">
              <table class="data-table leaderboard-table" ${gIdx === 0 ? 'id="leaderboard-table"' : ""}>
                <thead>
                  <tr>
                    <th>الترتيب</th>
                    <th>اللاعب</th>
                    <th>الحالة</th>
                    <th>النقاط</th>
                    <th>نقاط الضرب</th>
                    <th>صح</th>
                    <th>غلط</th>
                    <th>أفضل سلسلة</th>
                    <th>التقدم</th>
                  </tr>
                </thead>
                <tbody ${gIdx === 0 ? 'id="leaderboard-body"' : ""}>${rowsHtml}</tbody>
              </table>
            </div>
          </div>
        `;
      })
      .join("");

    viewport.scrollLeft = prevScrollLeft;
    buildPills(players.length);
  }

  // Convert mouse wheel vertical motion into horizontal scroll across leaderboard panels/columns
  viewport.addEventListener(
    "wheel",
    (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const vpMax = viewport.scrollWidth - viewport.clientWidth;
      let target = null;
      if (vpMax > 2) {
        target = viewport;
      } else {
        const tw = e.target.closest(".table-wrap");
        if (tw && tw.scrollWidth - tw.clientWidth > 2) {
          target = tw;
        }
      }
      if (!target) return;

      const maxScroll = target.scrollWidth - target.clientWidth;
      const isRtl = getComputedStyle(target).direction === "rtl";
      const cur = target.scrollLeft;
      if (isRtl) {
        const atStart = cur >= -2;
        const atEnd = cur <= -(maxScroll - 2);
        if ((e.deltaY < 0 && atStart) || (e.deltaY > 0 && atEnd)) return;
        e.preventDefault();
        target.scrollLeft = cur - e.deltaY * 1.4;
      } else {
        const atStart = cur <= 2;
        const atEnd = cur >= maxScroll - 2;
        if ((e.deltaY < 0 && atStart) || (e.deltaY > 0 && atEnd)) return;
        e.preventDefault();
        target.scrollLeft = cur + e.deltaY * 1.4;
      }
    },
    { passive: false }
  );

  // Mouse click-and-drag horizontal scrolling
  let isDown = false;
  let startX = 0;
  let startScrollLeft = 0;
  viewport.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || e.target.closest("button, a, input")) return;
    isDown = true;
    startX = e.pageX;
    startScrollLeft = viewport.scrollLeft;
    viewport.classList.add("is-dragging");
  });
  window.addEventListener("mousemove", (e) => {
    if (!isDown) return;
    const dx = e.pageX - startX;
    viewport.scrollLeft = startScrollLeft - dx;
  });
  window.addEventListener("mouseup", () => {
    if (!isDown) return;
    isDown = false;
    viewport.classList.remove("is-dragging");
    updateActivePill(getCurrentPanelIndex());
  });

  viewport.addEventListener("scroll", () => {
    updateActivePill(getCurrentPanelIndex());
  });

  if (prevBtn) {
    prevBtn.addEventListener("click", () => scrollToPanel(getCurrentPanelIndex() - 1));
  }
  if (nextBtn) {
    nextBtn.addEventListener("click", () => scrollToPanel(getCurrentPanelIndex() + 1));
  }

  // Initialize pills for SSR rows
  const initialCount = Array.from(viewport.querySelectorAll("tbody tr")).filter(
    (tr) => !tr.querySelector(".empty-cell")
  ).length;
  buildPills(initialCount);

  async function refreshBoard() {
    try {
      const res = await fetch("/api/leaderboard");
      const data = await res.json();
      renderPlayers(data.players || []);
      const snakeBody = document.getElementById("snake-lb-body");
      if (snakeBody && Array.isArray(data.snake_scores)) {
        if (data.snake_scores.length === 0) {
          snakeBody.innerHTML = '<tr><td colspan="4" class="empty-cell">لا توجد نقاط مسجلة في ثعبان النوكيا بعد.</td></tr>';
        } else {
          snakeBody.innerHTML = data.snake_scores
            .map((s) => {
              const highlight = window.CURRENT_USER_ID && s.user_id === window.CURRENT_USER_ID ? "highlight-row" : "";
              const badge = s.role_badge
                ? ` <span class="role-chip ${s.role_is_gold || s.role_badge === "المشرف الرئيسي" ? "role-gold" : "role-mod"}">${escapeHtml(s.role_badge)}</span>`
                : "";
              return `
                <tr class="${highlight}">
                  <td>${medal(s.rank)}</td>
                  <td><strong>${escapeHtml(s.username)}</strong>${badge}</td>
                  <td>${presenceBadge(!!s.is_online)}</td>
                  <td class="gold bold">🐍 ${s.best_score}</td>
                </tr>
              `;
            })
            .join("");
        }
      }
    } catch (_) {
      // Ignore transient network errors
    }
  }

  if (refreshBtn) {
    refreshBtn.addEventListener("click", refreshBoard);
  }
  setInterval(refreshBoard, 5000);
}

// Client Device Detection (Android / iOS / iPad / Laptop / Desktop)
(function () {
  async function gatherDeviceHint() {
    const hint = {
      platform: (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "",
      max_touch: navigator.maxTouchPoints || 0,
      screen_w: Math.max(window.screen ? window.screen.width : 0, window.innerWidth || 0),
      screen_h: Math.max(window.screen ? window.screen.height : 0, window.innerHeight || 0),
      coarse_pointer: !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches),
      has_battery: null,
    };
    try {
      if (navigator.getBattery) {
        const bat = await navigator.getBattery();
        // Desktop PCs generally report charging === true with chargingTime === 0 and Infinity dischargingTime
        if (bat && (bat.dischargingTime !== Infinity || bat.level < 1)) {
          hint.has_battery = true;
        }
      }
    } catch (_) {}
    return hint;
  }

  gatherDeviceHint().then((hint) => {
    const json = JSON.stringify(hint);
    const ua = (navigator.userAgent || "").toLowerCase();
    const isMobileScreen = window.innerWidth <= 768 || /android|iphone|ipod/.test(ua);
    document.body.dataset.viewMode = isMobileScreen ? "mobile" : "desktop";
    document.body.classList.toggle("mobile-view", isMobileScreen);
    document.body.classList.toggle("desktop-view", !isMobileScreen);
    window.addEventListener("resize", () => {
      const m = window.innerWidth <= 768;
      document.body.dataset.viewMode = m ? "mobile" : "desktop";
      document.body.classList.toggle("mobile-view", m);
      document.body.classList.toggle("desktop-view", !m);
    });

    document.querySelectorAll(".device-hint-input").forEach((el) => {
      el.value = json;
    });
    if (!sessionStorage.getItem("device_beacon_sent")) {
      fetch("/api/device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: json,
      })
        .then(() => sessionStorage.setItem("device_beacon_sent", "1"))
        .catch(() => {});
    }
  });
})();

// Shared Authentic Baloot-Style Card Renderer (Jackaroo, Baloot, Liars)
window.CardArt = (function () {
  const SUIT_SYM = { S: "♠", H: "♥", D: "♦", C: "♣" };

  function jokerSvg() {
    return `<svg class="pc-art-svg" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M8 33 L12 16 L20 24 L24 9 L28 24 L36 16 L40 33 Z" fill="#f59e0b" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="11" cy="14" r="3.4" fill="#ef4444" stroke="#0f172a" stroke-width="1.5"/>
      <circle cx="24" cy="7.5" r="3.8" fill="#10b981" stroke="#0f172a" stroke-width="1.5"/>
      <circle cx="37" cy="14" r="3.4" fill="#38bdf8" stroke="#0f172a" stroke-width="1.5"/>
      <rect x="10" y="33" width="28" height="6" rx="3" fill="#7c3aed" stroke="#0f172a" stroke-width="1.8"/>
    </svg>`;
  }

  function queenSvg(isRed) {
    const fill = isRed ? "#e11d48" : "#eab308";
    return `<svg class="pc-art-svg" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M9 34 L12 17 L19 25 L24 12 L29 25 L36 17 L39 34 Z" fill="${fill}" stroke="#0f172a" stroke-width="2.1" stroke-linejoin="round"/>
      <circle cx="24" cy="10" r="2.8" fill="#fde047" stroke="#0f172a" stroke-width="1.4"/>
      <circle cx="12" cy="15" r="2.3" fill="#fde047" stroke="#0f172a" stroke-width="1.3"/>
      <circle cx="36" cy="15" r="2.3" fill="#fde047" stroke="#0f172a" stroke-width="1.3"/>
      <rect x="10" y="34" width="28" height="5" rx="2.5" fill="#0f172a"/>
    </svg>`;
  }

  function kingSvg(isRed) {
    const fill = isRed ? "#dc2626" : "#f59e0b";
    return `<svg class="pc-art-svg" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M10 34 L10 18 L18 24 L24 11 L30 24 L38 18 L38 34 Z" fill="${fill}" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M24 6 V11 M21.5 8.5 H26.5" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round"/>
      <rect x="10" y="34" width="28" height="5.5" rx="2" fill="#1e293b"/>
    </svg>`;
  }

  function jackSvg(isRed) {
    const fill = isRed ? "#fb7185" : "#38bdf8";
    return `<svg class="pc-art-svg" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 8 L37 14 V25 C37 33 30 39 24 41 C18 39 11 33 11 25 V14 Z" fill="${fill}" stroke="#0f172a" stroke-width="2.2"/>
      <path d="M24 14 V33 M17 22 H31" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
    </svg>`;
  }

  function getHint(rank, gameType) {
    if (gameType === "jackaroo") {
      return {
        JOKER: "الكل",
        Q: "12",
        K: "تنزيل",
        J: "11",
        A: "تنزيل/1/11",
        "2": "تنزيل/2",
        "4": "رجوع 4",
        "6": "مشي 6",
        "8": "مشي 8",
      }[rank] || "";
    }
    if (gameType === "baloot") {
      return { A: "11", "10": "10", K: "4", Q: "3", J: "ولد", "9": "9" }[rank] || "";
    }
    if (gameType === "liars") {
      return { JOKER: "جوكر", Q: "ملكة", K: "شيخ", J: "ولد", A: "آكة" }[rank] || "";
    }
    return "";
  }

  function renderCardHTML(card, opts) {
    const o = opts || {};
    const rank = card.r || "";
    const suit = card.s || "S";
    const sym = SUIT_SYM[suit] || suit;
    const isJoker = rank === "JOKER";
    const isRed = isJoker || suit === "H" || suit === "D";
    const cornerRank = isJoker ? "★" : rank;
    const cornerSuit = isJoker ? "JKR" : sym;

    let centerMarkup = `<span class="pc-center-suit">${sym}</span>`;
    if (isJoker) centerMarkup = `${jokerSvg()}<span class="pc-joker-word">JOKER</span>`;
    else if (rank === "Q") centerMarkup = queenSvg(isRed);
    else if (rank === "K") centerMarkup = kingSvg(isRed);
    else if (rank === "J") centerMarkup = jackSvg(isRed);
    else if (rank === "A") centerMarkup = `<span class="pc-center-ace">${sym}</span>`;

    const hintText = o.hint !== undefined ? o.hint : getHint(rank, o.game || "");
    const cls = [
      o.tagClass || "play-card",
      "baloot-card",
      isRed ? "is-red" : "",
      isJoker ? "is-joker" : "",
      o.selected ? "selected" : "",
      o.extraClass || "",
    ].filter(Boolean).join(" ");

    const tag = o.asDiv ? "div" : "button";
    const typeAttr = o.asDiv ? "" : 'type="button"';
    const attrs = o.attrs || "";
    const styleAttr = o.style ? `style="${o.style}"` : "";

    return `
      <${tag} ${typeAttr} class="${cls}" ${attrs} ${styleAttr}>
        <span class="pc-corner tl"><span>${cornerRank}</span><span>${cornerSuit}</span></span>
        <span class="pc-center">${centerMarkup}</span>
        ${hintText ? `<span class="pc-hint">${hintText}</span>` : ""}
        <span class="pc-corner br"><span>${cornerRank}</span><span>${cornerSuit}</span></span>
      </${tag}>
    `;
  }

  return { renderCardHTML, SUIT_SYM };
})();

/* ======================== LIVE GAME INVITES & ONLINE PLAYERS ======================== */
(function () {
  const barEl = document.getElementById("global-invite-bar");
  const modalEl = document.getElementById("invite-players-modal");
  if (!barEl && !modalEl) return;

  const listEl = document.getElementById("invite-online-list");
  const feedbackEl = document.getElementById("invite-modal-feedback");
  const closeBtn = document.getElementById("invite-modal-close");
  const refreshBtn = document.getElementById("invite-modal-refresh");

  let activeRoomCode = "";
  let activeGameType = "";
  let lastBeepInviteId = 0;

  function escHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function playInviteTone() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(587, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.09);
      gain.gain.setValueAtTime(0.11, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.26);
    } catch (_) {}
  }

  function roleChip(badge, isGold) {
    if (!badge) return "";
    const cls = (isGold || badge === "المشرف الرئيسي") ? "role-gold" : "role-mod";
    return ` <span class="role-chip ${cls}">${escHtml(badge)}</span>`;
  }
  window.roleBadgeHtml = roleChip;

  async function loadOnlinePlayers() {
    if (!listEl || !activeRoomCode) return;
    listEl.innerHTML = '<div class="muted small-note">جاري تحميل اللاعبين المتصلين...</div>';
    try {
      const url = `/api/players/online?room_code=${encodeURIComponent(activeRoomCode)}&game_type=${encodeURIComponent(activeGameType)}`;
      const res = await fetch(url);
      if (!res.ok) return;
      const data = await res.json();
      const players = data.players || [];
      if (!players.length) {
        listEl.innerHTML = '<div class="muted small-note" style="padding:0.75rem 0; text-align:center;">لا يوجد لاعبون متصلون آخرون حالياً — بمجرد فتح أي لاعب للموقع سيظهر هنا فوراً.</div>';
        return;
      }
      listEl.innerHTML = players.map((p) => `
        <div class="invite-player-row">
          <span>🟢 <strong>${escHtml(p.username)}</strong>${roleChip(p.role_badge, p.role_is_gold)}</span>
          ${p.in_room
            ? '<span class="badge badge-ok">داخل الغرفة ✅</span>'
            : `<button type="button" class="btn btn-primary btn-sm send-invite-player-btn" data-uid="${p.id}">📨 دعوة</button>`
          }
        </div>
      `).join("");
    } catch (_) {
      listEl.innerHTML = '<div class="muted small-note">تعذر تحميل قائمة المتصلين.</div>';
    }
  }

  document.addEventListener("click", (e) => {
    const openBtn = e.target.closest(".open-invite-btn[data-invite-room]");
    if (openBtn && modalEl) {
      activeRoomCode = openBtn.dataset.inviteRoom || "";
      activeGameType = openBtn.dataset.inviteGame || "";
      if (feedbackEl) feedbackEl.textContent = "";
      modalEl.classList.remove("hidden");
      loadOnlinePlayers();
      return;
    }

    const sendBtn = e.target.closest(".send-invite-player-btn[data-uid]");
    if (sendBtn && activeRoomCode) {
      const uid = Number(sendBtn.dataset.uid);
      sendBtn.disabled = true;
      fetch("/api/invites/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to_user_id: uid,
          room_code: activeRoomCode,
          game_type: activeGameType,
        }),
      })
        .then(async (res) => ({ ok: res.ok, data: await res.json() }))
        .then(({ ok, data }) => {
          if (ok) {
            sendBtn.textContent = "✅ أُرسلت";
            if (feedbackEl) feedbackEl.textContent = data.message || "تم إرسال الدعوة!";
          } else {
            sendBtn.disabled = false;
            if (feedbackEl) feedbackEl.textContent = `⚠️ ${data.error || "تعذر إرسال الدعوة"}`;
          }
        })
        .catch(() => {
          sendBtn.disabled = false;
        });
    }
  });

  if (closeBtn && modalEl) {
    closeBtn.addEventListener("click", () => modalEl.classList.add("hidden"));
  }
  if (modalEl) {
    modalEl.addEventListener("click", (e) => {
      if (e.target === modalEl) modalEl.classList.add("hidden");
    });
  }
  if (refreshBtn) {
    refreshBtn.addEventListener("click", loadOnlinePlayers);
  }

  function renderInviteBar(invites) {
    if (!barEl) return;
    if (!invites || !invites.length) {
      barEl.classList.add("hidden");
      barEl.innerHTML = "";
      return;
    }
    const inv = invites[0];
    if (inv.id > lastBeepInviteId) {
      lastBeepInviteId = inv.id;
      playInviteTone();
    }
    barEl.classList.remove("hidden");
    barEl.innerHTML = `
      <div class="container global-invite-inner">
        <div class="global-invite-msg">
          📨 يدعوك <strong>${escHtml(inv.from_username)}</strong> للعب <strong>${escHtml(inv.game_title)}</strong>
          <span class="badge badge-points" dir="ltr">${escHtml(inv.room_code)}</span>
        </div>
        <div class="global-invite-actions">
          <button type="button" class="btn btn-primary btn-sm invite-resp-btn" data-id="${inv.id}" data-decision="accept">✅ قبول</button>
          <button type="button" class="btn btn-danger-outline btn-sm invite-resp-btn" data-id="${inv.id}" data-decision="decline">❌ رفض</button>
        </div>
      </div>
    `;
  }

  if (barEl) {
    barEl.addEventListener("click", async (e) => {
      const btn = e.target.closest(".invite-resp-btn");
      if (!btn) return;
      const id = btn.dataset.id;
      const decision = btn.dataset.decision;
      barEl.querySelectorAll(".invite-resp-btn").forEach((b) => (b.disabled = true));
      try {
        const res = await fetch(`/api/invites/${encodeURIComponent(id)}/respond`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision }),
        });
        const data = await res.json();
        if (res.ok && decision === "accept" && data.join_url) {
          window.location.href = data.join_url;
          return;
        }
        renderInviteBar([]);
        pollInvites();
      } catch (_) {
        renderInviteBar([]);
      }
    });
  }

  async function pollInvites() {
    try {
      const res = await fetch("/api/invites/pending");
      if (!res.ok) return;
      const data = await res.json();
      renderInviteBar(data.invites || []);
    } catch (_) {}
  }

  pollInvites();
  setInterval(pollInvites, 2500);
})();
