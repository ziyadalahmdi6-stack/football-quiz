(function () {
  "use strict";

  const state0 = window.CHESS_INITIAL_STATE;
  if (!state0 || !window.ChessEngine || !window.ChessAssets) return;

  const FILES = window.ChessUtils.FILES;
  const boardEl = document.getElementById("chess-board");
  const inviteBanner = document.getElementById("chess-invite-banner");
  const drawBanner = document.getElementById("chess-draw-banner");
  const turnPill = document.getElementById("chess-turn-pill");
  const movesListEl = document.getElementById("chess-moves-list");
  const moveCountEl = document.getElementById("chess-move-count");
  const resultCard = document.getElementById("chess-result-card");
  const resultTitleEl = document.getElementById("chess-result-title");
  const resultReasonEl = document.getElementById("chess-result-reason");
  const promoModal = document.getElementById("chess-promo-modal");
  const promoChoicesEl = document.getElementById("chess-promo-choices");
  const ziadFreeBtn = document.getElementById("ziad-free-move-btn");

  const engine = new window.ChessEngine();
  let serverState = state0;
  let flipped = state0.my_color === "b";
  let selectedSq = null;
  let previewSq = null;
  let pendingPromo = null;
  let freeMoveMode = false;
  let lastAppliedMoveCount = -1;
  let clockSnapshotAt = performance.now();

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

  // Copy invite URL
  const copyInviteBtn = document.getElementById("chess-copy-invite");
  const inviteInput = document.getElementById("chess-invite-input");
  if (copyInviteBtn && inviteInput) {
    copyInviteBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(inviteInput.value);
      } catch (_) {
        inviteInput.select();
        document.execCommand("copy");
      }
      const prev = copyInviteBtn.textContent;
      copyInviteBtn.textContent = "✅ تم النسخ!";
      setTimeout(() => (copyInviteBtn.textContent = prev), 1600);
    });
  }

  // Sound toggle
  const soundBtn = document.getElementById("chess-sound-btn");
  if (soundBtn) {
    soundBtn.addEventListener("click", () => {
      const next = !window.ChessAssets.isSoundEnabled();
      window.ChessAssets.setSoundEnabled(next);
      soundBtn.textContent = next ? "🔊 الصوت" : "🔇 صامت";
    });
  }

  // Flip board
  const flipBtn = document.getElementById("chess-flip-btn");
  if (flipBtn) {
    flipBtn.addEventListener("click", () => {
      flipped = !flipped;
      renderAll();
    });
  }

  function formatClock(ms) {
    if (serverState.time_seconds === 0) return "∞";
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function renderClocks() {
    const topClock = document.getElementById("top-clock");
    const bottomClock = document.getElementById("bottom-clock");
    const topBar = document.getElementById("top-player-bar");
    const bottomBar = document.getElementById("bottom-player-bar");

    let wMs = serverState.white_time_ms;
    let bMs = serverState.black_time_ms;

    if (serverState.status === "active" && serverState.time_seconds > 0) {
      const elapsed = performance.now() - clockSnapshotAt;
      if (serverState.turn === "w") wMs = Math.max(0, wMs - elapsed);
      else bMs = Math.max(0, bMs - elapsed);
    }

    const topColor = flipped ? "w" : "b";
    const bottomColor = flipped ? "b" : "w";

    if (topClock) topClock.textContent = formatClock(topColor === "w" ? wMs : bMs);
    if (bottomClock) bottomClock.textContent = formatClock(bottomColor === "w" ? wMs : bMs);

    if (topBar) topBar.classList.toggle("active-turn", serverState.status === "active" && serverState.turn === topColor);
    if (bottomBar) bottomBar.classList.toggle("active-turn", serverState.status === "active" && serverState.turn === bottomColor);
  }

  function rebuildEngineFromMoves(moves) {
    engine.reset();
    for (let i = 0; i < moves.length; i++) {
      const mv = moves[i];
      if (mv.free) {
        engine.makeFreeMove(mv.from, mv.to, mv.promotion || undefined, mv.next_turn || undefined);
      } else {
        const res = engine.makeMove(mv.from, mv.to, mv.promotion || undefined);
        if (!res.ok) {
          engine.makeFreeMove(mv.from, mv.to, mv.promotion || undefined, mv.next_turn || undefined);
        }
      }
    }
    if (moves.length === 0 && serverState.fen && serverState.fen !== engine.toFen()) {
      engine.loadFen(serverState.fen);
    }
  }

  function renderPlayerBars() {
    const topColor = flipped ? "w" : "b";
    const bottomColor = flipped ? "b" : "w";

    const topName = document.getElementById("top-name");
    const bottomName = document.getElementById("bottom-name");
    const topDot = document.getElementById("top-dot");
    const bottomDot = document.getElementById("bottom-dot");
    const topCap = document.getElementById("top-captured");
    const bottomCap = document.getElementById("bottom-captured");

    if (topName) {
      const tRole = topColor === "w" ? serverState.white_role : serverState.black_role;
      const tGold = topColor === "w" ? serverState.white_role_gold : serverState.black_role_gold;
      const tBase = topColor === "w" ? serverState.white_name : serverState.black_name;
      topName.innerHTML = `${tBase}${window.roleBadgeHtml ? window.roleBadgeHtml(tRole, tGold) : ""}`;
    }
    if (bottomName) {
      const bRole = bottomColor === "w" ? serverState.white_role : serverState.black_role;
      const bGold = bottomColor === "w" ? serverState.white_role_gold : serverState.black_role_gold;
      const bBase = bottomColor === "w" ? serverState.white_name : serverState.black_name;
      bottomName.innerHTML = `${bBase}${window.roleBadgeHtml ? window.roleBadgeHtml(bRole, bGold) : ""}`;
    }

    if (topDot) topDot.className = `chess-dot ${topColor === "w" ? "dot-white" : "dot-black"}`;
    if (bottomDot) bottomDot.className = `chess-dot ${bottomColor === "w" ? "dot-white" : "dot-black"}`;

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
    const moves = serverState.moves || [];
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
    const moves = serverState.moves || [];
    if (moveCountEl) moveCountEl.textContent = `${moves.length} نقلة`;
    if (!movesListEl) return;
    if (moves.length === 0) {
      movesListEl.innerHTML = '<div class="muted small-note">لم تبدأ النقلات بعد</div>';
      return;
    }
    let html = "";
    for (let i = 0; i < moves.length; i += 2) {
      const moveNum = Math.floor(i / 2) + 1;
      const wSan = moves[i] ? moves[i].san : "";
      const bSan = moves[i + 1] ? moves[i + 1].san : "";
      html += `<div class="move-pair"><span class="m-num">${moveNum}.</span><span class="m-w">${wSan}</span><span class="m-b">${bSan}</span></div>`;
    }
    movesListEl.innerHTML = html;
    movesListEl.scrollTop = movesListEl.scrollHeight;
  }

  function reasonToArabic(reason, winner) {
    const winnerName = winner === "w" ? serverState.white_name : serverState.black_name;
    switch (reason) {
      case "checkmate": return `كش مات! الفائز: ${winnerName}`;
      case "resign": return `بالاستسلام — الفائز: ${winnerName}`;
      case "timeout": return `انتهى الوقت — الفائز: ${winnerName}`;
      case "stalemate": return "تعادل بسبب الجمود (Stalemate)";
      case "insufficient": return "تعادل لعدم كفاية القطع";
      case "fifty_move": return "تعادل بقاعدة الـ 50 نقلة";
      case "repetition": return "تعادل بتكرار الوضعية 3 مرات";
      case "draw_agree": return "تعادل بالاتفاق بين اللاعبين";
      default: return "انتهت المباراة";
    }
  }

  function renderStatus() {
    if (inviteBanner) {
      inviteBanner.classList.toggle("hidden", serverState.status !== "waiting");
    }

    if (drawBanner) {
      const showOffer =
        serverState.status === "active" &&
        serverState.draw_offer &&
        serverState.my_color &&
        serverState.draw_offer !== serverState.my_color;
      drawBanner.classList.toggle("hidden", !showOffer);
    }

    if (turnPill) {
      if (serverState.status === "waiting") {
        turnPill.textContent = "⏳ بانتظار انضمام اللاعب الثاني";
      } else if (serverState.status === "finished") {
        turnPill.textContent = serverState.winner === "draw" ? "🤝 تعادل" : "🏆 انتهت المباراة";
      } else {
        const isMine = serverState.my_color === serverState.turn;
        const turnLabel = serverState.turn === "w" ? "دور الأبيض" : "دور الأسود";
        turnPill.textContent = isMine ? `🟢 ${turnLabel} (دورك الآن)` : `⚪ ${turnLabel} (دور خصمك)`;
      }
    }

    const drawBtn = document.getElementById("btn-offer-draw");
    const resignBtn = document.getElementById("btn-resign");
    const isPlayer = serverState.my_color === "w" || serverState.my_color === "b";
    if (drawBtn) drawBtn.disabled = !(serverState.status === "active" && isPlayer);
    if (resignBtn) resignBtn.disabled = !(serverState.status === "active" && isPlayer);

    if (resultCard) {
      if (serverState.status === "finished") {
        resultCard.classList.remove("hidden");
        if (serverState.winner === "draw") {
          resultTitleEl.textContent = "🤝 انتهت المباراة بالتعادل";
        } else {
          const wName = serverState.winner === "w" ? serverState.white_name : serverState.black_name;
          resultTitleEl.textContent = `🏆 الفوز لـ ${wName}`;
        }
        resultReasonEl.textContent = reasonToArabic(serverState.result_reason, serverState.winner);
      } else {
        resultCard.classList.add("hidden");
      }
    }
  }

  function renderAll() {
    renderPlayerBars();
    renderBoard();
    renderMoves();
    renderStatus();
    renderClocks();
  }

  const PROMO_META = [
    { pt: "q", title: "الملكة (الوزير)", desc: "تتحرك في كل الاتجاهات" },
    { pt: "r", title: "القلعة (الروك)", desc: "يمين ويسار وفوق وتحت" },
    { pt: "b", title: "الفيل", desc: "يتحرك قطرياً (مائل)" },
    { pt: "n", title: "الحصان", desc: "يقفز على شكل حرف L" },
  ];

  function needsPromotion(fromSq, toSq) {
    const piece = engine.getPiece(fromSq);
    if (!piece || piece.type !== "p") return false;
    const toRank = Number(toSq[1]);
    return (piece.color === "w" && toRank === 8) || (piece.color === "b" && toRank === 1);
  }

  function showPromotionDialog(color, fromSq, toSq, useFree = false) {
    if (!useFree && !engine.needsPromotion(fromSq, toSq)) {
      selectedSq = null;
      renderBoard();
      return;
    }
    if (useFree && !needsPromotion(fromSq, toSq)) {
      selectedSq = null;
      renderBoard();
      return;
    }

    pendingPromo = { from: fromSq, to: toSq, useFree };
    promoChoicesEl.innerHTML = "";
    PROMO_META.forEach(({ pt, title, desc }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "promo-choice-btn";
      btn.innerHTML = `
        <span class="promo-svg-box">${window.ChessAssets.getSvg(color, pt)}</span>
        <strong class="promo-title">${title}</strong>
        <span class="promo-desc">${desc}</span>
      `;
      btn.addEventListener("click", () => {
        const moveReq = pendingPromo;
        pendingPromo = null;
        promoModal.classList.add("hidden");
        if (moveReq) submitMove(moveReq.from, moveReq.to, pt, moveReq.useFree);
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

  async function submitMove(fromSq, toSq, promotion, useFree) {
    let result;
    let forcedNextTurn = "";
    if (useFree) {
      const movedPiece = engine.getPiece(fromSq);
      forcedNextTurn = (movedPiece && serverState.my_color && movedPiece.color !== serverState.my_color)
        ? serverState.my_color
        : (movedPiece && movedPiece.color === "w" ? "b" : "w");
      result = engine.makeFreeMove(fromSq, toSq, promotion, forcedNextTurn);
    } else {
      result = engine.makeMove(fromSq, toSq, promotion);
    }
    selectedSq = null;
    if (!result.ok) {
      // Silent Chess: quietly snap back / ignore illegal move without check warnings
      boardEl.classList.add("board-nudge");
      setTimeout(() => boardEl.classList.remove("board-nudge"), 220);
      renderBoard();
      return;
    }

    window.ChessAssets.playSound(result.captured ? "capture" : "move");
    if (result.status && result.status.over) {
      window.ChessAssets.playSound("end");
    }

    // Optimistic render
    serverState.moves = (serverState.moves || []).concat([
      {
        from: result.from,
        to: result.to,
        promotion: result.promotion,
        captured: result.captured,
        san: result.san,
        fen: result.fen,
        free: !!useFree,
        next_turn: useFree ? forcedNextTurn : "",
      },
    ]);
    serverState.fen = result.fen;
    serverState.turn = engine.turn;
    lastAppliedMoveCount = serverState.moves.length;
    renderAll();

    try {
      const res = await fetch(`/api/chess/${encodeURIComponent(serverState.room_code)}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: result.from,
          to: result.to,
          promotion: result.promotion,
          captured: result.captured,
          san: result.san,
          fen: result.fen,
          free_move: !!useFree,
          next_turn: useFree ? forcedNextTurn : "",
          over: !!(result.status && result.status.over),
          winner: result.status && result.status.winner ? result.status.winner : "",
          reason: result.status && result.status.reason ? result.status.reason : "",
        }),
      });
      const updated = await res.json();
      if (res.ok) {
        applyServerState(updated, false);
      } else {
        await pollState();
      }
    } catch (_) {
      await pollState();
    }
  }

  if (boardEl) {
    boardEl.addEventListener("click", (e) => {
      if (serverState.status !== "active") return;
      const sqBtn = e.target.closest(".sq");
      if (!sqBtn) return;
      const sq = sqBtn.dataset.sq;
      const clickedPiece = engine.getPiece(sq);

      if (freeMoveMode && ziadFreeBtn && (serverState.my_color === "w" || serverState.my_color === "b")) {
        if (!selectedSq) {
          if (clickedPiece) {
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
        if (selectedPiece && clickedPiece && clickedPiece.color === selectedPiece.color) {
          selectedSq = sq;
          renderBoard();
          return;
        }
        previewSq = null;
        if (needsPromotion(selectedSq, sq)) {
          const mp = engine.getPiece(selectedSq);
          showPromotionDialog(mp ? mp.color : serverState.my_color, selectedSq, sq, true);
        } else {
          submitMove(selectedSq, sq, undefined, true);
        }
        return;
      }

      if (serverState.my_color !== serverState.turn) {
        previewSq = previewSq === sq ? null : (clickedPiece ? sq : null);
        renderBoard();
        return;
      }

      if (!selectedSq) {
        if (clickedPiece && clickedPiece.color === serverState.my_color) {
          selectedSq = sq;
          previewSq = null;
          renderBoard();
        } else if (clickedPiece) {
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

      if (clickedPiece && clickedPiece.color === serverState.my_color) {
        selectedSq = sq;
        previewSq = null;
        renderBoard();
        return;
      }

      previewSq = null;
      if (needsPromotion(selectedSq, sq)) {
        showPromotionDialog(serverState.my_color, selectedSq, sq);
      } else {
        submitMove(selectedSq, sq, undefined);
      }
    });
  }

  function applyServerState(nextState, allowSound) {
    const prevMoveCount = lastAppliedMoveCount;
    const prevStatus = serverState.status;
    serverState = nextState;
    clockSnapshotAt = performance.now();

    const moves = serverState.moves || [];
    if (moves.length !== prevMoveCount || prevStatus !== serverState.status) {
      rebuildEngineFromMoves(moves);
      if (allowSound && prevMoveCount >= 0 && moves.length > prevMoveCount) {
        const last = moves[moves.length - 1];
        window.ChessAssets.playSound(last && last.captured ? "capture" : "move");
      }
      if (allowSound && prevStatus !== "finished" && serverState.status === "finished") {
        window.ChessAssets.playSound("end");
      }
      lastAppliedMoveCount = moves.length;
      if (selectedSq && serverState.my_color !== serverState.turn) {
        selectedSq = null;
      }
      renderAll();
    } else {
      renderStatus();
      renderClocks();
    }

    if (serverState.rematch_code && serverState.status === "finished") {
      // Show direct link or auto-follow if user clicked rematch
    }
  }

  async function pollState() {
    try {
      const res = await fetch(`/api/chess/${encodeURIComponent(serverState.room_code)}/state`);
      if (!res.ok) return;
      const data = await res.json();
      applyServerState(data, true);
    } catch (_) {}
  }

  // Resign / Draw / Rematch buttons
  const resignBtn = document.getElementById("btn-resign");
  if (resignBtn) {
    resignBtn.addEventListener("click", async () => {
      if (!confirm("هل أنت متأكد من الاستسلام في هذه المباراة؟")) return;
      const res = await fetch(`/api/chess/${encodeURIComponent(serverState.room_code)}/resign`, { method: "POST" });
      if (res.ok) applyServerState(await res.json(), true);
    });
  }

  const offerDrawBtn = document.getElementById("btn-offer-draw");
  if (offerDrawBtn) {
    offerDrawBtn.addEventListener("click", async () => {
      const res = await fetch(`/api/chess/${encodeURIComponent(serverState.room_code)}/draw-offer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "offer" }),
      });
      if (res.ok) {
        applyServerState(await res.json(), false);
        offerDrawBtn.textContent = "✅ تم إرسال عرض التعادل";
        setTimeout(() => (offerDrawBtn.textContent = "🤝 عرض تعادل"), 2000);
      }
    });
  }

  const acceptDrawBtn = document.getElementById("btn-accept-draw");
  if (acceptDrawBtn) {
    acceptDrawBtn.addEventListener("click", async () => {
      const res = await fetch(`/api/chess/${encodeURIComponent(serverState.room_code)}/draw-offer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "accept" }),
      });
      if (res.ok) applyServerState(await res.json(), true);
    });
  }

  const declineDrawBtn = document.getElementById("btn-decline-draw");
  if (declineDrawBtn) {
    declineDrawBtn.addEventListener("click", async () => {
      const res = await fetch(`/api/chess/${encodeURIComponent(serverState.room_code)}/draw-offer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "decline" }),
      });
      if (res.ok) applyServerState(await res.json(), false);
    });
  }

  const rematchBtn = document.getElementById("btn-rematch");
  if (rematchBtn) {
    rematchBtn.addEventListener("click", async () => {
      const res = await fetch(`/api/chess/${encodeURIComponent(serverState.room_code)}/rematch`, { method: "POST" });
      const data = await res.json();
      if (res.ok && data.rematch_code) {
        window.location.href = `/chess/room/${encodeURIComponent(data.rematch_code)}`;
      }
    });
  }

  // Initial boot
  rebuildEngineFromMoves(serverState.moves || []);
  lastAppliedMoveCount = (serverState.moves || []).length;
  renderAll();

  setInterval(pollState, 750);
  setInterval(renderClocks, 250);
})();
