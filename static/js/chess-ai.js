/**
 * Silent Chess AI Engine
 * - Fast alpha-beta pruning + quiescence search + MVV-LVA move ordering
 * - 5 progressive computer bot levels + 6 Chess Legends with signature opening books & playstyle weights
 * - Uses ChessEngine as legal-move authority so every returned move is 100% FIDE legal.
 */
(function (global) {
  "use strict";

  const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const PIECE_VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

  // Piece-square tables from White's perspective (row 0 = rank 8, row 7 = rank 1)
  const PST = {
    p: [
      [0, 0, 0, 0, 0, 0, 0, 0],
      [50, 50, 50, 50, 50, 50, 50, 50],
      [10, 10, 20, 30, 30, 20, 10, 10],
      [5, 5, 10, 27, 27, 10, 5, 5],
      [0, 0, 0, 24, 24, 0, 0, 0],
      [5, -5, -10, 0, 0, -10, -5, 5],
      [5, 10, 10, -22, -22, 10, 10, 5],
      [0, 0, 0, 0, 0, 0, 0, 0],
    ],
    n: [
      [-50, -40, -30, -30, -30, -30, -40, -50],
      [-40, -20, 0, 0, 0, 0, -20, -40],
      [-30, 0, 12, 16, 16, 12, 0, -30],
      [-30, 5, 16, 22, 22, 16, 5, -30],
      [-30, 0, 16, 22, 22, 16, 0, -30],
      [-30, 5, 12, 16, 16, 12, 5, -30],
      [-40, -20, 0, 5, 5, 0, -20, -40],
      [-50, -40, -30, -30, -30, -30, -40, -50],
    ],
    b: [
      [-20, -10, -10, -10, -10, -10, -10, -20],
      [-10, 0, 0, 0, 0, 0, 0, -10],
      [-10, 0, 8, 12, 12, 8, 0, -10],
      [-10, 6, 6, 12, 12, 6, 6, -10],
      [-10, 0, 12, 12, 12, 12, 0, -10],
      [-10, 10, 10, 10, 10, 10, 10, -10],
      [-10, 6, 0, 0, 0, 0, 6, -10],
      [-20, -10, -10, -10, -10, -10, -10, -20],
    ],
    r: [
      [0, 0, 0, 0, 0, 0, 0, 0],
      [6, 12, 12, 12, 12, 12, 12, 6],
      [-5, 0, 0, 0, 0, 0, 0, -5],
      [-5, 0, 0, 0, 0, 0, 0, -5],
      [-5, 0, 0, 0, 0, 0, 0, -5],
      [-5, 0, 0, 0, 0, 0, 0, -5],
      [-5, 0, 0, 0, 0, 0, 0, -5],
      [0, 0, 4, 8, 8, 4, 0, 0],
    ],
    q: [
      [-20, -10, -10, -5, -5, -10, -10, -20],
      [-10, 0, 0, 0, 0, 0, 0, -10],
      [-10, 0, 5, 5, 5, 5, 0, -10],
      [-5, 0, 5, 5, 5, 5, 0, -5],
      [0, 0, 5, 5, 5, 5, 0, -5],
      [-10, 5, 5, 5, 5, 5, 0, -10],
      [-10, 0, 5, 0, 0, 0, 0, -10],
      [-20, -10, -10, -5, -5, -10, -10, -20],
    ],
    k_mid: [
      [-30, -40, -40, -50, -50, -40, -40, -30],
      [-30, -40, -40, -50, -50, -40, -40, -30],
      [-30, -40, -40, -50, -50, -40, -40, -30],
      [-30, -40, -40, -50, -50, -40, -40, -30],
      [-20, -30, -30, -40, -40, -30, -30, -20],
      [-10, -20, -20, -20, -20, -20, -20, -10],
      [20, 20, 0, 0, 0, 0, 20, 20],
      [20, 30, 12, 0, 0, 12, 30, 20],
    ],
    k_end: [
      [-50, -40, -30, -20, -20, -30, -40, -50],
      [-30, -20, -10, 0, 0, -10, -20, -30],
      [-30, -10, 20, 30, 30, 20, -10, -30],
      [-30, -10, 30, 40, 40, 30, -10, -30],
      [-30, -10, 30, 40, 40, 30, -10, -30],
      [-30, -10, 20, 30, 30, 20, -10, -30],
      [-30, -30, 0, 0, 0, 0, -30, -30],
      [-50, -30, -30, -30, -30, -30, -30, -50],
    ],
  };

  // Signature opening books keyed by move-sequence ("e2e4 c7c5 ...")
  const OPENING_BOOKS = {
    aggressive_e4: {
      "": ["e2e4"],
      "e2e4": ["c7c5", "e7e5"],
      "e2e4 c7c5": ["g1f3", "b1c3"],
      "e2e4 c7c5 g1f3": ["d7d6", "b8c6"],
      "e2e4 e7e5": ["g1f3", "f2f4"],
      "e2e4 e7e5 g1f3": ["b8c6"],
      "e2e4 e7e5 g1f3 b8c6": ["f1c4", "f1b5"],
      "d2d4": ["g8f6", "f7f5"],
      "d2d4 g8f6": ["c2c4", "b1c3"],
      "d2d4 g8f6 c2c4": ["g7g6"],
      "d2d4 g8f6 c2c4 g7g6": ["b1c3", "g1f3"],
    },
    classical_fischer: {
      "": ["e2e4"],
      "e2e4": ["c7c5", "e7e5"],
      "e2e4 e7e5": ["g1f3"],
      "e2e4 e7e5 g1f3": ["b8c6"],
      "e2e4 e7e5 g1f3 b8c6": ["f1b5", "f1c4"],
      "e2e4 c7c5": ["g1f3"],
      "e2e4 c7c5 g1f3": ["d7d6"],
      "e2e4 c7c5 g1f3 d7d6": ["d2d4"],
      "d2d4": ["g8f6"],
      "d2d4 g8f6": ["c2c4"],
      "d2d4 g8f6 c2c4": ["g7g6"],
    },
    positional_karpov: {
      "": ["d2d4", "e2e4"],
      "d2d4": ["g8f6", "d7d5"],
      "d2d4 d7d5": ["c2c4"],
      "d2d4 d7d5 c2c4": ["e7e6", "c7c6"],
      "e2e4": ["c7c6", "e7e5"],
      "e2e4 c7c6": ["d2d4"],
      "e2e4 c7c6 d2d4": ["d7d5"],
      "e2e4 e7e5": ["g1f3"],
      "e2e4 e7e5 g1f3": ["b8c6"],
      "e2e4 e7e5 g1f3 b8c6": ["f1b5"],
      "c2c4": ["e7e5", "g8f6"],
    },
    universal_carlsen: {
      "": ["e2e4", "d2d4", "c2c4"],
      "e2e4": ["e7e5", "c7c5"],
      "e2e4 e7e5": ["g1f3"],
      "e2e4 e7e5 g1f3": ["b8c6"],
      "e2e4 e7e5 g1f3 b8c6": ["f1b5", "f1c4"],
      "d2d4": ["g8f6", "d7d5"],
      "d2d4 d7d5": ["c2c4"],
      "d2d4 g8f6": ["c2c4", "g1f3"],
      "c2c4": ["e7e5", "c7c5", "g8f6"],
    },
    tricky_nakamura: {
      "": ["e2e4", "g1f3", "b2b3"],
      "e2e4": ["c7c5", "e7e5", "c7c6"],
      "e2e4 e7e5": ["b1c3", "g1f3"],
      "e2e4 e7e5 b1c3": ["g8f6", "b8c6"],
      "g1f3": ["d7d5", "g8f6"],
      "d2d4": ["g8f6", "e7e6"],
      "d2d4 g8f6": ["c2c4"],
      "d2d4 g8f6 c2c4": ["g7g6", "e7e6"],
    },
  };

  const PROFILES = {
    bot_1: {
      depth: 1,
      quiescence: false,
      noise: 500,
      blunderChance: 0.9,
      timeBudgetMs: 25,
      aggression: 0.5,
      kingAttack: 0.2,
      center: 0.3,
      endgame: 0.3,
      book: null,
    },
    bot_2: {
      depth: 1,
      quiescence: false,
      noise: 320,
      blunderChance: 0.65,
      timeBudgetMs: 30,
      aggression: 0.7,
      kingAttack: 0.3,
      center: 0.5,
      endgame: 0.4,
      book: null,
    },
    bot_3: {
      depth: 1,
      quiescence: false,
      noise: 180,
      blunderChance: 0.35,
      timeBudgetMs: 40,
      aggression: 0.85,
      kingAttack: 0.5,
      center: 0.7,
      endgame: 0.6,
      book: null,
    },
    bot_4: {
      depth: 2,
      quiescence: false,
      noise: 95,
      blunderChance: 0.14,
      timeBudgetMs: 65,
      aggression: 1.0,
      kingAttack: 0.8,
      center: 0.9,
      endgame: 0.8,
      book: null,
    },
    bot_5: {
      depth: 2,
      quiescence: true,
      noise: 30,
      blunderChance: 0.03,
      timeBudgetMs: 90,
      aggression: 1.0,
      kingAttack: 1.0,
      center: 1.0,
      endgame: 1.0,
      book: "universal_carlsen",
    },
    bot_6: {
      depth: 3,
      quiescence: true,
      noise: 10,
      blunderChance: 0,
      timeBudgetMs: 120,
      aggression: 1.05,
      kingAttack: 1.1,
      center: 1.1,
      endgame: 1.1,
      book: "classical_fischer",
    },
    bot_7: {
      depth: 3,
      quiescence: true,
      noise: 0,
      blunderChance: 0,
      timeBudgetMs: 150,
      aggression: 1.1,
      kingAttack: 1.15,
      center: 1.15,
      endgame: 1.25,
      book: "universal_carlsen",
    },
    legend_tal: {
      depth: 3,
      quiescence: true,
      noise: 10,
      blunderChance: 0,
      timeBudgetMs: 130,
      aggression: 1.38,
      kingAttack: 1.65,
      center: 1.15,
      endgame: 0.95,
      book: "aggressive_e4",
    },
    legend_karpov: {
      depth: 3,
      quiescence: true,
      noise: 4,
      blunderChance: 0,
      timeBudgetMs: 130,
      aggression: 0.85,
      kingAttack: 0.95,
      center: 1.3,
      endgame: 1.35,
      book: "positional_karpov",
    },
    legend_fischer: {
      depth: 3,
      quiescence: true,
      noise: 2,
      blunderChance: 0,
      timeBudgetMs: 140,
      aggression: 1.12,
      kingAttack: 1.25,
      center: 1.32,
      endgame: 1.25,
      book: "classical_fischer",
    },
    legend_kasparov: {
      depth: 3,
      quiescence: true,
      noise: 2,
      blunderChance: 0,
      timeBudgetMs: 150,
      aggression: 1.28,
      kingAttack: 1.45,
      center: 1.28,
      endgame: 1.15,
      book: "aggressive_e4",
    },
    legend_nakamura: {
      depth: 3,
      quiescence: true,
      noise: 6,
      blunderChance: 0,
      timeBudgetMs: 120,
      aggression: 1.22,
      kingAttack: 1.3,
      center: 1.15,
      endgame: 1.2,
      book: "tricky_nakamura",
    },
    legend_carlsen: {
      depth: 3,
      quiescence: true,
      noise: 0,
      blunderChance: 0,
      timeBudgetMs: 160,
      aggression: 1.05,
      kingAttack: 1.15,
      center: 1.25,
      endgame: 1.5,
      book: "universal_carlsen",
    },
  };

  function coordToSq(r, c) {
    return FILES[c] + String(8 - r);
  }

  function isEndgame(board) {
    let nonPawnMat = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p || p.type === "k" || p.type === "p") continue;
        nonPawnMat += PIECE_VALUE[p.type];
      }
    }
    return nonPawnMat <= 2600;
  }

  function evaluateBoard(board, perspective, profile) {
    const end = isEndgame(board);
    let score = 0;
    let wBishops = 0;
    let bBishops = 0;
    let wKing = null;
    let bKing = null;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p) continue;
        const row = p.color === "w" ? r : 7 - r;
        let val = PIECE_VALUE[p.type];
        const pstTable =
          p.type === "k" ? (end ? PST.k_end : PST.k_mid) : PST[p.type];
        let pos = pstTable ? pstTable[row][c] : 0;

        if (p.type === "b") {
          if (p.color === "w") wBishops++;
          else bBishops++;
        } else if (p.type === "k") {
          if (p.color === "w") wKing = { r, c };
          else bKing = { r, c };
        }

        if (r >= 2 && r <= 5 && c >= 2 && c <= 5) {
          pos *= profile.center;
        }
        if (end && (p.type === "p" || p.type === "k")) {
          pos *= profile.endgame;
        }

        const total = val + pos;
        score += p.color === "w" ? total : -total;
      }
    }

    // Bishop pair bonus
    if (wBishops >= 2) score += 32 * profile.endgame;
    if (bBishops >= 2) score -= 32 * profile.endgame;

    // King-attack / aggression bonus: reward friendly non-pawn pieces close to enemy king
    if (!end && profile.kingAttack > 0.9 && wKing && bKing) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (!p || p.type === "k" || p.type === "p") continue;
          const targetKing = p.color === "w" ? bKing : wKing;
          const dist = Math.abs(r - targetKing.r) + Math.abs(c - targetKing.c);
          if (dist <= 4) {
            const bonus = (5 - dist) * 6 * profile.kingAttack;
            score += p.color === "w" ? bonus : -bonus;
          }
        }
      }
    }

    return perspective === "w" ? score : -score;
  }

  function orderMoves(moves, board, profile) {
    return moves.slice().sort((a, b) => {
      const capA = board[a.toR][a.toC] || (a.enPassant ? { type: "p" } : null);
      const capB = board[b.toR][b.toC] || (b.enPassant ? { type: "p" } : null);
      const pieceA = board[a.fromR][a.fromC];
      const pieceB = board[b.fromR][b.fromC];

      let sa = 0;
      let sb = 0;
      if (capA && pieceA) sa += 10 * PIECE_VALUE[capA.type] - PIECE_VALUE[pieceA.type] * (2 - profile.aggression);
      if (capB && pieceB) sb += 10 * PIECE_VALUE[capB.type] - PIECE_VALUE[pieceB.type] * (2 - profile.aggression);
      if (a.promotion) sa += PIECE_VALUE[a.promotion];
      if (b.promotion) sb += PIECE_VALUE[b.promotion];
      if (a.toR >= 2 && a.toR <= 5 && a.toC >= 2 && a.toC <= 5) sa += 14;
      if (b.toR >= 2 && b.toR <= 5 && b.toC >= 2 && b.toC <= 5) sb += 14;
      return sb - sa;
    });
  }

  // Lightweight fast clone + make move on a temporary engine instance
  function cloneEngineFast(srcEngine) {
    const e = new global.ChessEngine(srcEngine.toFen());
    return e;
  }

  function chooseOpeningMove(engine, historyMoves, profile) {
    if (!profile.book) return null;
    const book = OPENING_BOOKS[profile.book];
    if (!book) return null;
    if ((historyMoves || []).length > 6) return null;

    const key = (historyMoves || [])
      .map((m) => m.from + m.to)
      .join(" ");
    const candidates = book[key];
    if (!candidates || candidates.length === 0) return null;

    const legal = engine.generateAllLegalMoves();
    const legalUci = new Map();
    for (let i = 0; i < legal.length; i++) {
      const m = legal[i];
      const uci = coordToSq(m.fromR, m.fromC) + coordToSq(m.toR, m.toC);
      if (!legalUci.has(uci)) legalUci.set(uci, m);
    }

    const matching = candidates.filter((uci) => legalUci.has(uci));
    if (matching.length === 0) return null;
    const picked = matching[Math.floor(Math.random() * matching.length)];
    const m = legalUci.get(picked);
    return {
      from: coordToSq(m.fromR, m.fromC),
      to: coordToSq(m.toR, m.toC),
      promotion: m.promotion || undefined,
    };
  }

  function chooseBestMove(engine, opponentId, historyMoves) {
    const profile = PROFILES[opponentId] || PROFILES.bot_3;
    const legal = engine.generateAllLegalMoves();
    if (legal.length === 0) return null;

    // 1. Check opening book first for authentic legend repertoire
    const bookMove = chooseOpeningMove(engine, historyMoves, profile);
    if (bookMove) return bookMove;

    // 2. Beginner blunder chance
    if (profile.blunderChance > 0 && Math.random() < profile.blunderChance) {
      const rnd = legal[Math.floor(Math.random() * legal.length)];
      return {
        from: coordToSq(rnd.fromR, rnd.fromC),
        to: coordToSq(rnd.toR, rnd.toC),
        promotion: rnd.promotion || undefined,
      };
    }

    const aiColor = engine.turn;
    const oppColor = aiColor === "w" ? "b" : "w";
    const startTime = performance.now();
    const isStrong = (profile.elo || 0) >= 1500;
    const targetDepth = isStrong ? Math.max(profile.depth || 3, 4) : (profile.depth || 2);
    const budget = isStrong ? Math.max(profile.timeBudgetMs || 1200, 1400) : Math.min(profile.timeBudgetMs || 250, 900);
    const deadline = startTime + Math.min(budget, 2200);
    let timedOut = false;

    function applyFast(sim, move) {
      const cap = sim.board[move.toR][move.toC] || (move.enPassant ? { color: "x", type: "p" } : null);
      const snap = {
        board: sim.board.map((r) => r.map((c) => (c ? { color: c.color, type: c.type } : null))),
        turn: sim.turn,
        castling: { ...sim.castling },
        enPassant: sim.enPassant ? { ...sim.enPassant } : null,
        halfmove: sim.halfmove,
        fullmove: sim.fullmove,
      };
      sim._applyMoveToBoard(sim.board, move);
      const moved = sim.board[move.toR][move.toC];
      if (moved && moved.type === "k") {
        if (moved.color === "w") { sim.castling.wK = false; sim.castling.wQ = false; }
        else { sim.castling.bK = false; sim.castling.bQ = false; }
      }
      if (move.doublePawn) {
        sim.enPassant = { r: (move.fromR + move.toR) / 2, c: move.fromC };
      } else {
        sim.enPassant = null;
      }
      sim.turn = sim.turn === "w" ? "b" : "w";
      return { snap, cap };
    }

    function undoFast(sim, snap) {
      sim.board = snap.board;
      sim.turn = snap.turn;
      sim.castling = snap.castling;
      sim.enPassant = snap.enPassant;
      sim.halfmove = snap.halfmove;
      sim.fullmove = snap.fullmove;
    }

    let nodes = 0;

    function quiescence(sim, alpha, beta, maximizing, qDepth) {
      if (!sim.findKing(aiColor)) return -100000;
      if (!sim.findKing(oppColor)) return 100000;
      nodes++;
      if ((nodes & 31) === 0 && performance.now() > deadline) {
        timedOut = true;
        return evaluateBoard(sim.board, aiColor, profile);
      }
      const standPat = evaluateBoard(sim.board, aiColor, profile);
      if (qDepth <= 0) return standPat;

      if (maximizing) {
        if (standPat >= beta) return beta;
        if (alpha < standPat) alpha = standPat;
        const caps = orderMoves(
          sim.generateAllLegalMoves().filter((m) => sim.board[m.toR][m.toC] || m.enPassant || m.promotion),
          sim.board,
          profile
        );
        for (let i = 0; i < caps.length; i++) {
          const { snap } = applyFast(sim, caps[i]);
          const val = quiescence(sim, alpha, beta, false, qDepth - 1);
          undoFast(sim, snap);
          if (timedOut) return alpha;
          if (val >= beta) return beta;
          if (val > alpha) alpha = val;
        }
        return alpha;
      } else {
        if (standPat <= alpha) return alpha;
        if (beta > standPat) beta = standPat;
        const caps = orderMoves(
          sim.generateAllLegalMoves().filter((m) => sim.board[m.toR][m.toC] || m.enPassant || m.promotion),
          sim.board,
          profile
        );
        for (let i = 0; i < caps.length; i++) {
          const { snap } = applyFast(sim, caps[i]);
          const val = quiescence(sim, alpha, beta, true, qDepth - 1);
          undoFast(sim, snap);
          if (timedOut) return beta;
          if (val <= alpha) return alpha;
          if (val < beta) beta = val;
        }
        return beta;
      }
    }

    function alphabeta(sim, depth, alpha, beta, maximizing) {
      if (!sim.findKing(aiColor)) return -100000 - depth;
      if (!sim.findKing(oppColor)) return 100000 + depth;
      nodes++;
      if ((nodes & 31) === 0 && performance.now() > deadline) {
        timedOut = true;
        return evaluateBoard(sim.board, aiColor, profile);
      }

      const moves = sim.generateAllLegalMoves();
      if (moves.length === 0) {
        if (sim.isInCheck(sim.turn)) {
          return maximizing ? -100000 - depth : 100000 + depth;
        }
        return 0; // stalemate
      }

      if (depth <= 0) {
        return profile.quiescence
          ? quiescence(sim, alpha, beta, maximizing, 2)
          : evaluateBoard(sim.board, aiColor, profile);
      }

      const ordered = orderMoves(moves, sim.board, profile);
      if (maximizing) {
        let best = -Infinity;
        for (let i = 0; i < ordered.length; i++) {
          const { snap } = applyFast(sim, ordered[i]);
          const score = alphabeta(sim, depth - 1, alpha, beta, false);
          undoFast(sim, snap);
          if (timedOut) return best === -Infinity ? evaluateBoard(sim.board, aiColor, profile) : best;
          if (score > best) best = score;
          if (best > alpha) alpha = best;
          if (alpha >= beta) break;
        }
        return best;
      } else {
        let best = Infinity;
        for (let i = 0; i < ordered.length; i++) {
          const { snap } = applyFast(sim, ordered[i]);
          const score = alphabeta(sim, depth - 1, alpha, beta, true);
          undoFast(sim, snap);
          if (timedOut) return best === Infinity ? evaluateBoard(sim.board, aiColor, profile) : best;
          if (score < best) best = score;
          if (best < beta) beta = best;
          if (alpha >= beta) break;
        }
        return best;
      }
    }

    const sim = cloneEngineFast(engine);
    const orderedRoot = orderMoves(legal, sim.board, profile);
    let bestMove = orderedRoot[0];

    // Iterative deepening up to target depth within time budget
    for (let d = 1; d <= targetDepth; d++) {
      let iterBest = orderedRoot[0];
      let iterScore = -Infinity;
      let alpha = -Infinity;
      const beta = Infinity;

      for (let i = 0; i < orderedRoot.length; i++) {
        const m = orderedRoot[i];
        const { snap } = applyFast(sim, m);
        let sc = alphabeta(sim, d - 1, alpha, beta, false);
        undoFast(sim, snap);
        if (timedOut) break;

        if (profile.noise > 0 && d === profile.depth) {
          sc += (Math.random() - 0.5) * profile.noise;
        }
        if (sc > iterScore) {
          iterScore = sc;
          iterBest = m;
        }
        if (sc > alpha) alpha = sc;
      }
      if (!timedOut) {
        bestMove = iterBest;
      } else {
        break;
      }
    }

    return {
      from: coordToSq(bestMove.fromR, bestMove.fromC),
      to: coordToSq(bestMove.toR, bestMove.toC),
      promotion: bestMove.promotion || undefined,
    };
  }

  global.ChessAI = {
    chooseBestMove: chooseBestMove,
    PROFILES: PROFILES,
  };
})(window);
