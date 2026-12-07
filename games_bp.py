"""Flask Blueprint for LAN Arcade Games: Pool, Jackaroo, Baloot, Air Hockey, Snake, Liar's, XO."""

import json
import math
import secrets
import sqlite3
import threading
import time
from functools import wraps

from flask import (
    Blueprint,
    current_app,
    flash,
    g,
    jsonify,
    redirect,
    render_template,
    request,
    session,
    url_for,
)

from celebs_data import CELEBS_ROSTER
from mini_games import (
    MINI_GAME_TYPES,
    mini_apply_action,
    mini_bot_step,
    mini_init_state,
    mini_sanitize,
)
from game_engines import (
    baloot_apply_action,
    baloot_bot_step,
    baloot_init_state,
    baloot_sanitize,
    battleship_apply_action,
    battleship_bot_step,
    battleship_init_state,
    battleship_sanitize,
    celebs_apply_action,
    celebs_bot_step,
    celebs_init_state,
    celebs_sanitize,
    jackaroo_apply_action,
    jackaroo_bot_step,
    jackaroo_init_state,
    jackaroo_sanitize,
    liars_apply_action,
    liars_bot_step,
    liars_init_state,
    liars_sanitize,
    math_apply_action,
    math_bot_step,
    math_init_state,
    math_sanitize,
    numbers_apply_action,
    numbers_bot_step,
    numbers_init_state,
    numbers_sanitize,
    spy_apply_action,
    spy_bot_step,
    spy_init_state,
    spy_sanitize,
    xo_apply_action,
    xo_bot_choose_cell,
    xo_init_state,
    xo_sanitize,
)

DIFFICULTY_LABELS = {"easy": "سهل", "medium": "متوسط", "hard": "صعب"}
BOT_NAMES = ["خالد", "فهد", "سعود", "سلطان", "نواف", "فيصل", "عمر", "تركي"]

games_bp = Blueprint("games", __name__)

ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

GAME_CATALOG = {
    "pool": {
        "title": "🎱 بلياردو 1 ضد 1",
        "desc": "بلياردو 8 كرات بفيزياء حقيقية — العب مع صديقك عبر الشبكة أو تدرب ضد البوت.",
        "modes": [("1v1", "1 ضد 1")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "jackaroo": {
        "title": "🃏 جاكارو",
        "desc": "لعبة الجاكارو الكلاسيكية — تدعم 1 ضد 1، 3 لاعبين، وفرق 2 ضد 2!",
        "modes": [("1v1", "1 ضد 1 (لاعبان)"), ("3p", "3 لاعبين"), ("2v2", "2 ضد 2 (فريقان)")],
        "default_mode": "2v2",
        "supports_bots": True,
    },
    "baloot": {
        "title": "🃏 بلوت",
        "desc": "بلوت أصيلة بصن وحكم وأبناط كاملة — العب 2 لاعبين أو 4 لاعبين (فريقان)!",
        "modes": [("2p", "لاعبان (1 ضد 1)"), ("4p", "4 لاعبين (2 ضد 2)")],
        "default_mode": "4p",
        "supports_bots": True,
    },
    "hockey": {
        "title": "🏒 هوكي الطاولة",
        "desc": "هوكي الطاولة السريع — العب ضد البوت (سهل/متوسط/صعب) أو 1 ضد 1 على نفس الشاشة أو عبر الشبكة.",
        "modes": [("1v1", "1 ضد 1 عبر الشبكة")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "liars": {
        "title": "🤥 لعبة الكذابين",
        "desc": "ضع أوراقك وادّعِ الرقم — واضغط «كذاب!» لكشف خداع خصمك (2 إلى 6 لاعبين).",
        "modes": [("2p", "لاعبان"), ("3p", "3 لاعبين"), ("4p", "4 لاعبين"), ("6p", "6 لاعبين")],
        "default_mode": "4p",
        "supports_bots": True,
    },
    "xo": {
        "title": "⭕❌ لعبة XO",
        "desc": "تحدي XO السريع — 1 ضد 1 أو ضد كمبيوتر ذكي.",
        "modes": [("1v1", "1 ضد 1")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "celebs": {
        "title": "⚽ لعيبة ومشاهير",
        "desc": "ابحث عن لاعب كرة القدم أو المشهور بصورته، اختره سراً، وخمّن لاعب خصمك بالدوري والنادي والدولة!",
        "modes": [("1v1", "1 ضد 1 / ضد البوت")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "numbers": {
        "title": "🔢 تخمين الأرقام (1 إلى 100)",
        "desc": "اختر رقمك السري من 1 إلى 100 وخمّن رقم خصمك بتلميحات أكبر أو أصغر!",
        "modes": [("1v1", "1 ضد 1 / ضد البوت")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "math": {
        "title": "✖️➗ الضرب والقسمة",
        "desc": "تحدي حسابي من 30 سؤالاً في جداول الضرب والقسمة — 1 ضد 1 أو ضد البوت!",
        "modes": [("1v1", "1 ضد 1 / ضد البوت")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "battleship": {
        "title": "🚢 معركة السفن",
        "desc": "معركة بحرية 1 ضد 1 أو ضد البوت — حدّد مواقع سفن الخصم وأغرق أسطوله قبل أن يغرقك!",
        "modes": [("1v1", "1 ضد 1 / ضد البوت")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "spy": {
        "title": "🕵️ لعبة الجاسوس",
        "desc": "4 لاعبين — افتح ظرف رسالتك، اكتب مواصفات الشيء السري، صوّت مع المجموعة واكشف الجاسوس!",
        "modes": [("4p", "4 لاعبين (مع أصدقاء أو بوت)")],
        "default_mode": "4p",
        "supports_bots": True,
    },
    "rps": {
        "title": "✊✋✌️ حجر ورقة مقص",
        "desc": "تحدي حجر ورقة مقص السريع بمشهد سينمائي — الأول إلى 5 نقاط يفوز!",
        "modes": [("1v1", "1 ضد 1 / ضد البوت")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "connect4": {
        "title": "🔴🟡 أربع في صف",
        "desc": "أسقط قطعك واصنع 4 متتالية أفقياً أو عمودياً أو قطرياً قبل خصمك!",
        "modes": [("1v1", "1 ضد 1 / ضد البوت")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "memory": {
        "title": "🧠 لعبة الذاكرة",
        "desc": "افتح بطاقتين متطابقتين من 16 بطاقة مع دوران ثلاثي الأبعاد!",
        "modes": [("1v1", "1 ضد 1 / ضد البوت")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "mines": {
        "title": "💣 كاسحة الألغام (8×8)",
        "desc": "اجمع 12 جوهرة 💎 من شبكة 8×8 ولكل لاعب 3 قلوب ❤️❤️❤️!",
        "modes": [("1v1", "1 ضد 1 / ضد البوت")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "quiz_duel": {
        "title": "⚡ تحدي أسئلة وجواب (1 ضد 1)",
        "desc": "أسرع لاعب يجيب صح يفوز بالجولة — الأول إلى 5 نقاط هو الفائز!",
        "modes": [("1v1", "1 ضد 1 / ضد البوت")],
        "default_mode": "1v1",
        "supports_bots": True,
    },
    "auction": {
        "title": "🔨 لعبة المزاد",
        "desc": "سيت أب كامل أو تعديل سيارة بالشارع أو تأثيث شقة! ابدأ بـ 100$ وزايد +1$ أو +5$ أو اضغط «روح».",
        "modes": [("2p", "لاعبان (1 ضد 1)"), ("3p", "3 لاعبين"), ("4p", "4 لاعبين")],
        "default_mode": "2p",
        "supports_bots": True,
    },
}

# In-memory real-time state for LAN Air Hockey rooms
HOCKEY_LOCK = threading.Lock()
HOCKEY_ROOMS: dict[str, dict] = {}


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if g.user is None:
            if request.method == "GET":
                session["next_url"] = request.full_path.rstrip("?")
            return redirect(url_for("login"))
        return view(*args, **kwargs)

    return wrapped


def get_db() -> sqlite3.Connection:
    return current_app.extensions["get_db"]()


def init_games_db(conn: sqlite3.Connection):
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS arcade_rooms (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            room_code TEXT NOT NULL UNIQUE,
            game_type TEXT NOT NULL,
            mode TEXT NOT NULL,
            max_players INTEGER NOT NULL,
            creator_user_id INTEGER NOT NULL,
            players_json TEXT NOT NULL DEFAULT '[]',
            state_json TEXT NOT NULL DEFAULT '{}',
            status TEXT NOT NULL DEFAULT 'waiting',
            winner_text TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(creator_user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS snake_scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL UNIQUE,
            best_score INTEGER NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
        );
        """
    )


def mode_to_max_players(game_type: str, mode: str) -> int:
    if game_type in ("pool", "xo", "hockey"):
        return 2
    if game_type == "jackaroo":
        return {"1v1": 2, "3p": 3, "2v2": 4}.get(mode, 4)
    if game_type == "baloot":
        return 2 if mode == "2p" else 4
    if game_type == "liars":
        return {"2p": 2, "3p": 3, "4p": 4, "6p": 6}.get(mode, 4)
    if game_type == "spy":
        return 4
    if game_type == "auction":
        return {"2p": 2, "3p": 3, "4p": 4}.get(mode, 2)
    return 2


def pool_init_state():
    # Rack 15 object balls on 800x420 table
    balls = [{"id": 0, "x": 210.0, "y": 210.0, "potted": False}]
    apex_x, apex_y = 575.0, 210.0
    r = 12.2
    dx = r * 1.78
    dy = r * 2.06
    order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15]
    idx = 0
    for row in range(5):
        for col in range(row + 1):
            bx = apex_x + row * dx
            by = apex_y + (col - row / 2.0) * dy
            balls.append({"id": order[idx], "x": round(bx, 2), "y": round(by, 2), "potted": False})
            idx += 1
    return {
        "balls": balls,
        "turn_seat": 0,
        "groups": [None, None],  # "solids" or "stripes"
        "ball_in_hand": True,
        "winner_seat": None,
        "last_shot": None,
        "last_event": "ابدأ بكسر الكرات! اسحب العصا للتصويب.",
    }


def init_state_for_game(game_type: str, mode: str, players: list[dict]) -> dict:
    if game_type == "xo":
        return xo_init_state()
    if game_type == "pool":
        return pool_init_state()
    if game_type == "liars":
        return liars_init_state(len(players))
    if game_type == "jackaroo":
        return jackaroo_init_state(mode)
    if game_type == "baloot":
        return baloot_init_state(mode)
    if game_type == "hockey":
        return {"scores": [0, 0], "winner_seat": None}
    if game_type == "celebs":
        return celebs_init_state(players)
    if game_type == "numbers":
        return numbers_init_state(players)
    if game_type == "math":
        return math_init_state(players)
    if game_type == "battleship":
        return battleship_init_state(players)
    if game_type == "spy":
        return spy_init_state(players)
    if game_type in MINI_GAME_TYPES:
        return mini_init_state(game_type, players)
    return {}


def gen_room_code(db: sqlite3.Connection) -> str:
    for _ in range(25):
        code = "".join(secrets.choice(ROOM_ALPHABET) for _ in range(5))
        if db.execute("SELECT id FROM arcade_rooms WHERE room_code = ?", (code,)).fetchone() is None:
            return code
    return secrets.token_hex(3).upper()


def is_bot_turn_now(state: dict, players: list[dict]) -> bool:
    turn_seat = state.get("turn_seat")
    if turn_seat is None or turn_seat < 0 or turn_seat >= len(players):
        return False
    if state.get("winner_seat") is not None or state.get("winner_text") or state.get("is_draw"):
        return False
    return bool(players[turn_seat].get("is_bot"))


def schedule_bot_delay_if_needed(state: dict, players: list[dict], delay_s: float = 0.4) -> dict:
    """Wait briefly before a bot takes its turn so gameplay feels snappy even on remote servers."""
    if is_bot_turn_now(state, players):
        state["bot_ready_at"] = time.time() + delay_s
    else:
        state.pop("bot_ready_at", None)
    return state


def step_bots_if_needed(game_type: str, state: dict, players: list[dict]) -> dict:
    """Execute one bot turn after a brief delay, then schedule next bot wait if needed."""
    if game_type == "spy":
        return spy_bot_step(state, players, state.get("bot_difficulty", "medium"))
    if not is_bot_turn_now(state, players):
        state.pop("bot_ready_at", None)
        return state

    ready_at = state.get("bot_ready_at")
    now = time.time()
    if ready_at is None:
        state["bot_ready_at"] = now + 0.4
        return state
    if now < float(ready_at):
        return state

    difficulty = state.get("bot_difficulty", "medium")
    turn_seat = state.get("turn_seat")

    if game_type == "xo":
        pick = xo_bot_choose_cell(state["board"], turn_seat, difficulty)
        if pick is not None:
            state, _ = xo_apply_action(state, turn_seat, {"type": "move", "cell": pick}, players)
    elif game_type == "liars":
        state = liars_bot_step(state, turn_seat, players, difficulty)
    elif game_type == "jackaroo":
        state = jackaroo_bot_step(state, turn_seat, players, difficulty)
    elif game_type == "baloot":
        state = baloot_bot_step(state, turn_seat, players, difficulty)
    elif game_type == "celebs":
        state = celebs_bot_step(state, turn_seat, players, difficulty)
    elif game_type == "numbers":
        state = numbers_bot_step(state, turn_seat, players, difficulty)
    elif game_type == "math":
        state = math_bot_step(state, turn_seat, players, difficulty)
    elif game_type == "battleship":
        state = battleship_bot_step(state, turn_seat, players, difficulty)
    elif game_type in MINI_GAME_TYPES:
        state = mini_bot_step(game_type, state, turn_seat, players, difficulty)
    else:
        return state

    return schedule_bot_delay_if_needed(state, players, 0.4)


def _attach_role_badges(players: list[dict], db: sqlite3.Connection | None = None) -> list[dict]:
    badge_fn = current_app.extensions.get("get_user_role_badge")
    priv_fn = current_app.extensions.get("is_privileged_username")
    mp_map = {}
    if db is not None:
        uids = [p["user_id"] for p in players if not p.get("is_bot") and p.get("user_id")]
        if uids:
            ph = ",".join("?" for _ in uids)
            rows = db.execute(f"SELECT id, math_points FROM users WHERE id IN ({ph})", uids).fetchall()
            mp_map = {r["id"]: (r["math_points"] or 0) for r in rows}
    for p in players:
        if badge_fn and not p.get("is_bot") and p.get("username"):
            p["role_badge"] = badge_fn(p["username"])
            p["role_is_gold"] = bool(priv_fn(p["username"])) if priv_fn else False
        else:
            p["role_badge"] = ""
            p["role_is_gold"] = False
        if not p.get("is_bot") and p.get("user_id"):
            p["math_points"] = mp_map.get(p["user_id"], p.get("math_points", 0))
    return players


def sanitize_room_for_viewer(room: sqlite3.Row, viewer_id: int) -> dict:
    db = get_db()
    players = _attach_role_badges(json.loads(room["players_json"] or "[]"), db=db)
    state = json.loads(room["state_json"] or "{}")
    my_seat = next((p["seat"] for p in players if not p.get("is_bot") and p["user_id"] == viewer_id), None)

    gt = room["game_type"]
    priv_fn = current_app.extensions.get("is_privileged_username")
    is_ziad = bool(session.get("is_admin")) or (
        getattr(g, "user", None) is not None
        and (priv_fn(g.user["username_lower"]) if priv_fn else g.user["username_lower"] == "زياد")
    )
    if room["status"] != "active":
        clean_state = state
    elif gt == "liars" and "hands" in state:
        clean_state = liars_sanitize(state, my_seat, is_ziad=is_ziad)
    elif gt == "jackaroo" and "mode" in state:
        clean_state = jackaroo_sanitize(state, my_seat)
    elif gt == "baloot" and "phase" in state:
        clean_state = baloot_sanitize(state, my_seat)
    elif gt == "celebs" and "secrets" in state:
        get_setting_fn = current_app.extensions.get("get_setting")
        reveal_on = (get_setting_fn("ziad_celeb_reveal", "1") == "1") if get_setting_fn else True
        clean_state = celebs_sanitize(state, my_seat, players, is_ziad=is_ziad, ziad_reveal_enabled=reveal_on)
    elif gt == "numbers" and "secrets" in state:
        get_setting_fn = current_app.extensions.get("get_setting")
        reveal_on = (get_setting_fn("numbers_reveal_enabled", "1") == "1") if get_setting_fn else True
        clean_state = numbers_sanitize(state, my_seat, players, is_privileged=is_ziad, reveal_enabled=reveal_on)
    elif gt == "math" and "question" in state:
        clean_state = math_sanitize(state, my_seat, players, is_privileged=is_ziad)
    elif gt == "xo" and "board" in state:
        clean_state = xo_sanitize(state, is_privileged=is_ziad)
    elif gt == "battleship" and "boards" in state:
        clean_state = battleship_sanitize(state, my_seat, players, is_privileged=is_ziad)
    elif gt == "spy" and "word" in state:
        clean_state = spy_sanitize(state, my_seat, players, is_privileged=is_ziad)
    elif gt in MINI_GAME_TYPES and state:
        clean_state = mini_sanitize(gt, state, my_seat, players, is_privileged=is_ziad)
    else:
        clean_state = state

    return {
        "room_code": room["room_code"],
        "game_type": gt,
        "mode": room["mode"],
        "max_players": room["max_players"],
        "status": room["status"],
        "creator_user_id": room["creator_user_id"],
        "viewer_is_privileged": is_ziad,
        "players": players,
        "my_seat": my_seat,
        "state": clean_state,
    }


def list_rooms_for_game(db: sqlite3.Connection, game_type: str, user_id: int) -> dict:
    hidden_low = current_app.extensions.get("hidden_recovery_username_lower", "زياد 2")
    rows = db.execute(
        """
        SELECT r.*, u.username AS creator_name, u.username_lower AS creator_lower
        FROM arcade_rooms r
        JOIN users u ON u.id = r.creator_user_id
        WHERE r.game_type = ? AND r.status IN ('waiting', 'active')
        ORDER BY r.id DESC
        LIMIT 25
        """,
        (game_type,),
    ).fetchall()
    waiting = []
    my_active = []
    finished_ids = []
    for r in rows:
        st = json.loads(r["state_json"] or "{}")
        if (
            st.get("winner_seat") is not None
            or st.get("is_draw")
            or st.get("winner_text")
            or st.get("phase") == "finished"
        ):
            finished_ids.append(r["id"])
            continue
        players = json.loads(r["players_json"] or "[]")
        joined_ids = {p["user_id"] for p in players if not p.get("is_bot")}
        item = {
            "room_code": r["room_code"],
            "mode": r["mode"],
            "max_players": r["max_players"],
            "current_players": len(players),
            "creator_name": r["creator_name"],
            "status": r["status"],
        }
        if r["status"] == "waiting" and not (r["creator_lower"] == hidden_low and r["creator_user_id"] != user_id):
            waiting.append(item)
        if user_id in joined_ids:
            my_active.append(item)
    if finished_ids:
        placeholders = ",".join("?" for _ in finished_ids)
        db.execute(
            f"UPDATE arcade_rooms SET status = 'finished', updated_at = CURRENT_TIMESTAMP WHERE id IN ({placeholders})",
            finished_ids,
        )
        db.commit()
    return {"waiting": waiting, "my_active": my_active}


# ---------------- LOBBY & ROOM ROUTES ----------------


@games_bp.route("/games/<game_type>")
@login_required
def game_lobby(game_type: str):
    info = GAME_CATALOG.get(game_type)
    if info is None:
        flash("اللعبة غير موجودة.", "error")
        return redirect(url_for("choose_game"))

    db = get_db()
    rooms = list_rooms_for_game(db, game_type, g.user["id"])
    return render_template(
        "games/lobby.html",
        game_type=game_type,
        info=info,
        waiting_rooms=rooms["waiting"],
        my_active_rooms=rooms["my_active"],
    )


@games_bp.route("/api/games/<game_type>/rooms")
@login_required
def api_game_rooms(game_type: str):
    if game_type not in GAME_CATALOG:
        return jsonify({"error": "invalid game"}), 404
    return jsonify(list_rooms_for_game(get_db(), game_type, g.user["id"]))


@games_bp.route("/games/<game_type>/create", methods=["POST"])
@login_required
def game_create(game_type: str):
    info = GAME_CATALOG.get(game_type)
    if info is None:
        return redirect(url_for("choose_game"))

    mode = (request.form.get("mode") or info["default_mode"]).strip()
    valid_modes = {m[0] for m in info["modes"]}
    if mode not in valid_modes:
        mode = info["default_mode"]

    max_players = mode_to_max_players(game_type, mode)
    fill_bots = request.form.get("fill_bots") == "1" and info["supports_bots"]
    difficulty = (request.form.get("bot_difficulty") or "medium").strip()
    if difficulty not in DIFFICULTY_LABELS:
        difficulty = "medium"
    diff_label = DIFFICULTY_LABELS[difficulty]

    players = [
        {
            "user_id": g.user["id"],
            "username": g.user["username"],
            "seat": 0,
            "is_bot": False,
        }
    ]

    if fill_bots:
        for seat in range(1, max_players):
            bname = BOT_NAMES[(seat - 1) % len(BOT_NAMES)]
            players.append(
                {
                    "user_id": -seat,
                    "username": f"{bname} (بوت {diff_label})",
                    "seat": seat,
                    "is_bot": True,
                }
            )
        status = "active"
        state = init_state_for_game(game_type, mode, players)
        state["bot_difficulty"] = difficulty
    else:
        status = "waiting"
        state = {"bot_difficulty": difficulty}

    db = get_db()
    code = gen_room_code(db)
    db.execute(
        """
        INSERT INTO arcade_rooms (
            room_code, game_type, mode, max_players, creator_user_id,
            players_json, state_json, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            code,
            game_type,
            mode,
            max_players,
            g.user["id"],
            json.dumps(players, ensure_ascii=False),
            json.dumps(state, ensure_ascii=False),
            status,
        ),
    )
    db.commit()
    return redirect(url_for("games.game_room", room_code=code))


@games_bp.route("/games/join", methods=["POST"])
@login_required
def game_join():
    code = (request.form.get("room_code") or "").strip().upper()
    if not code:
        flash("أدخل كود الغرفة.", "error")
        return redirect(url_for("choose_game"))
    return redirect(url_for("games.game_room", room_code=code))


def auto_join_room(db: sqlite3.Connection, room: sqlite3.Row, user) -> sqlite3.Row:
    if room["status"] != "waiting":
        return room
    players = _attach_role_badges(json.loads(room["players_json"] or "[]"))
    if any(not p.get("is_bot") and p["user_id"] == user["id"] for p in players):
        return room
    if len(players) >= room["max_players"]:
        return room

    players.append(
        {
            "user_id": user["id"],
            "username": user["username"],
            "seat": len(players),
            "is_bot": False,
        }
    )

    prev_state = json.loads(room["state_json"] or "{}")
    bot_diff = prev_state.get("bot_difficulty", "medium")
    if len(players) >= room["max_players"]:
        status = "active"
        state = init_state_for_game(room["game_type"], room["mode"], players)
        state["bot_difficulty"] = bot_diff
    else:
        status = "waiting"
        state = {"bot_difficulty": bot_diff}

    db.execute(
        """
        UPDATE arcade_rooms
        SET players_json = ?, state_json = ?, status = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
        """,
        (json.dumps(players, ensure_ascii=False), json.dumps(state, ensure_ascii=False), status, room["id"]),
    )
    db.commit()
    return db.execute("SELECT * FROM arcade_rooms WHERE id = ?", (room["id"],)).fetchone()


@games_bp.route("/games/room/<room_code>")
@login_required
def game_room(room_code: str):
    code = room_code.strip().upper()
    db = get_db()
    room = db.execute("SELECT * FROM arcade_rooms WHERE room_code = ?", (code,)).fetchone()
    if room is None:
        flash(f"غرفة اللعب {code} غير موجودة.", "error")
        return redirect(url_for("choose_game"))

    room = auto_join_room(db, room, g.user)
    view_data = sanitize_room_for_viewer(room, g.user["id"])
    gt = room["game_type"]
    template_map = {
        "xo": "games/xo.html",
        "pool": "games/pool.html",
        "jackaroo": "games/jackaroo.html",
        "baloot": "games/baloot.html",
        "liars": "games/liars.html",
        "hockey": "games/hockey.html",
        "celebs": "games/celebs.html",
        "numbers": "games/numbers.html",
        "math": "games/math.html",
        "battleship": "games/battleship.html",
        "spy": "games/spy.html",
        **{m: "games/mini_arcade.html" for m in MINI_GAME_TYPES},
    }
    tpl = template_map.get(gt, "games/xo.html")
    extra_ctx = {"celebs_roster": CELEBS_ROSTER} if gt == "celebs" else {}
    return render_template(
        tpl,
        room_code=code,
        initial_data=view_data,
        info=GAME_CATALOG.get(gt, {}),
        **extra_ctx,
    )


@games_bp.route("/api/arcade/<room_code>/fill-bots", methods=["POST"])
@login_required
def api_fill_bots(room_code: str):
    code = room_code.strip().upper()
    db = get_db()
    room = db.execute("SELECT * FROM arcade_rooms WHERE room_code = ?", (code,)).fetchone()
    if room is None:
        return jsonify({"error": "الغرفة غير موجودة."}), 404
    if room["creator_user_id"] != g.user["id"]:
        return jsonify({"error": "فقط منشئ الغرفة يمكنه إضافة بوتات."}), 403
    if room["status"] != "waiting":
        return jsonify(sanitize_room_for_viewer(room, g.user["id"]))

    data = request.get_json(silent=True) or {}
    existing_state = json.loads(room["state_json"] or "{}")
    difficulty = (data.get("difficulty") or existing_state.get("bot_difficulty") or "medium").strip()
    if difficulty not in DIFFICULTY_LABELS:
        difficulty = "medium"
    diff_label = DIFFICULTY_LABELS[difficulty]

    players = _attach_role_badges(json.loads(room["players_json"] or "[]"))
    while len(players) < room["max_players"]:
        seat = len(players)
        bname = BOT_NAMES[(seat - 1) % len(BOT_NAMES)]
        players.append(
            {
                "user_id": -seat,
                "username": f"{bname} (بوت {diff_label})",
                "seat": seat,
                "is_bot": True,
            }
        )
    state = init_state_for_game(room["game_type"], room["mode"], players)
    state["bot_difficulty"] = difficulty
    state = schedule_bot_delay_if_needed(state, players, 3.0)
    db.execute(
        """
        UPDATE arcade_rooms
        SET players_json = ?, state_json = ?, status = 'active', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
        """,
        (json.dumps(players, ensure_ascii=False), json.dumps(state, ensure_ascii=False), room["id"]),
    )
    db.commit()
    updated = db.execute("SELECT * FROM arcade_rooms WHERE id = ?", (room["id"],)).fetchone()
    return jsonify(sanitize_room_for_viewer(updated, g.user["id"]))


@games_bp.route("/api/arcade/<room_code>/state")
@login_required
def api_arcade_state(room_code: str):
    code = room_code.strip().upper()
    db = get_db()
    room = db.execute("SELECT * FROM arcade_rooms WHERE room_code = ?", (code,)).fetchone()
    if room is None:
        return jsonify({"error": "الغرفة غير موجودة."}), 404

    if room["status"] == "active":
        players = json.loads(room["players_json"] or "[]")
        state = json.loads(room["state_json"] or "{}")
        before_json = json.dumps(state, ensure_ascii=False, sort_keys=True)
        new_state = step_bots_if_needed(room["game_type"], state, players)
        after_json = json.dumps(new_state, ensure_ascii=False, sort_keys=True)
        if after_json != before_json:
            db.execute(
                "UPDATE arcade_rooms SET state_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (json.dumps(new_state, ensure_ascii=False), room["id"]),
            )
            db.commit()
            room = db.execute("SELECT * FROM arcade_rooms WHERE id = ?", (room["id"],)).fetchone()

    return jsonify(sanitize_room_for_viewer(room, g.user["id"]))


@games_bp.route("/api/arcade/<room_code>/action", methods=["POST"])
@login_required
def api_arcade_action(room_code: str):
    code = room_code.strip().upper()
    db = get_db()
    room = db.execute("SELECT * FROM arcade_rooms WHERE room_code = ?", (code,)).fetchone()
    if room is None:
        return jsonify({"error": "الغرفة غير موجودة."}), 404
    if room["status"] != "active":
        return jsonify({"error": "بانتظار اكتمال اللاعبين."}), 409

    players = _attach_role_badges(json.loads(room["players_json"] or "[]"))
    my_seat = next((p["seat"] for p in players if not p.get("is_bot") and p["user_id"] == g.user["id"]), None)
    if my_seat is None:
        return jsonify({"error": "أنت مشاهد فقط في هذه الغرفة."}), 403

    state = json.loads(room["state_json"] or "{}")
    action = request.get_json(silent=True) or {}
    gt = room["game_type"]
    err = None
    priv_fn = current_app.extensions.get("is_privileged_username")
    is_priv = bool(session.get("is_admin")) or (
        getattr(g, "user", None) is not None
        and (priv_fn(g.user["username_lower"]) if priv_fn else g.user["username_lower"] == "زياد")
    )

    if gt == "xo":
        state, err = xo_apply_action(state, my_seat, action, players, is_privileged=is_priv)
    elif gt == "liars":
        state, err = liars_apply_action(state, my_seat, action, players)
    elif gt == "jackaroo":
        state, err = jackaroo_apply_action(state, my_seat, action, players)
    elif gt == "baloot":
        state, err = baloot_apply_action(state, my_seat, action, players)
    elif gt == "celebs":
        state, err = celebs_apply_action(state, my_seat, action, players)
    elif gt == "numbers":
        state, err = numbers_apply_action(state, my_seat, action, players)
    elif gt == "math":
        prev_len = len(state.get("history", []))
        state, err = math_apply_action(state, my_seat, action, players, is_privileged=is_priv)
        if not err and len(state.get("history", [])) > prev_len and state["history"][-1].get("is_ok"):
            pts_gain = int(state["history"][-1].get("points_awarded") or 10)
            db.execute("UPDATE users SET math_points = math_points + ? WHERE id = ?", (pts_gain, g.user["id"]))
    elif gt == "battleship":
        state, err = battleship_apply_action(state, my_seat, action, players, is_privileged=is_priv)
    elif gt == "spy":
        state, err = spy_apply_action(state, my_seat, action, players, is_privileged=is_priv)
    elif gt in MINI_GAME_TYPES:
        state, err = mini_apply_action(gt, state, my_seat, action, players, is_privileged=is_priv)
    elif gt == "pool":
        if action.get("type") == "rematch":
            diff = state.get("bot_difficulty", "medium")
            state = pool_init_state()
            state["bot_difficulty"] = diff
        elif action.get("type") == "shot_result":
            turn_seat = state.get("turn_seat")
            is_bot_turn = isinstance(turn_seat, int) and turn_seat < len(players) and players[turn_seat].get("is_bot")
            if turn_seat != my_seat and not (is_bot_turn and my_seat == 0):
                return jsonify({"error": "ليس دورك الآن."}), 403
            if state.get("winner_seat") is not None:
                return jsonify({"error": "المباراة منتهية."}), 409
            balls = action.get("balls")
            if isinstance(balls, list) and len(balls) == 16:
                state["balls"] = balls
            if "groups" in action and isinstance(action["groups"], list):
                state["groups"] = action["groups"]
            state["ball_in_hand"] = bool(action.get("ball_in_hand"))
            state["turn_seat"] = int(action.get("next_turn", 1 - turn_seat))
            state["winner_seat"] = action.get("winner_seat")
            state["last_shot"] = action.get("last_shot")
            state["last_event"] = action.get("last_event") or ""
        else:
            err = "إجراء بلياردو غير صالح."
    else:
        err = "نوع لعبة غير مدعوم."

    if err:
        return jsonify({"error": err}), 400

    state = schedule_bot_delay_if_needed(state, players, 3.0)
    db.execute(
        "UPDATE arcade_rooms SET state_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (json.dumps(state, ensure_ascii=False), room["id"]),
    )
    db.commit()
    updated = db.execute("SELECT * FROM arcade_rooms WHERE id = ?", (room["id"],)).fetchone()
    return jsonify(sanitize_room_for_viewer(updated, g.user["id"]))


# ---------------- REAL-TIME LAN AIR HOCKEY ----------------

HOCKEY_W = 800.0
HOCKEY_H = 440.0
GOAL_HALF = 82.0
MALLET_R = 26.0
PUCK_R = 16.0


def new_hockey_sim():
    return {
        "puck": {"x": HOCKEY_W / 2, "y": HOCKEY_H / 2, "vx": 0.0, "vy": 0.0},
        "paddles": [
            {"x": 110.0, "y": HOCKEY_H / 2, "vx": 0.0, "vy": 0.0},
            {"x": HOCKEY_W - 110.0, "y": HOCKEY_H / 2, "vx": 0.0, "vy": 0.0},
        ],
        "scores": [0, 0],
        "winner_seat": None,
        "freeze_until": 0.0,
        "last_tick": time.time(),
    }


def step_hockey_sim(sim: dict, bot_diff: str | None = None):
    now = time.time()
    dt = min(0.05, max(0.001, now - sim["last_tick"]))
    sim["last_tick"] = now
    if sim["winner_seat"] is not None:
        return

    puck = sim["puck"]
    if now < sim.get("freeze_until", 0.0):
        puck["vx"] = 0.0
        puck["vy"] = 0.0
        if bot_diff:
            bot = sim["paddles"][1]
            bot["x"] += (HOCKEY_W - 110.0 - bot["x"]) * min(1.0, 6.0 * dt)
            bot["y"] += (HOCKEY_H / 2 - bot["y"]) * min(1.0, 6.0 * dt)
            bot["vx"], bot["vy"] = 0.0, 0.0
        return

    if bot_diff:
        cfg = (
            {"max_spd": 200.0, "gain": 3.8, "offset": 36.0, "home_x": HOCKEY_W - 75.0}
            if bot_diff == "easy"
            else {"max_spd": 640.0, "gain": 12.0, "offset": -22.0, "home_x": HOCKEY_W - 125.0}
            if bot_diff == "hard"
            else {"max_spd": 380.0, "gain": 6.5, "offset": 18.0, "home_x": HOCKEY_W - 95.0}
        )
        bot = sim["paddles"][1]
        near_wall = (
            puck["x"] > HOCKEY_W - MALLET_R * 2.2 - PUCK_R
            or puck["y"] < MALLET_R * 1.5 + PUCK_R
            or puck["y"] > HOCKEY_H - MALLET_R * 1.5 - PUCK_R
        )
        bot_pinching = near_wall and (
            (puck["x"] > HOCKEY_W - MALLET_R * 2.2 - PUCK_R and bot["x"] >= puck["x"] - 10.0)
            or (puck["y"] < MALLET_R * 1.5 + PUCK_R and bot["y"] >= puck["y"] - 8.0)
            or (puck["y"] > HOCKEY_H - MALLET_R * 1.5 - PUCK_R and bot["y"] <= puck["y"] + 8.0)
        )
        if bot_pinching:
            target_x = max(HOCKEY_W / 2 + MALLET_R + 20.0, min(cfg["home_x"], puck["x"] - 56.0))
            pred_y = HOCKEY_H / 2 + (32.0 if puck["y"] < HOCKEY_H / 2 else -32.0)
        else:
            pred_y = max(MALLET_R, min(HOCKEY_H - MALLET_R, puck["y"] + puck["vy"] * 0.14)) if bot_diff == "hard" else puck["y"]
            target_x = max(HOCKEY_W / 2 + MALLET_R, min(HOCKEY_W - MALLET_R * 1.6, puck["x"] + cfg["offset"])) if puck["x"] > HOCKEY_W / 2 else cfg["home_x"]
        bot["vx"] = max(-cfg["max_spd"], min(cfg["max_spd"], (target_x - bot["x"]) * cfg["gain"]))
        bot["vy"] = max(-cfg["max_spd"], min(cfg["max_spd"], (pred_y - bot["y"]) * cfg["gain"]))
        bot["x"] = max(HOCKEY_W / 2 + MALLET_R, min(HOCKEY_W - MALLET_R, bot["x"] + bot["vx"] * dt))
        bot["y"] = max(MALLET_R, min(HOCKEY_H - MALLET_R, bot["y"] + bot["vy"] * dt))
    # Substep physics for smooth non-pinching collisions
    steps = 4
    sdt = dt / steps
    hit_this_tick = [False, False]
    for _ in range(steps):
        puck["x"] += puck["vx"] * sdt
        puck["y"] += puck["vy"] * sdt
        puck["vx"] *= 0.9975
        puck["vy"] *= 0.9975

        # Top/bottom wall bounce
        if puck["y"] - PUCK_R < 0:
            puck["y"] = PUCK_R
            puck["vy"] = abs(puck["vy"]) * 0.92
        elif puck["y"] + PUCK_R > HOCKEY_H:
            puck["y"] = HOCKEY_H - PUCK_R
            puck["vy"] = -abs(puck["vy"]) * 0.92

        # Goal or left/right wall
        in_goal_y = (HOCKEY_H / 2 - GOAL_HALF) < puck["y"] < (HOCKEY_H / 2 + GOAL_HALF)
        if puck["x"] - PUCK_R < 0:
            if in_goal_y:
                sim["scores"][1] += 1
                puck["x"], puck["y"] = HOCKEY_W * 0.35, HOCKEY_H / 2
                puck["vx"], puck["vy"] = 0.0, 0.0
                sim["paddles"][0].update({"x": 110.0, "y": HOCKEY_H / 2, "vx": 0.0, "vy": 0.0})
                sim["paddles"][1].update({"x": HOCKEY_W - 110.0, "y": HOCKEY_H / 2, "vx": 0.0, "vy": 0.0})
                if sim["scores"][1] >= 7:
                    sim["winner_seat"] = 1
                else:
                    sim["freeze_until"] = now + 3.0
                return
            puck["x"] = PUCK_R
            puck["vx"] = abs(puck["vx"]) * 0.92
        elif puck["x"] + PUCK_R > HOCKEY_W:
            if in_goal_y:
                sim["scores"][0] += 1
                puck["x"], puck["y"] = HOCKEY_W * 0.65, HOCKEY_H / 2
                puck["vx"], puck["vy"] = 0.0, 0.0
                sim["paddles"][0].update({"x": 110.0, "y": HOCKEY_H / 2, "vx": 0.0, "vy": 0.0})
                sim["paddles"][1].update({"x": HOCKEY_W - 110.0, "y": HOCKEY_H / 2, "vx": 0.0, "vy": 0.0})
                if sim["scores"][0] >= 7:
                    sim["winner_seat"] = 0
                else:
                    sim["freeze_until"] = now + 3.0
                return
            puck["x"] = HOCKEY_W - PUCK_R
            puck["vx"] = -abs(puck["vx"]) * 0.92

        # Mallet collisions (anti-pinch)
        for pad_idx, pad in enumerate(sim["paddles"]):
            dx = puck["x"] - pad["x"]
            dy = puck["y"] - pad["y"]
            dist = math.hypot(dx, dy)
            min_d = MALLET_R + PUCK_R
            if 0.001 < dist < min_d:
                nx, ny = dx / dist, dy / dist
                puck["x"] = max(PUCK_R, min(HOCKEY_W - PUCK_R, pad["x"] + nx * (min_d + 1.0)))
                puck["y"] = max(PUCK_R, min(HOCKEY_H - PUCK_R, pad["y"] + ny * (min_d + 1.0)))
                if math.hypot(puck["x"] - pad["x"], puck["y"] - pad["y"]) < min_d:
                    p_min_x = MALLET_R if pad_idx == 0 else HOCKEY_W / 2 + MALLET_R
                    p_max_x = HOCKEY_W / 2 - MALLET_R if pad_idx == 0 else HOCKEY_W - MALLET_R
                    pad["x"] = max(p_min_x, min(p_max_x, puck["x"] - nx * (min_d + 2.0)))
                    pad["y"] = max(MALLET_R, min(HOCKEY_H - MALLET_R, puck["y"] - ny * (min_d + 2.0)))
                if not hit_this_tick[pad_idx]:
                    hit_this_tick[pad_idx] = True
                    rel_vx = puck["vx"] - pad["vx"]
                    rel_vy = puck["vy"] - pad["vy"]
                    sep = rel_vx * nx + rel_vy * ny
                    if sep < 0:
                        puck["vx"] -= 1.85 * sep * nx
                        puck["vy"] -= 1.85 * sep * ny
                    else:
                        puck["vx"] += nx * 420.0
                        puck["vy"] += ny * 420.0
                    spd = math.hypot(puck["vx"], puck["vy"])
                    if spd < 520.0:
                        puck["vx"] = nx * 520.0
                        puck["vy"] = ny * 520.0
                    elif spd > 1050.0:
                        puck["vx"] = puck["vx"] / spd * 1050.0
                        puck["vy"] = puck["vy"] / spd * 1050.0


@games_bp.route("/api/hockey/<room_code>/tick", methods=["POST"])
@login_required
def api_hockey_tick(room_code: str):
    code = room_code.strip().upper()
    db = get_db()
    room = db.execute("SELECT * FROM arcade_rooms WHERE room_code = ?", (code,)).fetchone()
    if room is None:
        return jsonify({"error": "not found"}), 404

    players = _attach_role_badges(json.loads(room["players_json"] or "[]"))
    my_seat = next((p["seat"] for p in players if not p.get("is_bot") and p["user_id"] == g.user["id"]), None)
    data = request.get_json(silent=True) or {}

    with HOCKEY_LOCK:
        sim = HOCKEY_ROOMS.get(code)
        if sim is None or data.get("reset"):
            sim = new_hockey_sim()
            HOCKEY_ROOMS[code] = sim

        if my_seat in (0, 1) and "x" in data and "y" in data:
            px = float(data["x"])
            py = float(data["y"])
            py = max(MALLET_R, min(HOCKEY_H - MALLET_R, py))
            if my_seat == 0:
                px = max(MALLET_R, min(HOCKEY_W / 2 - MALLET_R, px))
            else:
                px = max(HOCKEY_W / 2 + MALLET_R, min(HOCKEY_W - MALLET_R, px))
            old = sim["paddles"][my_seat]
            old["vx"] = max(-900.0, min(900.0, (px - old["x"]) * 14.0))
            old["vy"] = max(-900.0, min(900.0, (py - old["y"]) * 14.0))
            old["x"] = px
            old["y"] = py

        if room["status"] == "active":
            bot_diff = None
            if len(players) >= 2 and players[1].get("is_bot"):
                st = json.loads(room["state_json"] or "{}")
                bot_diff = st.get("bot_difficulty", "medium")
            step_hockey_sim(sim, bot_diff=bot_diff)

        snap = {
            "status": room["status"],
            "players": players,
            "my_seat": my_seat,
            "puck": dict(sim["puck"]),
            "paddles": [dict(p) for p in sim["paddles"]],
            "scores": list(sim["scores"]),
            "winner_seat": sim["winner_seat"],
            "freeze_left": max(0.0, float(sim.get("freeze_until", 0.0)) - time.time()),
        }
    return jsonify(snap)


# ---------------- NOKIA SNAKE ----------------


@games_bp.route("/snake")
@login_required
def snake_page():
    db = get_db()
    my_row = db.execute(
        "SELECT best_score FROM snake_scores WHERE user_id = ?", (g.user["id"],)
    ).fetchone()
    my_best = my_row["best_score"] if my_row else 0
    hidden_low = current_app.extensions.get("hidden_recovery_username_lower", "زياد 2")
    top_scores = db.execute(
        """
        SELECT u.username, s.best_score
        FROM snake_scores s
        JOIN users u ON u.id = s.user_id
        WHERE u.username_lower != ?
        ORDER BY s.best_score DESC, s.updated_at ASC
        LIMIT 10
        """,
        (hidden_low,),
    ).fetchall()
    return render_template("games/snake.html", my_best=my_best, top_scores=top_scores)


@games_bp.route("/api/snake/score", methods=["POST"])
@login_required
def api_snake_score():
    data = request.get_json(silent=True) or {}
    try:
        score = max(0, min(99999, int(data.get("score", 0))))
    except (TypeError, ValueError):
        return jsonify({"error": "score invalid"}), 400

    db = get_db()
    db.execute(
        """
        INSERT INTO snake_scores (user_id, best_score)
        VALUES (?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
            best_score = MAX(best_score, excluded.best_score),
            updated_at = CURRENT_TIMESTAMP
        """,
        (g.user["id"], score),
    )
    db.commit()
    my_best = db.execute(
        "SELECT best_score FROM snake_scores WHERE user_id = ?", (g.user["id"],)
    ).fetchone()["best_score"]
    hidden_low = current_app.extensions.get("hidden_recovery_username_lower", "زياد 2")
    top_scores = [
        dict(r)
        for r in db.execute(
            """
            SELECT u.username, s.best_score
            FROM snake_scores s
            JOIN users u ON u.id = s.user_id
            WHERE u.username_lower != ?
            ORDER BY s.best_score DESC, s.updated_at ASC
            LIMIT 10
            """,
            (hidden_low,),
        ).fetchall()
    ]
    return jsonify({"my_best": my_best, "top_scores": top_scores})


def _abandon_room_for_user(db: sqlite3.Connection, room_code: str, user_id: int):
    """Mark a waiting/active arcade room as abandoned when a participant leaves."""
    code = room_code.strip().upper()
    room = db.execute("SELECT * FROM arcade_rooms WHERE room_code = ?", (code,)).fetchone()
    if room is None:
        return None
    players = json.loads(room["players_json"] or "[]")
    joined_ids = {p.get("user_id") for p in players if not p.get("is_bot")}
    if (user_id in joined_ids or room["creator_user_id"] == user_id) and room["status"] in ("waiting", "active"):
        db.execute(
            "UPDATE arcade_rooms SET status = 'abandoned', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (room["id"],),
        )
        db.commit()
        with HOCKEY_LOCK:
            HOCKEY_ROOMS.pop(code, None)
    return room


@games_bp.route("/games/room/<room_code>/leave", methods=["POST"])
@login_required
def game_leave(room_code: str):
    db = get_db()
    room = _abandon_room_for_user(db, room_code, g.user["id"])
    if room is None:
        return redirect(url_for("choose_game"))
    return redirect(url_for("games.game_lobby", game_type=room["game_type"]))


@games_bp.route("/api/arcade/<room_code>/leave", methods=["POST"])
@login_required
def api_game_leave(room_code: str):
    db = get_db()
    _abandon_room_for_user(db, room_code, g.user["id"])
    return jsonify({"ok": True})
