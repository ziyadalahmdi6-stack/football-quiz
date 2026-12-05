"""Authoritative server-side game engines for XO, Liar's, Jackaroo, and Baloot."""

import random
import time

from celebs_data import CELEBS_BY_ID, CELEBS_ROSTER, canonicalize_league, parse_celeb_question

SUITS = ["S", "H", "D", "C"]
RANKS_52 = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]
RANKS_BALOOT = ["7", "8", "9", "10", "J", "Q", "K", "A"]

# Baloot point values and rank orders
BALOOT_SUN_POINTS = {"A": 11, "10": 10, "K": 4, "Q": 3, "J": 2, "9": 0, "8": 0, "7": 0}
BALOOT_SUN_ORDER = {"7": 0, "8": 1, "9": 2, "J": 3, "Q": 4, "K": 5, "10": 6, "A": 7}

BALOOT_HOKOM_TRUMP_POINTS = {"J": 20, "9": 14, "A": 11, "10": 10, "K": 4, "Q": 3, "8": 0, "7": 0}
BALOOT_HOKOM_TRUMP_ORDER = {"7": 0, "8": 1, "Q": 2, "K": 3, "10": 4, "A": 5, "9": 6, "J": 7}


def make_deck_52():
    deck = [{"r": r, "s": s} for s in SUITS for r in RANKS_52]
    random.shuffle(deck)
    return deck


def make_jackaroo_deck():
    deck = [{"r": r, "s": s} for s in SUITS for r in RANKS_52]
    deck.append({"r": "JOKER", "s": "★"})
    deck.append({"r": "JOKER", "s": "★"})
    random.shuffle(deck)
    return deck


def make_deck_32():
    deck = [{"r": r, "s": s} for s in SUITS for r in RANKS_BALOOT]
    random.shuffle(deck)
    return deck


# =====================================================================
# 1. XO (Tic-Tac-Toe)
# =====================================================================

XO_WINS = [
    (0, 1, 2), (3, 4, 5), (6, 7, 8),
    (0, 3, 6), (1, 4, 7), (2, 5, 8),
    (0, 4, 8), (2, 4, 6),
]


def xo_init_state():
    return {
        "board": [""] * 9,
        "turn_seat": 0,
        "winner_seat": None,
        "win_line": [],
        "is_draw": False,
        "scores": [0, 0],
    }


def xo_check_winner(board):
    for a, b, c in XO_WINS:
        if board[a] and board[a] == board[b] == board[c]:
            return board[a], [a, b, c]
    if all(board):
        return "draw", []
    return None, []


def xo_apply_action(state, seat, action, players, is_privileged=False):
    act = action.get("type")
    if act == "rematch":
        state["board"] = [""] * 9
        state["turn_seat"] = 0
        state["winner_seat"] = None
        state["win_line"] = []
        state["is_draw"] = False
        return state, None

    if state["winner_seat"] is not None or state["is_draw"]:
        return state, "المباراة منتهية."
    if state["turn_seat"] != seat:
        return state, "ليس دورك الآن."

    if act == "priv_steal":
        if not is_privileged:
            return state, "هذه القدرة متاحة للمشرفين بالقدرات فقط."
        idx = action.get("cell")
        if not isinstance(idx, int) or idx < 0 or idx > 8:
            return state, "خانة غير صالحة."
        mark = "X" if seat == 0 else "O"
        opp_mark = "O" if seat == 0 else "X"
        if state["board"][idx] != opp_mark:
            return state, "اختر خانة يحتلها الخصم لقلبها!"
        state["board"][idx] = mark
        w, line = xo_check_winner(state["board"])
        if w == "draw":
            state["is_draw"] = True
        elif w:
            state["winner_seat"] = seat
            state["win_line"] = line
            state["scores"][seat] += 1
        state["turn_seat"] = 1 - seat
        return state, None

    if act != "move":
        return state, "إجراء غير معروف."

    idx = action.get("cell")
    if not isinstance(idx, int) or idx < 0 or idx > 8:
        return state, "خانة غير صالحة."
    if state["board"][idx]:
        return state, "الخانة مشغولة."

    mark = "X" if seat == 0 else "O"
    state["board"][idx] = mark
    w, line = xo_check_winner(state["board"])
    if w == "draw":
        state["is_draw"] = True
    elif w:
        state["winner_seat"] = seat
        state["win_line"] = line
        state["scores"][seat] += 1
    state["turn_seat"] = 1 - seat
    return state, None


def xo_sanitize(state, is_privileged=False):
    out = dict(state)
    out["is_privileged"] = bool(is_privileged)
    return out


def xo_bot_choose_cell(board, bot_seat, difficulty="medium"):
    empty = [i for i, v in enumerate(board) if not v]
    if not empty:
        return None
    bot_mark = "O" if bot_seat == 1 else "X"
    opp_mark = "X" if bot_mark == "O" else "O"

    if difficulty == "easy":
        return random.choice(empty)

    if difficulty == "medium":
        for mark in (bot_mark, opp_mark):
            if random.random() < 0.7:
                for cell in empty:
                    test = board[:]
                    test[cell] = mark
                    w, _ = xo_check_winner(test)
                    if w == mark:
                        return cell
        return random.choice(empty)

    # Hard: fast unbeatable Minimax with opening shortcut + memoization (< 2ms)
    if len(empty) >= 8:
        if 4 in empty:
            return 4
        return random.choice([i for i in (0, 2, 6, 8) if i in empty] or empty)

    memo = {}

    def minimax(b, is_max, depth, alpha, beta):
        key = (tuple(b), is_max)
        if key in memo:
            return memo[key]
        w, _ = xo_check_winner(b)
        if w == bot_mark:
            return 10 - depth
        if w == opp_mark:
            return depth - 10
        if w == "draw":
            return 0
        avail = [i for i, v in enumerate(b) if not v]
        if is_max:
            best = -99
            for idx in avail:
                b[idx] = bot_mark
                best = max(best, minimax(b, False, depth + 1, alpha, beta))
                b[idx] = ""
                alpha = max(alpha, best)
                if alpha >= beta:
                    break
            memo[key] = best
            return best
        else:
            best = 99
            for idx in avail:
                b[idx] = opp_mark
                best = min(best, minimax(b, True, depth + 1, alpha, beta))
                b[idx] = ""
                beta = min(beta, best)
                if alpha >= beta:
                    break
            memo[key] = best
            return best

    best_score = -99
    best_cell = empty[0]
    for idx in empty:
        b_copy = board[:]
        b_copy[idx] = bot_mark
        sc = minimax(b_copy, False, 0, -99, 99)
        if sc > best_score:
            best_score = sc
            best_cell = idx
    return best_cell


# =====================================================================
# 2. LIAR'S CARD GAME (الكذابين)
# =====================================================================


LIARS_WHEEL_RANKS = ["A", "K", "Q", "J"]


def liars_init_state(num_players):
    deck = make_deck_52()
    while len(deck) < num_players * 10:
        deck.extend(make_deck_52())
    random.shuffle(deck)
    hands = [[] for _ in range(num_players)]
    for i in range(num_players):
        hands[i] = deck[i * 10 : (i + 1) * 10]
    for h in hands:
        h.sort(key=lambda c: (RANKS_52.index(c["r"]), c["s"]))
    start_rank = random.choice(LIARS_WHEEL_RANKS)
    return {
        "hands": hands,
        "pile": [],
        "last_play": None,  # {seat, count, claimed_rank, cards}
        "current_rank": start_rank,
        "wheel_rank": start_rank,
        "round_id": f"{random.randrange(10**8):08x}",
        "turn_seat": 0,
        "winner_seat": None,
        "losers": [],
        "last_loser_seat": None,
        "last_event": f"🎡 حددت العجلة رقم البداية: «{start_rank}»! ضع أوراقك على الطاولة وادّعِ أنها {start_rank}.",
    }


def liars_advance_turn(state, num_players, start_seat):
    for step in range(1, num_players + 1):
        s = (start_seat + step) % num_players
        if len(state["hands"][s]) > 0:
            return s
    return start_seat


def liars_apply_action(state, seat, action, players):
    num_players = len(players)
    if state["winner_seat"] is not None:
        if action.get("type") == "rematch":
            return liars_init_state(num_players), None
        return state, "انتهت اللعبة."

    act = action.get("type")
    if act == "play":
        if state["turn_seat"] != seat:
            return state, "ليس دورك الآن."
        indices = action.get("card_indices") or []
        if not isinstance(indices, list) or not (1 <= len(indices) <= 4):
            return state, "اختر من 1 إلى 4 أوراق للعب."
        hand = state["hands"][seat]
        if len(set(indices)) != len(indices) or any(not isinstance(i, int) or i < 0 or i >= len(hand) for i in indices):
            return state, "أوراق غير صالحة."

        claimed = state["current_rank"] or (action.get("claimed_rank") or "").strip()
        if claimed not in RANKS_52:
            return state, "اختر رقماً صحيحاً تدّعيه."

        # Check if previous player emptied hand and wasn't challenged -> if this player plays, previous winner stands
        played_cards = [hand[i] for i in sorted(indices)]
        for i in sorted(indices, reverse=True):
            hand.pop(i)

        state["current_rank"] = claimed
        state["pile"].extend(played_cards)
        state["last_play"] = {
            "seat": seat,
            "count": len(played_cards),
            "claimed_rank": claimed,
            "cards": played_cards,
        }
        pname = players[seat]["username"]
        state["last_event"] = f"وضع {pname} عدد {len(played_cards)} ورقات وقال إنها «{claimed}»."

        # If player has 0 cards left, allow instant challenge window OR win if no challenge?
        # Keep turn moving unless challenged; if challenged right away, can still catch a bluff!
        if len(hand) == 0:
            # Auto-check if truthful when 0 cards left? Wait: in Liar's, anyone can still call "كذاب" on the final play!
            # We mark pending_win_seat so next player or anyone can call كذاب or pass/accept
            state["turn_seat"] = liars_advance_turn(state, num_players, seat)
        else:
            state["turn_seat"] = liars_advance_turn(state, num_players, seat)
        return state, None

    if act == "call_liar":
        lp = state.get("last_play")
        if not lp:
            return state, "لا توجد رمية سابقة للشك بها."
        if lp["seat"] == seat:
            return state, "لا يمكنك تكذيب نفسك."

        accused = lp["seat"]
        claimed = lp["claimed_rank"]
        was_truth = all(c["r"] == claimed for c in lp["cards"])
        caller_name = players[seat]["username"]
        accused_name = players[accused]["username"]

        if was_truth:
            # Caller loses: takes the pile and gets marked as خسران!
            losers = state.setdefault("losers", [])
            if seat not in losers:
                losers.append(seat)
            state["last_loser_seat"] = seat
            state["hands"][seat].extend(state["pile"])
            state["hands"][seat].sort(key=lambda c: (RANKS_52.index(c["r"]), c["s"]))
            state["last_event"] = f"❌ خسر {caller_name} (خسران)! {accused_name} كان صادقاً ({claimed}) وأخذ {caller_name} كل أوراق الوسط ({len(state['pile'])})."
            if len(state["hands"][accused]) == 0:
                state["winner_seat"] = accused
                state["last_event"] += f" 🏆 فاز {accused_name}!"
            else:
                state["turn_seat"] = accused
        else:
            # Liar caught: accused takes the pile!
            state["hands"][accused].extend(state["pile"])
            state["hands"][accused].sort(key=lambda c: (RANKS_52.index(c["r"]), c["s"]))
            state["last_event"] = f"🚨 {caller_name} كشف كذب {accused_name}! أخذ {accused_name} كل أوراق الوسط ({len(state['pile'])})."
            state["turn_seat"] = seat

        new_rank = random.choice(LIARS_WHEEL_RANKS)
        state["pile"] = []
        state["last_play"] = None
        state["current_rank"] = new_rank
        state["wheel_rank"] = new_rank
        state["round_id"] = f"{random.randrange(10**8):08x}"
        state["last_event"] += f" 🎡 العجلة حددت الرقم الجديد: «{new_rank}»!"
        return state, None

    if act == "pass_accept":
        # Used when someone emptied their hand on last_play and opponent accepts
        lp = state.get("last_play")
        if lp and len(state["hands"][lp["seat"]]) == 0:
            state["winner_seat"] = lp["seat"]
            state["last_event"] = f"🏆 فاز {players[lp['seat']]['username']} بنفاد أوراقه!"
            return state, None
        return state, "لا يمكن التمرير الآن."

    return state, "إجراء غير صالح."


def liars_bot_step(state, bot_seat, players, difficulty="medium"):
    if state["winner_seat"] is not None:
        return state
    lp = state.get("last_play")
    hand = state["hands"][bot_seat]

    # If someone just emptied their hand on last_play, bot decides to call liar or accept
    if lp and len(state["hands"][lp["seat"]]) == 0 and lp["seat"] != bot_seat:
        own_count = sum(1 for c in hand if c["r"] == lp["claimed_rank"])
        if difficulty == "hard" and own_count + lp["count"] > 4:
            call_prob = 1.0
        elif difficulty == "easy":
            call_prob = 0.2
        elif difficulty == "hard":
            call_prob = 0.65
        else:
            call_prob = 0.45
        if random.random() < call_prob:
            state, _ = liars_apply_action(state, bot_seat, {"type": "call_liar"}, players)
        else:
            state, _ = liars_apply_action(state, bot_seat, {"type": "pass_accept"}, players)
        return state

    if state["turn_seat"] != bot_seat:
        return state

    # Check whether to call liar on last play
    if lp and lp["seat"] != bot_seat:
        own_count = sum(1 for c in hand if c["r"] == lp["claimed_rank"])
        if difficulty == "hard":
            if own_count + lp["count"] > 4:
                state, _ = liars_apply_action(state, bot_seat, {"type": "call_liar"}, players)
                return state
            if (own_count + lp["count"] == 4 or lp["count"] >= 3) and random.random() < 0.55:
                state, _ = liars_apply_action(state, bot_seat, {"type": "call_liar"}, players)
                return state
        elif difficulty == "medium":
            if lp["count"] >= 3 and random.random() < 0.4:
                state, _ = liars_apply_action(state, bot_seat, {"type": "call_liar"}, players)
                return state
        else:
            if lp["count"] >= 4 and random.random() < 0.15:
                state, _ = liars_apply_action(state, bot_seat, {"type": "call_liar"}, players)
                return state

    if not hand:
        return state
    target = state["current_rank"]
    if target:
        matching = [i for i, c in enumerate(hand) if c["r"] == target]
        if difficulty == "easy":
            if matching and random.random() < 0.5:
                chosen = [matching[0]]
            else:
                chosen = [random.randrange(len(hand))]
        elif difficulty == "hard":
            if matching:
                chosen = matching[:4]
            else:
                # Bluff with 1-2 cards of rarest rank
                chosen = [random.randrange(len(hand))]
        else:
            chosen = matching[:2] if matching else [random.randrange(len(hand))]
        state, _ = liars_apply_action(state, bot_seat, {"type": "play", "card_indices": chosen, "claimed_rank": target}, players)
    else:
        counts = {}
        for i, c in enumerate(hand):
            counts.setdefault(c["r"], []).append(i)
        if difficulty == "easy":
            r_pick = random.choice(list(counts.keys()))
            chosen = [counts[r_pick][0]]
            state, _ = liars_apply_action(state, bot_seat, {"type": "play", "card_indices": chosen, "claimed_rank": r_pick}, players)
        else:
            best_rank = max(counts, key=lambda r: len(counts[r]))
            limit = 4 if difficulty == "hard" else 2
            chosen = counts[best_rank][:limit]
            state, _ = liars_apply_action(state, bot_seat, {"type": "play", "card_indices": chosen, "claimed_rank": best_rank}, players)
    return state


def liars_sanitize(state, viewer_seat, is_ziad=False):
    out = {
        "bot_difficulty": state.get("bot_difficulty", "medium"),
        "my_hand": state["hands"][viewer_seat] if viewer_seat is not None and 0 <= viewer_seat < len(state["hands"]) else [],
        "hand_counts": [len(h) for h in state["hands"]],
        "pile_count": len(state["pile"]),
        "current_rank": state["current_rank"],
        "wheel_rank": state.get("wheel_rank") or state.get("current_rank"),
        "round_id": state.get("round_id", "init"),
        "last_play": (
            {
                "seat": state["last_play"]["seat"],
                "count": state["last_play"]["count"],
                "claimed_rank": state["last_play"]["claimed_rank"],
            }
            if state["last_play"]
            else None
        ),
        "last_play_emptied": bool(state["last_play"] and len(state["hands"][state["last_play"]["seat"]]) == 0),
        "turn_seat": state["turn_seat"],
        "winner_seat": state["winner_seat"],
        "losers": list(state.get("losers", [])),
        "last_loser_seat": state.get("last_loser_seat"),
        "last_event": state["last_event"],
    }
    if is_ziad:
        out["ziad_hack"] = {
            "last_cards": list(state["last_play"]["cards"]) if state.get("last_play") else [],
            "pile_cards": list(state.get("pile", [])),
            "all_hands": [{"seat": i, "cards": list(h)} for i, h in enumerate(state.get("hands", []))],
        }
    return out


# =====================================================================
# 3. JACKAROO (جاكارو: 1v1, 3 Players, 2v2 Teams)
# =====================================================================
# Track has 64 cells (0..63).
# Seats:
# - 2p (1v1): seats 0 (Red, start 0) and 1 (Blue, start 32)
# - 3p: seats 0 (start 0), 1 (start 21), 2 (start 42)
# - 4p (2v2): seats 0 (Team A, start 0), 1 (Team B, start 16), 2 (Team A, start 32), 3 (Team B, start 48)
# Each marble state:
#   {"zone": "base"}
#   {"zone": "track", "pos": 0..63, "steps": 0..62}  (steps = distance travelled from own start)
#   {"zone": "home", "slot": 0..3}

JACKAROO_TRACK_LEN = 64


def jackaroo_starts(num_players):
    if num_players == 2:
        return [0, 32]
    if num_players == 3:
        return [0, 21, 42]
    return [0, 16, 32, 48]


def jackaroo_deal_round(state):
    if len(state["deck"]) < len(state["hands"]) * 4:
        state["deck"] = make_jackaroo_deck()
    per_player = 5 if state["deal_step"] % 3 == 0 else 4
    state["deal_step"] += 1
    for i in range(len(state["hands"])):
        state["hands"][i] = [state["deck"].pop() for _ in range(per_player)]


def jackaroo_init_state(mode):
    num_players = 2 if mode == "1v1" else (3 if mode == "3p" else 4)
    deck = make_jackaroo_deck()
    state = {
        "mode": mode,
        "num_players": num_players,
        "starts": jackaroo_starts(num_players),
        "marbles": [[{"zone": "base"} for _ in range(4)] for _ in range(num_players)],
        "deck": deck,
        "deal_step": 0,
        "hands": [[] for _ in range(num_players)],
        "discard": [],
        "turn_seat": 0,
        "winner_text": None,
        "last_event": "بدأت لعبة الجاكارو! الآكة (A) و(2) والشيخ (K) والجوكر (★) ينزلون كورة.",
    }
    jackaroo_deal_round(state)
    return state


def jackaroo_player_finished(state, seat):
    return all(m["zone"] == "home" for m in state["marbles"][seat])


def jackaroo_effective_seat(state, seat):
    """In 2v2, if a player finished all 4 marbles, they play for their partner."""
    if state["num_players"] == 4 and jackaroo_player_finished(state, seat):
        return (seat + 2) % 4
    return seat


def jackaroo_occupied_home_slots(state, seat):
    return {m["slot"] for m in state["marbles"][seat] if m["zone"] == "home"}


def jackaroo_kill_at_track_pos(state, pos, killer_seat, killer_marble_idx):
    for s in range(state["num_players"]):
        for mi, m in enumerate(state["marbles"][s]):
            if s == killer_seat and mi == killer_marble_idx:
                continue
            if m["zone"] == "track" and m["pos"] == pos:
                state["marbles"][s][mi] = {"zone": "base"}


def jackaroo_can_play_card(state, seat, card_rank):
    target_seat = jackaroo_effective_seat(state, seat)
    marbles = state["marbles"][target_seat]

    # A, 2, K, and JOKER can bring a marble out of the base
    if card_rank in ("A", "2", "K", "JOKER"):
        if any(m["zone"] == "base" for m in marbles):
            return True

    if card_rank == "K":
        # الشيخ (K) brings out a marble only
        return False

    if card_rank == "JOKER":
        if any(m["zone"] in ("track", "home") for m in marbles):
            return True
        return False

    # Walking cards: A (1 or 11), 2..10 (4 is -4), J/الجنرال (11), Q/الملكة (12)
    step_choices = [1, 11] if card_rank == "A" else [
        {
            "2": 2, "3": 3, "4": -4, "5": 5, "6": 6,
            "7": 7, "8": 8, "9": 9, "10": 10, "J": 11, "Q": 12,
        }.get(card_rank, 0)
    ]

    for steps in step_choices:
        if steps == 0:
            continue
        for m in marbles:
            if m["zone"] == "track":
                if steps < 0:
                    return True
                new_steps = m["steps"] + steps
                if new_steps < JACKAROO_TRACK_LEN:
                    return True
                home_slot = new_steps - JACKAROO_TRACK_LEN
                if 0 <= home_slot <= 3 and home_slot not in jackaroo_occupied_home_slots(state, target_seat):
                    return True
            elif m["zone"] == "home" and steps > 0:
                ns = m["slot"] + steps
                if 0 <= ns <= 3 and ns not in jackaroo_occupied_home_slots(state, target_seat):
                    return True
    return False


def jackaroo_advance_turn(state):
    if all(len(h) == 0 for h in state["hands"]):
        jackaroo_deal_round(state)
    n = state["num_players"]
    for step in range(1, n + 1):
        nxt = (state["turn_seat"] + step) % n
        if len(state["hands"][nxt]) > 0:
            state["turn_seat"] = nxt
            return
    jackaroo_deal_round(state)
    state["turn_seat"] = (state["turn_seat"] + 1) % n


def jackaroo_check_win(state, players):
    if state["num_players"] == 4:
        if jackaroo_player_finished(state, 0) and jackaroo_player_finished(state, 2):
            state["winner_text"] = f"🏆 فاز الفريق الأول ({players[0]['username']} و {players[2]['username']})!"
        elif jackaroo_player_finished(state, 1) and jackaroo_player_finished(state, 3):
            state["winner_text"] = f"🏆 فاز الفريق الثاني ({players[1]['username']} و {players[3]['username']})!"
    else:
        for s in range(state["num_players"]):
            if jackaroo_player_finished(state, s):
                state["winner_text"] = f"🏆 فاز {players[s]['username']} في الجاكارو!"
                break


def jackaroo_apply_action(state, seat, action, players):
    if state["winner_text"]:
        if action.get("type") == "rematch":
            return jackaroo_init_state(state["mode"]), None
        return state, "المباراة منتهية."

    if state["turn_seat"] != seat:
        return state, "ليس دورك الآن."

    act = action.get("type")
    hand = state["hands"][seat]
    card_idx = action.get("card_idx")
    if not isinstance(card_idx, int) or card_idx < 0 or card_idx >= len(hand):
        return state, "اختر كرتاً صحيحاً."
    card = hand[card_idx]
    rank = card["r"]

    if act == "burn":
        if jackaroo_can_play_card(state, seat, rank):
            return state, "يمكنك اللعب بهذا الكرت؛ استخدمه أو اختر كرتاً غير قابل للعب للحرق."
        hand.pop(card_idx)
        state["discard"].append(card)
        state["last_event"] = f"🔥 حرق {players[seat]['username']} كرت ({rank})."
        jackaroo_advance_turn(state)
        return state, None

    if act != "play":
        return state, "إجراء غير معروف."

    target_seat = jackaroo_effective_seat(state, seat)
    marbles = state["marbles"][target_seat]
    mi = action.get("marble_idx")
    if not isinstance(mi, int) or mi < 0 or mi >= 4:
        return state, "اختر حجراً صحيحاً."

    m = marbles[mi]
    start_pos = state["starts"][target_seat]
    pname = players[seat]["username"]

    # Out from base: A (الآكة), 2 (الاثنين), K (الشيخ), or JOKER (الجوكر)
    if action.get("bring_out") or (m["zone"] == "base" and rank in ("A", "2", "K", "JOKER")):
        if rank not in ("A", "2", "K", "JOKER"):
            return state, "فقط الآكة (A) و(2) والشيخ (K) والجوكر (★) تنزل كورة من القاعدة."
        if m["zone"] != "base":
            return state, "هذا الحجر خارج القاعدة بالفعل."
        marbles[mi] = {"zone": "track", "pos": start_pos, "steps": 0}
        jackaroo_kill_at_track_pos(state, start_pos, target_seat, mi)
        hand.pop(card_idx)
        state["discard"].append(card)
        state["last_event"] = f"🎯 أنزل {pname} كورة من القاعدة بكرت {rank}."
        jackaroo_check_win(state, players)
        if not state["winner_text"]:
            jackaroo_advance_turn(state)
        return state, None

    # Optional Joker swap if swap_seat specified
    if rank == "JOKER" and "swap_seat" in action and action.get("swap_seat") is not None:
        if m["zone"] != "track":
            return state, "اختر حجراً نشطاً على المسار للتبديل."
        opp_seat = action.get("swap_seat")
        opp_mi = action.get("swap_marble_idx")
        if not isinstance(opp_seat, int) or not isinstance(opp_mi, int) or opp_seat < 0 or opp_seat >= state["num_players"] or opp_mi < 0 or opp_mi >= 4:
            return state, "اختر حجر الخصم للتبديل."
        if opp_seat == target_seat or (state["num_players"] == 4 and opp_seat % 2 == target_seat % 2):
            return state, "لا يمكنك التبديل مع حجر فريقك."
        om = state["marbles"][opp_seat][opp_mi]
        if om["zone"] != "track":
            return state, "حجر الخصم ليس على المسار."

        my_new_pos = om["pos"]
        opp_new_pos = m["pos"]
        marbles[mi] = {
            "zone": "track",
            "pos": my_new_pos,
            "steps": (my_new_pos - state["starts"][target_seat]) % JACKAROO_TRACK_LEN,
        }
        state["marbles"][opp_seat][opp_mi] = {
            "zone": "track",
            "pos": opp_new_pos,
            "steps": (opp_new_pos - state["starts"][opp_seat]) % JACKAROO_TRACK_LEN,
        }
        hand.pop(card_idx)
        state["discard"].append(card)
        state["last_event"] = f"🃏 بدّل {pname} حجره مع {players[opp_seat]['username']} بالجوكر!"
        jackaroo_advance_turn(state)
        return state, None

    # Movement rules:
    # A (الآكة): 1 or 11 | K (الشيخ): bring out only | Q (الملكة): 12 | J (الجنرال): 11
    # 4: reverse -4 ONLY | JOKER: forward moves (1..13) or swap/bring out (no reverse)
    step_choice = action.get("steps")
    if rank == "A":
        steps = 11 if step_choice == 11 else 1
    elif rank == "K":
        steps = 0
    elif rank == "J":
        steps = 11
    elif rank == "Q":
        steps = 12
    elif rank == "JOKER":
        if step_choice == -4 or (isinstance(step_choice, int) and step_choice < 0):
            return state, "الرجوع للخلف (-4) مسموح بكرت (4) فقط."
        allowed_joker = {1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13}
        steps = int(step_choice) if isinstance(step_choice, int) and step_choice in allowed_joker else 11
    elif rank == "4":
        steps = -4
    else:
        steps = {
            "2": 2, "3": 3, "5": 5, "6": 6, "7": 7,
            "8": 8, "9": 9, "10": 10,
        }.get(rank, 0)

    if steps == 0:
        if rank == "K":
            return state, "الشيخ (K) ينزل كورة من القاعدة فقط."
        return state, "لا يمكن التحريك بهذا الكرت."

    if m["zone"] == "base":
        return state, "فقط الآكة (A) و(2) والشيخ (K) والجوكر (★) تنزل كورة من القاعدة."

    if m["zone"] == "home":
        if steps < 0:
            return state, "لا يمكن الرجوع للخلف داخل البيت."
        new_slot = m["slot"] + steps
        if new_slot > 3 or new_slot in jackaroo_occupied_home_slots(state, target_seat):
            return state, "لا توجد خانة متاحة داخل البيت."
        marbles[mi] = {"zone": "home", "slot": new_slot}
    else:
        new_steps = m["steps"] + steps
        if new_steps < 0:
            new_pos = (m["pos"] + steps) % JACKAROO_TRACK_LEN
            marbles[mi] = {
                "zone": "track",
                "pos": new_pos,
                "steps": (new_pos - start_pos) % JACKAROO_TRACK_LEN,
            }
            jackaroo_kill_at_track_pos(state, new_pos, target_seat, mi)
        elif new_steps < JACKAROO_TRACK_LEN:
            new_pos = (start_pos + new_steps) % JACKAROO_TRACK_LEN
            marbles[mi] = {"zone": "track", "pos": new_pos, "steps": new_steps}
            jackaroo_kill_at_track_pos(state, new_pos, target_seat, mi)
        else:
            home_slot = new_steps - JACKAROO_TRACK_LEN
            if home_slot > 3 or home_slot in jackaroo_occupied_home_slots(state, target_seat):
                return state, "العدد يتجاوز خانات البيت أو الخانة مشغولة."
            marbles[mi] = {"zone": "home", "slot": home_slot}

    hand.pop(card_idx)
    state["discard"].append(card)
    state["last_event"] = f"🎲 حرّك {pname} حجراً ({steps:+d}) بكرت {rank}."
    jackaroo_check_win(state, players)
    if not state["winner_text"]:
        jackaroo_advance_turn(state)
    return state, None


def jackaroo_bot_step(state, bot_seat, players, difficulty="medium"):
    import copy
    if state["winner_text"] or state["turn_seat"] != bot_seat:
        return state
    hand = state["hands"][bot_seat]
    target_seat = jackaroo_effective_seat(state, bot_seat)
    marbles = state["marbles"][target_seat]

    # Collect all legal actions matching exact Jackaroo rules
    legal_actions = []
    for ci, c in enumerate(hand):
        if c["r"] in ("A", "2", "K", "JOKER"):
            for mi, m in enumerate(marbles):
                if m["zone"] == "base":
                    legal_actions.append({"type": "play", "card_idx": ci, "marble_idx": mi, "bring_out": True})
        if c["r"] == "K":
            continue
        for mi, m in enumerate(marbles):
            if m["zone"] in ("track", "home"):
                if c["r"] == "A":
                    step_opts = [11, 1]
                elif c["r"] == "JOKER":
                    step_opts = [12, 11, 10, 7, 1]
                else:
                    step_opts = [None]
                for stp in step_opts:
                    act = {"type": "play", "card_idx": ci, "marble_idx": mi}
                    if stp is not None:
                        act["steps"] = stp
                    legal_actions.append(act)

    valid_plays = []
    deadline = time.monotonic() + 0.8
    for act in legal_actions:
        if time.monotonic() > deadline and valid_plays:
            break
        sim = copy.deepcopy(state)
        s2, err = jackaroo_apply_action(sim, bot_seat, act, players)
        if not err:
            valid_plays.append((act, s2))

    if not valid_plays:
        if hand:
            state, _ = jackaroo_apply_action(state, bot_seat, {"type": "burn", "card_idx": 0}, players)
        return state

    if difficulty == "easy":
        _, chosen_state = random.choice(valid_plays)
        return chosen_state

    if difficulty == "medium":
        for act, s2 in valid_plays:
            if act.get("bring_out"):
                return s2
        return valid_plays[0][1]

    # Hard: score each resulting board state
    def score_state(s_next):
        if s_next["winner_text"]:
            return 100000
        sc = 0
        for m in s_next["marbles"][target_seat]:
            if m["zone"] == "home":
                sc += 250 + m["slot"] * 20
            elif m["zone"] == "track":
                sc += 60 + m["steps"] * 2
        for os_idx in range(s_next["num_players"]):
            if os_idx == target_seat or (s_next["num_players"] == 4 and os_idx % 2 == target_seat % 2):
                continue
            for om in s_next["marbles"][os_idx]:
                if om["zone"] == "base":
                    sc += 45
                elif om["zone"] == "track":
                    sc -= om["steps"]
        return sc

    best_pair = max(valid_plays, key=lambda pair: score_state(pair[1]))
    return best_pair[1]


def jackaroo_sanitize(state, viewer_seat):
    return {
        "bot_difficulty": state.get("bot_difficulty", "medium"),
        "mode": state["mode"],
        "num_players": state["num_players"],
        "starts": state["starts"],
        "marbles": state["marbles"],
        "my_hand": state["hands"][viewer_seat] if viewer_seat is not None and 0 <= viewer_seat < len(state["hands"]) else [],
        "hand_counts": [len(h) for h in state["hands"]],
        "top_discard": state["discard"][-1] if state["discard"] else None,
        "turn_seat": state["turn_seat"],
        "effective_seat": jackaroo_effective_seat(state, viewer_seat) if viewer_seat is not None else 0,
        "winner_text": state["winner_text"],
        "last_event": state["last_event"],
    }


# =====================================================================
# 4. BALOOT (بلوت: 2 Players & 4 Players)
# =====================================================================


def baloot_start_round(num_players, team_scores, dealer_seat):
    deck = make_deck_32()
    hands = [[] for _ in range(num_players)]
    # Deal 5 cards initially, keep rest for after bidding
    for i in range(num_players):
        hands[i] = [deck.pop() for _ in range(5)]
    flipped = deck.pop()
    first_bidder = (dealer_seat + 1) % num_players
    return {
        "num_players": num_players,
        "dealer_seat": dealer_seat,
        "phase": "bidding",  # bidding -> playing -> finished
        "bid_round": 1,
        "hands": hands,
        "remaining_deck": deck,
        "flipped_card": flipped,
        "contract_type": None,  # "sun" or "hokom"
        "trump_suit": None,
        "buyer_seat": None,
        "passes": 0,
        "turn_seat": first_bidder,
        "trick": [],  # list of {seat, card}
        "trick_points": [0, 0],
        "tricks_won": [0, 0],
        "team_scores": team_scores,
        "winner_text": None,
        "last_event": f"الجولة الجديدة! الكرت المكشوف: {flipped['r']} — دور المزايدة (صن / حكم / بس).",
    }


def baloot_init_state(mode):
    num_players = 2 if mode == "2p" else 4
    return baloot_start_round(num_players, [0, 0], num_players - 1)


def baloot_card_points(card, contract_type, trump_suit):
    if contract_type == "sun":
        return BALOOT_SUN_POINTS[card["r"]]
    if card["s"] == trump_suit:
        return BALOOT_HOKOM_TRUMP_POINTS[card["r"]]
    return BALOOT_SUN_POINTS[card["r"]]


def baloot_card_power(card, lead_suit, contract_type, trump_suit):
    if contract_type == "hokom" and card["s"] == trump_suit:
        return 100 + BALOOT_HOKOM_TRUMP_ORDER[card["r"]]
    if card["s"] == lead_suit:
        return 50 + BALOOT_SUN_ORDER[card["r"]]
    return BALOOT_SUN_ORDER[card["r"]]


def baloot_finish_bidding(state, buyer_seat, contract_type, trump_suit):
    state["buyer_seat"] = buyer_seat
    state["contract_type"] = contract_type
    state["trump_suit"] = trump_suit
    state["phase"] = "playing"
    # Buyer takes flipped card, others draw 3 (buyer draws 2)
    n = state["num_players"]
    for i in range(n):
        if i == buyer_seat:
            state["hands"][i].append(state["flipped_card"])
            for _ in range(2):
                if state["remaining_deck"]:
                    state["hands"][i].append(state["remaining_deck"].pop())
        else:
            for _ in range(3):
                if state["remaining_deck"]:
                    state["hands"][i].append(state["remaining_deck"].pop())
    for h in state["hands"]:
        h.sort(key=lambda c: (SUITS.index(c["s"]), BALOOT_SUN_ORDER[c["r"]]))
    state["turn_seat"] = (state["dealer_seat"] + 1) % n


def baloot_apply_action(state, seat, action, players):
    n = state["num_players"]
    if state["winner_text"]:
        if action.get("type") == "rematch":
            return baloot_init_state("2p" if n == 2 else "4p"), None
        return state, "انتهت المباراة."

    if state["turn_seat"] != seat:
        return state, "ليس دورك الآن."

    act = action.get("type")

    if state["phase"] == "bidding":
        if act == "bid":
            kind = action.get("kind")  # sun | hokom | pass
            pname = players[seat]["username"]
            if kind == "sun":
                baloot_finish_bidding(state, seat, "sun", None)
                state["last_event"] = f"☀️ اشترى {pname} اللعب «صن»!"
                return state, None
            if kind == "hokom":
                suit = state["flipped_card"]["s"] if state["bid_round"] == 1 else (action.get("suit") or "")
                if suit not in SUITS:
                    return state, "اختر نوع الحكم."
                if state["bid_round"] == 2 and suit == state["flipped_card"]["s"]:
                    return state, "في الدور الثاني اختر شكلاً مختلفاً عن المكشوف."
                baloot_finish_bidding(state, seat, "hokom", suit)
                state["last_event"] = f"👑 اشترى {pname} اللعب «حكم»!"
                return state, None
            if kind == "pass":
                state["passes"] += 1
                if state["passes"] >= n:
                    if state["bid_round"] == 1:
                        state["bid_round"] = 2
                        state["passes"] = 0
                        state["turn_seat"] = (state["dealer_seat"] + 1) % n
                        state["last_event"] = "الجميع قال «بس» — بدأ الدور الثاني للمزايدة (صن أو حكم على شكل آخر)."
                    else:
                        # Redeal
                        next_dealer = (state["dealer_seat"] + 1) % n
                        new_round = baloot_start_round(n, state["team_scores"], next_dealer)
                        new_round["bot_difficulty"] = state.get("bot_difficulty", "medium")
                        new_round["last_event"] = "لم يشترِ أحد — أعيد التوزيع!"
                        return new_round, None
                else:
                    state["turn_seat"] = (seat + 1) % n
                    state["last_event"] = f"قال {pname}: بس."
                return state, None
        return state, "اختر صن أو حكم أو بس."

    if state["phase"] == "playing" and act == "play_card":
        hand = state["hands"][seat]
        ci = action.get("card_idx")
        if not isinstance(ci, int) or ci < 0 or ci >= len(hand):
            return state, "ورقة غير صالحة."
        card = hand[ci]

        # Enforce following suit if possible
        if state["trick"]:
            lead_suit = state["trick"][0]["card"]["s"]
            has_lead = any(c["s"] == lead_suit for c in hand)
            if has_lead and card["s"] != lead_suit:
                return state, "يجب إتباع نفس الشكل (النوع) إذا كان لديك."
            if not has_lead and state["contract_type"] == "hokom":
                trump = state["trump_suit"]
                has_trump = any(c["s"] == trump for c in hand)
                if has_trump and card["s"] != trump:
                    # Must trump if opponent currently winning trick
                    return state, "يجب القطع بورقة الحكم إذا لم يكن لديك الشكل المطلوب."

        hand.pop(ci)
        state["trick"].append({"seat": seat, "card": card})
        state["last_event"] = f"لعب {players[seat]['username']} ورقة {card['r']}."

        if len(state["trick"]) < n:
            state["turn_seat"] = (seat + 1) % n
            return state, None

        # Resolve trick
        lead_suit = state["trick"][0]["card"]["s"]
        best = max(
            state["trick"],
            key=lambda entry: baloot_card_power(entry["card"], lead_suit, state["contract_type"], state["trump_suit"]),
        )
        win_seat = best["seat"]
        win_team = win_seat % 2
        pts = sum(baloot_card_points(e["card"], state["contract_type"], state["trump_suit"]) for e in state["trick"])
        last_trick = all(len(h) == 0 for h in state["hands"])
        if last_trick:
            pts += 10  # الأخيرة = 10 أبناط

        state["trick_points"][win_team] += pts
        state["tricks_won"][win_team] += 1
        state["trick"] = []
        state["turn_seat"] = win_seat
        state["last_event"] = f"✋ أخذ {players[win_seat]['username']} الأكلة (+{pts} بنط)."

        if last_trick:
            # Convert card points to Baloot game points (Sun: /5, Hokom: /10 rounded)
            div = 5 if state["contract_type"] == "sun" else 10
            buyer_team = state["buyer_seat"] % 2
            other_team = 1 - buyer_team
            p_buy = round(state["trick_points"][buyer_team] / div)
            p_oth = round(state["trick_points"][other_team] / div)
            if state["trick_points"][buyer_team] < state["trick_points"][other_team]:
                # Khassara (project lost)
                state["team_scores"][other_team] += p_buy + p_oth
                state["last_event"] = f"💥 خسارة على المشتري! نال الخصم كامل النقاط ({p_buy + p_oth})."
            else:
                state["team_scores"][0] += round(state["trick_points"][0] / div)
                state["team_scores"][1] += round(state["trick_points"][1] / div)
                state["last_event"] = f"📊 انتهت الصكة: فريق 1 ({state['team_scores'][0]}) — فريق 2 ({state['team_scores'][1]})."

            if state["team_scores"][0] >= 152 or state["team_scores"][1] >= 152:
                w_team = 0 if state["team_scores"][0] >= state["team_scores"][1] else 1
                state["phase"] = "finished"
                state["winner_text"] = f"🏆 فاز الفريق {'الأول' if w_team == 0 else 'الثاني'} بالبلوت ({state['team_scores'][w_team]} نقطة)!"
                return state, None

            next_dealer = (state["dealer_seat"] + 1) % n
            nxt = baloot_start_round(n, state["team_scores"], next_dealer)
            nxt["bot_difficulty"] = state.get("bot_difficulty", "medium")
            nxt["last_event"] = state["last_event"]
            return nxt, None

        return state, None

    return state, "إجراء غير صالح."


def baloot_bot_step(state, bot_seat, players, difficulty="medium"):
    import copy
    if state["winner_text"] or state["turn_seat"] != bot_seat:
        return state
    hand = state["hands"][bot_seat]

    if state["phase"] == "bidding":
        if difficulty == "easy":
            if random.random() < 0.25:
                s2, _ = baloot_apply_action(state, bot_seat, {"type": "bid", "kind": "sun"}, players)
            else:
                s2, _ = baloot_apply_action(state, bot_seat, {"type": "bid", "kind": "pass"}, players)
            return s2

        if difficulty == "hard":
            sun_strength = sum(2 if c["r"] == "A" else 1.5 if c["r"] == "10" else 0.5 if c["r"] == "K" else 0 for c in hand)
            suit_counts = {s: 0 for s in SUITS}
            for c in hand:
                suit_counts[c["s"]] += 1
            best_suit = max(SUITS, key=lambda s: suit_counts[s])
            if state["bid_round"] == 1:
                fc_suit = state["flipped_card"]["s"]
                trump_pts = sum(2.5 if c["r"] == "J" else 2 if c["r"] == "9" else 1 for c in hand if c["s"] == fc_suit)
                if sun_strength >= 4.5:
                    s2, _ = baloot_apply_action(state, bot_seat, {"type": "bid", "kind": "sun"}, players)
                    return s2
                if trump_pts >= 3.5 or suit_counts[fc_suit] >= 3:
                    s2, _ = baloot_apply_action(state, bot_seat, {"type": "bid", "kind": "hokom", "suit": fc_suit}, players)
                    return s2
            else:
                if sun_strength >= 4.0:
                    s2, _ = baloot_apply_action(state, bot_seat, {"type": "bid", "kind": "sun"}, players)
                    return s2
                alt_suits = [s for s in SUITS if s != state["flipped_card"]["s"]]
                alt_best = max(alt_suits, key=lambda s: suit_counts[s])
                if suit_counts[alt_best] >= 3:
                    s2, _ = baloot_apply_action(state, bot_seat, {"type": "bid", "kind": "hokom", "suit": alt_best}, players)
                    return s2
            s2, _ = baloot_apply_action(state, bot_seat, {"type": "bid", "kind": "pass"}, players)
            return s2

        high = sum(1 for c in hand if c["r"] in ("A", "10", "J", "9"))
        if high >= 3:
            kind = "sun" if random.random() < 0.5 else "hokom"
            suit = state["flipped_card"]["s"] if state["bid_round"] == 1 else random.choice([s for s in SUITS if s != state["flipped_card"]["s"]])
            s2, _ = baloot_apply_action(state, bot_seat, {"type": "bid", "kind": kind, "suit": suit}, players)
        else:
            s2, _ = baloot_apply_action(state, bot_seat, {"type": "bid", "kind": "pass"}, players)
        return s2

    # Playing phase: gather all legal cards
    legal_cards = []
    for ci, c in enumerate(hand):
        sim = copy.deepcopy(state)
        _, err = baloot_apply_action(sim, bot_seat, {"type": "play_card", "card_idx": ci}, players)
        if not err:
            legal_cards.append((ci, c))
    if not legal_cards:
        return state

    if difficulty == "easy":
        ci, _ = random.choice(legal_cards)
        s2, _ = baloot_apply_action(state, bot_seat, {"type": "play_card", "card_idx": ci}, players)
        return s2

    ct = state["contract_type"]
    trump = state["trump_suit"]
    lead_suit = state["trick"][0]["card"]["s"] if state["trick"] else None

    if difficulty == "medium":
        if not lead_suit:
            ci, _ = max(legal_cards, key=lambda item: baloot_card_power(item[1], item[1]["s"], ct, trump))
        else:
            ci, _ = max(legal_cards, key=lambda item: baloot_card_power(item[1], lead_suit, ct, trump))
        s2, _ = baloot_apply_action(state, bot_seat, {"type": "play_card", "card_idx": ci}, players)
        return s2

    # Hard: partner-aware trick logic
    if not lead_suit:
        # Lead strongest card (pull trumps or cash aces)
        ci, _ = max(legal_cards, key=lambda item: baloot_card_power(item[1], item[1]["s"], ct, trump))
    else:
        cur_best = max(state["trick"], key=lambda e: baloot_card_power(e["card"], lead_suit, ct, trump))
        cur_best_pwr = baloot_card_power(cur_best["card"], lead_suit, ct, trump)
        partner_winning = (cur_best["seat"] % 2 == bot_seat % 2)
        winners = [(ci, c) for ci, c in legal_cards if baloot_card_power(c, lead_suit, ct, trump) > cur_best_pwr]
        if partner_winning or not winners:
            # Play lowest-point card when partner wins or cannot beat
            ci, _ = min(legal_cards, key=lambda item: (baloot_card_points(item[1], ct, trump), baloot_card_power(item[1], lead_suit, ct, trump)))
        else:
            # Win with cheapest winning card
            ci, _ = min(winners, key=lambda item: baloot_card_power(item[1], lead_suit, ct, trump))

    s2, _ = baloot_apply_action(state, bot_seat, {"type": "play_card", "card_idx": ci}, players)
    return s2


def baloot_sanitize(state, viewer_seat):
    return {
        "bot_difficulty": state.get("bot_difficulty", "medium"),
        "num_players": state["num_players"],
        "phase": state["phase"],
        "bid_round": state["bid_round"],
        "flipped_card": state["flipped_card"],
        "contract_type": state["contract_type"],
        "trump_suit": state["trump_suit"],
        "buyer_seat": state["buyer_seat"],
        "my_hand": state["hands"][viewer_seat] if viewer_seat is not None and 0 <= viewer_seat < len(state["hands"]) else [],
        "hand_counts": [len(h) for h in state["hands"]],
        "trick": state["trick"],
        "trick_points": state["trick_points"],
        "team_scores": state["team_scores"],
        "turn_seat": state["turn_seat"],
        "winner_text": state["winner_text"],
        "last_event": state["last_event"],
    }


# =====================================================================
# 5. FOOTBALL PLAYERS & CELEBRITIES (لعيبة ومشاهير 1v1 / Bot)
# =====================================================================


def celebs_init_state(players):
    secrets = [None, None]
    picked = [False, False]
    if len(players) >= 2 and players[1].get("is_bot"):
        secrets[1] = random.choice(CELEBS_ROSTER)["id"]
        picked[1] = True
    return {
        "phase": "picking",  # picking | playing | finished
        "secrets": secrets,
        "picked": picked,
        "history": [],
        "reply_seq": 0,
        "last_reply": None,
        "pending_question": None,
        "turn_seat": 0,
        "winner_seat": None,
        "last_event": "ابحث عن لاعبك السري في خانة البحث واختره!",
    }


def _celebs_record_reply(
    state,
    seat,
    opp_seat,
    pname,
    opp_name,
    question,
    attr,
    attr_ar,
    value,
    matched,
    about_player=None,
):
    reply_word = "نعم" if matched else "لا"
    seq = int(state.get("reply_seq", 0)) + 1
    state["reply_seq"] = seq
    entry = {
        "kind": "ask",
        "seat": seat,
        "actor": pname,
        "responder_seat": opp_seat,
        "responder": opp_name,
        "question": question,
        "attr": attr,
        "attr_ar": attr_ar,
        "value": value,
        "about_player": about_player,
        "match": bool(matched),
        "reply": reply_word,
    }
    state["history"].append(entry)
    state["last_reply"] = {
        "seq": seq,
        "asker_seat": seat,
        "actor": pname,
        "responder_seat": opp_seat,
        "responder": opp_name,
        "question": question,
        "match": bool(matched),
        "reply": reply_word,
        "about_player": about_player,
    }
    state["turn_seat"] = opp_seat
    state["last_event"] = (
        f"✅ رد {opp_name} على {pname}: «نعم»!"
        if matched
        else f"❌ رد {opp_name} على {pname}: «لا»."
    )


def celebs_apply_action(state, seat, action, players):
    if seat not in (0, 1):
        return state, "مقعد غير صالح."
    act = action.get("type")

    if act == "rematch":
        if state.get("winner_seat") is None:
            return state, "المباراة لم تنتهِ بعد."
        diff = state.get("bot_difficulty", "medium")
        nxt = celebs_init_state(players)
        nxt["bot_difficulty"] = diff
        return nxt, None

    if state.get("winner_seat") is not None:
        return state, "انتهت المباراة."

    pname = players[seat]["username"] if seat < len(players) else f"لاعب {seat + 1}"

    if act == "pick":
        if state.get("phase") != "picking":
            return state, "تم إغلاق مرحلة اختيار اللاعب."
        if state["picked"][seat]:
            return state, "لقد اخترت لاعبك السري بالفعل."
        pid = (action.get("player_id") or "").strip()
        if pid not in CELEBS_BY_ID:
            return state, "الرجاء اختيار لاعب صحيح من القائمة."

        state["secrets"][seat] = pid
        state["picked"][seat] = True
        if state["picked"][0] and state["picked"][1]:
            state["phase"] = "playing"
            state["turn_seat"] = 0
            p0_name = players[0]["username"] if players else "اللاعب 1"
            state["last_event"] = f"🎯 أنهى الجميع اختيار اللاعب السري! بدأ دور {p0_name} لاكتشاف لاعب الخصم."
        else:
            state["last_event"] = f"✅ اختار {pname} لاعبه السري وخلص! بانتظار اللاعب الآخر..."
        return state, None

    if state.get("phase") != "playing":
        return state, "بانتظار انتهاء كلا اللاعبين من اختيار لاعبه السري."

    pending = state.get("pending_question")
    if act == "answer_pending":
        if not pending:
            return state, "لا يوجد سؤال بانتظار الرد."
        if pending.get("responder_seat") != seat:
            return state, "هذا السؤال ليس موجهاً لك."
        ans = (action.get("answer") or "").strip().lower()
        if ans not in ("yes", "no"):
            return state, "اختر نعم أو لا للرد."
        asker_seat = pending["asker_seat"]
        _celebs_record_reply(
            state,
            asker_seat,
            seat,
            pending["actor"],
            pname,
            pending["question"],
            "custom",
            "سؤال حر",
            pending["question"],
            ans == "yes",
        )
        state["pending_question"] = None
        return state, None

    if pending:
        return state, f"بانتظار رد {pending.get('responder', 'الخصم')} على السؤال المعلّق أولاً."

    if state.get("turn_seat") != seat:
        return state, "ليس دورك الآن."

    opp_seat = 1 - seat
    opp_pid = state["secrets"][opp_seat]
    opp_p = CELEBS_BY_ID.get(opp_pid)
    if not opp_p:
        return state, "خطأ في بيانات لاعب الخصم."
    opp_info = players[opp_seat] if opp_seat < len(players) else {}
    opp_name = opp_info.get("username") or f"لاعب {opp_seat + 1}"
    opp_is_bot = bool(opp_info.get("is_bot"))

    if act == "ask":
        attr = (action.get("attr") or "").strip()
        val = (action.get("value") or "").strip()
        if attr not in ("league", "club", "country", "position") or not val:
            return state, "اختر الدوري أو النادي أو الدولة أو المركز للسؤال."
        if attr == "league":
            val = canonicalize_league(val) or val
        matched = opp_p.get(attr) == val
        attr_ar = {"league": "الدوري", "club": "النادي", "country": "الدولة", "position": "المركز"}[attr]
        q_txt = f"هل {attr_ar} «{val}»؟"
        _celebs_record_reply(state, seat, opp_seat, pname, opp_name, q_txt, attr, attr_ar, val, matched)
        return state, None

    if act == "ask_text":
        q_txt = (action.get("question") or "").strip()
        if not q_txt:
            return state, "اكتب سؤالك أولاً."
        parsed = parse_celeb_question(q_txt)
        if parsed:
            target_p = parsed["player"]
            attr = parsed["attr"]
            val = parsed["value"]
            attr_ar = parsed["attr_ar"]
            if target_p and attr:
                matched = target_p.get(attr) == val
                _celebs_record_reply(
                    state,
                    seat,
                    opp_seat,
                    pname,
                    opp_name,
                    q_txt,
                    attr,
                    attr_ar,
                    val,
                    matched,
                    about_player=target_p["name"],
                )
            elif attr:
                matched = opp_p.get(attr) == val
                _celebs_record_reply(state, seat, opp_seat, pname, opp_name, q_txt, attr, attr_ar, val, matched)
            else:
                matched = opp_p["id"] == target_p["id"]
                _celebs_record_reply(
                    state,
                    seat,
                    opp_seat,
                    pname,
                    opp_name,
                    q_txt,
                    "player",
                    "اللاعب",
                    target_p["name"],
                    matched,
                )
            return state, None

        if opp_is_bot:
            return state, "لم يتم التعرف على السؤال — مثال: هل كريستيانو رونالدو برتغالي؟ أو هل يلعب في النصر؟"

        state["pending_question"] = {
            "asker_seat": seat,
            "actor": pname,
            "responder_seat": opp_seat,
            "responder": opp_name,
            "question": q_txt,
        }
        state["last_event"] = f"❓ سأل {pname}: «{q_txt}» — بانتظار رد {opp_name}..."
        return state, None

    if act == "guess":
        pid = (action.get("player_id") or "").strip()
        g_p = CELEBS_BY_ID.get(pid)
        if not g_p:
            return state, "اختر لاعباً صحيحاً للتخمين."
        is_win = pid == opp_pid
        entry = {
            "kind": "guess",
            "seat": seat,
            "actor": pname,
            "player": {
                "id": g_p["id"],
                "name": g_p["name"],
                "photo": g_p["photo"],
                "league": g_p["league"],
                "club": g_p["club"],
                "country": g_p["country"],
                "flag": g_p["flag"],
                "position": g_p["position"],
            },
            "eq_league": g_p["league"] == opp_p["league"],
            "eq_club": g_p["club"] == opp_p["club"],
            "eq_country": g_p["country"] == opp_p["country"],
            "eq_pos": g_p["position"] == opp_p["position"],
            "is_win": is_win,
        }
        state["history"].append(entry)
        if is_win:
            state["winner_seat"] = seat
            state["phase"] = "finished"
            state["last_event"] = f"🏆 فاز {pname}! كشف لاعب الخصم السري: {opp_p['name']} ({opp_p['club']})."
        else:
            state["turn_seat"] = opp_seat
            state["last_event"] = f"🔎 خمّن {pname}: {g_p['name']} ({g_p['club']} • {g_p['league']} • {g_p['country']})."
        return state, None

    return state, "إجراء غير معروف."


def celebs_bot_step(state, bot_seat, players, difficulty="medium"):
    if state.get("winner_seat") is not None or state.get("pending_question"):
        return state
    if state.get("phase") == "picking" and not state["picked"][bot_seat]:
        pick = random.choice(CELEBS_ROSTER)["id"]
        state, _ = celebs_apply_action(state, bot_seat, {"type": "pick", "player_id": pick}, players)
        return state
    if state.get("phase") != "playing" or state.get("turn_seat") != bot_seat:
        return state

    guessed_by_bot = {
        h["player"]["id"]
        for h in state.get("history", [])
        if h.get("kind") == "guess" and h.get("seat") == bot_seat
    }
    candidates = [p for p in CELEBS_ROSTER if p["id"] not in guessed_by_bot]
    if not candidates:
        candidates = list(CELEBS_ROSTER)

    if difficulty in ("medium", "hard"):
        for h in state.get("history", []):
            if h.get("seat") != bot_seat:
                continue
            if h.get("kind") == "guess":
                gp = h["player"]
                if h.get("eq_league"):
                    candidates = [c for c in candidates if c["league"] == gp["league"]] or candidates
                elif difficulty == "hard":
                    candidates = [c for c in candidates if c["league"] != gp["league"]] or candidates
                if h.get("eq_country"):
                    candidates = [c for c in candidates if c["country"] == gp["country"]] or candidates
                if difficulty == "hard" and h.get("eq_club"):
                    candidates = [c for c in candidates if c["club"] == gp["club"]] or candidates
            elif h.get("kind") == "ask" and h.get("match") and not h.get("about_player"):
                attr = h.get("attr")
                if attr in ("league", "club", "country", "position", "num", "beard"):
                    candidates = [c for c in candidates if c.get(attr) == h.get("value")] or candidates
                elif attr == "player":
                    candidates = [c for c in candidates if c.get("name") == h.get("value")] or candidates

    if difficulty == "easy":
        chosen = random.choice(candidates)
    elif difficulty == "hard":
        chosen = random.choice(candidates[:3]) if len(candidates) > 3 else random.choice(candidates)
    else:
        chosen = random.choice(candidates)

    state, _ = celebs_apply_action(state, bot_seat, {"type": "guess", "player_id": chosen["id"]}, players)
    return state


def celebs_sanitize(state, viewer_seat, players, is_ziad=False, ziad_reveal_enabled=False):
    secrets = state.get("secrets") or [None, None]
    picked = state.get("picked") or [False, False]
    winner = state.get("winner_seat")
    my_secret = CELEBS_BY_ID.get(secrets[viewer_seat]) if viewer_seat in (0, 1) and secrets[viewer_seat] else None

    opp_secret = None
    if winner is not None and viewer_seat in (0, 1):
        opp_secret = CELEBS_BY_ID.get(secrets[1 - viewer_seat])
    elif winner is not None:
        opp_secret = CELEBS_BY_ID.get(secrets[1])

    ziad_opp_secret = None
    if is_ziad and ziad_reveal_enabled and viewer_seat in (0, 1):
        opp_id = secrets[1 - viewer_seat]
        if opp_id:
            ziad_opp_secret = CELEBS_BY_ID.get(opp_id)

    picked_names = [
        (players[i]["username"] if i < len(players) and picked[i] else None)
        for i in range(2)
    ]

    return {
        "bot_difficulty": state.get("bot_difficulty", "medium"),
        "phase": state.get("phase", "picking"),
        "picked": list(picked),
        "picked_names": picked_names,
        "my_secret": my_secret,
        "opp_secret": opp_secret,
        "ziad_opp_secret": ziad_opp_secret,
        "ziad_can_reveal": bool(is_ziad and ziad_reveal_enabled),
        "history": list(state.get("history", [])),
        "last_reply": state.get("last_reply"),
        "pending_question": state.get("pending_question"),
        "turn_seat": state.get("turn_seat", 0),
        "winner_seat": winner,
        "last_event": state.get("last_event", ""),
    }


# =====================================================================
# 6. GUESS THE NUMBER 1-100 (تخمين الأرقام من 1 إلى 100)
# =====================================================================


def numbers_init_state(players):
    secrets = [None, None]
    picked = [False, False]
    if len(players) >= 2 and players[1].get("is_bot"):
        secrets[1] = random.randint(1, 100)
        picked[1] = True
    return {
        "phase": "picking",  # picking | playing | finished
        "secrets": secrets,
        "picked": picked,
        "bounds": [[1, 100], [1, 100]],
        "history": [],
        "turn_seat": 0,
        "winner_seat": None,
        "last_event": "اختر رقمك السري من 1 إلى 100!",
    }


def numbers_apply_action(state, seat, action, players):
    if seat not in (0, 1):
        return state, "مقعد غير صالح."
    act = action.get("type")

    if act == "rematch":
        if state.get("winner_seat") is None:
            return state, "المباراة لم تنتهِ بعد."
        diff = state.get("bot_difficulty", "medium")
        nxt = numbers_init_state(players)
        nxt["bot_difficulty"] = diff
        return nxt, None

    if state.get("winner_seat") is not None:
        return state, "انتهت المباراة."

    pname = players[seat]["username"] if seat < len(players) else f"لاعب {seat + 1}"

    if act == "pick":
        if state.get("phase") != "picking":
            return state, "تم إغلاق مرحلة اختيار الرقم السري."
        if state["picked"][seat]:
            return state, "لقد اخترت رقمك السري بالفعل."
        try:
            num = int(action.get("number"))
        except (TypeError, ValueError):
            return state, "أدخل رقماً صحيحاً من 1 إلى 100."
        if not (1 <= num <= 100):
            return state, "يجب أن يكون الرقم السري بين 1 و 100."

        state["secrets"][seat] = num
        state["picked"][seat] = True
        if state["picked"][0] and state["picked"][1]:
            state["phase"] = "playing"
            state["turn_seat"] = 0
            p0_name = players[0]["username"] if players else "اللاعب 1"
            state["last_event"] = f"🎯 اختار الجميع أرقامهم! بدأ دور {p0_name} لتخمين رقم الخصم (1–100)."
        else:
            state["last_event"] = f"✅ اختار {pname} رقمه السري! بانتظار اللاعب الآخر..."
        return state, None

    if state.get("phase") != "playing":
        return state, "بانتظار اختيار كلا اللاعبين لرقمه السري."
    if state.get("turn_seat") != seat:
        return state, "ليس دورك الآن."

    opp_seat = 1 - seat
    opp_num = state["secrets"][opp_seat]
    if opp_num is None:
        return state, "خطأ في رقم الخصم السري."

    if act == "guess":
        try:
            g_num = int(action.get("number"))
        except (TypeError, ValueError):
            return state, "أدخل تخميناً صحيحاً بين 1 و 100."
        if not (1 <= g_num <= 100):
            return state, "التخمين يجب أن يكون من 1 إلى 100."

        bounds = state.setdefault("bounds", [[1, 100], [1, 100]])
        low, high = bounds[seat]

        if g_num == opp_num:
            hint = "exact"
            hint_ar = "🏆 صحيح!"
            state["winner_seat"] = seat
            state["phase"] = "finished"
            state["last_event"] = f"🏆 فاز {pname}! خمّن الرقم السري الصحيح ({opp_num})!"
        elif g_num < opp_num:
            hint = "higher"
            low = max(low, g_num + 1)
            bounds[seat] = [low, high]
            hint_ar = f"⬆️ أكبر من {g_num}"
            state["turn_seat"] = opp_seat
            state["last_event"] = f"⬆️ خمّن {pname}: {g_num} — الرقم السري أكبر من {g_num}!"
        else:
            hint = "lower"
            high = min(high, g_num - 1)
            bounds[seat] = [low, high]
            hint_ar = f"⬇️ أصغر من {g_num}"
            state["turn_seat"] = opp_seat
            state["last_event"] = f"⬇️ خمّن {pname}: {g_num} — الرقم السري أصغر من {g_num}!"

        state["history"].append(
            {
                "seat": seat,
                "actor": pname,
                "guess": g_num,
                "hint": hint,
                "hint_ar": hint_ar,
                "min_now": low,
                "max_now": high,
            }
        )
        return state, None

    return state, "إجراء غير معروف."


def numbers_bot_step(state, bot_seat, players, difficulty="medium"):
    if state.get("winner_seat") is not None:
        return state
    if state.get("phase") == "picking" and not state["picked"][bot_seat]:
        pick = random.randint(1, 100)
        state, _ = numbers_apply_action(state, bot_seat, {"type": "pick", "number": pick}, players)
        return state
    if state.get("phase") != "playing" or state.get("turn_seat") != bot_seat:
        return state

    bounds = (state.get("bounds") or [[1, 100], [1, 100]])[bot_seat]
    low, high = max(1, int(bounds[0])), min(100, int(bounds[1]))
    if low > high:
        low, high = 1, 100

    guessed = {h["guess"] for h in state.get("history", []) if h.get("seat") == bot_seat}
    avail = [n for n in range(low, high + 1) if n not in guessed] or [n for n in range(1, 101) if n not in guessed] or [low]

    if difficulty == "hard":
        mid = avail[len(avail) // 2]
        if len(avail) > 8:
            mid_idx = len(avail) // 2
            chosen = avail[max(0, min(len(avail) - 1, mid_idx + random.randint(-2, 2)))]
        else:
            chosen = mid
    elif difficulty == "easy":
        if random.random() < 0.35:
            chosen = random.randint(1, 100)
        else:
            chosen = random.choice(avail)
    else:
        chosen = random.choice(avail)

    state, _ = numbers_apply_action(state, bot_seat, {"type": "guess", "number": chosen}, players)
    return state


def numbers_sanitize(state, viewer_seat, players, is_privileged=False, reveal_enabled=True):
    secrets = state.get("secrets") or [None, None]
    picked = state.get("picked") or [False, False]
    winner = state.get("winner_seat")

    my_secret = secrets[viewer_seat] if viewer_seat in (0, 1) else None
    opp_secret = None
    if winner is not None and viewer_seat in (0, 1):
        opp_secret = secrets[1 - viewer_seat]
    elif winner is not None:
        opp_secret = secrets[1]

    priv_opp_secret = None
    can_reveal = bool(is_privileged and reveal_enabled)
    if can_reveal and viewer_seat in (0, 1):
        priv_opp_secret = secrets[1 - viewer_seat]

    return {
        "bot_difficulty": state.get("bot_difficulty", "medium"),
        "phase": state.get("phase", "picking"),
        "picked": list(picked),
        "bounds": state.get("bounds") or [[1, 100], [1, 100]],
        "my_secret": my_secret,
        "opp_secret": opp_secret,
        "priv_opp_secret": priv_opp_secret,
        "priv_can_reveal": can_reveal,
        "history": list(state.get("history", [])),
        "turn_seat": state.get("turn_seat", 0),
        "winner_seat": winner,
        "last_event": state.get("last_event", ""),
    }


# =====================================================================
# 7. MULTIPLICATION & DIVISION CHALLENGE (الضرب والقسمة 1v1 / Bot)
# =====================================================================

MATH_MAX_TURNS = 30  # 15 questions per player


def _math_generate_question(difficulty="medium", op_mode="mix", used_exprs=None):
    if op_mode not in ("mix", "mul", "div"):
        op_mode = "mix"
    used = set(used_exprs or [])

    if difficulty == "easy":
        a_range = (2, 10)
        b_range = (2, 10)
    elif difficulty == "hard":
        a_range = (3, 20)
        b_range = (3, 18)
    else:
        a_range = (2, 14)
        b_range = (2, 14)

    op = "mul"
    ans = 4
    expr = "2 × 2 = ?"
    op_ar = "ضرب"
    for _attempt in range(25):
        op = op_mode if op_mode != "mix" else random.choice(["mul", "div"])
        if op == "mul":
            a = random.randint(*a_range)
            b = random.randint(*b_range)
            ans = a * b
            expr = f"{a} × {b} = ?"
            op_ar = "ضرب"
        else:
            divisor = random.randint(*b_range)
            quotient = random.randint(*a_range)
            dividend = divisor * quotient
            ans = quotient
            expr = f"{dividend} ÷ {divisor} = ?"
            op_ar = "قسمة"
        if expr not in used:
            break

    distractors = set()
    offsets = [-8, -6, -4, -3, -2, -1, 1, 2, 3, 4, 6, 8, 10, -10, 12]
    random.shuffle(offsets)
    for off in offsets:
        cand = ans + off
        if cand > 0 and cand != ans:
            distractors.add(cand)
        if len(distractors) >= 3:
            break
    while len(distractors) < 3:
        cand = random.randint(max(1, ans - 14), ans + 16)
        if cand != ans:
            distractors.add(cand)

    options = [ans] + list(distractors)[:3]
    random.shuffle(options)
    correct_idx = options.index(ans)
    return {
        "op": op,
        "op_ar": op_ar,
        "expr": expr,
        "options": options,
        "correct_idx": correct_idx,
        "answer": ans,
    }


def math_init_state(players, difficulty="medium", op_mode="mix"):
    q = _math_generate_question(difficulty, op_mode)
    p0 = players[0]["username"] if players else "اللاعب 1"
    return {
        "bot_difficulty": difficulty,
        "op_mode": op_mode,
        "scores": [0, 0],
        "turn_count": 0,
        "max_turns": MATH_MAX_TURNS,
        "turn_seat": 0,
        "question": q,
        "history": [],
        "winner_seat": None,
        "is_draw": False,
        "last_event": f"✖️➗ بدأ تحدي الضرب والقسمة! دور {p0} للإجابة على المسألة الأولى.",
    }


def math_apply_action(state, seat, action, players, is_privileged=False):
    if seat not in (0, 1):
        return state, "مقعد غير صالح."
    act = action.get("type")

    if act == "rematch":
        if state.get("winner_seat") is None and not state.get("is_draw"):
            return state, "المباراة لم تنتهِ بعد."
        diff = state.get("bot_difficulty", "medium")
        op_mode = state.get("op_mode", "mix")
        return math_init_state(players, diff, op_mode), None

    if state.get("winner_seat") is not None or state.get("is_draw"):
        return state, "انتهت المباراة."

    if act == "set_op":
        if state.get("turn_count", 0) > 0:
            return state, "يمكن تغيير النوع قبل بدء أول سؤال فقط أو في جولة جديدة."
        op_mode = (action.get("op_mode") or "mix").strip()
        if op_mode not in ("mix", "mul", "div"):
            return state, "نوع عملية غير صالح."
        state["op_mode"] = op_mode
        state["question"] = _math_generate_question(state.get("bot_difficulty", "medium"), op_mode)
        lbl = {"mix": "الضرب والقسمة", "mul": "الضرب فقط", "div": "القسمة فقط"}[op_mode]
        state["last_event"] = f"⚙️ تم ضبط التحدي على: {lbl}!"
        return state, None

    if state.get("turn_seat") != seat:
        return state, "ليس دورك الآن."

    if act in ("answer", "priv_super_answer"):
        if act == "priv_super_answer" and not is_privileged:
            return state, "هذه القدرة متاحة للمشرفين بالقدرات فقط."
        q = state.get("question") or {}
        opts = q.get("options") or []
        correct_idx = int(q["correct_idx"])
        if act == "priv_super_answer":
            opt_idx = correct_idx
        else:
            try:
                opt_idx = int(action.get("option_idx"))
            except (TypeError, ValueError):
                return state, "اختر إجابة صحيحة."
            if not (0 <= opt_idx < len(opts)):
                return state, "خيار غير صالح."

        picked_val = opts[opt_idx]
        correct_val = opts[correct_idx]
        is_ok = opt_idx == correct_idx
        pts_gain = 20 if (act == "priv_super_answer" and is_ok) else (10 if is_ok else 0)
        pname = players[seat]["username"] if seat < len(players) else f"لاعب {seat + 1}"

        if is_ok:
            state["scores"][seat] += pts_gain
            tag = " ⚡ (ضربة ذهبية)" if pts_gain == 20 else ""
            ev = f"✅ أحسنت يا {pname}! {q['expr'].replace('?', str(correct_val))} (+{pts_gain} نقاط{tag})"
        else:
            ev = f"❌ خطأ يا {pname}! اخترت {picked_val} والصحيح {correct_val} ({q['expr'].replace('?', str(correct_val))})."

        state["history"].append(
            {
                "seat": seat,
                "actor": pname,
                "expr": q["expr"],
                "op_ar": q["op_ar"],
                "picked": picked_val,
                "correct": correct_val,
                "is_ok": is_ok,
                "points_awarded": pts_gain,
            }
        )
        state["turn_count"] = int(state.get("turn_count", 0)) + 1

        if state["turn_count"] >= int(state.get("max_turns", MATH_MAX_TURNS)):
            s0, s1 = state["scores"][0], state["scores"][1]
            if s0 > s1:
                state["winner_seat"] = 0
                w_name = players[0]["username"] if len(players) > 0 else "لاعب 1"
                state["last_event"] = f"{ev} 🏆 فاز {w_name} ({s0} مقابل {s1})!"
            elif s1 > s0:
                state["winner_seat"] = 1
                w_name = players[1]["username"] if len(players) > 1 else "لاعب 2"
                state["last_event"] = f"{ev} 🏆 فاز {w_name} ({s1} مقابل {s0})!"
            else:
                state["is_draw"] = True
                state["last_event"] = f"{ev} 🤝 تعادل مثير ({s0} - {s1})!"
        else:
            nxt_seat = 1 - seat
            state["turn_seat"] = nxt_seat
            used_exprs = [h.get("expr") for h in state.get("history", []) if h.get("expr")]
            state["question"] = _math_generate_question(
                state.get("bot_difficulty", "medium"),
                state.get("op_mode", "mix"),
                used_exprs=used_exprs,
            )
            state["last_event"] = ev
        return state, None

    return state, "إجراء غير معروف."


def math_bot_step(state, bot_seat, players, difficulty="medium"):
    if state.get("winner_seat") is not None or state.get("is_draw"):
        return state
    if state.get("turn_seat") != bot_seat:
        return state
    q = state.get("question") or {}
    opts = q.get("options") or []
    if not opts:
        return state
    c_idx = int(q["correct_idx"])
    acc = {"easy": 0.55, "medium": 0.78, "hard": 0.95}.get(difficulty, 0.78)
    if random.random() < acc:
        chosen = c_idx
    else:
        wrong = [i for i in range(len(opts)) if i != c_idx]
        chosen = random.choice(wrong) if wrong else c_idx
    state, _ = math_apply_action(state, bot_seat, {"type": "answer", "option_idx": chosen}, players)
    return state


def math_sanitize(state, viewer_seat, players, is_privileged=False):
    q = state.get("question") or {}
    q_out = {
        "op": q.get("op", "mul"),
        "op_ar": q.get("op_ar", "ضرب"),
        "expr": q.get("expr", ""),
        "options": list(q.get("options", [])),
    }
    if is_privileged:
        q_out["priv_correct_idx"] = q.get("correct_idx")
        q_out["priv_answer"] = q.get("answer")
    return {
        "bot_difficulty": state.get("bot_difficulty", "medium"),
        "op_mode": state.get("op_mode", "mix"),
        "scores": list(state.get("scores", [0, 0])),
        "turn_count": int(state.get("turn_count", 0)),
        "max_turns": int(state.get("max_turns", MATH_MAX_TURNS)),
        "turn_seat": state.get("turn_seat", 0),
        "question": q_out,
        "history": list(state.get("history", [])),
        "winner_seat": state.get("winner_seat"),
        "is_draw": bool(state.get("is_draw", False)),
        "last_event": state.get("last_event", ""),
        "is_privileged": bool(is_privileged),
    }


# =====================================================================
# 8. BATTLESHIP FLEET DUEL (معركة السفن 1v1 / Bot)
# =====================================================================

BS_GRID = 8
BS_FLEET_SPECS = [
    {"idx": 0, "len": 3, "dir": "v", "label": "⬇️ طولية 1 (3)"},
    {"idx": 1, "len": 2, "dir": "v", "label": "⬇️ طولية 2 (2)"},
    {"idx": 2, "len": 2, "dir": "v", "label": "⬇️ طولية 3 (2)"},
    {"idx": 3, "len": 3, "dir": "h", "label": "➡️ عرضية 1 (3)"},
    {"idx": 4, "len": 2, "dir": "h", "label": "➡️ عرضية 2 (2)"},
    {"idx": 5, "len": 2, "dir": "h", "label": "➡️ عرضية 3 (2)"},
]
BS_FLEET = [s["len"] for s in BS_FLEET_SPECS]  # 14 ship cells total (3 vertical + 3 horizontal)


def _battleship_random_fleet():
    board = [0] * (BS_GRID * BS_GRID)
    placed_list = []
    for spec in BS_FLEET_SPECS:
        ship_idx = spec["idx"]
        length = spec["len"]
        horiz = spec["dir"] == "h"
        placed = False
        for _ in range(300):
            if horiz:
                r = random.randint(0, BS_GRID - 1)
                c = random.randint(0, BS_GRID - length)
                cells = [r * BS_GRID + (c + i) for i in range(length)]
            else:
                r = random.randint(0, BS_GRID - length)
                c = random.randint(0, BS_GRID - 1)
                cells = [(r + i) * BS_GRID + c for i in range(length)]
            if all(board[idx] == 0 for idx in cells):
                for idx in cells:
                    board[idx] = 1
                placed_list.append({"idx": ship_idx, "len": length, "dir": spec["dir"], "cells": cells})
                placed = True
                break
        if not placed:
            # Deterministic fallback matching ship direction
            r_limit = BS_GRID if horiz else (BS_GRID - length + 1)
            c_limit = (BS_GRID - length + 1) if horiz else BS_GRID
            for r in range(r_limit):
                for c in range(c_limit):
                    cells = (
                        [r * BS_GRID + (c + i) for i in range(length)]
                        if horiz
                        else [(r + i) * BS_GRID + c for i in range(length)]
                    )
                    if all(board[idx] == 0 for idx in cells):
                        for idx in cells:
                            board[idx] = 1
                        placed_list.append({"idx": ship_idx, "len": length, "dir": spec["dir"], "cells": cells})
                        placed = True
                        break
                if placed:
                    break
    return board, placed_list


def battleship_init_state(players):
    boards = [[0] * (BS_GRID * BS_GRID), [0] * (BS_GRID * BS_GRID)]
    placed_ships = [[], []]
    ready = [False, False]
    if len(players) >= 2 and players[1].get("is_bot"):
        b1, p1 = _battleship_random_fleet()
        boards[1] = b1
        placed_ships[1] = p1
        ready[1] = True
    return {
        "grid_size": BS_GRID,
        "phase": "setup",  # setup | playing | finished
        "boards": boards,
        "placed_ships": placed_ships,
        "ready": ready,
        "turn_seat": 0,
        "has_fired": [False, False],
        "radar_marks": [[], []],
        "salvo_armed": [False, False],
        "history": [],
        "winner_seat": None,
        "last_event": f"🚢 وزّع سفنك الـ {len(BS_FLEET_SPECS)} (3 بالطول ⬇️ + 3 بالعرض ➡️) على الخريطة ثم اضغط «✅ تأكيد وبدء المعركة»!",
    }


def _battleship_rebuild_board(ship_entries):
    b = [0] * (BS_GRID * BS_GRID)
    for sh in ship_entries:
        for idx in sh.get("cells", []):
            if 0 <= idx < len(b):
                b[idx] = 1
    return b


def battleship_apply_action(state, seat, action, players, is_privileged=False):
    if seat not in (0, 1):
        return state, "مقعد غير صالح."
    act = action.get("type")

    if act == "rematch":
        if state.get("winner_seat") is None:
            return state, "المباراة لم تنتهِ بعد."
        diff = state.get("bot_difficulty", "medium")
        nxt = battleship_init_state(players)
        nxt["bot_difficulty"] = diff
        return nxt, None

    if state.get("winner_seat") is not None:
        return state, "انتهت المعركة."

    pname = players[seat]["username"] if seat < len(players) else f"لاعب {seat + 1}"
    opp_seat = 1 - seat
    opp_board = state["boards"][opp_seat]
    my_board = state["boards"][seat]

    # ---- SETUP PHASE ACTIONS (Vertical Ship Placement) ----
    if state.get("phase") == "setup":
        placed_list = list((state.get("placed_ships") or [[], []])[seat])
        if act == "place_ship":
            try:
                ship_idx = int(action.get("ship_idx"))
                cell = int(action.get("cell"))
            except (TypeError, ValueError):
                return state, "اختر سفينة ومربعاً صحيحاً."
            if not (0 <= ship_idx < len(BS_FLEET)) or not (0 <= cell < BS_GRID * BS_GRID):
                return state, "بيانات وضع السفينة غير صالحة."
            if state["ready"][seat]:
                return state, "لقد أكدت أسطولك بالفعل."

            spec = BS_FLEET_SPECS[ship_idx]
            length = spec["len"]
            ship_dir = spec["dir"]
            r, c = divmod(cell, BS_GRID)
            if ship_dir == "h":
                start_c = min(c, BS_GRID - length)
                cells = [r * BS_GRID + (start_c + i) for i in range(length)]
            else:
                start_r = min(r, BS_GRID - length)
                cells = [(start_r + i) * BS_GRID + c for i in range(length)]

            other_ships = [sh for sh in placed_list if sh["idx"] != ship_idx]
            occupied = {idx for sh in other_ships for idx in sh["cells"]}
            if any(idx in occupied for idx in cells):
                return state, "⚠️ هذا المكان متداخل مع سفينة أخرى — اختر موقعاً فارغاً."

            other_ships.append({"idx": ship_idx, "len": length, "dir": ship_dir, "cells": cells})
            other_ships.sort(key=lambda x: x["idx"])
            state["placed_ships"][seat] = other_ships
            state["boards"][seat] = _battleship_rebuild_board(other_ships)
            rem = len(BS_FLEET_SPECS) - len(other_ships)
            state["last_event"] = (
                f"✅ تم وضع جميع السفن ({len(BS_FLEET_SPECS)}/{len(BS_FLEET_SPECS)}) يا {pname} — اضغط «تأكيد وبدء المعركة»!"
                if rem == 0
                else f"🚢 وضع {pname} سفينة ({'بالعرض' if ship_dir == 'h' else 'بالطول'}) ({len(other_ships)}/{len(BS_FLEET_SPECS)})."
            )
            return state, None

        if act == "clear_ships":
            if state["ready"][seat]:
                return state, "لقد أكدت أسطولك بالفعل."
            state["placed_ships"][seat] = []
            state["boards"][seat] = [0] * (BS_GRID * BS_GRID)
            state["last_event"] = f"🧹 مسح {pname} توزيع أسطوله لإعادة ترتيبه."
            return state, None

        if act == "shuffle":
            if state["ready"][seat]:
                return state, "لقد أكدت أسطولك بالفعل."
            b_rand, p_rand = _battleship_random_fleet()
            state["boards"][seat] = b_rand
            state["placed_ships"][seat] = p_rand
            state["last_event"] = f"🎲 وزّع {pname} أسطوله (3 طولية + 3 عرضية) عشوائياً!"
            return state, None

        if act == "confirm_fleet":
            if len(placed_list) < len(BS_FLEET):
                return state, f"يرجى وضع جميع السفن الـ {len(BS_FLEET)} عمودياً أولاً."
            state["ready"][seat] = True
            if state["ready"][0] and state["ready"][1]:
                state["phase"] = "playing"
                state["turn_seat"] = 0
                p0 = players[0]["username"] if players else "اللاعب 1"
                state["last_event"] = f"⚔️ اكتمل الأسطولان! بدأت معركة السفن — دور {p0} للإطلاق!"
            else:
                state["last_event"] = f"✅ استعد {pname}! بانتظار خصمه ليكمل توزيع سفنه عمودياً..."
            return state, None

        return state, "أكمل توزيع أسطولك عمودياً ثم اضغط «تأكيد وبدء المعركة» أولاً."

    # ---- BATTLE PHASE ACTIONS ----
    if act == "priv_radar":
        if not is_privileged:
            return state, "هذه القدرة متاحة للمشرفين بالقدرات فقط."
        hidden_ships = [i for i, v in enumerate(opp_board) if v == 1 and i not in state["radar_marks"][seat]]
        if not hidden_ships:
            hidden_ships = [i for i, v in enumerate(opp_board) if v == 1]
        picks = random.sample(hidden_ships, k=min(2, len(hidden_ships))) if hidden_ships else []
        state["radar_marks"][seat] = list(dict.fromkeys(state["radar_marks"][seat] + picks))
        state["last_event"] = f"📡 فعّل {pname} رادار الكشف وحدّد مواقع من أسطول الخصم!"
        return state, None

    if act == "priv_repair":
        if not is_privileged:
            return state, "هذه القدرة متاحة للمشرفين بالقدرات فقط."
        damaged = [i for i, v in enumerate(my_board) if v == 2]
        if not damaged:
            return state, "أسطولك سليم بالكامل ولا يحتاج إصلاحاً!"
        fixed = random.sample(damaged, k=min(2, len(damaged)))
        for idx in fixed:
            my_board[idx] = 1
        state["last_event"] = f"🔧 أصلح {pname} {len(fixed)} خانة مصابة من أسطوله!"
        return state, None

    if state.get("turn_seat") != seat:
        return state, "ليس دورك الآن."

    if act == "priv_salvo":
        if not is_privileged:
            return state, "هذه القدرة متاحة للمشرفين بالقدرات فقط."
        cell = action.get("cell")
        if not isinstance(cell, int) or cell < 0 or cell >= BS_GRID * BS_GRID:
            return state, "اختر مربعاً صحيحاً للقصف الثلاثي."
        candidates = [cell]
        r, c = divmod(cell, BS_GRID)
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nr, nc = r + dr, c + dc
            if 0 <= nr < BS_GRID and 0 <= nc < BS_GRID:
                nidx = nr * BS_GRID + nc
                if opp_board[nidx] in (0, 1) and nidx not in candidates:
                    candidates.append(nidx)
        targets = [i for i in candidates if opp_board[i] in (0, 1)][:3]
        if not targets:
            return state, "اختر مربعاً غير مقصوف."
        hits = 0
        for t in targets:
            if opp_board[t] == 1:
                opp_board[t] = 2
                hits += 1
            else:
                opp_board[t] = 3
        state["has_fired"][seat] = True
        state["history"].append({"seat": seat, "actor": pname, "cells": targets, "hits": hits, "salvo": True})
        if not any(v == 1 for v in opp_board):
            state["winner_seat"] = seat
            state["phase"] = "finished"
            state["last_event"] = f"☄️ قصف ثلاثي حاسم! {pname} أغرق كامل أسطول الخصم وفاز بالمعركة!"
        else:
            state["turn_seat"] = opp_seat
            state["last_event"] = f"☄️ أطلق {pname} قصفاً ثلاثياً وحقق {hits} إصابة!"
        return state, None

    if act == "fire":
        cell = action.get("cell")
        if not isinstance(cell, int) or cell < 0 or cell >= BS_GRID * BS_GRID:
            return state, "اختر مربعاً صحيحاً في البحر."
        if opp_board[cell] in (2, 3):
            return state, "تم قصف هذا المربع مسبقاً!"
        state["has_fired"][seat] = True
        is_hit = opp_board[cell] == 1
        opp_board[cell] = 2 if is_hit else 3
        state["history"].append({"seat": seat, "actor": pname, "cell": cell, "hit": is_hit})
        if not any(v == 1 for v in opp_board):
            state["winner_seat"] = seat
            state["phase"] = "finished"
            state["last_event"] = f"🏆 انتصار بحري! أغرق {pname} جميع سفن الخصم!"
        else:
            state["turn_seat"] = opp_seat
            r, c = divmod(cell, BS_GRID)
            coord = f"{r + 1}-{c + 1}"
            state["last_event"] = f"💥 إصابة مباشرة من {pname} في ({coord})!" if is_hit else f"🌊 طلقة {pname} في ({coord}) نزلت في الماء."
        return state, None

    return state, "إجراء غير معروف."


def battleship_bot_step(state, bot_seat, players, difficulty="medium"):
    if state.get("phase") != "playing" or state.get("winner_seat") is not None or state.get("turn_seat") != bot_seat:
        return state
    opp_board = state["boards"][1 - bot_seat]
    untouched = [i for i, v in enumerate(opp_board) if v in (0, 1)]
    if not untouched:
        return state

    chosen = None
    if difficulty in ("medium", "hard"):
        hunt = []
        for idx, val in enumerate(opp_board):
            if val == 2:
                r, c = divmod(idx, BS_GRID)
                for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    nr, nc = r + dr, c + dc
                    if 0 <= nr < BS_GRID and 0 <= nc < BS_GRID:
                        nidx = nr * BS_GRID + nc
                        if opp_board[nidx] in (0, 1):
                            hunt.append(nidx)
        if hunt:
            chosen = random.choice(hunt)
        elif difficulty == "hard":
            parity = [i for i in untouched if ((i // BS_GRID) + (i % BS_GRID)) % 2 == 0]
            chosen = random.choice(parity) if parity else random.choice(untouched)

    if chosen is None:
        chosen = random.choice(untouched)
    state, _ = battleship_apply_action(state, bot_seat, {"type": "fire", "cell": chosen}, players)
    return state


def battleship_sanitize(state, viewer_seat, players, is_privileged=False):
    boards = state.get("boards") or [[], []]
    winner = state.get("winner_seat")
    my_seat = viewer_seat if viewer_seat in (0, 1) else 0
    opp_seat = 1 - my_seat

    my_board = list(boards[my_seat]) if my_seat < len(boards) else []
    raw_opp = boards[opp_seat] if opp_seat < len(boards) else []
    opp_board = [
        (v if (winner is not None or v in (2, 3)) else 0)
        for v in raw_opp
    ]

    opp_ships_left = sum(1 for v in raw_opp if v == 1)
    my_ships_left = sum(1 for v in my_board if v == 1)
    radar_marks = list((state.get("radar_marks") or [[], []])[my_seat]) if is_privileged else []
    placed_ships = list((state.get("placed_ships") or [[], []])[my_seat])

    return {
        "grid_size": BS_GRID,
        "phase": state.get("phase", "setup"),
        "ready": list(state.get("ready", [False, False])),
        "fleet_sizes": list(BS_FLEET),
        "fleet_specs": list(BS_FLEET_SPECS),
        "placed_ships": placed_ships,
        "bot_difficulty": state.get("bot_difficulty", "medium"),
        "my_board": my_board,
        "opp_board": opp_board,
        "my_ships_left": my_ships_left,
        "opp_ships_left": opp_ships_left,
        "turn_seat": state.get("turn_seat", 0),
        "winner_seat": winner,
        "radar_marks": radar_marks,
        "is_privileged": bool(is_privileged),
        "history": list(state.get("history", []))[-12:],
        "last_event": state.get("last_event", ""),
    }


# =====================================================================
# 9. SPY WORD GAME (لعبة الجاسوس / الإمبوستر — 4 لاعبين)
# =====================================================================

SPY_WORDS = [
    {"word": "طيارة", "traits": ["تطير في السماء", "فيها أجنحة ومقاعد", "تسافر بين الدول بسرعة"]},
    {"word": "سيارة", "traits": ["تمشي على أربع عجلات", "تحتاج بنزين أو كهرباء", "تستخدمها للتنقل يومياً"]},
    {"word": "سفينة", "traits": ["تمشي فوق البحر", "حجمها كبير وتنقل ركاب أو بضائع", "تقف في الميناء"]},
    {"word": "جوال", "traits": ["تحمله في جيبك دائماً", "تتواصل به وتلعب عليه", "يحتاج شاحن وبطارية"]},
    {"word": "كرة قدم", "traits": ["شكلها دائري", "تُركل بالأرجل في الملعب", "فيها مرمى وأهداف"]},
    {"word": "مطار", "traits": ["فيه مسافرون وجوازات", "تقلع منه الرحلات الجوية", "فيها بوابات صعود"]},
    {"word": "ملعب", "traits": ["فيه عشب ومدرجات", "يجتمع فيه الجمهور والمشجعون", "تقام فيه المباريات"]},
    {"word": "مستشفى", "traits": ["يعمل فيه الأطباء والممرضون", "يزوره المرضى للعلاج", "فيه طوارئ وأدوية"]},
    {"word": "مدرسة", "traits": ["فيها طلاب ومعلمون", "فصول دراسية واختبارات", "تذهب لها في الصباح"]},
    {"word": "مطعم", "traits": ["تطلب منه الوجبات", "فيه طاولات وقائمة طعام", "يجهز فيه الطباخ الأكل"]},
    {"word": "قهوة", "traits": ["مشروب ساخن أو بارد مشهور", "تُشرب في الصباح وتصحّيك", "رائحتها قوية ومميزة"]},
    {"word": "شاي", "traits": ["مشروب ساخن خفيف", "يقدم في الجلسات مع النعناع أو السكر", "لونه أحمر أو أخضر"]},
    {"word": "كبسة", "traits": ["أكلة شعبية مشهورة بالأرز", "تُطبخ مع اللحم أو الدجاج والبهارات", "وجبة غداء محبوبة"]},
    {"word": "بيتزا", "traits": ["شكلها دائري وتُقطع مثلثات", "فيها جبن وصلصة في الفرن", "وجبة سريعة إيطالية"]},
    {"word": "ساعة", "traits": ["تلبسها في اليد أو تعلق على الحائط", "تخبرك بالوقت والدقائق", "فيها عقارب أو أرقام"]},
    {"word": "مفتاح", "traits": ["معدني وصغير الحجم", "تفتح وتقفل به الأبواب", "تضعه في ميدالية"]},
    {"word": "نظارة", "traits": ["تلبسها على العينين", "تحميك من الشمس أو توضح الرؤية", "لها عدسات وإطار"]},
    {"word": "كتاب", "traits": ["فيه صفحات وغلاف", "تقرأ منه المعلومات والقصص", "موجود في المكتبة"]},
    {"word": "مسبح", "traits": ["مليء بالماء النظيف", "تسبح فيه في الصيف", "تحتاج نظارة سباحة أحياناً"]},
    {"word": "شاطئ", "traits": ["فيه رمل وأمواج بحر", "تجلس عليه وقت الغروب", "مكان للرحلات البحرية"]},
    {"word": "أسد", "traits": ["حيوان مفترس وقوي", "يُلقب بملك الغابة", "له زئير قوي وشعر حول رأسه"]},
    {"word": "صقر", "traits": ["طائر جارح سريع جداً", "نظره حاد جداً", "مشهور في الصيد والصحراء"]},
    {"word": "حصان", "traits": ["حيوان سريع يُركب على ظهره", "يشارك في السباقات", "له حوافر وصهيل"]},
    {"word": "شمس", "traits": ["تظهر في النهار وتعطي ضوءاً وحرارة", "في السماء وتشرق من الشرق", "لا تستطيع النظر إليها مباشرة"]},
    {"word": "قمر", "traits": ["يظهر في السماء ليلاً", "يتغير شكله بين هلال وبدر", "مضيء بدون حرارة"]},
    {"word": "مطر", "traits": ["ينزل من الغيوم في السماء", "يجعل الجو بارداً ومنعشاً", "نستخدم معه المظلة"]},
    {"word": "تلفزيون", "traits": ["شاشة كبيرة في الصالة", "تتابع عليها المباريات والأفلام", "تتحكم به بالريموت"]},
    {"word": "كاميرا", "traits": ["تلتقط بها الصور والفيديو", "فيها عدسة وتركيز", "تُحفظ فيها الذكريات"]},
    {"word": "ثلاجة", "traits": ["جهاز كهربائي في المطبخ", "تحفظ الطعام والمشروبات باردة", "تشتغل طوال اليوم"]},
    {"word": "خيمة", "traits": ["تُنصب في البر والرحلات", "مصنوعة من قماش وأعمدة", "يجتمع فيها الأهل والأصدقاء"]},
    {"word": "دراجة", "traits": ["لها عجلتان ومقود", "تتحرك بدواسات الأرجل", "تُركب في الحدائق والطرق"]},
    {"word": "مسجد", "traits": ["مكان للعبادة والصلاة", "فيه مئذنة ومنبر", "يُرفع فيه الأذان خمس مرات"]},
    {"word": "قطار", "traits": ["يمشي على سكة حديدية طويلة", "يتكون من عربات متصلة", "ينقل الركاب بين المدن"]},
    {"word": "مظلة", "traits": ["تفتحها فوق رأسك", "تحميك من المطر أو الشمس", "لها مقبض وتنطوي"]},
]

SPY_BLUFF_CLUES = [
    "شيء معروف عند الجميع ونستخدمه أو نشوفه كثير",
    "تلقاه في أكثر من مكان ومهم في وقتنا",
    "شكله مميز والكل يعرف اسمه من أول نظرة",
    "صعب نستغني عنه في أوقات معينة",
    "له مواصفات واضحة بس ما أبغى أحرق عليكم!",
    "أغلب الناس تعاملوا معه ولو مرة واحدة على الأقل",
    "مرتبط بحياتنا اليومية بشكل أو بآخر",
    "ممكن تتكلم عنه مع أصحابك بسهولة والكل يفهمك",
    "له وقت أو مكان معين يكون فيه الأهم",
    "وجوده يفرق كثير وما يمر يوم بدون ما نسمع عنه",
]


def spy_init_state(players, prev_word=None):
    n = max(4, len(players))
    pool = [w for w in SPY_WORDS if w["word"] != prev_word] or list(SPY_WORDS)
    chosen = random.choice(pool)
    spy_seat = random.randrange(n)
    opened = [bool(p.get("is_bot")) for p in players[:n]]
    while len(opened) < n:
        opened.append(False)

    phase = "discuss" if all(opened) else "reveal"
    now = time.time()
    return {
        "phase": phase,  # reveal | discuss | vote | finished
        "word": chosen["word"],
        "traits": list(chosen["traits"]),
        "spy_seat": spy_seat,
        "opened": opened,
        "want_vote": [False] * n,
        "votes": [None] * n,
        "clues": [],
        "peeked": [False] * n,
        "double_vote": [False] * n,
        "winner_team": None,  # citizens | spy
        "winner_seats": [],
        "vote_tally": [0] * n,
        "bot_next_at": now + 3.0,
        "last_event": "✉️ اضغط على ظرف الرسالة لتعرف هل أنت «مواطن» أم «جاسوس»!",
    }


def _spy_finalize_votes(state, players):
    n = len(state["votes"])
    tally = [0] * n
    double_flags = state.get("double_vote") or [False] * n
    for seat, target in enumerate(state["votes"]):
        if isinstance(target, int) and 0 <= target < n:
            weight = 2 if (seat < len(double_flags) and double_flags[seat]) else 1
            tally[target] += weight
    state["vote_tally"] = tally
    max_v = max(tally) if tally else 0
    top_seats = [i for i, v in enumerate(tally) if v == max_v] if max_v > 0 else []
    spy_seat = state["spy_seat"]
    spy_name = players[spy_seat]["username"] if spy_seat < len(players) else f"لاعب {spy_seat + 1}"
    word = state["word"]
    if len(top_seats) == 1 and top_seats[0] == spy_seat:
        state["winner_team"] = "citizens"
        state["winner_seats"] = [s for s in range(n) if s != spy_seat]
        state["last_event"] = f"🕵️‍♂️ كشفت الجاسوس! كان الجاسوس هو «{spy_name}» والشيء السري هو «{word}»!"
    else:
        state["winner_team"] = "spy"
        state["winner_seats"] = [spy_seat]
        state["last_event"] = f"🎭 فلت الجاسوس «{spy_name}»! لم يتم كشفه — والشيء السري كان «{word}»!"
    state["phase"] = "finished"


def spy_apply_action(state, seat, action, players, is_privileged=False):
    n = len(state.get("opened") or [])
    if seat is None or seat < 0 or seat >= n:
        return state, "مقعد غير صالح."
    act = action.get("type")
    pname = players[seat]["username"] if seat < len(players) else f"لاعب {seat + 1}"

    if act == "rematch":
        if state.get("phase") != "finished":
            return state, "الجولة لم تنتهِ بعد."
        diff = state.get("bot_difficulty", "medium")
        nxt = spy_init_state(players, prev_word=state.get("word"))
        nxt["bot_difficulty"] = diff
        return nxt, None

    if state.get("phase") == "finished":
        return state, "انتهت الجولة — اضغط «جولة جديدة»."

    # Privileged Admin / Supervisor Cheating Powers (المسؤول بالقدرات فقط)
    if act == "priv_peek":
        if not is_privileged:
            return state, "هذه القدرة متاحة للمسؤول بالقدرات فقط."
        peeked = list(state.get("peeked") or [False] * n)
        peeked[seat] = True
        state["peeked"] = peeked
        return state, None

    if act == "priv_double_vote":
        if not is_privileged:
            return state, "هذه القدرة متاحة للمسؤول بالقدرات فقط."
        dv = list(state.get("double_vote") or [False] * n)
        dv[seat] = True
        state["double_vote"] = dv
        state["last_event"] = f"🎯 فعّل المسؤول {pname} ميزة الصوت المضاعف (صوته يُحسب بصوتين)!"
        return state, None

    if act == "priv_force_vote":
        if not is_privileged:
            return state, "هذه القدرة متاحة للمسؤول بالقدرات فقط."
        state["opened"] = [True] * n
        state["phase"] = "vote"
        state["last_event"] = f"⚡ أمر المسؤول {pname} ببدء التصويت الآن! اختر من تشك أنه الجاسوس."
        return state, None

    phase = state.get("phase", "reveal")

    if act == "open_envelope":
        if phase not in ("reveal", "discuss"):
            return state, "انتهت مرحلة فتح الرسائل."
        state["opened"][seat] = True
        if all(state["opened"]) and phase == "reveal":
            state["phase"] = "discuss"
            state["last_event"] = "💬 فتح الجميع رسائلهم! اكتبوا مواصفات الشيء، وعندما تكونون جاهزين اضغطوا «زر التصويت»."
        else:
            opened_cnt = sum(1 for x in state["opened"] if x)
            state["last_event"] = f"✉️ فتح {pname} رسالته ({opened_cnt}/{n})."
        return state, None

    if act == "send_clue":
        if phase != "discuss":
            return state, "كتابة المواصفات متاحة أثناء مرحلة النقاش فقط."
        text = " ".join(str(action.get("text") or "").split())[:140]
        if not text:
            return state, "اكتب وصفاً أو رسالة قبل الإرسال."
        norm_new = text.lower()
        used_clues = {" ".join(str(c.get("text") or "").split()).lower() for c in state.get("clues") or []}
        if norm_new in used_clues:
            return state, "🚫 ممنوع تكرار الكلام! اكتب وصفاً جديداً لم يُذكر من قبل."
        state["clues"].append({"seat": seat, "actor": pname, "text": text})
        state["clues"] = state["clues"][-60:]
        state["last_event"] = f"💬 {pname}: «{text}»"
        return state, None

    if act == "toggle_vote_ready":
        if phase != "discuss":
            return state, "زر التصويت متاح أثناء مرحلة النقاش فقط."
        state["want_vote"][seat] = not bool(state["want_vote"][seat])
        req_count = sum(1 for x in state["want_vote"] if x)
        # Majority of 4: 3/4 or 4/4 starts voting; 2/4 or fewer keeps discussion going
        if req_count >= max(3, n - 1):
            state["phase"] = "vote"
            state["last_event"] = f"🗳️ وافق {req_count} من {n} على التصويت! اختر الآن من تعتقد أنه الجاسوس."
        elif req_count == 2 and n == 4:
            state["last_event"] = "⚖️ التصويت الآن 2 ضد 2 — يكمل اللاعبون النقاش! (يلزم موافقة 3 لاعبين لبدء التصويت)"
        else:
            act_verb = "طلب التصويت" if state["want_vote"][seat] else "فضّل إكمال النقاش"
            state["last_event"] = f"🗳️ {pname} {act_verb} ({req_count}/{n} موافقون على التصويت)."
        return state, None

    if act == "cast_vote":
        if phase != "vote":
            return state, "لم تبدأ مرحلة التصويت بعد."
        target = action.get("target_seat")
        if not isinstance(target, int) or target < 0 or target >= n:
            return state, "اختر لاعباً صحيحاً للتصويت ضده."
        if target == seat:
            return state, "لا يمكنك التصويت ضد نفسك!"
        state["votes"][seat] = target
        voted_cnt = sum(1 for v in state["votes"] if v is not None)
        if voted_cnt >= n:
            _spy_finalize_votes(state, players)
        else:
            tname = players[target]["username"] if target < len(players) else f"لاعب {target + 1}"
            state["last_event"] = f"🗳️ صوّت {pname} ({voted_cnt}/{n} أصوات مكتملة)."
        return state, None

    return state, "إجراء غير معروف."


def spy_bot_step(state, players, difficulty="medium"):
    phase = state.get("phase")
    n = len(state.get("opened") or [])
    now = time.time()
    bot_seats = [p["seat"] for p in players if p.get("is_bot") and 0 <= p["seat"] < n]
    if not bot_seats:
        return state

    if phase == "reveal":
        changed = False
        for b in bot_seats:
            if not state["opened"][b]:
                state["opened"][b] = True
                changed = True
        if all(state["opened"]):
            state["phase"] = "discuss"
            state["bot_next_at"] = now + 2.5
            changed = True
        return state

    if now < float(state.get("bot_next_at") or 0):
        return state

    if phase == "discuss":
        # Have one bot post a UNIQUE trait clue (or unique vague bluff if that bot is spy) — never repeat any clue!
        acted = False
        clue_counts = {b: sum(1 for c in state["clues"] if c.get("seat") == b) for b in bot_seats}
        used_clues = {" ".join(str(c.get("text") or "").split()).lower() for c in state.get("clues") or []}
        for b in bot_seats:
            if clue_counts.get(b, 0) < 1:
                bname = players[b]["username"]
                if b == state["spy_seat"]:
                    pool = [m for m in SPY_BLUFF_CLUES if " ".join(m.split()).lower() not in used_clues]
                else:
                    pool = [m for m in (state.get("traits") or []) if " ".join(m.split()).lower() not in used_clues]
                    if not pool:
                        pool = [m for m in SPY_BLUFF_CLUES if " ".join(m.split()).lower() not in used_clues]
                if not pool:
                    msg = f"أعرف الشيء السري جيداً يا شباب! ({b + 1})"
                else:
                    msg = random.choice(pool)
                state["clues"].append({"seat": b, "actor": bname, "text": msg})
                state["last_event"] = f"💬 {bname}: «{msg}»"
                acted = True
                break
        if not acted:
            # Bots join vote request when humans have requested vote OR >= 3 clues exist
            human_wants = any(state["want_vote"][p["seat"]] for p in players if not p.get("is_bot"))
            if human_wants:
                for b in bot_seats:
                    if not state["want_vote"][b]:
                        state["want_vote"][b] = True
                        req = sum(1 for x in state["want_vote"] if x)
                        if req >= max(3, n - 1):
                            state["phase"] = "vote"
                            state["last_event"] = f"🗳️ اكتمل طلب التصويت ({req}/{n})! اختر الآن من تشك أنه الجاسوس."
                        else:
                            state["last_event"] = f"🗳️ {players[b]['username']} وافق على التصويت ({req}/{n})."
                        break
        state["bot_next_at"] = now + 3.0
        return state

    if phase == "vote":
        for b in bot_seats:
            if state["votes"][b] is None:
                choices = [s for s in range(n) if s != b]
                if difficulty == "hard" and b != state["spy_seat"] and random.random() < 0.65:
                    target = state["spy_seat"]
                elif difficulty == "medium" and b != state["spy_seat"] and random.random() < 0.45:
                    target = state["spy_seat"]
                else:
                    target = random.choice(choices)
                state["votes"][b] = target
                break
        if all(v is not None for v in state["votes"]):
            _spy_finalize_votes(state, players)
        else:
            voted_cnt = sum(1 for v in state["votes"] if v is not None)
            state["last_event"] = f"🗳️ تم تسجيل صوت جديد ({voted_cnt}/{n})."
        state["bot_next_at"] = now + 2.0
        return state

    return state


def spy_sanitize(state, viewer_seat, players, is_privileged=False):
    n = len(state.get("opened") or [])
    my_seat = viewer_seat if isinstance(viewer_seat, int) and 0 <= viewer_seat < n else 0
    phase = state.get("phase", "reveal")
    spy_seat = state.get("spy_seat", 0)
    opened_me = bool((state.get("opened") or [False] * n)[my_seat])
    am_i_spy = my_seat == spy_seat
    finished = phase == "finished"

    # Non-privileged players only learn secret word if they opened envelope and are NOT the spy (or after finish)
    visible_word = None
    if finished or (opened_me and not am_i_spy):
        visible_word = state.get("word")

    peeked_arr = state.get("peeked") or [False] * n
    did_peek = bool(is_privileged and my_seat < len(peeked_arr) and peeked_arr[my_seat])
    priv_spy_seat = spy_seat if (is_privileged and (did_peek or finished)) else None
    priv_word = state.get("word") if (is_privileged and (did_peek or finished)) else None
    dv_arr = state.get("double_vote") or [False] * n
    has_double_vote = bool(is_privileged and my_seat < len(dv_arr) and dv_arr[my_seat])

    return {
        "phase": phase,
        "opened": list(state.get("opened") or []),
        "opened_me": opened_me,
        "am_i_spy": am_i_spy if (opened_me or finished) else None,
        "word": visible_word,
        "want_vote": list(state.get("want_vote") or []),
        "votes_submitted": [v is not None for v in (state.get("votes") or [])],
        "my_vote": (state.get("votes") or [None] * n)[my_seat],
        "votes": list(state.get("votes") or []) if finished else [],
        "vote_tally": list(state.get("vote_tally") or []) if finished else [],
        "spy_seat": spy_seat if finished else None,
        "clues": list(state.get("clues") or [])[-40:],
        "winner_team": state.get("winner_team"),
        "winner_seats": list(state.get("winner_seats") or []),
        "bot_difficulty": state.get("bot_difficulty", "medium"),
        "is_privileged": bool(is_privileged),
        "priv_peeked": did_peek,
        "priv_spy_seat": priv_spy_seat,
        "priv_word": priv_word,
        "priv_double_vote": has_double_vote,
        "last_event": state.get("last_event", ""),
    }
