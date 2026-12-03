"""7 New Arcade Mini-Games (1v1 / Bot) with Exclusive Privileged Admin Powers:
1. rps       - حجر ورقة مقص
2. connect4  - أربع في صف
3. memory    - لعبة الذاكرة
4. mines     - كاسحة الألغام
5. reaction  - تحدي السرعة
6. wordle    - تخمين الكلمة
7. dice      - سباق النرد
"""

import random

MINI_GAME_TYPES = {"rps", "connect4", "memory", "mines", "reaction", "wordle", "dice"}

RPS_CHOICES = ("rock", "paper", "scissors")
RPS_LABELS = {"rock": "🪨 حجر", "paper": "📄 ورقة", "scissors": "✂️ مقص"}
RPS_BEATS = {"rock": "scissors", "paper": "rock", "scissors": "paper"}

MEMORY_EMOJIS = ["⚽", "🏆", "🚀", "🔥", "💎", "🦁", "🎯", "👑"]

WORDLE_WORDS = [
    "مباراة", "بطولة", "سعودي", "ملعبك", "طيارة", "سيارة", "سفينة", "مدرسة",
    "كابتن", "مهاجم", "حارسك", "شاطئك", "مطارك", "مسبحك", "قاربك", "كتابك",
    "تلفاز", "ساعتك", "نظارة", "مفتاح", "قهوتك", "جوالك", "حصانك", "صقورك",
]
# Keep strictly 5-character Arabic words
WORDLE_5 = [w for w in WORDLE_WORDS if len(w) == 5] or ["بطولة", "سعودي", "طيارة", "سيارة", "سفينة", "مدرسة", "كابتن", "مهاجم", "نظارة", "مفتاح", "تلفاز"]


def mini_init_state(game_type: str, players: list[dict]) -> dict:
    if game_type == "rps":
        return {
            "scores": [0, 0],
            "target": 5,
            "round": 1,
            "picks": [None, None],
            "last_round": None,
            "winner_seat": None,
            "priv_peeked": [False, False],
            "last_event": "🪨📄✂️ اختر حجر أو ورقة أو مقص — الأول إلى 5 نقاط يفوز!",
        }
    if game_type == "connect4":
        return {
            "rows": 6,
            "cols": 7,
            "board": [None] * 42,
            "turn_seat": 0,
            "winner_seat": None,
            "is_draw": False,
            "last_event": "🔴 دور اللاعب الأول — اختر عموداً لإسقاط قطعتك!",
        }
    if game_type == "memory":
        deck = MEMORY_EMOJIS * 2
        random.shuffle(deck)
        return {
            "deck": deck,
            "matched": [False] * 16,
            "revealed": [],
            "scores": [0, 0],
            "turn_seat": 0,
            "winner_seat": None,
            "is_draw": False,
            "priv_xray": [False, False],
            "last_event": "🧠 افتح بطاقتين متشابهتين لتسجل نقطة وتكمل دورك!",
        }
    if game_type == "mines":
        mines = sorted(random.sample(range(25), 5))
        return {
            "size": 5,
            "mines": mines,
            "opened": [False] * 25,
            "scores": [0, 0],
            "target": 8,
            "turn_seat": 0,
            "winner_seat": None,
            "priv_radar": [False, False],
            "last_event": "💣 افتح مربعاً آمناً لجمع الجواهر 💎 — تجنّب الـ 5 ألغام!",
        }
    if game_type == "reaction":
        return {
            "round": 1,
            "max_rounds": 5,
            "scores": [0, 0],
            "times": [None, None],
            "winner_seat": None,
            "is_draw": False,
            "last_event": "⚡ انتظر حتى يتحول المربع للأخضر واضغط بأسرع ما يمكن!",
        }
    if game_type == "wordle":
        secret = random.choice(WORDLE_5)
        return {
            "secret": secret,
            "guesses": [[], []],
            "max_tries": 6,
            "winner_seat": None,
            "is_draw": False,
            "priv_peeked": [False, False],
            "last_event": "🔤 خمّن الكلمة العربية السرية المكونة من 5 حروف!",
        }
    if game_type == "dice":
        return {
            "scores": [0, 0],
            "target": 50,
            "round_pts": 0,
            "last_dice": [0, 0],
            "turn_seat": 0,
            "winner_seat": None,
            "last_event": "🎲 ارمِ النرد واجمع النقاط — ظهور الرقم 1 يصفّر نقاط الجولة!",
        }
    return {}


def _c4_check_win(board, rows, cols, seat):
    for r in range(rows):
        for c in range(cols):
            if board[r * cols + c] != seat:
                continue
            for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
                if all(
                    0 <= r + i * dr < rows
                    and 0 <= c + i * dc < cols
                    and board[(r + i * dr) * cols + (c + i * dc)] == seat
                    for i in range(4)
                ):
                    return True
    return False


def _wordle_eval(secret: str, guess: str) -> list[str]:
    res = ["gray"] * 5
    sec_list = list(secret)
    for i in range(5):
        if guess[i] == sec_list[i]:
            res[i] = "green"
            sec_list[i] = None
    for i in range(5):
        if res[i] == "gray" and guess[i] in sec_list:
            res[i] = "yellow"
            sec_list[sec_list.index(guess[i])] = None
    return res


def mini_apply_action(game_type: str, state: dict, seat: int, action: dict, players: list[dict], is_privileged: bool = False):
    if seat not in (0, 1):
        return state, "مقعد غير صالح."
    act = action.get("type")
    pname = players[seat]["username"] if seat < len(players) else f"لاعب {seat + 1}"
    opp = 1 - seat

    if act == "rematch":
        diff = state.get("bot_difficulty", "medium")
        nxt = mini_init_state(game_type, players)
        nxt["bot_difficulty"] = diff
        return nxt, None

    if state.get("winner_seat") is not None or state.get("is_draw"):
        return state, "انتهت المباراة — اضغط «جولة جديدة»."

    # -------- 1. RPS --------
    if game_type == "rps":
        if act == "priv_peek":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["priv_peeked"][seat] = True
            return state, None
        if act == "priv_win_round":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["scores"][seat] += 1
            state["picks"] = [None, None]
            state["round"] += 1
            if state["scores"][seat] >= state["target"]:
                state["winner_seat"] = seat
                state["last_event"] = f"👑 حسم {pname} المباراة وفاز بـ {state['scores'][seat]} نقاط!"
            else:
                state["last_event"] = f"⚡ حسم {pname} الجولة فوراً!"
            return state, None
        if act == "pick":
            ch = action.get("choice")
            if ch not in RPS_CHOICES:
                return state, "اختيار غير صالح."
            state["picks"][seat] = ch
            # If opponent is bot, bot picks immediately
            if len(players) > opp and players[opp].get("is_bot") and state["picks"][opp] is None:
                state["picks"][opp] = random.choice(RPS_CHOICES)
            if state["picks"][0] and state["picks"][1]:
                p0, p1 = state["picks"]
                state["last_round"] = [p0, p1]
                if p0 == p1:
                    state["last_event"] = f"🤝 تعادل! كلاكما اختار {RPS_LABELS[p0]}."
                elif RPS_BEATS[p0] == p1:
                    state["scores"][0] += 1
                    state["last_event"] = f"🏆 فاز {players[0]['username']} بالجولة ({RPS_LABELS[p0]} يهزم {RPS_LABELS[p1]})!"
                else:
                    state["scores"][1] += 1
                    state["last_event"] = f"🏆 فاز {players[1]['username']} بالجولة ({RPS_LABELS[p1]} يهزم {RPS_LABELS[p0]})!"
                state["picks"] = [None, None]
                state["priv_peeked"] = [False, False]
                state["round"] += 1
                if state["scores"][0] >= state["target"]:
                    state["winner_seat"] = 0
                elif state["scores"][1] >= state["target"]:
                    state["winner_seat"] = 1
            else:
                state["last_event"] = f"✅ اختار {pname} حركته — بانتظار الخصم..."
            return state, None
        return state, "إجراء غير معروف."

    # -------- 2. CONNECT 4 --------
    if game_type == "connect4":
        if act == "priv_bomb":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            opp_cells = [i for i, v in enumerate(state["board"]) if v == opp]
            if not opp_cells:
                return state, "لا توجد قطع للخصم لتفجيرها!"
            state["board"][random.choice(opp_cells)] = None
            state["last_event"] = f"💣 فجّر {pname} قطعة للخصم!"
            return state, None
        if act == "priv_extra_turn":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["turn_seat"] = seat
            state["last_event"] = f"⚡ استحوذ {pname} على الدور الآن!"
            return state, None
        if state["turn_seat"] != seat:
            return state, "ليس دورك الآن."
        if act == "drop":
            col = action.get("col")
            if not isinstance(col, int) or not (0 <= col < 7):
                return state, "اختر عموداً صحيحاً."
            placed_r = None
            for r in range(5, -1, -1):
                if state["board"][r * 7 + col] is None:
                    state["board"][r * 7 + col] = seat
                    placed_r = r
                    break
            if placed_r is None:
                return state, "هذا العمود ممتلئ!"
            if _c4_check_win(state["board"], 6, 7, seat):
                state["winner_seat"] = seat
                state["last_event"] = f"🏆 انتصار! كوّن {pname} 4 قطع متتالية!"
            elif all(v is not None for v in state["board"]):
                state["is_draw"] = True
                state["last_event"] = "🤝 تعادل! امتلأت اللوحة بالكامل."
            else:
                state["turn_seat"] = opp
                state["last_event"] = f"دور {players[opp]['username']} الآن."
            return state, None
        return state, "إجراء غير معروف."

    # -------- 3. MEMORY --------
    if game_type == "memory":
        if act == "priv_xray":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["priv_xray"][seat] = True
            return state, None
        if state["turn_seat"] != seat:
            return state, "ليس دورك الآن."
        if act == "flip":
            idx = action.get("idx")
            if not isinstance(idx, int) or not (0 <= idx < 16):
                return state, "بطاقة غير صالحة."
            if state["matched"][idx] or idx in state["revealed"]:
                return state, "البطاقة مفتوحة بالفعل."
            if len(state["revealed"]) >= 2:
                state["revealed"] = []
            state["revealed"].append(idx)
            if len(state["revealed"]) == 2:
                a, b = state["revealed"]
                if state["deck"][a] == state["deck"][b]:
                    state["matched"][a] = True
                    state["matched"][b] = True
                    state["scores"][seat] += 1
                    state["revealed"] = []
                    state["last_event"] = f"✨ تطابق! سجل {pname} نقطة ({state['deck'][a]}) ويكمل دوره!"
                    if all(state["matched"]):
                        if state["scores"][0] > state["scores"][1]:
                            state["winner_seat"] = 0
                        elif state["scores"][1] > state["scores"][0]:
                            state["winner_seat"] = 1
                        else:
                            state["is_draw"] = True
                        state["last_event"] = f"🏆 انتهت لعبة الذاكرة! النتيجة {state['scores'][0]} - {state['scores'][1]}."
                else:
                    state["turn_seat"] = opp
                    state["last_event"] = f"❌ لم تتطابق البطاقتان — دور {players[opp]['username']}."
            return state, None
        return state, "إجراء غير معروف."

    # -------- 4. MINES --------
    if game_type == "mines":
        if act == "priv_radar":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["priv_radar"][seat] = True
            return state, None
        if state["turn_seat"] != seat:
            return state, "ليس دورك الآن."
        if act == "open":
            idx = action.get("idx")
            if not isinstance(idx, int) or not (0 <= idx < 25):
                return state, "مربع غير صالح."
            if state["opened"][idx]:
                return state, "هذا المربع مفتوح مسبقاً."
            state["opened"][idx] = True
            if idx in state["mines"]:
                state["winner_seat"] = opp
                state["last_event"] = f"💥 انفجر لغم على {pname}! فاز {players[opp]['username']}!"
            else:
                state["scores"][seat] += 1
                if state["scores"][seat] >= state["target"]:
                    state["winner_seat"] = seat
                    state["last_event"] = f"💎 وصل {pname} إلى {state['target']} جواهر وفاز بالمعركة!"
                else:
                    state["turn_seat"] = opp
                    state["last_event"] = f"💎 مربع آمن لـ {pname}! دور {players[opp]['username']}."
            return state, None
        return state, "إجراء غير معروف."

    # -------- 5. REACTION --------
    if game_type == "reaction":
        if act == "priv_boost":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            action = {"type": "tap", "ms": 15}
            act = "tap"
        if act == "tap":
            try:
                ms = max(10, min(9999, int(action.get("ms", 500))))
            except (TypeError, ValueError):
                ms = 500
            state["times"][seat] = ms
            if len(players) > opp and players[opp].get("is_bot") and state["times"][opp] is None:
                diff = state.get("bot_difficulty", "medium")
                lo, hi = (160, 260) if diff == "hard" else ((240, 380) if diff == "medium" else (360, 560))
                state["times"][opp] = random.randint(lo, hi)
            if state["times"][0] is not None and state["times"][1] is not None:
                t0, t1 = state["times"]
                if t0 < t1:
                    state["scores"][0] += 1
                    state["last_event"] = f"⚡ الأسرع {players[0]['username']} ({t0}ms مقابل {t1}ms)!"
                elif t1 < t0:
                    state["scores"][1] += 1
                    state["last_event"] = f"⚡ الأسرع {players[1]['username']} ({t1}ms مقابل {t0}ms)!"
                else:
                    state["last_event"] = f"🤝 تعادل تام ({t0}ms)!"
                state["times"] = [None, None]
                if state["round"] >= state["max_rounds"]:
                    if state["scores"][0] > state["scores"][1]:
                        state["winner_seat"] = 0
                    elif state["scores"][1] > state["scores"][0]:
                        state["winner_seat"] = 1
                    else:
                        state["is_draw"] = True
                else:
                    state["round"] += 1
            else:
                state["last_event"] = f"⚡ سجّل {pname} زمن {ms}ms — بانتظار الخصم..."
            return state, None
        return state, "إجراء غير معروف."

    # -------- 6. WORDLE --------
    if game_type == "wordle":
        if act == "priv_peek":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["priv_peeked"][seat] = True
            return state, None
        if act == "guess":
            word = str(action.get("word") or "").strip()
            if len(word) != 5:
                return state, "يرجى كتابة كلمة عربية من 5 حروف بالضبط."
            if len(state["guesses"][seat]) >= state["max_tries"]:
                return state, "انتهت محاولاتك الـ 6."
            colors = _wordle_eval(state["secret"], word)
            state["guesses"][seat].append({"word": word, "colors": colors})
            if word == state["secret"]:
                state["winner_seat"] = seat
                state["last_event"] = f"🏆 أحسنت يا {pname}! خمّنت الكلمة السرية «{state['secret']}»!"
            else:
                if len(players) > opp and players[opp].get("is_bot") and len(state["guesses"][opp]) < state["max_tries"]:
                    b_guess = state["secret"] if (state.get("bot_difficulty") == "hard" and len(state["guesses"][opp]) >= 3) else random.choice(WORDLE_5)
                    state["guesses"][opp].append({"word": b_guess, "colors": _wordle_eval(state["secret"], b_guess)})
                    if b_guess == state["secret"]:
                        state["winner_seat"] = opp
                        state["last_event"] = f"🤖 خمّن البوت الكلمة السرية «{state['secret']}»!"
                        return state, None
                if all(len(g) >= state["max_tries"] for g in state["guesses"]):
                    state["is_draw"] = True
                    state["last_event"] = f"🤝 انتهت المحاولات — الكلمة السرية كانت «{state['secret']}»!"
                else:
                    state["last_event"] = f"🔤 محاولة جديدة من {pname} ({len(state['guesses'][seat])}/{state['max_tries']})."
            return state, None
        return state, "إجراء غير معروف."

    # -------- 7. DICE RACE --------
    if game_type == "dice":
        if state["turn_seat"] != seat:
            return state, "ليس دورك الآن."
        if act == "priv_lucky":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["last_dice"] = [6, 6]
            state["round_pts"] += 12
            state["last_event"] = f"🎯 نرد محظوظ لـ {pname}: 6 + 6 (+12 نقطة في الجولة)!"
            return state, None
        if act == "roll":
            d1, d2 = random.randint(1, 6), random.randint(1, 6)
            state["last_dice"] = [d1, d2]
            if d1 == 1 or d2 == 1:
                state["round_pts"] = 0
                state["turn_seat"] = opp
                state["last_event"] = f"💥 طلع الرقم 1 لـ {pname} ({d1} و {d2})! ضاعت نقاط الجولة — دور {players[opp]['username']}."
            else:
                state["round_pts"] += d1 + d2
                state["last_event"] = f"🎲 رمى {pname}: {d1} + {d2} (مجموع الجولة: {state['round_pts']})."
            return state, None
        if act == "hold":
            if state["round_pts"] <= 0:
                return state, "ارمِ النرد أولاً قبل التثبيت!"
            state["scores"][seat] += state["round_pts"]
            gained = state["round_pts"]
            state["round_pts"] = 0
            if state["scores"][seat] >= state["target"]:
                state["winner_seat"] = seat
                state["last_event"] = f"🏆 فاز {pname} بسباق النرد برصيد {state['scores'][seat]} نقطة!"
            else:
                state["turn_seat"] = opp
                state["last_event"] = f"🏦 ثبّت {pname} +{gained} نقطة — دور {players[opp]['username']}."
            return state, None
        return state, "إجراء غير معروف."

    return state, "لعبة غير مدعومة."


def mini_bot_step(game_type: str, state: dict, bot_seat: int, players: list[dict], difficulty: str = "medium") -> dict:
    if state.get("winner_seat") is not None or state.get("is_draw"):
        return state
    if game_type == "connect4":
        valid = [c for c in range(7) if state["board"][c] is None]
        if not valid:
            return state
        pick = random.choice(valid)
        if difficulty in ("medium", "hard"):
            for c in valid:
                b = list(state["board"])
                for r in range(5, -1, -1):
                    if b[r * 7 + c] is None:
                        b[r * 7 + c] = bot_seat
                        break
                if _c4_check_win(b, 6, 7, bot_seat):
                    pick = c
                    break
        state, _ = mini_apply_action("connect4", state, bot_seat, {"type": "drop", "col": pick}, players)
    elif game_type == "memory":
        unmatched = [i for i in range(16) if not state["matched"][i] and i not in state["revealed"]]
        if len(unmatched) >= 2:
            a, b = random.sample(unmatched, 2)
            state, _ = mini_apply_action("memory", state, bot_seat, {"type": "flip", "idx": a}, players)
            if state.get("turn_seat") == bot_seat and state.get("winner_seat") is None:
                state, _ = mini_apply_action("memory", state, bot_seat, {"type": "flip", "idx": b}, players)
    elif game_type == "mines":
        closed = [i for i in range(25) if not state["opened"][i]]
        if closed:
            safe = [i for i in closed if i not in state["mines"]]
            pick = random.choice(safe) if (safe and difficulty == "hard" and random.random() < 0.75) else random.choice(closed)
            state, _ = mini_apply_action("mines", state, bot_seat, {"type": "open", "idx": pick}, players)
    elif game_type == "dice":
        if state.get("round_pts", 0) >= 14 or (state["scores"][bot_seat] + state.get("round_pts", 0) >= state["target"]):
            state, _ = mini_apply_action("dice", state, bot_seat, {"type": "hold"}, players)
        else:
            state, _ = mini_apply_action("dice", state, bot_seat, {"type": "roll"}, players)
    return state


def mini_sanitize(game_type: str, state: dict, viewer_seat, players: list[dict], is_privileged: bool = False) -> dict:
    my_seat = viewer_seat if viewer_seat in (0, 1) else 0
    opp = 1 - my_seat
    finished = state.get("winner_seat") is not None or bool(state.get("is_draw"))
    out = dict(state)
    out["is_privileged"] = bool(is_privileged)

    if game_type == "rps":
        peeked = bool(is_privileged and (state.get("priv_peeked") or [False, False])[my_seat])
        out["my_pick"] = state["picks"][my_seat]
        out["opp_picked"] = state["picks"][opp] is not None
        out["priv_opp_pick"] = state["picks"][opp] if (peeked or finished) else None
        out.pop("picks", None)
    elif game_type == "memory":
        xray = bool(is_privileged and (state.get("priv_xray") or [False, False])[my_seat])
        out["visible_deck"] = [
            (state["deck"][i] if (finished or xray or state["matched"][i] or i in state["revealed"]) else None)
            for i in range(16)
        ]
        out.pop("deck", None)
    elif game_type == "mines":
        radar = bool(is_privileged and (state.get("priv_radar") or [False, False])[my_seat])
        out["visible_mines"] = list(state["mines"]) if (finished or radar) else []
        out["hit_mines"] = [i for i in state["mines"] if state["opened"][i]]
        out.pop("mines", None)
    elif game_type == "wordle":
        peeked = bool(is_privileged and (state.get("priv_peeked") or [False, False])[my_seat])
        out["priv_secret"] = state["secret"] if (finished or peeked) else None
        out["my_guesses"] = state["guesses"][my_seat]
        out["opp_tries"] = len(state["guesses"][opp])
        out.pop("secret", None)
    return out
