/**
 * Silent Chess Engine — Full FIDE rules (castling, en passant, promotion,
 * checkmate, stalemate, insufficient material, 50-move, threefold repetition).
 * Enforces legality silently without exposing check/threat warnings to players.
 */
(function (global) {
  'use strict';

  const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  function cloneBoard(board) {
    return board.map(function (row) {
      return row.map(function (cell) {
        return cell ? { color: cell.color, type: cell.type } : null;
      });
    });
  }

  function coordToAlgebraic(r, c) {
    return FILES[c] + String(8 - r);
  }

  function algebraicToCoord(sq) {
    if (!sq || sq.length !== 2) return null;
    const c = FILES.indexOf(sq[0]);
    const rank = parseInt(sq[1], 10);
    if (c < 0 || isNaN(rank) || rank < 1 || rank > 8) return null;
    return { r: 8 - rank, c: c };
  }

  function opposite(color) {
    return color === 'w' ? 'b' : 'w';
  }

  class ChessEngine {
    constructor(fen) {
      this.loadFen(fen || INITIAL_FEN);
    }

    reset() {
      this.loadFen(INITIAL_FEN);
    }

    loadFen(fen) {
      const parts = (fen || INITIAL_FEN).trim().split(/\s+/);
      const boardStr = parts[0];
      const rows = boardStr.split('/');
      if (rows.length !== 8) throw new Error('Invalid FEN board');

      this.board = Array.from({ length: 8 }, function () {
        return new Array(8).fill(null);
      });

      for (let r = 0; r < 8; r++) {
        let c = 0;
        for (let i = 0; i < rows[r].length; i++) {
          const ch = rows[r][i];
          if (ch >= '1' && ch <= '8') {
            c += parseInt(ch, 10);
          } else {
            const color = ch === ch.toUpperCase() ? 'w' : 'b';
            const type = ch.toLowerCase();
            this.board[r][c] = { color: color, type: type };
            c++;
          }
        }
      }

      this.turn = parts[1] === 'b' ? 'b' : 'w';
      const castlingStr = parts[2] || '-';
      this.castling = {
        wK: castlingStr.indexOf('K') !== -1,
        wQ: castlingStr.indexOf('Q') !== -1,
        bK: castlingStr.indexOf('k') !== -1,
        bQ: castlingStr.indexOf('q') !== -1
      };
      this.enPassant = parts[3] && parts[3] !== '-' ? algebraicToCoord(parts[3]) : null;
      this.halfmove = parts[4] ? parseInt(parts[4], 10) || 0 : 0;
      this.fullmove = parts[5] ? parseInt(parts[5], 10) || 1 : 1;

      this.history = [];
      this.positionCounts = Object.create(null);
      const key = this._positionKey();
      this.positionCounts[key] = 1;
    }

    _positionKey() {
      let boardPart = '';
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p) {
            empty++;
          } else {
            if (empty > 0) {
              boardPart += empty;
              empty = 0;
            }
            boardPart += p.color === 'w' ? p.type.toUpperCase() : p.type;
          }
        }
        if (empty > 0) boardPart += empty;
        if (r < 7) boardPart += '/';
      }
      let cStr = '';
      if (this.castling.wK) cStr += 'K';
      if (this.castling.wQ) cStr += 'Q';
      if (this.castling.bK) cStr += 'k';
      if (this.castling.bQ) cStr += 'q';
      if (!cStr) cStr = '-';

      const ep = this.enPassant ? coordToAlgebraic(this.enPassant.r, this.enPassant.c) : '-';
      return boardPart + ' ' + this.turn + ' ' + cStr + ' ' + ep;
    }

    toFen() {
      return this._positionKey() + ' ' + this.halfmove + ' ' + this.fullmove;
    }

    getPiece(sq) {
      const coord = typeof sq === 'string' ? algebraicToCoord(sq) : sq;
      if (!coord) return null;
      return this.board[coord.r][coord.c];
    }

    findKing(color, board) {
      const b = board || this.board;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = b[r][c];
          if (p && p.color === color && p.type === 'k') {
            return { r: r, c: c };
          }
        }
      }
      return null;
    }

    isSquareAttacked(r, c, byColor, board) {
      const b = board || this.board;

      // Pawn attacks
      const pawnDir = byColor === 'w' ? 1 : -1;
      const pr = r + pawnDir;
      if (pr >= 0 && pr < 8) {
        if (c - 1 >= 0) {
          const p1 = b[pr][c - 1];
          if (p1 && p1.color === byColor && p1.type === 'p') return true;
        }
        if (c + 1 < 8) {
          const p2 = b[pr][c + 1];
          if (p2 && p2.color === byColor && p2.type === 'p') return true;
        }
      }

      // Knight attacks
      const knightD = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1]
      ];
      for (let i = 0; i < knightD.length; i++) {
        const nr = r + knightD[i][0];
        const nc = c + knightD[i][1];
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const p = b[nr][nc];
          if (p && p.color === byColor && p.type === 'n') return true;
        }
      }

      // King attacks
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const kr = r + dr;
          const kc = c + dc;
          if (kr >= 0 && kr < 8 && kc >= 0 && kc < 8) {
            const p = b[kr][kc];
            if (p && p.color === byColor && p.type === 'k') return true;
          }
        }
      }

      // Orthogonal (rook / queen)
      const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (let d = 0; d < ortho.length; d++) {
        let rr = r + ortho[d][0];
        let cc = c + ortho[d][1];
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const p = b[rr][cc];
          if (p) {
            if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
            break;
          }
          rr += ortho[d][0];
          cc += ortho[d][1];
        }
      }

      // Diagonal (bishop / queen)
      const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
      for (let d = 0; d < diag.length; d++) {
        let rr = r + diag[d][0];
        let cc = c + diag[d][1];
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const p = b[rr][cc];
          if (p) {
            if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
            break;
          }
          rr += diag[d][0];
          cc += diag[d][1];
        }
      }

      return false;
    }

    isInCheck(color, board) {
      const b = board || this.board;
      const king = this.findKing(color, b);
      if (!king) return false;
      return this.isSquareAttacked(king.r, king.c, opposite(color), b);
    }

    _generatePseudoMovesForSquare(r, c) {
      const piece = this.board[r][c];
      if (!piece || piece.color !== this.turn) return [];

      const moves = [];
      const color = piece.color;
      const enemy = opposite(color);

      if (piece.type === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRow = color === 'w' ? 6 : 1;
        const promoRow = color === 'w' ? 0 : 7;

        const r1 = r + dir;
        if (r1 >= 0 && r1 < 8 && !this.board[r1][c]) {
          if (r1 === promoRow) {
            ['q', 'r', 'b', 'n'].forEach(function (pr) {
              moves.push({ fromR: r, fromC: c, toR: r1, toC: c, promotion: pr });
            });
          } else {
            moves.push({ fromR: r, fromC: c, toR: r1, toC: c });
            const r2 = r + dir * 2;
            if (r === startRow && !this.board[r2][c]) {
              moves.push({ fromR: r, fromC: c, toR: r2, toC: c, doublePawn: true });
            }
          }
        }

        // Captures
        [-1, 1].forEach((dc) => {
          const cc = c + dc;
          if (cc < 0 || cc >= 8 || r1 < 0 || r1 >= 8) return;
          const target = this.board[r1][cc];
          if (target && target.color === enemy) {
            if (r1 === promoRow) {
              ['q', 'r', 'b', 'n'].forEach(function (pr) {
                moves.push({ fromR: r, fromC: c, toR: r1, toC: cc, promotion: pr, capture: true });
              });
            } else {
              moves.push({ fromR: r, fromC: c, toR: r1, toC: cc, capture: true });
            }
          } else if (this.enPassant && this.enPassant.r === r1 && this.enPassant.c === cc) {
            moves.push({ fromR: r, fromC: c, toR: r1, toC: cc, enPassant: true, capture: true });
          }
        });
      } else if (piece.type === 'n') {
        const deltas = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
        for (let i = 0; i < deltas.length; i++) {
          const rr = r + deltas[i][0];
          const cc = c + deltas[i][1];
          if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
            const target = this.board[rr][cc];
            if (!target || target.color === enemy) {
              moves.push({ fromR: r, fromC: c, toR: rr, toC: cc, capture: !!target });
            }
          }
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs = [];
        if (piece.type === 'b' || piece.type === 'q') {
          dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        }
        if (piece.type === 'r' || piece.type === 'q') {
          dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        }
        for (let d = 0; d < dirs.length; d++) {
          let rr = r + dirs[d][0];
          let cc = c + dirs[d][1];
          while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
            const target = this.board[rr][cc];
            if (!target) {
              moves.push({ fromR: r, fromC: c, toR: rr, toC: cc });
            } else {
              if (target.color === enemy) {
                moves.push({ fromR: r, fromC: c, toR: rr, toC: cc, capture: true });
              }
              break;
            }
            rr += dirs[d][0];
            cc += dirs[d][1];
          }
        }
      } else if (piece.type === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const rr = r + dr;
            const cc = c + dc;
            if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
              const target = this.board[rr][cc];
              if (!target || target.color === enemy) {
                moves.push({ fromR: r, fromC: c, toR: rr, toC: cc, capture: !!target });
              }
            }
          }
        }

        // Castling (Silent Chess: never block or reveal check/attack status)
        const homeRow = color === 'w' ? 7 : 0;
        if (r === homeRow && c === 4) {
          const canK = color === 'w' ? this.castling.wK : this.castling.bK;
          const canQ = color === 'w' ? this.castling.wQ : this.castling.bQ;
          const rookK = this.board[homeRow][7];
          const rookQ = this.board[homeRow][0];

          if (
            canK &&
            rookK && rookK.color === color && rookK.type === 'r' &&
            !this.board[homeRow][5] && !this.board[homeRow][6]
          ) {
            moves.push({ fromR: r, fromC: c, toR: homeRow, toC: 6, castle: 'K' });
          }

          if (
            canQ &&
            rookQ && rookQ.color === color && rookQ.type === 'r' &&
            !this.board[homeRow][1] && !this.board[homeRow][2] && !this.board[homeRow][3]
          ) {
            moves.push({ fromR: r, fromC: c, toR: homeRow, toC: 2, castle: 'Q' });
          }
        }
      }

      return moves;
    }

    _applyMoveToBoard(board, move) {
      const piece = board[move.fromR][move.fromC];
      board[move.fromR][move.fromC] = null;

      if (move.enPassant) {
        board[move.fromR][move.toC] = null;
      }

      if (move.castle === 'K') {
        board[move.fromR][5] = board[move.fromR][7];
        board[move.fromR][7] = null;
      } else if (move.castle === 'Q') {
        board[move.fromR][3] = board[move.fromR][0];
        board[move.fromR][0] = null;
      }

      board[move.toR][move.toC] = move.promotion
        ? { color: piece.color, type: move.promotion }
        : { color: piece.color, type: piece.type };
    }

    generateLegalMovesFrom(r, c) {
      // Silent Chess: allow moving any piece normally without restricting or warning about check
      return this._generatePseudoMovesForSquare(r, c);
    }

    generateAllLegalMoves() {
      const all = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.color === this.turn) {
            const list = this.generateLegalMovesFrom(r, c);
            for (let i = 0; i < list.length; i++) {
              all.push(list[i]);
            }
          }
        }
      }
      return all;
    }

    needsPromotion(fromSq, toSq) {
      const from = algebraicToCoord(fromSq);
      const to = algebraicToCoord(toSq);
      if (!from || !to) return false;
      const p = this.board[from.r][from.c];
      if (!p || p.type !== 'p' || p.color !== this.turn) return false;
      const promoRow = p.color === 'w' ? 0 : 7;
      if (to.r !== promoRow) return false;
      const legal = this.generateLegalMovesFrom(from.r, from.c);
      return legal.some(function (m) {
        return m.toR === to.r && m.toC === to.c && !!m.promotion;
      });
    }

    _buildSilentSan(move, piece, legalAll) {
      if (move.castle === 'K') return 'O-O';
      if (move.castle === 'Q') return 'O-O-O';

      const toAlg = coordToAlgebraic(move.toR, move.toC);
      let san = '';

      if (piece.type === 'p') {
        if (move.capture) {
          san += FILES[move.fromC] + 'x';
        }
        san += toAlg;
        if (move.promotion) {
          san += '=' + move.promotion.toUpperCase();
        }
      } else {
        san += piece.type.toUpperCase();
        // Disambiguation
        const sameTarget = legalAll.filter(function (m) {
          if (m.fromR === move.fromR && m.fromC === move.fromC) return false;
          if (m.toR !== move.toR || m.toC !== move.toC) return false;
          return true;
        });
        const samePieceType = sameTarget.filter((m) => {
          const other = this.board[m.fromR][m.fromC];
          return other && other.type === piece.type;
        });

        if (samePieceType.length > 0) {
          const sameFile = samePieceType.some((m) => m.fromC === move.fromC);
          const sameRank = samePieceType.some((m) => m.fromR === move.fromR);
          if (!sameFile) {
            san += FILES[move.fromC];
          } else if (!sameRank) {
            san += String(8 - move.fromR);
          } else {
            san += FILES[move.fromC] + String(8 - move.fromR);
          }
        }

        if (move.capture) san += 'x';
        san += toAlg;
      }

      return san;
    }

    makeMove(fromSq, toSq, promotion) {
      const from = algebraicToCoord(fromSq);
      const to = algebraicToCoord(toSq);
      if (!from || !to) return { ok: false };

      const legalFrom = this.generateLegalMovesFrom(from.r, from.c);
      let chosen = null;
      for (let i = 0; i < legalFrom.length; i++) {
        const m = legalFrom[i];
        if (m.toR === to.r && m.toC === to.c) {
          if (m.promotion) {
            if (m.promotion === (promotion || 'q')) {
              chosen = m;
              break;
            }
          } else {
            chosen = m;
            break;
          }
        }
      }

      if (!chosen) return { ok: false };

      const legalAll = this.generateAllLegalMoves();
      const movingPiece = this.board[from.r][from.c];
      const capturedPiece = chosen.enPassant
        ? this.board[from.r][to.c]
        : this.board[to.r][to.c];

      const san = this._buildSilentSan(chosen, movingPiece, legalAll);

      // Save snapshot for undo
      const snapshot = {
        board: cloneBoard(this.board),
        turn: this.turn,
        castling: { ...this.castling },
        enPassant: this.enPassant ? { ...this.enPassant } : null,
        halfmove: this.halfmove,
        fullmove: this.fullmove,
        from: fromSq,
        to: toSq,
        promotion: chosen.promotion || null,
        san: san,
        captured: capturedPiece ? (capturedPiece.color + capturedPiece.type) : null
      };

      // Update halfmove
      if (movingPiece.type === 'p' || capturedPiece) {
        this.halfmove = 0;
      } else {
        this.halfmove++;
      }

      // Apply move
      this._applyMoveToBoard(this.board, chosen);

      // Update castling rights
      if (movingPiece.type === 'k') {
        if (movingPiece.color === 'w') {
          this.castling.wK = false;
          this.castling.wQ = false;
        } else {
          this.castling.bK = false;
          this.castling.bQ = false;
        }
      }
      if (movingPiece.type === 'r') {
        if (from.r === 7 && from.c === 7) this.castling.wK = false;
        if (from.r === 7 && from.c === 0) this.castling.wQ = false;
        if (from.r === 0 && from.c === 7) this.castling.bK = false;
        if (from.r === 0 && from.c === 0) this.castling.bQ = false;
      }
      if (capturedPiece && capturedPiece.type === 'r') {
        if (to.r === 7 && to.c === 7) this.castling.wK = false;
        if (to.r === 7 && to.c === 0) this.castling.wQ = false;
        if (to.r === 0 && to.c === 7) this.castling.bK = false;
        if (to.r === 0 && to.c === 0) this.castling.bQ = false;
      }

      // Update en passant
      if (chosen.doublePawn) {
        this.enPassant = {
          r: (from.r + to.r) / 2,
          c: from.c
        };
      } else {
        this.enPassant = null;
      }

      if (this.turn === 'b') {
        this.fullmove++;
      }
      this.turn = opposite(this.turn);

      const posKey = this._positionKey();
      this.positionCounts[posKey] = (this.positionCounts[posKey] || 0) + 1;
      snapshot.posKey = posKey;
      snapshot.fen = this.toFen();
      this.history.push(snapshot);

      const status = this.getGameStatus();

      return {
        ok: true,
        from: fromSq,
        to: toSq,
        promotion: chosen.promotion || null,
        san: san,
        fen: snapshot.fen,
        captured: snapshot.captured,
        status: status
      };
    }

    makeFreeMove(fromSq, toSq, promotion, forcedTurn) {
      const from = algebraicToCoord(fromSq);
      const to = algebraicToCoord(toSq);
      if (!from || !to || fromSq === toSq) return { ok: false };

      const movingPiece = this.board[from.r][from.c];
      if (!movingPiece) return { ok: false };

      const capturedPiece = this.board[to.r][to.c];
      let promo = promotion || null;
      if (movingPiece.type === 'p' && !promo) {
        if ((movingPiece.color === 'w' && to.r === 0) || (movingPiece.color === 'b' && to.r === 7)) {
          promo = 'q';
        }
      }
      const sanPrefix = movingPiece.type === 'p' ? '' : movingPiece.type.toUpperCase();
      const san = `${sanPrefix}${capturedPiece ? 'x' : ''}${toSq}${promo ? '=' + promo.toUpperCase() : ''}★`;

      const snapshot = {
        board: cloneBoard(this.board),
        turn: this.turn,
        castling: { ...this.castling },
        enPassant: this.enPassant ? { ...this.enPassant } : null,
        halfmove: this.halfmove,
        fullmove: this.fullmove,
        from: fromSq,
        to: toSq,
        promotion: promo,
        san: san,
        free: true,
        captured: capturedPiece ? (capturedPiece.color + capturedPiece.type) : null
      };

      if (movingPiece.type === 'p' || capturedPiece) this.halfmove = 0;
      else this.halfmove++;

      this.board[from.r][from.c] = null;
      this.board[to.r][to.c] = {
        color: movingPiece.color,
        type: promo || movingPiece.type
      };

      if (movingPiece.type === 'k') {
        if (movingPiece.color === 'w') { this.castling.wK = false; this.castling.wQ = false; }
        else { this.castling.bK = false; this.castling.bQ = false; }
      }
      if (movingPiece.type === 'r') {
        if (from.r === 7 && from.c === 7) this.castling.wK = false;
        if (from.r === 7 && from.c === 0) this.castling.wQ = false;
        if (from.r === 0 && from.c === 7) this.castling.bK = false;
        if (from.r === 0 && from.c === 0) this.castling.bQ = false;
      }
      if (capturedPiece && capturedPiece.type === 'r') {
        if (to.r === 7 && to.c === 7) this.castling.wK = false;
        if (to.r === 7 && to.c === 0) this.castling.wQ = false;
        if (to.r === 0 && to.c === 7) this.castling.bK = false;
        if (to.r === 0 && to.c === 0) this.castling.bQ = false;
      }

      this.enPassant = null;
      if (this.turn === 'b') this.fullmove++;
      this.turn = (forcedTurn === 'w' || forcedTurn === 'b') ? forcedTurn : opposite(movingPiece.color);

      const posKey = this._positionKey();
      this.positionCounts[posKey] = (this.positionCounts[posKey] || 0) + 1;
      snapshot.posKey = posKey;
      snapshot.fen = this.toFen();
      this.history.push(snapshot);

      const status = this.getGameStatus();
      return {
        ok: true,
        from: fromSq,
        to: toSq,
        promotion: promo,
        san: san,
        fen: snapshot.fen,
        captured: snapshot.captured,
        free: true,
        nextTurn: this.turn,
        status: status
      };
    }

    undo() {
      if (this.history.length === 0) return false;
      const last = this.history.pop();
      if (this.positionCounts[last.posKey]) {
        this.positionCounts[last.posKey]--;
      }
      this.board = last.board;
      this.turn = last.turn;
      this.castling = last.castling;
      this.enPassant = last.enPassant;
      this.halfmove = last.halfmove;
      this.fullmove = last.fullmove;
      return true;
    }

    _hasInsufficientMaterial() {
      const minors = { w: [], b: [] };
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p || p.type === 'k') continue;
          if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
          minors[p.color].push({ type: p.type, squareColor: (r + c) % 2 });
        }
      }

      const wCount = minors.w.length;
      const bCount = minors.b.length;
      if (wCount === 0 && bCount === 0) return true;
      if (wCount === 1 && bCount === 0) return true;
      if (bCount === 1 && wCount === 0) return true;
      if (
        wCount === 1 &&
        bCount === 1 &&
        minors.w[0].type === 'b' &&
        minors.b[0].type === 'b' &&
        minors.w[0].squareColor === minors.b[0].squareColor
      ) {
        return true;
      }
      return false;
    }

    getGameStatus() {
      const wKing = this.findKing('w');
      const bKing = this.findKing('b');
      if (!bKing && !wKing) {
        return { over: true, winner: 'draw', reason: 'checkmate' };
      }
      if (!bKing) {
        return { over: true, winner: 'w', reason: 'checkmate' };
      }
      if (!wKing) {
        return { over: true, winner: 'b', reason: 'checkmate' };
      }

      const legal = this.generateAllLegalMoves();
      if (legal.length === 0) {
        if (this.isInCheck(this.turn)) {
          return {
            over: true,
            winner: opposite(this.turn),
            reason: 'checkmate'
          };
        }
        return {
          over: true,
          winner: 'draw',
          reason: 'stalemate'
        };
      }

      if (this._hasInsufficientMaterial()) {
        return { over: true, winner: 'draw', reason: 'insufficient' };
      }

      if (this.halfmove >= 100) {
        return { over: true, winner: 'draw', reason: 'fifty_move' };
      }

      const key = this._positionKey();
      if ((this.positionCounts[key] || 0) >= 3) {
        return { over: true, winner: 'draw', reason: 'repetition' };
      }

      return { over: false };
    }

    getCapturedPieces() {
      const byWhite = []; // black pieces captured by white
      const byBlack = []; // white pieces captured by black
      for (let i = 0; i < this.history.length; i++) {
        const cap = this.history[i].captured;
        if (!cap) continue;
        if (cap[0] === 'b') byWhite.push(cap);
        else byBlack.push(cap);
      }
      const order = { q: 1, r: 2, b: 3, n: 4, p: 5 };
      const sortFn = function (a, b) {
        return (order[a[1]] || 9) - (order[b[1]] || 9);
      };
      byWhite.sort(sortFn);
      byBlack.sort(sortFn);
      return { byWhite: byWhite, byBlack: byBlack };
    }
  }

  function getMoveTargets(engine, sq) {
    const map = new Map();
    if (!engine || !sq) return map;
    const coord = algebraicToCoord(sq);
    if (!coord) return map;
    const piece = engine.board[coord.r][coord.c];
    if (!piece) return map;
    let evalEngine = engine;
    if (piece.color !== engine.turn) {
      const parts = engine.toFen().split(" ");
      parts[1] = piece.color;
      parts[3] = "-";
      evalEngine = new ChessEngine(parts.join(" "));
    }
    const moves = evalEngine.generateLegalMovesFrom(coord.r, coord.c);
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      map.set(coordToAlgebraic(m.toR, m.toC), !!m.capture);
    }
    return map;
  }

  global.ChessEngine = ChessEngine;
  global.ChessUtils = {
    INITIAL_FEN: INITIAL_FEN,
    FILES: FILES,
    coordToAlgebraic: coordToAlgebraic,
    algebraicToCoord: algebraicToCoord,
    getMoveTargets: getMoveTargets
  };
})(window);
