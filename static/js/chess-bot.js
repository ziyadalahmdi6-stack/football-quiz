(function () {
  "use strict";

  const cfg = window.CHESS_BOT_CONFIG;
  if (!cfg || !window.ChessEngine || !window.ChessAssets || !window.ChessAI) return;

  const FILES = window.ChessUtils.FILES;
  const opponent = cfg.opponent;
  const playerColor = cfg.playerColor === "b" ? "b" : "w";
  const aiColor = playerColor === "w" ? "b" : "w";

  const boardEl = document.getElementById("chess-bot-board");
  const turnPill = document.getElementById("bot-turn-pill");
  const thinkingBadge = document.getElementById("bot-thinking-badge");
  const movesListEl = document.getElementById("bot-moves-list");
  const moveCountEl = document.getElementById("bot-move-count");
  const resultCard = document.getElementById("bot-result-card");
  const resultTitleEl = document.getElementById("bot-result-title");
  const resultReasonEl = document.getElementById("bot-result-reason");
  const unlockBanner = document.getElementById("bot-unlock-banner");
  const recordLine = document.getElementById("bot-record-line");
  const promoModal = document.getElementById("bot-promo-modal");
  const promoChoicesEl = document.getElementById("bot-promo-choices");
  const ziadFreeBtn = document.getElementById("ziad-free-move-btn");

  const engine = new window.ChessEngine();
  let flipped = playerColor === "b";
  let selectedSq = null;
  let previewSq = null;
  let pendingPromo = null;
  let gameOver = false;
  let aiBusy = false;
  let aiTimer = null;
  let freeMoveMode = false;

  if (ziadFreeBtn) {
    ziadFreeBtn.addEventListener("click", () => {
      freeMoveMode = !freeMoveMode;
      selectedSq = null;
      previewSq = null;
      ziadFreeBtn.classList.toggle("is-active", freeMoveMode);
      ziadFreeBtn.setAttribute("aria-pressed", freeMoveMode ? "true" : "false");
      ziadFreeBtn.textContent = freeMoveMode
        ? "👑 تحريك حر: مفعّل (حرّك أي قطعة)"
        : "👑 تحريك حر (غير قانوني): مغلق";
      renderBoard();
    });
  }

  const soundBtn = document.getElementById("bot-sound-btn");
  if (soundBtn) {
    soundBtn.addEventListener("click", () => {
      const next = !window.ChessAssets.isSoundEnabled();
      window.ChessAssets.setSoundEnabled(next);
      soundBtn.textContent = next ? "🔊 الصوت" : "🔇 صامت";
    });
  }

  const flipBtn = document.getElementById("bot-flip-btn");
  if (flipBtn) {
    flipBtn.addEventListener("click", () => {
      flipped = !flipped;
      renderAll();
    });
  }

  function renderPlayerBars() {
    const topColor = flipped ? "w" : "b";
    const bottomColor = flipped ? "b" : "w";

    const topName = document.getElementById("bot-top-name");
    const bottomName = document.getElementById("bot-bottom-name");
    const topDot = document.getElementById("bot-top-dot");
    const bottomDot = document.getElementById("bot-bottom-dot");
    const topCap = document.getElementById("bot-top-captured");
    const bottomCap = document.getElementById("bot-bottom-captured");
    const topBar = document.getElementById("bot-top-bar");
    const bottomBar = document.getElementById("bot-bottom-bar");

    const oppLabel = `${opponent.avatar} ${opponent.name} (${opponent.elo})`;
    if (topName) topName.textContent = topColor === playerColor ? cfg.playerName : oppLabel;
    if (bottomName) bottomName.textContent = bottomColor === playerColor ? cfg.playerName : oppLabel;

    if (topDot) topDot.className = `chess-dot ${topColor === "w" ? "dot-white" : "dot-black"}`;
    if (bottomDot) bottomDot.className = `chess-dot ${bottomColor === "w" ? "dot-white" : "dot-black"}`;

    if (topBar) topBar.classList.toggle("active-turn", !gameOver && engine.turn === topColor);
    if (bottomBar) bottomBar.classList.toggle("active-turn", !gameOver && engine.turn === bottomColor);

    const cap = engine.getCapturedPieces();
    if (topCap) {
      const list = topColor === "w" ? cap.byWhite : cap.byBlack;
      topCap.innerHTML = list.map((p) => `<span class="cap-mini">${window.ChessAssets.getSvg(p[0], p[1])}</span>`).join("");
    }
    if (bottomCap) {
      const list = bottomColor === "w" ? cap.byWhite : cap.byBlack;
      bottomCap.innerHTML = list.map((p) => `<span class="cap-mini">${window.ChessAssets.getSvg(p[0], p[1])}</span>`).join("");
    }
  }

  function renderBoard() {
    if (!boardEl) return;
    const moves = engine.history || [];
    const lastMove = moves.length > 0 ? moves[moves.length - 1] : null;
    const activeSq = selectedSq || previewSq;
    const isPreviewMode = !selectedSq && !!previewSq;
    const legalTargets = (!freeMoveMode && activeSq && window.ChessUtils.getMoveTargets)
      ? window.ChessUtils.getMoveTargets(engine, activeSq)
      : new Map();
    boardEl.innerHTML = "";

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = flipped ? 7 - vr : vr;
        const c = flipped ? 7 - vc : vc;
        const sq = FILES[c] + String(8 - r);
        const isLight = (r + c) % 2 === 0;

        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = `sq ${isLight ? "sq-light" : "sq-dark"}`;
        cell.dataset.sq = sq;

        if (selectedSq === sq) {
          cell.classList.add(freeMoveMode ? "sq-free-selected" : "sq-selected");
        } else if (previewSq === sq) cell.classList.add("sq-preview");
        if (lastMove && (lastMove.from === sq || lastMove.to === sq)) {
          cell.classList.add("sq-last");
        }

        const piece = engine.board[r][c];
        if (piece) {
          const holder = document.createElement("span");
          holder.className = "piece-svg";
          holder.innerHTML = window.ChessAssets.getSvg(piece.color, piece.type);
          cell.appendChild(holder);
        }

        if (legalTargets.has(sq)) {
          const isCap = legalTargets.get(sq);
          const mark = document.createElement("span");
          mark.className = isCap
            ? (isPreviewMode ? "preview-ring" : "legal-ring")
            : (isPreviewMode ? "preview-dot" : "legal-dot");
          cell.appendChild(mark);
        }

        if (vc === 0) {
          const rankLbl = document.createElement("span");
          rankLbl.className = "coord-rank";
          rankLbl.textContent = String(8 - r);
          cell.appendChild(rankLbl);
        }
        if (vr === 7) {
          const fileLbl = document.createElement("span");
          fileLbl.className = "coord-file";
          fileLbl.textContent = FILES[c];
          cell.appendChild(fileLbl);
        }

        boardEl.appendChild(cell);
      }
    }
  }

  function renderMoves() {
    const moves = engine.history || [];
    if (moveCountEl) moveCountEl.textContent = `${moves.length} نقلة`;
    if (!movesListEl) return;
    if (moves.length === 0) {
      movesListEl.innerHTML = '<div class="muted small-note">لم تبدأ النقلات بعد</div>';
      return;
    }
    let html = "";
    for (let i = 0; i < moves.length; i += 2) {
      const num = Math.floor(i / 2) + 1;
      const wSan = moves[i] ? moves[i].san : "";
      const bSan = moves[i + 1] ? moves[i + 1].san : "";
      html += `<div class="move-pair"><span class="m-num">${num}.</span><span class="m-w">${wSan}</span><span class="m-b">${bSan}</span></div>`;
    }
    movesListEl.innerHTML = html;
    movesListEl.scrollTop = movesListEl.scrollHeight;
  }

  function renderStatus() {
    if (turnPill && !gameOver) {
      turnPill.textContent = engine.turn === playerColor
        ? "🟢 دورك الآن"
        : `🤖 يفكر ${opponent.name}...`;
    }
    if (thinkingBadge) {
      thinkingBadge.textContent = !gameOver && engine.turn === aiColor ? "⏳ يفكر..." : "";
    }
    const resignBtn = document.getElementById("bot-resign-btn");
    if (resignBtn) resignBtn.disabled = gameOver;
  }

  function renderAll() {
    renderPlayerBars();
    renderBoard();
    renderMoves();
    renderStatus();
  }

  async function finishGame(winner, reasonText) {
    if (gameOver) return;
    gameOver = true;
    aiBusy = false;
    window.ChessAssets.playSound("end");

    let outcome = "draw";
    if (winner === playerColor) outcome = "win";
    else if (winner === aiColor) outcome = "loss";

    if (turnPill) {
      turnPill.textContent = outcome === "win" ? "🏆 فزت!" : outcome === "loss" ? "😔 خسارة" : "🤝 تعادل";
    }
    if (resultCard) {
      resultCard.classList.remove("hidden");
      resultTitleEl.textContent =
        outcome === "win"
          ? `🏆 مبروك! هزمت ${opponent.name}`
          : outcome === "loss"
            ? `فاز ${opponent.name}`
            : "🤝 انتهت المباراة بالتعادل";
      resultReasonEl.textContent = reasonText;
    }

    renderStatus();

    try {
      const res = await fetch(`/api/chess/bot/${encodeURIComponent(opponent.id)}/result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outcome: outcome }),
      });
      const data = await res.json();
      if (res.ok && data.record && recordLine) {
        const rec = data.record;
        recordLine.textContent = `سجلك ضده: فوز ${rec.wins} | تعادل ${rec.draws} | خسارة ${rec.losses}`;
      }
      if (res.ok && data.newly_unlocked && unlockBanner) {
        unlockBanner.textContent = `🔓 تم فتح المستوى التالي: ${data.newly_unlocked}!`;
        unlockBanner.classList.remove("hidden");
      }
    } catch (_) {}
  }

  function handleEndStatus(status) {
    if (!status || !status.over) return false;
    let reasonText = "انتهت المباراة";
    if (status.reason === "checkmate") {
      reasonText = status.winner === playerColor ? "كش مات لصالحك!" : "كش مات لصالح المنافس.";
    } else if (status.reason === "stalemate") {
      reasonText = "تعادل بسبب الجمود (Stalemate)";
    } else if (status.reason === "insufficient") {
      reasonText = "تعادل لعدم كفاية القطع";
    } else if (status.reason === "fifty_move") {
      reasonText = "تعادل بقاعدة الـ 50 نقلة";
    } else if (status.reason === "repetition") {
      reasonText = "تعادل بتكرار الوضعية 3 مرات";
    }
    finishGame(status.winner, reasonText);
    return true;
  }

  function scheduleAiMove() {
    if (gameOver || engine.turn !== aiColor || aiBusy) return;
    if (handleEndStatus(engine.getGameStatus())) return;
    aiBusy = true;
    renderStatus();

    aiTimer = setTimeout(() => {
      aiTimer = null;
      try {
        if (gameOver || engine.turn !== aiColor) return;
        if (handleEndStatus(engine.getGameStatus())) return;
        const chosen = window.ChessAI.chooseBestMove(engine, opponent.id, engine.history);
        if (!chosen) {
          handleEndStatus(engine.getGameStatus());
          return;
        }

        const res = engine.makeMove(chosen.from, chosen.to, chosen.promotion);
        if (res.ok) {
          window.ChessAssets.playSound(res.captured ? "capture" : "move");
          renderAll();
          handleEndStatus(res.status);
        }
      } finally {
        aiBusy = false;
      }
    }, 3000);
  }

  const PROMO_META = [
    { pt: "q", title: "الملكة (الوزير)", desc: "تتحرك في كل الاتجاهات" },
    { pt: "r", title: "القلعة (الروك)", desc: "يمين ويسار وفوق وتحت" },
    { pt: "b", title: "الفيل", desc: "يتحرك قطرياً (مائل)" },
    { pt: "n", title: "الحصان", desc: "يقفز على شكل حرف L" },
  ];

  function isFreePawnPromotion(fromSq, toSq) {
    const piece = engine.getPiece(fromSq);
    if (!piece || piece.type !== "p") return false;
    const toRank = Number(toSq[1]);
    return (piece.color === "w" && toRank === 8) || (piece.color === "b" && toRank === 1);
  }

  function needsPromotion(fromSq, toSq) {
    return engine.needsPromotion(fromSq, toSq);
  }

  function showPromotionDialog(fromSq, toSq, useFree = false) {
    if (!useFree && !engine.needsPromotion(fromSq, toSq)) {
      selectedSq = null;
      renderBoard();
      return;
    }
    const piece = engine.getPiece(fromSq);
    if (useFree && !isFreePawnPromotion(fromSq, toSq)) {
      selectedSq = null;
      renderBoard();
      return;
    }
    const pieceColor = (useFree && piece) ? piece.color : playerColor;

    pendingPromo = { from: fromSq, to: toSq, useFree };
    promoChoicesEl.innerHTML = "";
    PROMO_META.forEach(({ pt, title, desc }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "promo-choice-btn";
      btn.innerHTML = `
        <span class="promo-svg-box">${window.ChessAssets.getSvg(pieceColor, pt)}</span>
        <strong class="promo-title">${title}</strong>
        <span class="promo-desc">${desc}</span>
      `;
      btn.addEventListener("click", () => {
        const req = pendingPromo;
        pendingPromo = null;
        promoModal.classList.add("hidden");
        if (req) {
          if (req.useFree) playFreeHumanMove(req.from, req.to, pt);
          else playHumanMove(req.from, req.to, pt);
        }
      });
      promoChoicesEl.appendChild(btn);
    });
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn-outline btn-sm promo-cancel-btn";
    cancelBtn.textContent = "✖ إلغاء";
    cancelBtn.addEventListener("click", () => {
      pendingPromo = null;
      selectedSq = null;
      promoModal.classList.add("hidden");
      renderBoard();
    });
    promoChoicesEl.appendChild(cancelBtn);
    promoModal.classList.remove("hidden");
  }

  function playFreeHumanMove(fromSq, toSq, promotion) {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    aiBusy = false;
    const movedPiece = engine.getPiece(fromSq);
    const forcedNextTurn = (movedPiece && movedPiece.color !== playerColor) ? playerColor : aiColor;
    const res = engine.makeFreeMove(fromSq, toSq, promotion, forcedNextTurn);
    selectedSq = null;
    if (!res.ok) {
      boardEl.classList.add("board-nudge");
      setTimeout(() => boardEl.classList.remove("board-nudge"), 220);
      renderBoard();
      return;
    }
    window.ChessAssets.playSound(res.captured ? "capture" : "move");
    renderAll();
    if (!handleEndStatus(res.status) && engine.turn === aiColor) {
      scheduleAiMove();
    }
  }

  function playHumanMove(fromSq, toSq, promotion) {
    const res = engine.makeMove(fromSq, toSq, promotion);
    selectedSq = null;
    if (!res.ok) {
      boardEl.classList.add("board-nudge");
      setTimeout(() => boardEl.classList.remove("board-nudge"), 220);
      renderBoard();
      return;
    }

    window.ChessAssets.playSound(res.captured ? "capture" : "move");
    renderAll();
    if (!handleEndStatus(res.status)) {
      scheduleAiMove();
    }
  }

  if (boardEl) {
    boardEl.addEventListener("click", (e) => {
      if (gameOver) return;
      const sqBtn = e.target.closest(".sq");
      if (!sqBtn) return;
      const sq = sqBtn.dataset.sq;
      const clicked = engine.getPiece(sq);

      if (freeMoveMode && ziadFreeBtn) {
        if (!selectedSq) {
          if (clicked) {
            selectedSq = sq;
            previewSq = null;
            renderBoard();
          }
          return;
        }
        if (selectedSq === sq) {
          selectedSq = null;
          renderBoard();
          return;
        }
        const selectedPiece = engine.getPiece(selectedSq);
        if (selectedPiece && clicked && clicked.color === selectedPiece.color) {
          selectedSq = sq;
          renderBoard();
          return;
        }
        previewSq = null;
        if (isFreePawnPromotion(selectedSq, sq)) {
          showPromotionDialog(selectedSq, sq, true);
        } else {
          playFreeHumanMove(selectedSq, sq, undefined);
        }
        return;
      }

      if (aiBusy || engine.turn !== playerColor) {
        previewSq = previewSq === sq ? null : (clicked ? sq : null);
        renderBoard();
        return;
      }

      if (!selectedSq) {
        if (clicked && clicked.color === playerColor) {
          selectedSq = sq;
          previewSq = null;
          renderBoard();
        } else if (clicked) {
          previewSq = previewSq === sq ? null : sq;
          renderBoard();
        } else if (previewSq) {
          previewSq = null;
          renderBoard();
        }
        return;
      }

      if (selectedSq === sq) {
        selectedSq = null;
        previewSq = null;
        renderBoard();
        return;
      }

      if (clicked && clicked.color === playerColor) {
        selectedSq = sq;
        previewSq = null;
        renderBoard();
        return;
      }

      previewSq = null;
      if (needsPromotion(selectedSq, sq)) {
        showPromotionDialog(selectedSq, sq);
      } else {
        playHumanMove(selectedSq, sq, undefined);
      }
    });
  }

  const resignBtn = document.getElementById("bot-resign-btn");
  if (resignBtn) {
    resignBtn.addEventListener("click", () => {
      if (gameOver) return;
      if (!confirm("هل أنت متأكد من الاستسلام؟")) return;
      finishGame(aiColor, "استسلمت في هذه المباراة.");
    });
  }

  renderAll();
  if (engine.turn === aiColor) {
    scheduleAiMove();
  }
})();
