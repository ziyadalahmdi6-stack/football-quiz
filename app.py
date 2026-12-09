import argparse
import asyncio
import hashlib
import json
import os
import random
import re
import secrets
import smtplib
import socket
import sqlite3
import ssl
import sys
import threading
import time
import webbrowser
from contextlib import closing
from datetime import datetime, timedelta
from email.message import EmailMessage
from functools import wraps
from itsdangerous import BadSignature, URLSafeSerializer

try:
    import edge_tts
except ImportError:
    edge_tts = None

from flask import (
    Flask,
    Response,
    flash,
    g,
    jsonify,
    redirect,
    render_template,
    request,
    send_file,
    send_from_directory,
    session,
    url_for,
)
from werkzeug.security import check_password_hash, generate_password_hash

from flags_bank import EXTRA_FLAGS_SVG

from seed_questions import (
    BUILTIN_FLAGS,
    BUILTIN_MAPS,
    FLAG_QUESTIONS,
    INITIAL_QUESTIONS,
    MAP_QUESTIONS,
    QUESTION_CORRECTIONS,
)
from games_bp import GAME_CATALOG, games_bp, init_games_db


def get_bundle_dir() -> str:
    """Return directory containing bundled templates/static assets."""
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return sys._MEIPASS
    return os.path.dirname(os.path.abspath(__file__))


def get_data_dir() -> str:
    """Return persistent directory (supports Railway Volume via DATA_DIR env var)."""
    env_dir = (os.environ.get("DATA_DIR") or "").strip()
    if env_dir:
        os.makedirs(env_dir, exist_ok=True)
        return env_dir
    if getattr(sys, "frozen", False):
        return os.path.dirname(os.path.abspath(sys.executable))
    return os.path.dirname(os.path.abspath(__file__))


BUNDLE_DIR = get_bundle_dir()
DATA_DIR = get_data_dir()


def _ensure_stdio_streams():
    """Ensure stdout/stderr exist when running windowed (console=False) in the background."""
    if sys.stdout is not None and sys.stderr is not None:
        return
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        log_file = open(
            os.path.join(DATA_DIR, "server.log"),
            "a",
            encoding="utf-8",
            errors="replace",
            buffering=1,
        )
        if sys.stdout is None:
            sys.stdout = log_file
        if sys.stderr is None:
            sys.stderr = log_file
    except OSError:
        devnull = open(os.devnull, "w", encoding="utf-8", errors="replace")
        if sys.stdout is None:
            sys.stdout = devnull
        if sys.stderr is None:
            sys.stderr = devnull


_ensure_stdio_streams()
DB_PATH = os.path.join(DATA_DIR, "quiz_data.db")
SECRET_KEY_PATH = os.path.join(DATA_DIR, ".secret_key")
UPLOADS_DIR = os.path.join(DATA_DIR, "uploads")
TTS_CACHE_DIR = os.path.join(UPLOADS_DIR, "tts_cache")
ALLOWED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif"}
BUILTIN_FLAG_CODES = {code for code, _ in BUILTIN_FLAGS}
BUILTIN_MAP_CODES = {code for code, _ in BUILTIN_MAPS}

DEFAULT_PORT = 9070
DEFAULT_ADMIN_PASSWORD = "Zz0538208419"
ADMIN_OWNER_USERNAME = "زياد"
HIDDEN_RECOVERY_USERNAME = "زياد 2"
MAX_MONTHLY_PW_CHANGES = 3
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def current_month_key() -> str:
    return datetime.now().strftime("%Y-%m")


def parse_client_device_hint(raw_hint) -> dict:
    if isinstance(raw_hint, dict):
        return raw_hint
    if isinstance(raw_hint, str) and raw_hint.strip():
        try:
            data = json.loads(raw_hint)
            if isinstance(data, dict):
                return data
        except ValueError:
            pass
    return {}


def detect_device_info(req, client_hint=None) -> tuple[str, str]:
    """Classify visitor device into Android, iOS, iPad, لاب توب, or كمبيوتر."""
    ua = (req.headers.get("User-Agent") or "").strip()
    ua_low = ua.lower()
    hint = parse_client_device_hint(client_hint)
    platform = str(hint.get("platform") or "").lower()
    try:
        max_touch = int(hint.get("max_touch") or 0)
    except (TypeError, ValueError):
        max_touch = 0
    try:
        screen_w = int(hint.get("screen_w") or 0)
    except (TypeError, ValueError):
        screen_w = 0
    has_battery = hint.get("has_battery")
    coarse_pointer = bool(hint.get("coarse_pointer"))

    browser = "متصفح"
    if "edg" in ua_low:
        browser = "Edge"
    elif "opr" in ua_low or "opera" in ua_low:
        browser = "Opera"
    elif "crios" in ua_low or ("chrome" in ua_low and "edg" not in ua_low):
        browser = "Chrome"
    elif "fxios" in ua_low or "firefox" in ua_low:
        browser = "Firefox"
    elif "safari" in ua_low:
        browser = "Safari"

    if "ipad" in ua_low or (("macintosh" in ua_low or "mac" in platform) and max_touch > 1):
        return "iPad", f"iPadOS • {browser}"
    if "iphone" in ua_low or "ipod" in ua_low:
        return "iOS", f"iPhone • {browser}"
    if "android" in ua_low:
        kind = "تابلت Android" if ("tablet" in ua_low or (screen_w and screen_w >= 800 and "mobile" not in ua_low)) else "Android"
        return "Android", f"{kind} • {browser}"
    if "cros" in ua_low or "chromebook" in ua_low:
        return "لاب توب", f"Chromebook • {browser}"
    if "macintosh" in ua_low or "mac os x" in ua_low:
        if screen_w >= 2048:
            return "كمبيوتر", f"Mac مكتبي • {browser}"
        return "لاب توب", f"MacBook • {browser}"
    if "windows" in ua_low or "linux" in ua_low or "x11" in ua_low:
        os_name = "Windows" if "windows" in ua_low else "Linux"
        if has_battery is True or max_touch > 0 or (0 < screen_w <= 1560):
            return "لاب توب", f"{os_name} • {browser}"
        return "كمبيوتر", f"{os_name} • {browser}"
    if coarse_pointer:
        return "Android", browser
    return "", browser


def save_uploaded_image(file_storage) -> str:
    """Save an uploaded flag/image file next to the app and return its URL."""
    if not file_storage or not file_storage.filename:
        return ""
    ext = os.path.splitext(file_storage.filename)[1].lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        return ""
    os.makedirs(UPLOADS_DIR, exist_ok=True)
    safe_name = f"flag_{secrets.token_hex(8)}{ext}"
    file_storage.save(os.path.join(UPLOADS_DIR, safe_name))
    return f"/uploads/{safe_name}"


def resolve_question_image(form, files, existing_url: str = "") -> str:
    """Determine image_url from uploaded file, built-in map/flag selection, or clear."""
    uploaded = save_uploaded_image(files.get("image_file"))
    if uploaded:
        return uploaded
    map_code = (form.get("map_code") or "").strip()
    flag_code = (form.get("flag_code") or "").strip()
    if flag_code == "__none__" or map_code == "__none__":
        return ""
    if map_code in BUILTIN_MAP_CODES:
        return f"/static/maps/{map_code}.svg"
    if flag_code in EXTRA_FLAGS_SVG:
        return f"/flag/{flag_code}.svg"
    if flag_code in BUILTIN_FLAG_CODES:
        return f"/static/flags/{flag_code}.svg"
    return existing_url


def load_or_create_secret_key() -> str:
    env_key = os.environ.get("QUIZ_SECRET_KEY")
    if env_key:
        return env_key
    # On ephemeral cloud hosts like Render Free Tier, keep a deterministic key across restarts
    # so player login cookies stay valid permanently instead of logging everyone out!
    if os.environ.get("RENDER") or os.environ.get("RENDER_SERVICE_ID"):
        seed = f"footballquiz-ziad-render-{os.environ.get('RENDER_SERVICE_ID', 'default')}-v1"
        return hashlib.sha256(seed.encode("utf-8")).hexdigest()
    try:
        if os.path.exists(SECRET_KEY_PATH):
            with open(SECRET_KEY_PATH, "r", encoding="utf-8") as f:
                key = f.read().strip()
                if key:
                    return key
        key = secrets.token_hex(32)
        with open(SECRET_KEY_PATH, "w", encoding="utf-8") as f:
            f.write(key)
        return key
    except OSError:
        return hashlib.sha256(b"footballquiz-ziad-fallback-key-v1").hexdigest()


app = Flask(
    __name__,
    template_folder=os.path.join(BUNDLE_DIR, "templates"),
    static_folder=os.path.join(BUNDLE_DIR, "static"),
)
app.secret_key = load_or_create_secret_key()
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(days=365)
app.config["SESSION_REFRESH_EACH_REQUEST"] = True
ASSET_VERSION = str(int(time.time()))
APP_VERSION = "v4.9 (2026-12-09)"
REMEMBER_COOKIE_NAME = "lamma_accounts"
MAX_SAVED_DEVICE_ACCOUNTS = 12

# ---------------------------------------------------------------------------
# Ranks & Points Shop (الرتب والألقاب + متجر النقاط)
# ---------------------------------------------------------------------------
RANK_TIERS = [
    {"tier": "bronze", "min": 0, "icon": "🥉", "name": "برونزي", "label": "🥉 برونزي"},
    {"tier": "silver", "min": 100, "icon": "🥈", "name": "فضي", "label": "🥈 فضي"},
    {"tier": "gold", "min": 300, "icon": "🥇", "name": "ذهبي", "label": "🥇 ذهبي"},
    {"tier": "diamond", "min": 700, "icon": "💎", "name": "ماسي", "label": "💎 ماسي"},
    {"tier": "legend", "min": 1500, "icon": "👑", "name": "أسطورة اللمّة", "label": "👑 أسطورة اللمّة"},
    {"tier": "emperor", "min": 3000, "icon": "⚡", "name": "إمبراطور اللمّة", "label": "⚡ إمبراطور اللمّة"},
    {"tier": "sovereign", "min": 5000, "icon": "🌌", "name": "حاكم اللمّة الأعظم", "label": "🌌 حاكم اللمّة الأعظم", "privileged_only": True},
]


def get_rank_info(score: int, is_priv: bool = False) -> dict:
    pts = max(0, int(score or 0))
    eligible = [t for t in RANK_TIERS if (not t.get("privileged_only")) or is_priv]
    cur_idx = 0
    for idx, t in enumerate(eligible):
        if pts >= t["min"]:
            cur_idx = idx
    cur = eligible[cur_idx]
    nxt = eligible[cur_idx + 1] if cur_idx + 1 < len(eligible) else None
    if nxt:
        span = max(1, nxt["min"] - cur["min"])
        pct = max(0, min(100, round(((pts - cur["min"]) / span) * 100)))
    else:
        pct = 100
    return {
        "tier": cur["tier"],
        "icon": cur["icon"],
        "name": cur["name"],
        "label": cur["label"],
        "min": cur["min"],
        "next_at": nxt["min"] if nxt else None,
        "next_label": nxt["label"] if nxt else None,
        "pct": pct,
    }


SHOP_ITEMS = [
    # Frames (إطارات الاسم)
    {"id": "frame_gold", "slot": "frame", "name": "إطار ذهبي ملكي", "badge": "✨ إطار ذهبي", "price": 50, "desc": "إطار ذهبي فاخر يحيط باسمك في الشريط العلوي والترتيب."},
    {"id": "frame_neon", "slot": "frame", "name": "إطار نيون سماوي", "badge": "⚡ إطار نيون", "price": 100, "desc": "توهج نيون سماوي لامع يميز حسابك بين اللاعبين."},
    {"id": "frame_fire", "slot": "frame", "name": "إطار اللهب الأسطوري", "badge": "🔥 إطار اللهب", "price": 200, "desc": "إطار ناري متوهج لأصحاب التحديات القوية."},
    {"id": "frame_diamond", "slot": "frame", "name": "إطار الماس المتوهج", "badge": "💎 إطار الماس", "price": 400, "desc": "أفخم إطار ماسي لامع في التطبيق."},
    {"id": "frame_galaxy", "slot": "frame", "name": "إطار المجرة الكونية", "badge": "🌌 إطار المجرة", "price": 650, "desc": "إطار كوني متألق بدرجات البنفسجي والسماوي."},
    {"id": "frame_rainbow", "slot": "frame", "name": "إطار RGB القيمنق", "badge": "🌈 إطار RGB", "price": 900, "desc": "توهج قيمنق RGB مزدوج الألوان لمحترفي اللمّة."},
    {"id": "frame_sovereign", "slot": "frame", "name": "إطار حاكم اللمّة الأعظم", "badge": "🌌 إطار الحاكم", "price": 0, "privileged_only": True, "desc": "إطار حصري متوهج يليق فقط بالمشرف بالقدرات."},
    # Titles (ألقاب تجميلية)
    {"id": "title_wolf", "slot": "title", "name": "الذيب", "badge": "🐺 الذيب", "price": 60, "desc": "لقب «🐺 الذيب» يظهر بجانب اسمك."},
    {"id": "title_genius", "slot": "title", "name": "الداهية", "badge": "🧠 الداهية", "price": 120, "desc": "لقب «🧠 الداهية» للمفكرين في الجاسوس والألغاز."},
    {"id": "title_king", "slot": "title", "name": "ملك التحدي", "badge": "👑 ملك التحدي", "price": 250, "desc": "لقب «👑 ملك التحدي» يظهر بفخر للجميع."},
    {"id": "title_sniper", "slot": "title", "name": "القنّاص", "badge": "🎯 القنّاص", "price": 350, "desc": "لقب «🎯 القنّاص» لأصحاب الإجابات السريعة والدقيقة."},
    {"id": "title_unstoppable", "slot": "title", "name": "لا يُقهر", "badge": "⚡ لا يُقهر", "price": 500, "desc": "لقب شرفي رفيع المستوى في متجر النقاط."},
    {"id": "title_champion", "slot": "title", "name": "بطل الملاعب", "badge": "🏆 بطل الملاعب", "price": 750, "desc": "أعلى لقب شرفي عام في متجر النقاط."},
    {"id": "title_sovereign", "slot": "title", "name": "حاكم اللمّة الأعظم", "badge": "🌌 حاكم اللمّة", "price": 0, "privileged_only": True, "desc": "لقب ملكي حصري لا يتاح إلا للمشرف بالقدرات."},
    # Name Colors (ألوان وتوهج الاسم)
    {"id": "color_emerald", "slot": "color", "name": "لمعان زمردي", "badge": "💚 زمردي", "price": 40, "desc": "يظهر اسمك باللون الزمردي المتألق."},
    {"id": "color_gold", "slot": "color", "name": "لمعان ذهبي", "badge": "💛 ذهبي", "price": 80, "desc": "يظهر اسمك باللون الذهبي اللامع."},
    {"id": "color_purple", "slot": "color", "name": "لمعان كوني", "badge": "💜 كوني", "price": 150, "desc": "تدرج بنفسجي سماوي فريد لاسمك."},
    {"id": "color_crimson", "slot": "color", "name": "لمعان ناري", "badge": "❤️ ناري", "price": 220, "desc": "لون ياقوتي ناري لافت في قائمة المتصدرين."},
    {"id": "color_cyan", "slot": "color", "name": "لمعان ثلجي نيون", "badge": "❄️ ثلجي نيون", "price": 300, "desc": "إضاءة سماوية ثلجية حادة للاسم."},
    {"id": "color_rainbow", "slot": "color", "name": "لمعان RGB متدرج", "badge": "🌈 RGB متحرك", "price": 600, "desc": "تدرج ألوان RGB مبهر لاسمك في كل الصفحات."},
    {"id": "color_sovereign", "slot": "color", "name": "هالة الحاكم الملكية", "badge": "✨ هالة الحاكم", "price": 0, "privileged_only": True, "desc": "توهج ذهبي وبنفسجي حصري للمشرف بالقدرات فقط."},
]
SHOP_ITEMS_MAP = {it["id"]: it for it in SHOP_ITEMS}


def _safe_equipped_id(item_id: str, is_priv: bool) -> str:
    it = SHOP_ITEMS_MAP.get(item_id or "")
    if not it:
        return ""
    if it.get("privileged_only") and not is_priv:
        return ""
    return item_id


def _parse_owned_items(raw_json) -> list[str]:
    try:
        arr = json.loads(raw_json or "[]")
        return [str(x) for x in arr if str(x) in SHOP_ITEMS_MAP]
    except (ValueError, TypeError):
        return []


def _get_available_coins(user_row) -> int:
    if not user_row:
        return 0
    total = int(user_row["score"] or 0) + int(user_row["math_points"] or 0)
    spent = int(user_row["spent_points"] or 0) if "spent_points" in user_row.keys() else 0
    return max(0, total - spent)


def is_hidden_recovery_username(username: str) -> bool:
    return (username or "").strip().lower() == HIDDEN_RECOVERY_USERNAME.lower()


def is_admin_authorized() -> bool:
    if session.get("is_admin"):
        return True
    if g.user is not None and (
        is_privileged_username(g.user["username_lower"])
        or is_hidden_recovery_username(g.user["username_lower"])
    ):
        return True
    return False


def _format_remaining_ar(seconds_left: float) -> str:
    mins = max(1, int((seconds_left + 59) // 60))
    if mins < 60:
        return f"{mins} دقيقة"
    hrs = mins // 60
    if hrs < 24:
        return f"{hrs} ساعة"
    days = max(1, hrs // 24)
    return f"{days} يوم"


def get_privileged_entries() -> list[dict]:
    raw = get_setting("privileged_usernames", "[]")
    try:
        items = json.loads(raw) if raw else []
    except Exception:
        items = []
    if not isinstance(items, list):
        items = []

    now = time.time()
    out = []
    seen = set()
    changed = False
    for item in items:
        if isinstance(item, dict):
            clean = (str(item.get("username") or "")).strip()
            exp = item.get("expires_at")
            exp_val = float(exp) if exp not in (None, "", 0, "0") else None
        else:
            clean = (str(item) or "").strip()
            exp_val = None

        low = clean.lower()
        if not clean or low in (ADMIN_OWNER_USERNAME.lower(), HIDDEN_RECOVERY_USERNAME.lower()) or low in seen:
            changed = True
            continue
        if exp_val is not None and now >= exp_val:
            changed = True
            continue
        seen.add(low)
        out.append(
            {
                "username": clean,
                "expires_at": exp_val,
                "remaining_label": _format_remaining_ar(exp_val - now) if exp_val is not None else "دائم",
            }
        )

    if changed:
        persist = [
            ({"username": e["username"], "expires_at": e["expires_at"]} if e["expires_at"] is not None else e["username"])
            for e in out
        ]
        set_setting("privileged_usernames", json.dumps(persist, ensure_ascii=False))
    return out


def get_privileged_usernames() -> list[str]:
    return [e["username"] for e in get_privileged_entries()]


def is_privileged_username(username: str) -> bool:
    low = (username or "").strip().lower()
    if not low or low == HIDDEN_RECOVERY_USERNAME.lower():
        return False
    if low == ADMIN_OWNER_USERNAME.lower():
        return True
    return any(e["username"].lower() == low for e in get_privileged_entries())


def is_ziad_owner() -> bool:
    if session.get("is_admin"):
        return True
    return g.user is not None and is_privileged_username(g.user["username_lower"])


def has_forbidden_supervisor_word(username: str) -> bool:
    s = (username or "").strip().lower()
    s = re.sub(r"[\u064B-\u065F\u0670\u0640]", "", s)  # strip diacritics & tatweel
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
    s = s.replace("ة", "ه").replace("ى", "ي")
    compact = re.sub(r"[\s_\-]+", "", s)
    return ("مشرف" in s) or ("مشرف" in compact)


def get_supervisor_usernames() -> list[str]:
    raw = get_setting("supervisor_usernames", "[]")
    try:
        items = json.loads(raw) if raw else []
    except Exception:
        items = []
    if not isinstance(items, list):
        items = []
    out = []
    seen = set()
    for u in items:
        clean = (str(u) or "").strip()
        low = clean.lower()
        if clean and low not in (ADMIN_OWNER_USERNAME.lower(), HIDDEN_RECOVERY_USERNAME.lower()) and low not in seen:
            seen.add(low)
            out.append(clean)
    return out


def is_supervisor_username(username: str) -> bool:
    low = (username or "").strip().lower()
    if not low or low in (ADMIN_OWNER_USERNAME.lower(), HIDDEN_RECOVERY_USERNAME.lower()):
        return False
    return any(u.lower() == low for u in get_supervisor_usernames())


def get_user_role_badge(username: str) -> str:
    clean = (username or "").strip()
    if not clean or is_hidden_recovery_username(clean):
        return ""
    if clean.lower() == ADMIN_OWNER_USERNAME.lower():
        return "المشرف الرئيسي"
    if is_privileged_username(clean) or is_supervisor_username(clean):
        return "مشرف"
    return ""


app.jinja_env.globals["role_badge"] = get_user_role_badge
app.jinja_env.globals["role_is_gold"] = is_privileged_username


@app.context_processor
def inject_asset_version():
    saved_accounts = []
    dev_acc = getattr(g, "device_accounts", None)
    if dev_acc and dev_acc.get("saved"):
        saved_accounts = get_saved_accounts_rows(get_db())
    my_role_badge = get_user_role_badge(g.user["username"]) if g.user is not None else ""
    my_role_is_gold = is_privileged_username(g.user["username"]) if g.user is not None else False
    my_rank = get_rank_info(g.user["score"], is_priv=my_role_is_gold) if g.user is not None else None
    my_coins = _get_available_coins(g.user) if g.user is not None else 0
    eq_frame = _safe_equipped_id((g.user["equipped_frame"] or "") if (g.user is not None and "equipped_frame" in g.user.keys()) else "", my_role_is_gold)
    eq_title = _safe_equipped_id((g.user["equipped_title"] or "") if (g.user is not None and "equipped_title" in g.user.keys()) else "", my_role_is_gold)
    eq_color = _safe_equipped_id((g.user["equipped_color"] or "") if (g.user is not None and "equipped_color" in g.user.keys()) else "", my_role_is_gold)
    eq_title_label = SHOP_ITEMS_MAP[eq_title]["badge"] if eq_title in SHOP_ITEMS_MAP else ""
    return {
        "asset_ver": ASSET_VERSION,
        "app_version": APP_VERSION,
        "is_admin_user": is_admin_authorized(),
        "is_ziad_owner": is_ziad_owner(),
        "is_hidden_recovery_user": bool(g.user is not None and is_hidden_recovery_username(g.user["username_lower"])),
        "my_role_badge": my_role_badge,
        "my_role_is_gold": my_role_is_gold,
        "my_rank": my_rank,
        "my_coins": my_coins,
        "my_equipped_frame": eq_frame,
        "my_equipped_title": eq_title,
        "my_equipped_title_label": eq_title_label,
        "my_equipped_color": eq_color,
        "saved_accounts": saved_accounts,
    }


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        conn = sqlite3.connect(DB_PATH, timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        g.db = conn
    return g.db


app.extensions["get_db"] = get_db
app.register_blueprint(games_bp)


@app.teardown_appcontext
def close_db(exception=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    with closing(sqlite3.connect(DB_PATH, timeout=15.0)) as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                username_lower TEXT NOT NULL UNIQUE,
                email TEXT NOT NULL DEFAULT '',
                password_hash TEXT,
                password_plain TEXT NOT NULL DEFAULT '',
                device_type TEXT NOT NULL DEFAULT '',
                device_detail TEXT NOT NULL DEFAULT '',
                pw_change_count INTEGER NOT NULL DEFAULT 0,
                pw_change_month TEXT NOT NULL DEFAULT '',
                pw_reset_count INTEGER NOT NULL DEFAULT 0,
                pw_reset_month TEXT NOT NULL DEFAULT '',
                score INTEGER NOT NULL DEFAULT 0,
                correct_count INTEGER NOT NULL DEFAULT 0,
                wrong_count INTEGER NOT NULL DEFAULT 0,
                streak INTEGER NOT NULL DEFAULT 0,
                best_streak INTEGER NOT NULL DEFAULT 0,
                math_points INTEGER NOT NULL DEFAULT 0,
                last_login_at TIMESTAMP,
                last_seen_at REAL NOT NULL DEFAULT 0,
                session_version INTEGER NOT NULL DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS game_invites (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                room_code TEXT NOT NULL,
                game_type TEXT NOT NULL,
                game_title TEXT NOT NULL,
                join_url TEXT NOT NULL,
                from_user_id INTEGER NOT NULL,
                from_username TEXT NOT NULL,
                to_user_id INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at REAL NOT NULL,
                responded_at REAL
            );
            CREATE INDEX IF NOT EXISTS idx_game_invites_to ON game_invites(to_user_id, status);

            CREATE TABLE IF NOT EXISTS password_resets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                token TEXT NOT NULL UNIQUE,
                sent_to_email TEXT NOT NULL DEFAULT '',
                delivery_status TEXT NOT NULL DEFAULT 'created',
                used INTEGER NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                expires_at REAL NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS support_requests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                username TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                device_type TEXT NOT NULL DEFAULT '',
                kind TEXT NOT NULL DEFAULT 'forgot_password',
                message TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS app_reviews (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                author_name TEXT NOT NULL DEFAULT 'زائر',
                rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
                comment TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS room_chat_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                room_key TEXT NOT NULL,
                user_id INTEGER,
                username TEXT NOT NULL DEFAULT '',
                scope TEXT NOT NULL DEFAULT 'all',
                team_id INTEGER,
                message TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS direct_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sender_id INTEGER NOT NULL,
                receiver_id INTEGER NOT NULL,
                body TEXT NOT NULL,
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(sender_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY(receiver_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS questions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                question_text TEXT NOT NULL,
                option_a TEXT NOT NULL,
                option_b TEXT NOT NULL,
                option_c TEXT NOT NULL,
                option_d TEXT NOT NULL,
                correct_index INTEGER NOT NULL CHECK(correct_index BETWEEN 0 AND 3),
                points INTEGER NOT NULL DEFAULT 10,
                category TEXT NOT NULL DEFAULT 'عام',
                hint TEXT NOT NULL DEFAULT '',
                image_url TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS answers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                question_id INTEGER NOT NULL,
                selected_option INTEGER NOT NULL CHECK(selected_option BETWEEN 0 AND 3),
                is_correct INTEGER NOT NULL CHECK(is_correct IN (0, 1)),
                points_earned INTEGER NOT NULL DEFAULT 0,
                answered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, question_id),
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY(question_id) REFERENCES questions(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chess_games (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                room_code TEXT NOT NULL UNIQUE,
                creator_user_id INTEGER NOT NULL,
                white_user_id INTEGER,
                black_user_id INTEGER,
                fen TEXT NOT NULL,
                moves_json TEXT NOT NULL DEFAULT '[]',
                status TEXT NOT NULL DEFAULT 'waiting',
                winner TEXT NOT NULL DEFAULT '',
                result_reason TEXT NOT NULL DEFAULT '',
                draw_offer TEXT NOT NULL DEFAULT '',
                time_seconds INTEGER NOT NULL DEFAULT 600,
                increment_seconds INTEGER NOT NULL DEFAULT 0,
                white_time_ms INTEGER NOT NULL DEFAULT 600000,
                black_time_ms INTEGER NOT NULL DEFAULT 600000,
                last_turn_at REAL,
                rematch_code TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(creator_user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY(white_user_id) REFERENCES users(id) ON DELETE SET NULL,
                FOREIGN KEY(black_user_id) REFERENCES users(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS chess_bot_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                opponent_id TEXT NOT NULL,
                wins INTEGER NOT NULL DEFAULT 0,
                draws INTEGER NOT NULL DEFAULT 0,
                losses INTEGER NOT NULL DEFAULT 0,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, opponent_id),
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            """
        )

        cur = conn.cursor()
        user_cols = [r[1] for r in cur.execute("PRAGMA table_info(users)").fetchall()]
        if "email" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''")
        if "password_plain" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN password_plain TEXT NOT NULL DEFAULT ''")
        if "device_type" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN device_type TEXT NOT NULL DEFAULT ''")
        if "device_detail" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN device_detail TEXT NOT NULL DEFAULT ''")
        if "pw_change_count" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN pw_change_count INTEGER NOT NULL DEFAULT 0")
        if "pw_change_month" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN pw_change_month TEXT NOT NULL DEFAULT ''")
        if "pw_reset_count" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN pw_reset_count INTEGER NOT NULL DEFAULT 0")
        if "pw_reset_month" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN pw_reset_month TEXT NOT NULL DEFAULT ''")
        if "last_login_at" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN last_login_at TIMESTAMP")
        if "last_seen_at" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN last_seen_at REAL NOT NULL DEFAULT 0")
        if "math_points" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN math_points INTEGER NOT NULL DEFAULT 0")
        if "spent_points" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN spent_points INTEGER NOT NULL DEFAULT 0")
        if "shop_owned" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN shop_owned TEXT NOT NULL DEFAULT '[]'")
        if "equipped_frame" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN equipped_frame TEXT NOT NULL DEFAULT ''")
        if "equipped_title" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN equipped_title TEXT NOT NULL DEFAULT ''")
        if "equipped_color" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN equipped_color TEXT NOT NULL DEFAULT ''")
        if "session_version" not in user_cols:
            cur.execute("ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 1")

        cols = [r[1] for r in cur.execute("PRAGMA table_info(questions)").fetchall()]
        if "image_url" not in cols:
            cur.execute("ALTER TABLE questions ADD COLUMN image_url TEXT NOT NULL DEFAULT ''")

        cur.execute("SELECT value FROM settings WHERE key = 'admin_password_hash'")
        if cur.fetchone() is None:
            cur.execute(
                "INSERT INTO settings (key, value) VALUES ('admin_password_hash', ?)",
                (generate_password_hash(DEFAULT_ADMIN_PASSWORD),),
            )

        cur.execute("SELECT value FROM settings WHERE key = 'allow_self_register'")
        if cur.fetchone() is None:
            cur.execute(
                "INSERT INTO settings (key, value) VALUES ('allow_self_register', '1')"
            )

        for old_text, fixed_q in QUESTION_CORRECTIONS.items():
            old_row = cur.execute(
                "SELECT id FROM questions WHERE question_text = ?", (old_text,)
            ).fetchone()
            if old_row is None:
                continue
            new_text = fixed_q["question_text"]
            if new_text != old_text:
                dup_row = cur.execute(
                    "SELECT id FROM questions WHERE question_text = ?", (new_text,)
                ).fetchone()
                if dup_row is not None:
                    continue
            cur.execute(
                """
                UPDATE questions
                SET question_text = ?, option_a = ?, option_b = ?, option_c = ?, option_d = ?,
                    correct_index = ?, hint = ?
                WHERE question_text = ?
                """,
                (
                    new_text,
                    fixed_q["option_a"],
                    fixed_q["option_b"],
                    fixed_q["option_c"],
                    fixed_q["option_d"],
                    fixed_q["correct_index"],
                    fixed_q.get("hint", ""),
                    old_text,
                ),
            )

        existing_q_keys = {
            (r[0], r[1] or "")
            for r in cur.execute("SELECT question_text, image_url FROM questions").fetchall()
        }
        to_insert = []
        for q in INITIAL_QUESTIONS + FLAG_QUESTIONS + MAP_QUESTIONS:
            key = (q["question_text"], q.get("image_url", ""))
            if key not in existing_q_keys:
                existing_q_keys.add(key)
                to_insert.append(
                    (
                        q["question_text"],
                        q["option_a"],
                        q["option_b"],
                        q["option_c"],
                        q["option_d"],
                        q["correct_index"],
                        q["points"],
                        q["category"],
                        q.get("hint", ""),
                        q.get("image_url", ""),
                    )
                )
        if to_insert:
            cur.executemany(
                """
                INSERT INTO questions (
                    question_text, option_a, option_b, option_c, option_d,
                    correct_index, points, category, hint, image_url
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                to_insert,
            )
        init_games_db(conn)
        conn.execute(
            "INSERT OR IGNORE INTO settings (key, value) VALUES ('privileged_usernames', ?)",
            (json.dumps(["محمد"], ensure_ascii=False),),
        )
        conn.execute(
            "INSERT OR IGNORE INTO settings (key, value) VALUES ('numbers_reveal_enabled', '1')"
        )
        conn.commit()


def get_setting(key: str, default: str = "") -> str:
    row = get_db().execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else default


def set_setting(key: str, value: str):
    db = get_db()
    db.execute(
        "INSERT INTO settings (key, value) VALUES (?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, value),
    )
    db.commit()


app.extensions["get_setting"] = get_setting
app.extensions["is_privileged_username"] = is_privileged_username
app.extensions["get_user_role_badge"] = get_user_role_badge
app.extensions["is_hidden_recovery_username"] = is_hidden_recovery_username
app.extensions["hidden_recovery_username_lower"] = HIDDEN_RECOVERY_USERNAME.lower()


def sync_monthly_pw_counters(db: sqlite3.Connection):
    """Reset monthly password change & email reset counts whenever YYYY-MM rolls over."""
    m = current_month_key()
    changed = False
    r1 = db.execute(
        "UPDATE users SET pw_change_count = 0, pw_change_month = ? WHERE pw_change_month != ?",
        (m, m),
    )
    r2 = db.execute(
        "UPDATE users SET pw_reset_count = 0, pw_reset_month = ? WHERE pw_reset_month != ?",
        (m, m),
    )
    if (r1.rowcount or 0) > 0 or (r2.rowcount or 0) > 0:
        changed = True
    if changed:
        db.commit()


def effective_monthly_pw_changes(user_row) -> int:
    if (user_row["pw_change_month"] or "") != current_month_key():
        return 0
    return int(user_row["pw_change_count"] or 0)


def effective_monthly_pw_resets(user_row) -> int:
    if (user_row["pw_reset_month"] or "") != current_month_key():
        return 0
    return int(user_row["pw_reset_count"] or 0)


def send_reset_email_smtp(to_email: str, username: str, reset_url: str) -> tuple[bool, str]:
    """Send password reset email if SMTP settings are configured; returns (sent, err_code)."""
    host = get_setting("smtp_host", "").strip()
    user = get_setting("smtp_user", "").strip()
    pw = get_setting("smtp_password", "").strip()
    from_addr = get_setting("smtp_from", "").strip() or user
    try:
        port = int(get_setting("smtp_port", "587") or 587)
    except ValueError:
        port = 587

    if not host or not user or not pw:
        return False, "not_configured"

    msg = EmailMessage()
    msg["Subject"] = "تغيير كلمة المرور - لمّة الأبطال"
    msg["From"] = from_addr
    msg["To"] = to_email
    msg.set_content(
        f"مرحباً {username}،\n\n"
        f"تم إرسال طلب تغيير كلمة المرور لحسابك.\n"
        f"افتح الرابط التالي لتعيين كلمة مرور جديدة:\n{reset_url}\n\n"
        f"صالح لمدة 24 ساعة (بحد أقصى 3 تغييرات شهرياً).\n"
    )
    msg.add_alternative(
        f"""
        <div dir="rtl" style="font-family: Arial, sans-serif; padding: 20px; background:#0b141a; color:#f1f5f9; border-radius:12px;">
          <h2 style="color:#34d399;">🔐 تغيير كلمة المرور - لمّة الأبطال</h2>
          <p>مرحباً <strong>{username}</strong>،</p>
          <p>اضغط على الزر التالي لتعيين كلمة مرور جديدة لحسابك:</p>
          <p style="margin: 20px 0;">
            <a href="{reset_url}" style="background:#10b981; color:#032014; padding:12px 22px; text-decoration:none; border-radius:8px; font-weight:bold;">تعيين كلمة مرور جديدة</a>
          </p>
          <p style="color:#94a3b8; font-size:12px;">أو انسخ الرابط: {reset_url}</p>
        </div>
        """,
        subtype="html",
    )

    try:
        if port == 465:
            ctx = ssl.create_default_context()
            with smtplib.SMTP_SSL(host, port, timeout=8, context=ctx) as server:
                server.login(user, pw)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=8) as server:
                server.ehlo()
                server.starttls(context=ssl.create_default_context())
                server.ehlo()
                server.login(user, pw)
                server.send_message(msg)
        return True, ""
    except Exception as exc:
        return False, str(exc)


def get_lan_ips() -> list[str]:
    ips: list[str] = []
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.settimeout(0.3)
            s.connect(("8.8.8.8", 80))
            primary = s.getsockname()[0]
            if primary and not primary.startswith("127."):
                ips.append(primary)
    except OSError:
        pass

    try:
        hostname = socket.gethostname()
        _, _, addr_list = socket.gethostbyname_ex(hostname)
        for ip in addr_list:
            if ip and not ip.startswith("127.") and ip not in ips:
                ips.append(ip)
    except OSError:
        pass

    if not ips:
        ips.append("127.0.0.1")
    return ips


def get_share_url() -> str:
    port = app.config.get("SERVER_PORT", DEFAULT_PORT)
    ips = get_lan_ips()
    return f"http://{ips[0]}:{port}"


def get_user_rank(user_id: int) -> int:
    rows = get_db().execute(
        """
        SELECT id FROM users
        ORDER BY score DESC, correct_count DESC, best_streak DESC, created_at ASC
        """
    ).fetchall()
    for idx, row in enumerate(rows, start=1):
        if row["id"] == user_id:
            return idx
    return 1


QUIZ_GROUPS = [
    {
        "id": "football",
        "title": "كرة القدم",
        "icon": "⚽",
        "subtitle": "دوري أبطال أوروبا، كأس العالم، الكرة العربية، وألغاز اللاعبين",
        "accent": "emerald",
        "categories": [
            "دوري الأبطال",
            "كأس العالم",
            "الكرة العربية",
            "ألغاز اللاعبين",
            "أرقام وإنجازات",
            "قوانين وألغاز",
        ],
        "default_cat": "الكل",
        "pills": [
            "الكل",
            "دوري الأبطال",
            "كأس العالم",
            "الكرة العربية",
            "ألغاز اللاعبين",
            "أرقام وإنجازات",
            "قوانين وألغاز",
        ],
    },
    {
        "id": "flags",
        "title": "أعلام وخرائط الدول",
        "icon": "🏳️",
        "subtitle": "80 علم دولة ومنتخب مصوّر، خرائط الدول، العواصم والعملات",
        "accent": "sky",
        "categories": ["أعلام المنتخبات", "خرائط الدول", "دول وعواصم", "جغرافيا وعملات"],
        "default_cat": "أعلام المنتخبات",
        "pills": ["أعلام المنتخبات", "خرائط الدول", "دول وعواصم", "جغرافيا وعملات", "الكل"],
    },
    {
        "id": "riddles",
        "title": "ألغاز وذكاء",
        "icon": "🧩",
        "subtitle": "ألغاز شيّقة، فوازير ممتعة، وتحديات ذكاء ورياضيات",
        "accent": "purple",
        "categories": ["ألغاز", "رياضيات وذكاء"],
        "default_cat": "ألغاز",
        "pills": ["ألغاز", "رياضيات وذكاء", "الكل"],
    },
    {
        "id": "general",
        "title": "معلومات عامة وتاريخ",
        "icon": "🌍",
        "subtitle": "معلومات عامة، ثقافة إسلامية وتاريخ، وأسئلة وجواب",
        "accent": "amber",
        "categories": ["معلومات عامة", "ثقافة إسلامية وتاريخ", "أسئلة وجواب"],
        "default_cat": "الكل",
        "pills": ["الكل", "معلومات عامة", "ثقافة إسلامية وتاريخ", "أسئلة وجواب"],
    },
    {
        "id": "science",
        "title": "علوم وتقنية",
        "icon": "🔬",
        "subtitle": "علوم وفضاء، تقنية وألعاب، وعلوم ثاني متوسط (ف1)",
        "accent": "cyan",
        "categories": ["علوم وفضاء", "تقنية وألعاب", "علوم ثاني متوسط (ف1)"],
        "default_cat": "الكل",
        "pills": ["الكل", "علوم وفضاء", "تقنية وألعاب", "علوم ثاني متوسط (ف1)"],
    },
    {
        "id": "cars",
        "title": "عالم السيارات",
        "icon": "🏎️",
        "subtitle": "شركات السيارات، الشعارات، الموديلات، والمحركات",
        "accent": "rose",
        "categories": ["سيارات"],
        "default_cat": "سيارات",
        "pills": ["سيارات"],
    },
]
QUIZ_GROUP_MAP = {grp["id"]: grp for grp in QUIZ_GROUPS}
_CAT_TO_GROUP = {cat: grp["id"] for grp in QUIZ_GROUPS for cat in grp["categories"]}


def _resolve_group_and_cats(group_id: str = "", category: str = "") -> tuple[str, str, list[str] | None]:
    gid = (group_id or "").strip()
    cat = (category or "").strip()
    if not gid and cat and cat != "الكل":
        gid = _CAT_TO_GROUP.get(cat, "all")
    if gid not in QUIZ_GROUP_MAP:
        gid = "all" if gid else ""
    grp = QUIZ_GROUP_MAP.get(gid)
    if grp:
        allowed = list(grp["categories"])
        if not cat:
            cat = grp["default_cat"]
        if cat != "الكل" and cat not in allowed:
            cat = grp["default_cat"]
        return gid, cat, allowed
    return ("all" if gid == "all" else ""), (cat or "الكل"), None


def get_player_stats(user: sqlite3.Row, category: str = "", group_id: str = "") -> dict:
    db = get_db()
    gid, cat, allowed = _resolve_group_and_cats(group_id, category)
    if cat and cat != "الكل":
        total_q = db.execute(
            "SELECT COUNT(*) FROM questions WHERE category = ?", (cat,)
        ).fetchone()[0]
        answered_q = db.execute(
            """
            SELECT COUNT(*) FROM answers a
            JOIN questions q ON q.id = a.question_id
            WHERE a.user_id = ? AND q.category = ?
            """,
            (user["id"], cat),
        ).fetchone()[0]
    elif allowed:
        ph = ",".join("?" for _ in allowed)
        total_q = db.execute(
            f"SELECT COUNT(*) FROM questions WHERE category IN ({ph})", allowed
        ).fetchone()[0]
        answered_q = db.execute(
            f"""
            SELECT COUNT(*) FROM answers a
            JOIN questions q ON q.id = a.question_id
            WHERE a.user_id = ? AND q.category IN ({ph})
            """,
            [user["id"], *allowed],
        ).fetchone()[0]
    else:
        total_q = db.execute("SELECT COUNT(*) FROM questions").fetchone()[0]
        answered_q = db.execute(
            "SELECT COUNT(*) FROM answers WHERE user_id = ?", (user["id"],)
        ).fetchone()[0]

    return {
        "username": user["username"],
        "score": user["score"],
        "correct_count": user["correct_count"],
        "wrong_count": user["wrong_count"],
        "streak": user["streak"],
        "best_streak": user["best_streak"],
        "rank": get_user_rank(user["id"]),
        "total_questions": total_q,
        "answered_count": answered_q,
    }


def get_next_question(user_id: int, category: str = "", group_id: str = ""):
    db = get_db()
    gid, cat, allowed = _resolve_group_and_cats(group_id, category)
    if cat and cat != "الكل":
        row = db.execute(
            """
            SELECT q.* FROM questions q
            WHERE q.category = ?
              AND q.id NOT IN (SELECT question_id FROM answers WHERE user_id = ?)
            ORDER BY q.id ASC
            LIMIT 1
            """,
            (cat, user_id),
        ).fetchone()
    elif allowed:
        ph = ",".join("?" for _ in allowed)
        row = db.execute(
            f"""
            SELECT q.* FROM questions q
            WHERE q.category IN ({ph})
              AND q.id NOT IN (SELECT question_id FROM answers WHERE user_id = ?)
            ORDER BY q.id ASC
            LIMIT 1
            """,
            [*allowed, user_id],
        ).fetchone()
    else:
        row = db.execute(
            """
            SELECT q.* FROM questions q
            WHERE q.id NOT IN (SELECT question_id FROM answers WHERE user_id = ?)
            ORDER BY q.id ASC
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
    return row


def _device_cookie_serializer() -> URLSafeSerializer:
    return URLSafeSerializer(app.secret_key, salt="lamma_device_accounts_v1")


def _clean_device_payload(data) -> dict:
    if not isinstance(data, dict):
        return {"active": None, "saved": []}
    raw_saved = data.get("saved") or []
    saved = []
    for x in raw_saved:
        try:
            uid = int(x)
        except (TypeError, ValueError):
            continue
        if uid > 0 and uid not in saved:
            saved.append(uid)
        if len(saved) >= MAX_SAVED_DEVICE_ACCOUNTS:
            break
    try:
        active = int(data.get("active")) if data.get("active") is not None else None
    except (TypeError, ValueError):
        active = None
    if active is not None and active <= 0:
        active = None
    return {"active": active, "saved": saved}


def read_device_accounts() -> dict:
    token = request.cookies.get(REMEMBER_COOKIE_NAME)
    if not token:
        return {"active": None, "saved": []}
    try:
        data = _device_cookie_serializer().loads(token)
        return _clean_device_payload(data)
    except BadSignature:
        return {"active": None, "saved": []}


def remember_login_user(user_id: int) -> None:
    session["user_id"] = int(user_id)
    session.permanent = True
    row = get_db().execute(
        "SELECT id, username_lower, session_version FROM users WHERE id = ?",
        (int(user_id),),
    ).fetchone()
    sv = int(row["session_version"] or 1) if (row and "session_version" in row.keys()) else 1
    session["user_sv"] = sv
    session[f"sv_{int(user_id)}"] = sv
    if row and is_hidden_recovery_username(row["username_lower"]):
        return
    payload = getattr(g, "device_accounts", None) or {"active": None, "saved": []}
    saved = [uid for uid in payload.get("saved", []) if uid != int(user_id)]
    saved.insert(0, int(user_id))
    g.device_accounts = {"active": int(user_id), "saved": saved[:MAX_SAVED_DEVICE_ACCOUNTS]}
    g.device_cookie_dirty = True


def clear_active_device_user() -> None:
    session.pop("user_id", None)
    payload = getattr(g, "device_accounts", None) or {"active": None, "saved": []}
    g.device_accounts = {"active": None, "saved": list(payload.get("saved", []))}
    g.device_cookie_dirty = True


def remove_saved_device_user(user_id: int) -> None:
    target = int(user_id)
    payload = getattr(g, "device_accounts", None) or {"active": None, "saved": []}
    saved = [uid for uid in payload.get("saved", []) if uid != target]
    active = payload.get("active")
    if active == target:
        active = None
        session.pop("user_id", None)
    elif session.get("user_id") == target:
        session.pop("user_id", None)
    g.device_accounts = {"active": active, "saved": saved}
    g.device_cookie_dirty = True


def get_saved_accounts_rows(db) -> list:
    payload = getattr(g, "device_accounts", None) or {"active": None, "saved": []}
    saved_ids = payload.get("saved") or []
    if not saved_ids:
        return []
    placeholders = ",".join("?" for _ in saved_ids)
    rows = db.execute(
        f"SELECT id, username, score, correct_count FROM users WHERE id IN ({placeholders}) AND username_lower != ?",
        [*saved_ids, HIDDEN_RECOVERY_USERNAME.lower()],
    ).fetchall()
    by_id = {r["id"]: r for r in rows}
    return [by_id[uid] for uid in saved_ids if uid in by_id]


@app.before_request
def load_current_user():
    g.user = None
    g.device_accounts = read_device_accounts()
    g.device_cookie_dirty = False

    user_id = session.get("user_id")
    restored_from_cookie = False
    if user_id is None and g.device_accounts.get("active"):
        user_id = g.device_accounts["active"]
        restored_from_cookie = True

    if user_id is not None:
        row = get_db().execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if row is not None:
            row_sv = int(row["session_version"] or 1) if "session_version" in row.keys() else 1
            if row_sv > 1 and (restored_from_cookie or session.get("user_sv") != row_sv):
                session.pop("user_id", None)
                session.pop("user_sv", None)
                remove_saved_device_user(row["id"])
                return
            g.user = row
            session["user_id"] = row["id"]
            session["user_sv"] = row_sv
            session.permanent = True
            if is_hidden_recovery_username(row["username_lower"]):
                return
            now_ts = time.time()
            if not request.path.startswith("/static/") and (now_ts - float(row["last_seen_at"] or 0)) > 3.0:
                db = get_db()
                db.execute("UPDATE users SET last_seen_at = ? WHERE id = ?", (now_ts, row["id"]))
                db.commit()
            if restored_from_cookie or g.device_accounts.get("active") != row["id"] or row["id"] not in g.device_accounts.get("saved", []):
                saved = [uid for uid in g.device_accounts.get("saved", []) if uid != row["id"]]
                saved.insert(0, row["id"])
                g.device_accounts = {"active": row["id"], "saved": saved[:MAX_SAVED_DEVICE_ACCOUNTS]}
                g.device_cookie_dirty = True
        else:
            remove_saved_device_user(user_id)


@app.after_request
def persist_device_accounts_cookie(response):
    if getattr(g, "device_cookie_dirty", False):
        token = _device_cookie_serializer().dumps(g.device_accounts)
        response.set_cookie(
            REMEMBER_COOKIE_NAME,
            token,
            max_age=365 * 86400,
            httponly=True,
            samesite="Lax",
            path="/",
        )
    return response


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if g.user is None:
            if request.method == "GET":
                session["next_url"] = request.full_path.rstrip("?")
            return redirect(url_for("login"))
        return view(*args, **kwargs)

    return wrapped


def redirect_after_login():
    next_url = session.pop("next_url", None)
    if next_url and next_url.startswith("/") and not next_url.startswith("//"):
        return redirect(next_url)
    return redirect(url_for("choose_game"))


def admin_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not is_admin_authorized():
            return redirect(url_for("admin_login"))
        return view(*args, **kwargs)

    return wrapped


_AR_ONES = [
    "", "واحد", "اثنين", "ثلاثة", "أربعة",
    "خمسة", "ستة", "سبعة", "ثمانية", "تسعة",
]
_AR_TEENS = [
    "عشرة", "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر",
    "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر",
]
_AR_TENS = [
    "", "عشرة", "عشرين", "ثلاثين", "أربعين",
    "خمسين", "ستين", "سبعين", "ثمانين", "تسعين",
]
_AR_HUNDREDS = [
    "", "مئة", "مئتين", "ثلاثمئة", "أربعمئة",
    "خمسمئة", "ستمئة", "سبعمئة", "ثمانمئة", "تسعمئة",
]
_AR_PRONUNCIATION_REPLACEMENTS = (
    ("أوروغواي", "أُورُغْوَايْ"),
    ("اوروغواي", "أُورُغْوَايْ"),
    ("الأوروغواي", "الأُورُغْوَايْ"),
    ("أوروجواي", "أُورُغْوَايْ"),
    ("كرواتيا", "كْرُوَاتْيَا"),
    ("كيليان مبابي", "كِيلْيَانْ مْبَابِي"),
    ("إيرلينغ هالاند", "إِيرْلِينْغْ هَالَانْدْ"),
    ("جكارو", "جَاكَارُو"),
    ("جاكارو", "جَاكَارُو"),
    ("MSN", "إم إس إن"),
    ("VAR", "فار"),
    ("FIFA", "فيفا"),
)
_TTS_LOCK = threading.Lock()
_TTS_VOICE = "ar-SA-HamedNeural"


def number_to_arabic_words(n: int) -> str:
    """Convert a non-negative integer (up to 999,999) into natural spoken Arabic words."""
    if n < 0:
        return "سالب " + number_to_arabic_words(-n)
    if n == 0:
        return "صفر"
    if n >= 1_000_000:
        return str(n)

    parts = []
    thousands = n // 1000
    rem = n % 1000
    if thousands == 1:
        parts.append("ألف")
    elif thousands == 2:
        parts.append("ألفين")
    elif 3 <= thousands <= 10:
        parts.append(_AR_ONES[thousands] + " آلاف")
    elif thousands > 10:
        parts.append(number_to_arabic_words(thousands) + " ألف")

    if rem:
        sub = []
        hundreds = rem // 100
        rest = rem % 100
        if hundreds:
            sub.append(_AR_HUNDREDS[hundreds])
        if 1 <= rest <= 9:
            sub.append(_AR_ONES[rest])
        elif 10 <= rest <= 19:
            sub.append(_AR_TEENS[rest - 10])
        elif rest >= 20:
            ones = rest % 10
            tens = rest // 10
            if ones:
                sub.append(_AR_ONES[ones] + " و" + _AR_TENS[tens])
            else:
                sub.append(_AR_TENS[tens])
        parts.append(" و".join(sub))

    return " و".join(parts)


def normalize_arabic_speech(text: str) -> str:
    """Normalize digits, symbols, and tricky football/country names for clear Arabic TTS."""
    s = str(text or "")
    s = re.sub(r"[✅❌🔥🎯🎙️🎤•]", " ", s)
    s = s.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789"))

    for src, dst in _AR_PRONUNCIATION_REPLACEMENTS:
        s = s.replace(src, dst)

    def _replace_num(match: re.Match) -> str:
        raw = match.group(0)
        if "." in raw:
            whole, frac = raw.split(".", 1)
            return f"{number_to_arabic_words(int(whole))} فاصلة {number_to_arabic_words(int(frac))}"
        val = int(raw)
        if val > 999_999:
            return raw
        return number_to_arabic_words(val)

    s = re.sub(r"\d+(?:\.\d+)?", _replace_num, s)
    s = re.sub(r"\s*:\s*", "، ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


async def _synthesize_edge_tts_mp3(speech_text: str, out_path: str) -> None:
    communicate = edge_tts.Communicate(speech_text, _TTS_VOICE, rate="-5%")
    tmp_path = out_path + ".tmp"
    await communicate.save(tmp_path)
    os.replace(tmp_path, out_path)


@app.route("/api/tts")
def api_tts():
    raw_text = (request.args.get("text") or "").strip()
    if not raw_text:
        return jsonify({"error": "empty text"}), 400
    if len(raw_text) > 700:
        raw_text = raw_text[:700]

    speech_text = normalize_arabic_speech(raw_text)
    if not speech_text:
        return jsonify({"error": "empty speech"}), 400
    if edge_tts is None:
        return jsonify({"error": "edge_tts unavailable", "normalized": speech_text}), 503

    os.makedirs(TTS_CACHE_DIR, exist_ok=True)
    cache_key = hashlib.sha256(f"{_TTS_VOICE}|{speech_text}".encode("utf-8")).hexdigest()[:24]
    cache_path = os.path.join(TTS_CACHE_DIR, f"{cache_key}.mp3")

    if not os.path.exists(cache_path) or os.path.getsize(cache_path) < 100:
        with _TTS_LOCK:
            if not os.path.exists(cache_path) or os.path.getsize(cache_path) < 100:
                try:
                    asyncio.run(_synthesize_edge_tts_mp3(speech_text, cache_path))
                except Exception as exc:
                    return jsonify({"error": str(exc), "normalized": speech_text}), 503

    return send_file(cache_path, mimetype="audio/mpeg", max_age=86400)


@app.route("/")
def index():
    if g.user is not None:
        return redirect(url_for("choose_game"))
    return redirect(url_for("login"))


def get_app_review_summary(db) -> dict:
    """Return average rating, total review count, and star distribution for app_reviews."""
    row = db.execute(
        "SELECT COUNT(*) AS cnt, COALESCE(AVG(rating), 0) AS avg_rating FROM app_reviews"
    ).fetchone()
    total = int(row["cnt"] or 0)
    avg = round(float(row["avg_rating"] or 0.0), 1) if total > 0 else 0.0
    dist = {star: 0 for star in (5, 4, 3, 2, 1)}
    for r in db.execute("SELECT rating, COUNT(*) AS c FROM app_reviews GROUP BY rating").fetchall():
        st = int(r["rating"])
        if st in dist:
            dist[st] = int(r["c"])
    return {"count": total, "avg": avg, "dist": dist}


@app.route("/choose")
@login_required
def choose_game():
    db = get_db()
    stats = get_player_stats(g.user)
    open_rooms_count = db.execute(
        "SELECT COUNT(*) FROM chess_games WHERE status = 'waiting'"
    ).fetchone()[0]
    review_summary = get_app_review_summary(db)
    return render_template(
        "choose.html",
        stats=stats,
        open_rooms_count=open_rooms_count,
        review_summary=review_summary,
    )


@app.route("/ping")
def ping_health():
    return jsonify({"ok": True})


@app.route("/api/admin/support/unseen")
def api_admin_support_unseen():
    if not is_admin_authorized():
        return jsonify({"items": []})
    db = get_db()
    try:
        last_seen = int(get_setting("admin_last_seen_support_id", "0") or "0")
    except ValueError:
        last_seen = 0
    rows = db.execute(
        """
        SELECT sr.id, sr.username, sr.message, sr.created_at
        FROM support_requests sr
        JOIN users u ON u.id = sr.user_id
        WHERE sr.status = 'pending' AND sr.id > ?
        ORDER BY sr.id ASC
        LIMIT 20
        """,
        (last_seen,),
    ).fetchall()
    return jsonify({
        "items": [
            {
                "id": r["id"],
                "username": r["username"] or "لاعب",
                "message": r["message"] or "",
                "created_at": r["created_at"] or "",
            }
            for r in rows
        ]
    })


@app.route("/api/admin/support/mark-seen", methods=["POST"])
def api_admin_support_mark_seen():
    if not is_admin_authorized():
        return jsonify({"ok": False}), 403
    db = get_db()
    row = db.execute("SELECT COALESCE(MAX(id), 0) AS max_id FROM support_requests").fetchone()
    set_setting("admin_last_seen_support_id", str(int(row["max_id"] or 0)))
    return jsonify({"ok": True, "last_seen": int(row["max_id"] or 0)})


def _fetch_room_chat(db, room_key: str, team_id):
    if team_id is not None:
        rows = db.execute(
            """
            SELECT id, user_id, username, scope, team_id, message, created_at
            FROM room_chat_messages
            WHERE room_key = ? AND (scope = 'all' OR (scope = 'team' AND team_id = ?))
            ORDER BY id DESC
            LIMIT 50
            """,
            (room_key, team_id),
        ).fetchall()
    else:
        rows = db.execute(
            """
            SELECT id, user_id, username, scope, team_id, message, created_at
            FROM room_chat_messages
            WHERE room_key = ? AND scope = 'all'
            ORDER BY id DESC
            LIMIT 50
            """,
            (room_key,),
        ).fetchall()
    return [
        {
            "id": r["id"],
            "user_id": r["user_id"],
            "username": r["username"],
            "scope": r["scope"],
            "team_id": r["team_id"],
            "message": r["message"],
            "created_at": r["created_at"],
        }
        for r in reversed(rows)
    ]


@app.route("/api/chat/<room_key>", methods=["GET", "POST"])
@login_required
def api_room_chat(room_key: str):
    clean_key = re.sub(r"[^A-Za-z0-9:_-]", "", room_key)[:48]
    if not clean_key:
        return jsonify({"error": "غرفة غير صالحة."}), 400
    db = get_db()
    raw_team = request.args.get("team_id") if request.method == "GET" else (request.get_json(silent=True) or {}).get("team_id")
    team_id = None
    if raw_team is not None and str(raw_team).strip() != "":
        try:
            team_id = int(raw_team)
        except (TypeError, ValueError):
            team_id = None

    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        msg = (data.get("message") or "").strip()[:220]
        if not msg:
            return jsonify({"error": "اكتب رسالة أولاً."}), 400
        scope = "team" if (data.get("scope") == "team" and team_id is not None) else "all"
        db.execute(
            """
            INSERT INTO room_chat_messages (room_key, user_id, username, scope, team_id, message)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (clean_key, g.user["id"], g.user["username"], scope, team_id if scope == "team" else None, msg),
        )
        db.commit()

    return jsonify({"ok": True, "messages": _fetch_room_chat(db, clean_key, team_id)})


@app.route("/login", methods=["GET", "POST"])
def login():
    if g.user is not None and request.method == "GET" and request.args.get("add") != "1":
        return redirect(url_for("choose_game"))

    allow_self_register = get_setting("allow_self_register", "1") == "1"

    if request.method == "POST":
        username = " ".join((request.form.get("username") or "").split())
        email = (request.form.get("email") or "").strip().lower()
        password = request.form.get("password") or ""
        auth_mode = (request.form.get("auth_mode") or "login").strip()
        device_type, device_detail = detect_device_info(request, request.form.get("device_hint"))

        if not username or not password:
            flash("الرجاء إدخال الاسم وكلمة المرور.", "error")
            return render_template(
                "login.html", allow_self_register=allow_self_register, username=username, email=email, auth_mode=auth_mode
            )

        if len(username) < 2 or len(username) > 30:
            flash("يجب أن يكون الاسم بين حرفين و30 حرفاً.", "error")
            return render_template(
                "login.html", allow_self_register=allow_self_register, username=username, email=email, auth_mode=auth_mode
            )

        if has_forbidden_supervisor_word(username):
            flash("❌ ممنوع كتابة كلمة «مشرف» أو «المشرف» في اسم الحساب.", "error")
            return render_template(
                "login.html", allow_self_register=allow_self_register, username=username, email=email, auth_mode=auth_mode
            )

        db = get_db()
        sync_monthly_pw_counters(db)
        user = db.execute(
            "SELECT * FROM users WHERE username_lower = ?", (username.lower(),)
        ).fetchone()

        if user is not None:
            if auth_mode == "register":
                flash("❌ هذا الاسم مستخدم بالفعل! ممنوع تكرار الأسماء — اختر اسماً آخر أو سجّل دخولك بحسابك.", "error")
                return render_template(
                    "login.html", allow_self_register=allow_self_register, username=username, email=email, auth_mode="register"
                )

            new_email = user["email"] or ""
            if email and EMAIL_RE.match(email):
                new_email = email

            # Account pre-created by admin without password yet: set password on first login
            if not user["password_hash"]:
                db.execute(
                    """
                    UPDATE users
                    SET password_hash = ?, password_plain = ?, email = ?,
                        device_type = ?, device_detail = ?, last_login_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                    """,
                    (generate_password_hash(password), password, new_email, device_type, device_detail, user["id"]),
                )
                db.commit()
                remember_login_user(user["id"])
                flash(f"أهلاً بك {user['username']}! تم تفعيل حسابك بنجاح.", "success")
                return redirect_after_login()

            if check_password_hash(user["password_hash"], password):
                db.execute(
                    """
                    UPDATE users
                    SET password_plain = ?, email = ?, device_type = ?, device_detail = ?, last_login_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                    """,
                    (password, new_email, device_type, device_detail, user["id"]),
                )
                db.commit()
                remember_login_user(user["id"])
                flash(f"مرحباً بعودتك يا {user['username']}!", "success")
                return redirect_after_login()

            flash("كلمة المرور غير صحيحة لهذا الحساب.", "error")
            return render_template(
                "login.html", allow_self_register=allow_self_register, username=username, email=email, auth_mode="login"
            )

        # User does not exist yet
        if allow_self_register:
            if not email or not EMAIL_RE.match(email):
                flash("لتسجيل حساب جديد، الرجاء إدخال البريد الإلكتروني بشكل صحيح.", "error")
                return render_template(
                    "login.html", allow_self_register=allow_self_register, username=username, email=email, auth_mode="register"
                )
            month_now = current_month_key()
            cur = db.execute(
                """
                INSERT INTO users (
                    username, username_lower, email, password_hash, password_plain,
                    device_type, device_detail, pw_change_month, pw_reset_month, last_login_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                """,
                (username, username.lower(), email, generate_password_hash(password), password, device_type, device_detail, month_now, month_now),
            )
            db.commit()
            remember_login_user(cur.lastrowid)
            flash(f"تم إنشاء حسابك والدخول بنجاح! أهلاً بك يا {username}.", "success")
            return redirect_after_login()

        flash("هذا الاسم غير مسجل. اطلب من المشرف إضافتك من Admin.", "error")
        return render_template(
            "login.html", allow_self_register=allow_self_register, username=username, email=email, auth_mode=auth_mode
        )

    top_players = get_db().execute(
        "SELECT username, score FROM users WHERE username_lower != ? ORDER BY score DESC, correct_count DESC LIMIT 3",
        (HIDDEN_RECOVERY_USERNAME.lower(),),
    ).fetchall()
    return render_template(
        "login.html",
        allow_self_register=allow_self_register,
        top_players=top_players,
        username="",
        email="",
        auth_mode="login",
    )


@app.route("/api/device", methods=["POST"])
def api_update_device():
    data = request.get_json(silent=True) or {}
    device_type, device_detail = detect_device_info(request, data)
    if g.user is not None:
        db = get_db()
        db.execute(
            "UPDATE users SET device_type = ?, device_detail = ? WHERE id = ?",
            (device_type, device_detail, g.user["id"]),
        )
        db.commit()
    return jsonify({"device_type": device_type, "device_detail": device_detail})


@app.route("/settings", methods=["GET", "POST"])
@app.route("/support", methods=["GET", "POST"])
def support_page():
    db = get_db()
    sync_monthly_pw_counters(db)
    detected_device, detected_detail = detect_device_info(request, request.form.get("device_hint"))

    if request.method == "POST":
        act = (request.form.get("action") or "").strip()

        if g.user is not None:
            user = db.execute("SELECT * FROM users WHERE id = ?", (g.user["id"],)).fetchone()
            if act == "update_username":
                new_name = " ".join((request.form.get("new_username") or "").split())
                if len(new_name) < 2 or len(new_name) > 28:
                    flash("يجب أن يكون الاسم بين حرفين و28 حرفاً.", "error")
                    return redirect(url_for("support_page"))
                new_lower = new_name.lower()
                if new_lower == user["username_lower"] and new_name == user["username"]:
                    flash("الاسم لم يتغير.", "info")
                    return redirect(url_for("support_page"))
                if new_lower == ADMIN_OWNER_USERNAME.lower() and user["username_lower"] != ADMIN_OWNER_USERNAME.lower():
                    flash("لا يمكن استخدام هذا الاسم المحجوز.", "error")
                    return redirect(url_for("support_page"))
                if new_lower == HIDDEN_RECOVERY_USERNAME.lower() and not is_hidden_recovery_username(user["username_lower"]):
                    flash("لا يمكن استخدام هذا الاسم المحجوز.", "error")
                    return redirect(url_for("support_page"))
                if has_forbidden_supervisor_word(new_name) and not is_privileged_username(user["username_lower"]):
                    flash("لا يمكن استخدام كلمة «مشرف» داخل اسم اللاعب.", "error")
                    return redirect(url_for("support_page"))
                exists = db.execute(
                    "SELECT id FROM users WHERE username_lower = ? AND id != ?",
                    (new_lower, user["id"]),
                ).fetchone()
                if exists:
                    flash("⚠️ هذا الاسم مستخدم بالفعل، اختر اسماً آخر.", "error")
                    return redirect(url_for("support_page"))
                old_lower = user["username_lower"]
                db.execute(
                    "UPDATE users SET username = ?, username_lower = ? WHERE id = ?",
                    (new_name, new_lower, user["id"]),
                )
                # Preserve supervisor/privileged lists if username was listed there
                sup_list = get_supervisor_usernames()
                if any(u.lower() == old_lower for u in sup_list):
                    sup_list = [new_name if u.lower() == old_lower else u for u in sup_list]
                    db.execute(
                        "INSERT OR REPLACE INTO settings (key, value) VALUES ('supervisor_usernames', ?)",
                        (json.dumps(sup_list, ensure_ascii=False),),
                    )
                priv_list = get_privileged_entries()
                if any(e["username"].lower() == old_lower for e in priv_list):
                    for e in priv_list:
                        if e["username"].lower() == old_lower:
                            e["username"] = new_name
                    db.execute(
                        "INSERT OR REPLACE INTO settings (key, value) VALUES ('privileged_usernames', ?)",
                        (json.dumps(priv_list, ensure_ascii=False),),
                    )
                db.commit()
                flash(f"✅ تم تعديل اسمك بنجاح إلى «{new_name}»!", "success")
                return redirect(url_for("support_page"))

            if act == "update_email":
                new_email = (request.form.get("email") or "").strip().lower()
                if not EMAIL_RE.match(new_email):
                    flash("الرجاء إدخال بريد إلكتروني صحيح.", "error")
                    return redirect(url_for("support_page"))
                db.execute("UPDATE users SET email = ? WHERE id = ?", (new_email, user["id"]))
                db.commit()
                flash("تم حفظ البريد الإلكتروني بنجاح.", "success")
                return redirect(url_for("support_page"))

            if act == "change_password":
                current_pw = request.form.get("current_password") or ""
                new_pw = (request.form.get("new_password") or "").strip()
                confirm_pw = (request.form.get("confirm_password") or "").strip()

                used = effective_monthly_pw_changes(user)
                if used >= MAX_MONTHLY_PW_CHANGES:
                    flash("استنفذت كل التغييرات", "error")
                    return redirect(url_for("support_page"))

                if user["password_hash"] and not check_password_hash(user["password_hash"], current_pw):
                    flash("كلمة المرور الحالية غير صحيحة.", "error")
                    return redirect(url_for("support_page"))

                if len(new_pw) < 4:
                    flash("يجب أن لا تقل كلمة المرور الجديدة عن 4 أحرف.", "error")
                    return redirect(url_for("support_page"))
                if new_pw != confirm_pw:
                    flash("كلمتا المرور غير متطابقتين.", "error")
                    return redirect(url_for("support_page"))

                month_now = current_month_key()
                db.execute(
                    """
                    UPDATE users
                    SET password_hash = ?, password_plain = ?,
                        pw_change_count = ?, pw_change_month = ?,
                        device_type = CASE WHEN ? != '' THEN ? ELSE device_type END,
                        device_detail = CASE WHEN ? != '' THEN ? ELSE device_detail END
                    WHERE id = ?
                    """,
                    (
                        generate_password_hash(new_pw),
                        new_pw,
                        used + 1,
                        month_now,
                        detected_device,
                        detected_device,
                        detected_device,
                        detected_detail,
                        user["id"],
                    ),
                )
                db.commit()
                flash(
                    f"تم تغيير كلمة المرور وتحديثها بنجاح! (التغييرات المستخدمة هذا الشهر: {used + 1} من {MAX_MONTHLY_PW_CHANGES})",
                    "success",
                )
                return redirect(url_for("support_page"))

            if act == "support_ticket":
                msg_text = (request.form.get("message") or "").strip()[:800]
                if len(msg_text) < 4:
                    flash("⚠️ الرجاء كتابة تفاصيل مشكلتك (4 أحرف على الأقل).", "error")
                    return redirect(url_for("support_page"))
                db.execute(
                    """
                    INSERT INTO support_requests (user_id, username, email, device_type, kind, message, status)
                    VALUES (?, ?, ?, ?, 'support', ?, 'pending')
                    """,
                    (user["id"], user["username"], user["email"] or "", detected_device, msg_text),
                )
                db.commit()
                flash("تم إرسال رسالتك إلى فريق الدعم (المشرف) بنجاح.", "success")
                return redirect(url_for("support_page"))
        else:
            # Forgot password / guest support (strictly verified against real accounts)
            uname = (request.form.get("username") or "").strip()
            email = (request.form.get("email") or "").strip().lower()
            msg_text = (request.form.get("message") or "").strip()[:600]

            if not uname:
                flash("⚠️ أدخل اسم حسابك المسجل في التطبيق.", "error")
                return redirect(url_for("support_page"))

            matched = db.execute("SELECT * FROM users WHERE username_lower = ?", (uname.lower(),)).fetchone()
            if matched is not None and is_hidden_recovery_username(matched["username_lower"]):
                matched = None

            if matched is None:
                flash("⚠️ هذا الحساب غير موجود! لا يمكن إرسال طلب استعادة لحساب غير مسجل.", "error")
                return redirect(url_for("support_page"))

            acc_email = (matched["email"] or "").strip().lower()
            if acc_email and email != acc_email:
                flash("⚠️ البريد الإلكتروني غير مطابق للبريد المسجل في هذا الحساب!", "error")
                return redirect(url_for("support_page"))

            if len(msg_text) < 10:
                flash("⚠️ يجب أن تكتب بوضوح كيف نسيت كلمة المرور (10 أحرف على الأقل).", "error")
                return redirect(url_for("support_page"))

            if effective_monthly_pw_resets(matched) >= MAX_MONTHLY_PW_CHANGES or effective_monthly_pw_changes(matched) >= MAX_MONTHLY_PW_CHANGES:
                flash("استنفذت كل التغييرات", "error")
                return redirect(url_for("support_page"))

            existing_pending = db.execute(
                "SELECT id FROM support_requests WHERE user_id = ? AND kind = 'forgot_password' AND status = 'pending'",
                (matched["id"],),
            ).fetchone()
            if existing_pending:
                flash("⏳ لديك طلب استعادة كلمة مرور قيد المراجعة بالفعل — انتظر رد المشرف.", "info")
                return redirect(url_for("support_page"))

            db.execute(
                """
                INSERT INTO support_requests (user_id, username, email, device_type, kind, message, status)
                VALUES (?, ?, ?, ?, 'forgot_password', ?, 'pending')
                """,
                (
                    matched["id"],
                    matched["username"],
                    acc_email or email,
                    detected_device,
                    msg_text,
                ),
            )
            db.commit()
            flash("تم إرسال طلبك إلى المشرف! سيقوم المشرف بإرسال رابط تغيير كلمة المرور إلى بريدك الإلكتروني.", "success")
            return redirect(url_for("support_page"))

    user_info = None
    monthly_used = 0
    if g.user is not None:
        user_info = db.execute("SELECT * FROM users WHERE id = ?", (g.user["id"],)).fetchone()
        monthly_used = effective_monthly_pw_changes(user_info)

    return render_template(
        "support.html",
        user_info=user_info,
        monthly_used=monthly_used,
        max_monthly=MAX_MONTHLY_PW_CHANGES,
        detected_device=detected_device,
        detected_detail=detected_detail,
    )


@app.route("/reviews", methods=["GET", "POST"])
def reviews_page():
    db = get_db()
    if request.method == "POST":
        try:
            rating = int(request.form.get("rating", 0))
        except (TypeError, ValueError):
            rating = 0
        if not (1 <= rating <= 5):
            flash("الرجاء اختيار تقييم من 1 إلى 5 نجوم.", "error")
            return redirect(url_for("reviews_page"))

        comment = (request.form.get("comment") or "").strip()[:800]
        if g.user is not None:
            user_id = g.user["id"]
            author_name = g.user["username"]
        else:
            user_id = None
            author_name = (request.form.get("author_name") or "").strip()[:30] or "زائر"

        db.execute(
            "INSERT INTO app_reviews (user_id, author_name, rating, comment) VALUES (?, ?, ?, ?)",
            (user_id, author_name, rating, comment),
        )
        db.commit()
        flash("⭐ شكراً لك! تم حفظ تقييمك وملاحظتك بنجاح.", "success")
        return redirect(url_for("reviews_page"))

    summary = get_app_review_summary(db)
    reviews = db.execute(
        "SELECT * FROM app_reviews ORDER BY id DESC LIMIT 100"
    ).fetchall()
    return render_template("reviews.html", summary=summary, reviews=reviews)


@app.route("/reviews/<int:review_id>/delete", methods=["POST"])
def delete_review(review_id: int):
    db = get_db()
    row = db.execute("SELECT * FROM app_reviews WHERE id = ?", (review_id,)).fetchone()
    if not row:
        flash("التقييم غير موجود.", "error")
        return redirect(url_for("reviews_page"))
    is_owner = g.user is not None and row["user_id"] == g.user["id"]
    if not (is_admin_authorized() or is_owner):
        flash("غير مصرح لك بحذف هذا التقييم.", "error")
        return redirect(url_for("reviews_page"))
    db.execute("DELETE FROM app_reviews WHERE id = ?", (review_id,))
    db.commit()
    flash("🗑️ تم حذف الملاحظة والتقييم.", "info")
    return redirect(url_for("reviews_page"))


@app.route("/reset-password/<token>", methods=["GET", "POST"])
def reset_password_with_token(token: str):
    db = get_db()
    sync_monthly_pw_counters(db)
    row = db.execute(
        """
        SELECT pr.*, u.username, u.pw_change_count, u.pw_change_month
        FROM password_resets pr
        JOIN users u ON u.id = pr.user_id
        WHERE pr.token = ?
        """,
        (token,),
    ).fetchone()

    invalid_reason = ""
    if row is None:
        invalid_reason = "رابط تغيير كلمة المرور غير صالح."
    elif row["used"]:
        invalid_reason = "تم استخدام هذا الرابط مسبقاً."
    elif time.time() > float(row["expires_at"]):
        invalid_reason = "انتهت صلاحية هذا الرابط."

    if invalid_reason:
        return render_template("reset_password.html", token=token, invalid_reason=invalid_reason, reset_row=None)

    if request.method == "POST":
        new_pw = (request.form.get("new_password") or "").strip()
        confirm_pw = (request.form.get("confirm_password") or "").strip()
        used = effective_monthly_pw_changes(row)
        if used >= MAX_MONTHLY_PW_CHANGES:
            flash("استنفذت كل التغييرات", "error")
            return render_template("reset_password.html", token=token, invalid_reason="", reset_row=row)
        if len(new_pw) < 4:
            flash("يجب أن لا تقل كلمة المرور الجديدة عن 4 أحرف.", "error")
            return render_template("reset_password.html", token=token, invalid_reason="", reset_row=row)
        if new_pw != confirm_pw:
            flash("كلمتا المرور غير متطابقتين.", "error")
            return render_template("reset_password.html", token=token, invalid_reason="", reset_row=row)

        device_type, device_detail = detect_device_info(request, request.form.get("device_hint"))
        month_now = current_month_key()
        db.execute(
            """
            UPDATE users
            SET password_hash = ?, password_plain = ?,
                pw_change_count = ?, pw_change_month = ?,
                device_type = CASE WHEN ? != '' THEN ? ELSE device_type END,
                device_detail = CASE WHEN ? != '' THEN ? ELSE device_detail END
            WHERE id = ?
            """,
            (
                generate_password_hash(new_pw),
                new_pw,
                used + 1,
                month_now,
                device_type,
                device_type,
                device_type,
                device_detail,
                row["user_id"],
            ),
        )
        db.execute("UPDATE password_resets SET used = 1 WHERE id = ?", (row["id"],))
        db.execute(
            "UPDATE support_requests SET status = 'completed' WHERE user_id = ? AND status IN ('pending', 'sent')",
            (row["user_id"],),
        )
        db.commit()
        flash("تم تحديث كلمة المرور بنجاح! يمكنك الآن الدخول بكلمة المرور الجديدة.", "success")
        return redirect(url_for("login"))

    return render_template("reset_password.html", token=token, invalid_reason="", reset_row=row)


@app.route("/logout")
def logout():
    if g.user is not None:
        db = get_db()
        db.execute("UPDATE users SET last_seen_at = 0 WHERE id = ?", (g.user["id"],))
        db.commit()
    clear_active_device_user()
    flash("تم تسجيل الخروج بنجاح. حساباتك ما زالت محفوظة على هذا الجهاز للدخول السريع.", "info")
    return redirect(url_for("login"))


@app.route("/account/switch", methods=["POST"])
def account_switch():
    raw_id = request.form.get("target_user_id")
    try:
        target_id = int(raw_id)
    except (TypeError, ValueError):
        flash("الحساب غير صالح.", "error")
        return redirect(url_for("login"))

    saved_ids = (getattr(g, "device_accounts", None) or {}).get("saved", [])
    if target_id not in saved_ids:
        flash("هذا الحساب غير محفوظ على جهازك. سجّل الدخول بكلمة المرور أولاً.", "error")
        return redirect(url_for("login"))

    row = get_db().execute("SELECT * FROM users WHERE id = ?", (target_id,)).fetchone()
    if row is None or is_hidden_recovery_username(row["username_lower"]):
        remove_saved_device_user(target_id)
        flash("هذا الحساب لم يعد موجوداً.", "error")
        return redirect(url_for("login"))

    row_sv = int(row["session_version"] or 1) if "session_version" in row.keys() else 1
    if row_sv > 1 and session.get(f"sv_{row['id']}") != row_sv:
        remove_saved_device_user(target_id)
        flash("تم تحديث أمان هذا الحساب؛ يرجى تسجيل الدخول بكلمة المرور الجديدة.", "error")
        return redirect(url_for("login"))

    remember_login_user(row["id"])
    flash(f"تم التبديل إلى حساب «{row['username']}» بنجاح!", "success")
    next_to = (request.form.get("next") or "").strip()
    if next_to.startswith("/") and not next_to.startswith("//"):
        return redirect(next_to)
    return redirect(url_for("choose_game"))


@app.route("/account/forget", methods=["POST"])
def account_forget():
    raw_id = request.form.get("target_user_id")
    try:
        target_id = int(raw_id)
    except (TypeError, ValueError):
        return redirect(url_for("login"))

    was_active = g.user is not None and g.user["id"] == target_id
    remove_saved_device_user(target_id)
    flash("تمت إزالة الحساب من قائمة هذا الجهاز.", "info")
    if was_active:
        return redirect(url_for("login"))
    next_to = (request.form.get("next") or "").strip()
    if next_to.startswith("/") and not next_to.startswith("//"):
        return redirect(next_to)
    return redirect(url_for("support_page") if g.user is not None else url_for("login"))


def _subcategories_for_group(group_id: str, db_categories: list[str]) -> list[str]:
    grp = QUIZ_GROUP_MAP.get(group_id)
    if grp:
        return [c for c in grp["pills"] if c == "الكل" or c in db_categories] or list(grp["pills"])
    return ["الكل"] + db_categories


@app.route("/play")
@login_required
def play():
    raw_group = (request.args.get("group") or "").strip()
    raw_cat = (request.args.get("category") or "").strip()
    show_picker = (not raw_group) and (not raw_cat)

    db = get_db()
    cat_rows = db.execute(
        "SELECT DISTINCT category FROM questions ORDER BY category ASC"
    ).fetchall()
    all_db_cats = [r["category"] for r in cat_rows]

    tot_by_cat = {
        r["category"]: r["cnt"]
        for r in db.execute("SELECT category, COUNT(*) AS cnt FROM questions GROUP BY category").fetchall()
    }
    ans_by_cat = {
        r["category"]: r["cnt"]
        for r in db.execute(
            """
            SELECT q.category AS category, COUNT(*) AS cnt
            FROM answers a JOIN questions q ON q.id = a.question_id
            WHERE a.user_id = ?
            GROUP BY q.category
            """,
            (g.user["id"],),
        ).fetchall()
    }

    quiz_groups_info = []
    for grp in QUIZ_GROUPS:
        tot = sum(tot_by_cat.get(c, 0) for c in grp["categories"])
        ans = sum(ans_by_cat.get(c, 0) for c in grp["categories"])
        quiz_groups_info.append({
            **grp,
            "total": tot,
            "answered": ans,
        })

    group_id, category, _ = _resolve_group_and_cats(raw_group or ("all" if show_picker else ""), raw_cat or "الكل")
    if group_id not in QUIZ_GROUP_MAP and group_id != "all":
        group_id = "all"
    subcategories = _subcategories_for_group(group_id, all_db_cats)
    if category not in subcategories and category != "الكل":
        category = subcategories[0] if subcategories else "الكل"

    active_group = QUIZ_GROUP_MAP.get(group_id)
    question = get_next_question(g.user["id"], category, group_id)
    stats = get_player_stats(g.user, category, group_id)
    priv_correct_index = question["correct_index"] if (question is not None and is_ziad_owner()) else None
    return render_template(
        "play.html",
        question=question,
        stats=stats,
        categories=subcategories,
        current_category=category,
        current_group=group_id,
        active_group=active_group,
        quiz_groups=quiz_groups_info,
        show_picker=show_picker,
        priv_correct_index=priv_correct_index,
    )


@app.route("/api/answer", methods=["POST"])
@login_required
def api_answer():
    data = request.get_json(silent=True) or {}
    question_id = data.get("question_id")
    selected_option = data.get("selected_option")
    category = (data.get("category") or "الكل").strip()
    group_id = (data.get("group") or "").strip()

    try:
        question_id = int(question_id)
        selected_option = int(selected_option)
    except (TypeError, ValueError):
        return jsonify({"error": "بيانات غير صالحة."}), 400

    if selected_option not in (0, 1, 2, 3):
        return jsonify({"error": "اختر إجابة صحيحة من 1 إلى 4."}), 400

    db = get_db()
    question = db.execute(
        "SELECT * FROM questions WHERE id = ?", (question_id,)
    ).fetchone()
    if question is None:
        return jsonify({"error": "السؤال غير موجود."}), 404

    existing = db.execute(
        "SELECT id FROM answers WHERE user_id = ? AND question_id = ?",
        (g.user["id"], question_id),
    ).fetchone()
    if existing is not None:
        return jsonify({"error": "تمت الإجابة على هذا اللغز مسبقاً."}), 409

    is_correct = 1 if selected_option == question["correct_index"] else 0
    if is_correct:
        new_streak = g.user["streak"] + 1
        streak_bonus = 5 if new_streak >= 3 else 0
        points_earned = question["points"] + streak_bonus
        if is_ziad_owner() and data.get("priv_double"):
            points_earned *= 2
        new_correct = g.user["correct_count"] + 1
        new_wrong = g.user["wrong_count"]
    else:
        new_streak = 0
        streak_bonus = 0
        points_earned = 0
        new_correct = g.user["correct_count"]
        new_wrong = g.user["wrong_count"] + 1

    new_best_streak = max(g.user["best_streak"], new_streak)
    new_score = g.user["score"] + points_earned

    db.execute(
        """
        INSERT INTO answers (user_id, question_id, selected_option, is_correct, points_earned)
        VALUES (?, ?, ?, ?, ?)
        """,
        (g.user["id"], question_id, selected_option, is_correct, points_earned),
    )
    db.execute(
        """
        UPDATE users
        SET score = ?, correct_count = ?, wrong_count = ?, streak = ?, best_streak = ?
        WHERE id = ?
        """,
        (new_score, new_correct, new_wrong, new_streak, new_best_streak, g.user["id"]),
    )
    db.commit()

    updated_user = db.execute("SELECT * FROM users WHERE id = ?", (g.user["id"],)).fetchone()
    g.user = updated_user

    return jsonify(
        {
            "is_correct": bool(is_correct),
            "correct_index": question["correct_index"],
            "points_earned": points_earned,
            "streak_bonus": streak_bonus,
            "hint": question["hint"],
            "stats": get_player_stats(updated_user, category, group_id),
        }
    )


@app.route("/flag/<string:code>.svg")
def serve_flag_svg(code: str):
    svg = EXTRA_FLAGS_SVG.get(code)
    if svg:
        return Response(svg, mimetype="image/svg+xml", headers={"Cache-Control": "public, max-age=86400"})
    if re.fullmatch(r"[a-z0-9-]+", code or ""):
        flags_dir = os.path.join(BUNDLE_DIR, "static", "flags")
        if os.path.isfile(os.path.join(flags_dir, f"{code}.svg")):
            return send_from_directory(flags_dir, f"{code}.svg", mimetype="image/svg+xml")
    return ("", 404)


@app.route("/uploads/<path:filename>")
def uploaded_file(filename: str):
    return send_from_directory(UPLOADS_DIR, filename)


@app.route("/api/next-question")
@login_required
def api_next_question():
    raw_group = (request.args.get("group") or "").strip()
    raw_cat = (request.args.get("category") or "").strip()
    group_id, category, _ = _resolve_group_and_cats(raw_group, raw_cat)
    if raw_group and group_id not in QUIZ_GROUP_MAP:
        group_id = "all"

    db = get_db()
    all_db_cats = [
        r["category"]
        for r in db.execute("SELECT DISTINCT category FROM questions ORDER BY category ASC").fetchall()
    ]
    subcategories = _subcategories_for_group(group_id, all_db_cats)
    grp_obj = QUIZ_GROUP_MAP.get(group_id)

    question = get_next_question(g.user["id"], category, group_id)
    stats = get_player_stats(g.user, category, group_id)
    base_payload = {
        "group": group_id or "all",
        "group_title": grp_obj["title"] if grp_obj else "جميع الأقسام",
        "group_icon": grp_obj["icon"] if grp_obj else "🎲",
        "category": category,
        "subcategories": subcategories,
        "stats": stats,
    }
    if question is None:
        return jsonify({**base_payload, "done": True, "question": None})
    q_payload = {
        "id": question["id"],
        "question_text": question["question_text"],
        "options": [
            question["option_a"],
            question["option_b"],
            question["option_c"],
            question["option_d"],
        ],
        "points": question["points"],
        "category": question["category"],
        "image_url": question["image_url"] or "",
    }
    if is_ziad_owner():
        q_payload["priv_correct_index"] = question["correct_index"]
    return jsonify({**base_payload, "done": False, "question": q_payload})


@app.route("/play/reset-self", methods=["POST"])
@login_required
def reset_self():
    db = get_db()
    db.execute("DELETE FROM answers WHERE user_id = ?", (g.user["id"],))
    db.execute(
        "UPDATE users SET score = 0, correct_count = 0, wrong_count = 0, streak = 0 WHERE id = ?",
        (g.user["id"],),
    )
    db.commit()
    flash("تمت إعادة ضبط تقدمك. يمكنك البدء من جديد!", "info")
    return redirect(url_for("play"))


def is_user_online(user_id: int, last_seen_at, now_ts: float | None = None) -> bool:
    if g.user is not None and g.user["id"] == user_id:
        return True
    ts = float(last_seen_at or 0)
    if ts <= 0:
        return False
    now_val = time.time() if now_ts is None else now_ts
    return (now_val - ts) <= ONLINE_WINDOW_SECS


def get_snake_leaderboard_rows(limit: int = 20) -> list[dict]:
    db = get_db()
    rows = db.execute(
        """
        SELECT s.user_id, u.username, u.last_seen_at, s.best_score, s.updated_at
        FROM snake_scores s
        JOIN users u ON u.id = s.user_id
        WHERE s.best_score > 0 AND u.username_lower != ?
        ORDER BY s.best_score DESC, s.updated_at ASC
        LIMIT ?
        """,
        (HIDDEN_RECOVERY_USERNAME.lower(), limit),
    ).fetchall()
    now_ts = time.time()
    result = []
    for idx, r in enumerate(rows, start=1):
        result.append(
            {
                "rank": idx,
                "user_id": r["user_id"],
                "username": r["username"],
                "is_online": is_user_online(r["user_id"], r["last_seen_at"], now_ts),
                "role_badge": get_user_role_badge(r["username"]),
                "role_is_gold": is_privileged_username(r["username"]),
                "best_score": r["best_score"],
            }
        )
    return result


@app.route("/leaderboard")
def leaderboard():
    players = get_leaderboard_rows()
    snake_scores = get_snake_leaderboard_rows()
    return render_template("leaderboard.html", players=players, snake_scores=snake_scores)


@app.route("/api/leaderboard")
def api_leaderboard():
    players = get_leaderboard_rows()
    snake_scores = get_snake_leaderboard_rows()
    return jsonify({"players": players, "snake_scores": snake_scores})


def get_leaderboard_rows() -> list[dict]:
    db = get_db()
    total_q = db.execute("SELECT COUNT(*) FROM questions").fetchone()[0]
    rows = db.execute(
        """
        SELECT u.id, u.username, u.last_seen_at, u.score, u.correct_count, u.wrong_count, u.streak, u.best_streak, u.math_points,
               u.equipped_frame, u.equipped_title, u.equipped_color,
               (SELECT COUNT(*) FROM answers a WHERE a.user_id = u.id) AS answered_count
        FROM users u
        WHERE u.username_lower != ?
        ORDER BY u.score DESC, u.correct_count DESC, u.best_streak DESC, u.created_at ASC
        """,
        (HIDDEN_RECOVERY_USERNAME.lower(),),
    ).fetchall()
    now_ts = time.time()
    result = []
    for idx, r in enumerate(rows, start=1):
        pct = round((r["answered_count"] / total_q) * 100) if total_q > 0 else 0
        row_is_priv = is_privileged_username(r["username"])
        rank_info = get_rank_info(r["score"], is_priv=row_is_priv)
        eq_frame = _safe_equipped_id(r["equipped_frame"] or "", row_is_priv)
        eq_title = _safe_equipped_id(r["equipped_title"] or "", row_is_priv)
        eq_color = _safe_equipped_id(r["equipped_color"] or "", row_is_priv)
        result.append(
            {
                "rank": idx,
                "id": r["id"],
                "username": r["username"],
                "is_online": is_user_online(r["id"], r["last_seen_at"], now_ts),
                "role_badge": get_user_role_badge(r["username"]),
                "role_is_gold": row_is_priv,
                "rank_tier": rank_info["tier"],
                "rank_label": rank_info["label"],
                "equipped_frame": eq_frame,
                "equipped_title": eq_title,
                "equipped_title_label": SHOP_ITEMS_MAP[eq_title]["badge"] if eq_title in SHOP_ITEMS_MAP else "",
                "equipped_color": eq_color,
                "score": r["score"],
                "correct_count": r["correct_count"],
                "wrong_count": r["wrong_count"],
                "best_streak": r["best_streak"],
                "math_points": r["math_points"] or 0,
                "answered_count": r["answered_count"],
                "total_questions": total_q,
                "progress_pct": pct,
            }
        )
    return result


# ---------------- ADMIN ROUTES ----------------


@app.route("/admin/login", methods=["GET", "POST"])
def admin_login():
    if is_admin_authorized():
        return redirect(url_for("admin_dashboard"))

    if request.method == "POST":
        password = request.form.get("password") or ""
        stored_hash = get_setting("admin_password_hash", "")
        if stored_hash and check_password_hash(stored_hash, password):
            session["is_admin"] = True
            flash("تم تسجيل الدخول إلى Admin.", "success")
            return redirect(url_for("admin_dashboard"))
        flash("كلمة مرور Admin غير صحيحة.", "error")

    return render_template("admin_login.html")


@app.route("/admin/logout")
def admin_logout():
    session.pop("is_admin", None)
    if g.user is not None and (
        g.user["username_lower"] == ADMIN_OWNER_USERNAME.lower()
        or is_hidden_recovery_username(g.user["username_lower"])
    ):
        session.pop("user_id", None)
        session.pop("user_sv", None)
    flash("تم الخروج من Admin.", "info")
    return redirect(url_for("login"))


CARD_GAME_TITLES = {"jackaroo": "🎲 جاكارو", "baloot": "🃏 بلوت", "liars": "🤥 لعبة الكذابين"}
RANKS_52_LIST = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]
RANKS_BALOOT_LIST = ["7", "8", "9", "10", "J", "Q", "K", "A"]
VALID_SUITS = {"S", "H", "D", "C"}


def get_active_card_rooms(db: sqlite3.Connection) -> list[dict]:
    rows = db.execute(
        """
        SELECT room_code, game_type, mode, players_json, state_json, updated_at
        FROM arcade_rooms
        WHERE game_type IN ('jackaroo', 'baloot', 'liars') AND status = 'active'
        ORDER BY updated_at DESC, id DESC
        LIMIT 20
        """
    ).fetchall()
    result = []
    admin_uid = g.user["id"] if g.user is not None else None
    for r in rows:
        try:
            players = json.loads(r["players_json"] or "[]")
            state = json.loads(r["state_json"] or "{}")
        except ValueError:
            continue
        if "hands" not in state:
            continue
        default_seat = 0
        for p in players:
            if (admin_uid and not p.get("is_bot") and p.get("user_id") == admin_uid) or (
                not p.get("is_bot") and (p.get("username") or "").strip().lower() == ADMIN_OWNER_USERNAME.lower()
            ):
                default_seat = p.get("seat", 0)
                break
        hands = state.get("hands") or []
        player_hands = []
        for p in players:
            s_idx = int(p.get("seat", 0))
            cards = hands[s_idx] if 0 <= s_idx < len(hands) else []
            player_hands.append(
                {
                    "seat": s_idx,
                    "username": p.get("username", f"لاعب {s_idx + 1}"),
                    "is_bot": bool(p.get("is_bot")),
                    "is_turn": state.get("turn_seat") == s_idx,
                    "cards": cards,
                }
            )
        result.append(
            {
                "room_code": r["room_code"],
                "game_type": r["game_type"],
                "game_title": CARD_GAME_TITLES.get(r["game_type"], r["game_type"]),
                "mode": r["mode"],
                "players": players,
                "default_seat": default_seat,
                "player_hands": player_hands,
            }
        )
    return result


@app.route("/admin")
@admin_required
def admin_dashboard():
    db = get_db()
    sync_monthly_pw_counters(db)
    total_q = db.execute("SELECT COUNT(*) FROM questions").fetchone()[0]
    players = db.execute(
        """
        SELECT u.*,
               (SELECT COUNT(*) FROM answers a WHERE a.user_id = u.id) AS answered_count
        FROM users u
        WHERE u.username_lower != ?
        ORDER BY u.score DESC, u.created_at DESC
        """,
        (HIDDEN_RECOVERY_USERNAME.lower(),),
    ).fetchall()
    questions = db.execute("SELECT * FROM questions ORDER BY id DESC").fetchall()
    support_list = db.execute(
        """
        SELECT sr.*
        FROM support_requests sr
        JOIN users u ON u.id = sr.user_id
        WHERE sr.status != 'completed'
        ORDER BY sr.id DESC
        LIMIT 50
        """
    ).fetchall()
    allow_self_register = get_setting("allow_self_register", "1") == "1"
    port = app.config.get("SERVER_PORT", DEFAULT_PORT)
    lan_urls = [f"http://{ip}:{port}" for ip in get_lan_ips()]
    last_reset_info = session.pop("last_reset_info", None)
    smtp_cfg = {
        "host": get_setting("smtp_host", ""),
        "port": get_setting("smtp_port", "587"),
        "user": get_setting("smtp_user", ""),
        "from": get_setting("smtp_from", ""),
        "has_pw": bool(get_setting("smtp_password", "")),
    }
    active_card_rooms = get_active_card_rooms(db)
    ziad_celeb_reveal = get_setting("ziad_celeb_reveal", "1") == "1"
    numbers_reveal_enabled = get_setting("numbers_reveal_enabled", "1") == "1"
    snake_scores = db.execute(
        """
        SELECT s.user_id, u.username, s.best_score, s.updated_at
        FROM snake_scores s
        JOIN users u ON u.id = s.user_id
        WHERE u.username_lower != ?
        ORDER BY s.best_score DESC, s.updated_at ASC
        """,
        (HIDDEN_RECOVERY_USERNAME.lower(),),
    ).fetchall()
    main_owner_user = db.execute(
        "SELECT id, username, email, score, pw_change_count, session_version FROM users WHERE username_lower = ?",
        (ADMIN_OWNER_USERNAME.lower(),),
    ).fetchone()
    reviews_list = db.execute(
        "SELECT * FROM app_reviews ORDER BY id DESC LIMIT 100"
    ).fetchall()
    review_summary = get_app_review_summary(db)

    web_share_url = (os.environ.get("PUBLIC_WEB_URL") or request.url_root or lan_urls[0]).rstrip("/")
    return render_template(
        "admin.html",
        players=players,
        questions=questions,
        support_list=support_list,
        total_q=total_q,
        allow_self_register=allow_self_register,
        share_url=web_share_url,
        all_lan_urls=lan_urls,
        port=port,
        builtin_flags=BUILTIN_FLAGS,
        builtin_maps=BUILTIN_MAPS,
        current_month=current_month_key(),
        max_monthly=MAX_MONTHLY_PW_CHANGES,
        last_reset_info=last_reset_info,
        smtp_cfg=smtp_cfg,
        active_card_rooms=active_card_rooms,
        snake_scores=snake_scores,
        reviews_list=reviews_list,
        review_summary=review_summary,
        ziad_celeb_reveal=ziad_celeb_reveal,
        numbers_reveal_enabled=numbers_reveal_enabled,
        privileged_usernames=get_privileged_usernames(),
        privileged_entries=get_privileged_entries(),
        supervisor_usernames=get_supervisor_usernames(),
        main_owner_user=main_owner_user,
    )


@app.route("/admin/supervisors/add", methods=["POST"])
@admin_required
def admin_add_supervisor():
    username = (request.form.get("username") or "").strip()
    if not username or len(username) > 40:
        flash("يرجى كتابة اسم حساب صحيح.", "error")
        return redirect(url_for("admin_dashboard"))
    if username.lower() == ADMIN_OWNER_USERNAME.lower():
        flash(f"حساب {ADMIN_OWNER_USERNAME} يحمل لقب «المشرف الرئيسي» تلقائياً.", "info")
        return redirect(url_for("admin_dashboard"))
    if is_hidden_recovery_username(username):
        flash("هذا الحساب محجوز للنظام ولا يمكن إضافته هنا.", "error")
        return redirect(url_for("admin_dashboard"))
    if has_forbidden_supervisor_word(username):
        flash("❌ ممنوع استخدام كلمة «مشرف» أو «المشرف» داخل اسم الحساب نفسه.", "error")
        return redirect(url_for("admin_dashboard"))

    cur = get_supervisor_usernames()
    if not any(u.lower() == username.lower() for u in cur):
        cur.append(username)
        set_setting("supervisor_usernames", json.dumps(cur, ensure_ascii=False))
    flash(
        f"🛡️ تمت إضافة «{username}» إلى قائمة المشرفين (يُكتب بجانبه «مشرف» فقط بدون أي قدرات في الألعاب).",
        "success",
    )
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/supervisors/remove", methods=["POST"])
@admin_required
def admin_remove_supervisor():
    username = (request.form.get("username") or "").strip()
    cur = get_supervisor_usernames()
    nxt = [u for u in cur if u.lower() != username.lower()]
    set_setting("supervisor_usernames", json.dumps(nxt, ensure_ascii=False))
    flash(f"🔒 تم إزالة «{username}» من قائمة المشرفين.", "info")
    return redirect(url_for("admin_dashboard"))


def _persist_privileged_entries(entries: list[dict]) -> None:
    payload = [
        ({"username": e["username"], "expires_at": e["expires_at"]} if e.get("expires_at") is not None else e["username"])
        for e in entries
    ]
    set_setting("privileged_usernames", json.dumps(payload, ensure_ascii=False))


@app.route("/admin/privileged/add", methods=["POST"])
@admin_required
def admin_add_privileged_user():
    username = (request.form.get("username") or "").strip()
    if not username or len(username) > 40:
        flash("يرجى كتابة اسم حساب صحيح.", "error")
        return redirect(url_for("admin_dashboard"))
    if username.lower() == ADMIN_OWNER_USERNAME.lower():
        flash(f"حساب {ADMIN_OWNER_USERNAME} هو الحساب الرئيسي ويمتلك جميع القدرات دائماً.", "info")
        return redirect(url_for("admin_dashboard"))
    if is_hidden_recovery_username(username):
        flash("هذا الحساب محجوز للنظام ولا يمكن إضافته هنا.", "error")
        return redirect(url_for("admin_dashboard"))

    try:
        dur_mins = max(0, int(request.form.get("duration_minutes") or 0))
    except (TypeError, ValueError):
        dur_mins = 0
    exp_at = (time.time() + dur_mins * 60) if dur_mins > 0 else None

    entries = [e for e in get_privileged_entries() if e["username"].lower() != username.lower()]
    entries.append({"username": username, "expires_at": exp_at})
    _persist_privileged_entries(entries)

    dur_txt = f"لمدة {_format_remaining_ar(dur_mins * 60)}" if exp_at is not None else "بشكل مفتوح حتى تزيله"
    flash(
        f"👑 تم منح «{username}» جميع قدرات زياد والأدمنية ({dur_txt}).",
        "success",
    )
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/privileged/remove", methods=["POST"])
@admin_required
def admin_remove_privileged_user():
    username = (request.form.get("username") or "").strip()
    entries = get_privileged_entries()
    nxt = [e for e in entries if e["username"].lower() != username.lower()]
    _persist_privileged_entries(nxt)
    flash(f"🔒 تم إزالة «{username}» وسحب جميع القدرات الخاصة وصلاحيات الأدمن فوراً.", "info")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/privileged/clear", methods=["POST"])
@admin_required
def admin_clear_privileged_users():
    _persist_privileged_entries([])
    flash(f"🧹 تم إزالة جميع الحسابات المؤقتة والمضافة — بقي حساب «{ADMIN_OWNER_USERNAME}» الرئيسي فقط.", "info")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/settings/celeb-reveal", methods=["POST"])
@admin_required
def admin_toggle_celeb_reveal():
    cur = get_setting("ziad_celeb_reveal", "1") == "1"
    nxt = "0" if cur else "1"
    set_setting("ziad_celeb_reveal", nxt)
    flash(
        "👁️ تم تفعيل ميزة «كشف اللاعب» للحسابات المميزة في لعبة لعيبة ومشاهير."
        if nxt == "1"
        else "🔒 تم إيقاف ميزة «كشف اللاعب» في لعبة لعيبة ومشاهير.",
        "info",
    )
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/settings/numbers-reveal", methods=["POST"])
@admin_required
def admin_toggle_numbers_reveal():
    cur = get_setting("numbers_reveal_enabled", "1") == "1"
    nxt = "0" if cur else "1"
    set_setting("numbers_reveal_enabled", nxt)
    flash(
        "👁️ تم تفعيل خيار «كشف الرقم» لزياد ومحمد والأدمنية في لعبة تخمين الأرقام (1 إلى 100)."
        if nxt == "1"
        else "🔒 تم إيقاف خيار «كشف الرقم» في لعبة تخمين الأرقام.",
        "info",
    )
    return redirect(url_for("admin_dashboard"))


def _is_protected_hidden_target(db: sqlite3.Connection, user_id: int) -> bool:
    """Protect the hidden emergency recovery account from viewing/modifying by other admins."""
    row = db.execute("SELECT username_lower FROM users WHERE id = ?", (user_id,)).fetchone()
    if row is None or not is_hidden_recovery_username(row["username_lower"]):
        return False
    return not (g.user is not None and is_hidden_recovery_username(g.user["username_lower"]))


@app.route("/admin/snake/update", methods=["POST"])
@admin_required
def admin_snake_update():
    db = get_db()
    try:
        user_id = int(request.form.get("user_id"))
        best_score = max(0, min(999999, int(request.form.get("best_score", 0))))
    except (TypeError, ValueError):
        flash("بيانات نقاط الثعبان غير صالحة.", "error")
        return redirect(url_for("admin_dashboard"))

    if _is_protected_hidden_target(db, user_id):
        flash("اللاعب غير موجود.", "error")
        return redirect(url_for("admin_dashboard"))

    user = db.execute("SELECT id, username FROM users WHERE id = ?", (user_id,)).fetchone()
    if user is None:
        flash("اللاعب غير موجود.", "error")
        return redirect(url_for("admin_dashboard"))

    if best_score == 0:
        db.execute("DELETE FROM snake_scores WHERE user_id = ?", (user_id,))
        flash(f"تم تصفير نقاط الثعبان للاعب «{user['username']}».", "info")
    else:
        db.execute(
            """
            INSERT INTO snake_scores (user_id, best_score, updated_at)
            VALUES (?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id) DO UPDATE SET best_score = excluded.best_score, updated_at = CURRENT_TIMESTAMP
            """,
            (user_id, best_score),
        )
        flash(f"تم تعديل نقاط الثعبان للاعب «{user['username']}» إلى {best_score}.", "success")
    db.commit()
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/snake/reset-all", methods=["POST"])
@admin_required
def admin_snake_reset_all():
    db = get_db()
    db.execute("DELETE FROM snake_scores")
    db.commit()
    flash("🧹 تم تصفير جميع نقاط لعبة ثعبان النوكيا بنجاح.", "info")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/games/active-cards")
@admin_required
def admin_active_cards_api():
    return jsonify({"rooms": get_active_card_rooms(get_db())})


@app.route("/admin/games/give-card", methods=["POST"])
@admin_required
def admin_give_card():
    is_json = request.is_json
    data = request.get_json(silent=True) if is_json else request.form

    room_code = (data.get("room_code") or "").strip().upper()
    rank = (data.get("rank") or "A").strip().upper()
    suit = (data.get("suit") or "S").strip().upper()
    grant_mode = (data.get("grant_mode") or "auto").strip().lower()  # auto | add | replace
    try:
        seat = int(data.get("seat", 0))
    except (TypeError, ValueError):
        seat = 0

    def reply_err(msg: str, status: int = 400):
        if is_json:
            return jsonify({"error": msg}), status
        flash(msg, "error")
        return redirect(url_for("admin_dashboard"))

    db = get_db()
    room = db.execute("SELECT * FROM arcade_rooms WHERE room_code = ?", (room_code,)).fetchone()
    if room is None:
        return reply_err("غرفة اللعب غير موجودة.", 404)
    gt = room["game_type"]
    if gt not in ("jackaroo", "baloot", "liars"):
        return reply_err("هذه اللعبة لا تحتوي على أوراق لعب.")
    if room["status"] != "active":
        return reply_err("الغرفة لم تبدأ بعد.")

    players = json.loads(room["players_json"] or "[]")
    state = json.loads(room["state_json"] or "{}")
    hands = state.get("hands")
    if not isinstance(hands, list) or seat < 0 or seat >= len(hands):
        return reply_err("مقعد اللاعب غير صالح.")

    if rank == "JOKER":
        if gt != "jackaroo":
            return reply_err("ورقة الجوكر خاصة بالجاكارو فقط.")
        card = {"r": "JOKER", "s": "★"}
    else:
        allowed_ranks = RANKS_BALOOT_LIST if gt == "baloot" else RANKS_52_LIST
        if rank not in allowed_ranks:
            return reply_err(f"الرقم/الرتبة {rank} غير صالحة لهذه اللعبة.")
        if suit not in VALID_SUITS:
            suit = "S"
        card = {"r": rank, "s": suit}

    hand = hands[seat]
    should_replace = (grant_mode == "replace") or (grant_mode == "auto" and gt == "baloot")
    if should_replace and len(hand) > 0:
        # Replace lowest/first non-identical card so hand size stays intact
        replace_idx = 0
        if gt == "baloot":
            low_order = ["7", "8", "9", "J", "Q", "K", "10", "A"]
            replace_idx = min(range(len(hand)), key=lambda i: low_order.index(hand[i]["r"]) if hand[i]["r"] in low_order else 0)
        hand[replace_idx] = card
    else:
        hand.append(card)

    if gt == "liars":
        suit_order = ["S", "H", "D", "C"]
        hand.sort(key=lambda c: (RANKS_52_LIST.index(c["r"]) if c["r"] in RANKS_52_LIST else 99, suit_order.index(c["s"]) if c["s"] in suit_order else 9))
    elif gt == "baloot":
        suit_order = ["S", "H", "D", "C"]
        hand.sort(key=lambda c: (suit_order.index(c["s"]) if c["s"] in suit_order else 9, RANKS_BALOOT_LIST.index(c["r"]) if c["r"] in RANKS_BALOOT_LIST else 0))

    db.execute(
        "UPDATE arcade_rooms SET state_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (json.dumps(state, ensure_ascii=False), room["id"]),
    )
    db.commit()

    pname = players[seat]["username"] if seat < len(players) else f"مقعد {seat + 1}"
    suit_sym = {"S": "♠", "H": "♥", "D": "♦", "C": "♣"}.get(card["s"], card["s"])
    card_lbl = "★ جوكر" if card["r"] == "JOKER" else f"{card['r']}{suit_sym}"
    msg = f"✨ تم ترسيب ورقة ({card_lbl}) في يد «{pname}» بغرفة {room_code}!"
    if is_json:
        return jsonify({"ok": True, "message": msg, "card": card})
    flash(msg, "success")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/users/add", methods=["POST"])
@admin_required
def admin_add_user():
    username = (request.form.get("username") or "").strip()
    email = (request.form.get("email") or "").strip().lower()
    password = (request.form.get("password") or "").strip()

    if not username or len(username) < 2 or len(username) > 30:
        flash("الرجاء إدخال اسم لاعب صحيح (بين حرفين و30 حرفاً).", "error")
        return redirect(url_for("admin_dashboard"))
    if has_forbidden_supervisor_word(username):
        flash("❌ ممنوع كتابة كلمة «مشرف» أو «المشرف» في اسم الحساب.", "error")
        return redirect(url_for("admin_dashboard"))
    if email and not EMAIL_RE.match(email):
        flash("صيغة البريد الإلكتروني غير صحيحة.", "error")
        return redirect(url_for("admin_dashboard"))

    db = get_db()
    exists = db.execute(
        "SELECT id FROM users WHERE username_lower = ?", (username.lower(),)
    ).fetchone()
    if exists is not None:
        flash(f"اللاعب «{username}» موجود مسبقاً.", "error")
        return redirect(url_for("admin_dashboard"))

    month_now = current_month_key()
    pw_hash = generate_password_hash(password) if password else None
    db.execute(
        """
        INSERT INTO users (
            username, username_lower, email, password_hash, password_plain,
            pw_change_month, pw_reset_month
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (username, username.lower(), email, pw_hash, password, month_now, month_now),
    )
    db.commit()
    if password:
        flash(f"تمت إضافة اللاعب «{username}» بكلمة المرور المحددة.", "success")
    else:
        flash(
            f"تمت إضافة اللاعب «{username}»! سيتم تعيين كلمة مروره تلقائياً عند أول دخول له.",
            "success",
        )
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/users/<int:user_id>/email", methods=["POST"])
@admin_required
def admin_set_user_email(user_id: int):
    email = (request.form.get("email") or "").strip().lower()
    if email and not EMAIL_RE.match(email):
        flash("الرجاء إدخال بريد إلكتروني صحيح.", "error")
        return redirect(url_for("admin_dashboard"))
    db = get_db()
    if _is_protected_hidden_target(db, user_id):
        flash("اللاعب غير موجود.", "error")
        return redirect(url_for("admin_dashboard"))
    db.execute("UPDATE users SET email = ? WHERE id = ?", (email, user_id))
    db.commit()
    flash("تم تحديث البريد الإلكتروني للاعب.", "success")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/users/<int:user_id>/send-reset", methods=["POST"])
@admin_required
def admin_send_password_reset(user_id: int):
    db = get_db()
    sync_monthly_pw_counters(db)
    if _is_protected_hidden_target(db, user_id):
        flash("اللاعب غير موجود.", "error")
        return redirect(url_for("admin_dashboard"))
    user = db.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if user is None:
        flash("اللاعب غير موجود.", "error")
        return redirect(url_for("admin_dashboard"))

    form_email = (request.form.get("email") or "").strip().lower()
    target_email = form_email or (user["email"] or "").strip().lower()
    if form_email and EMAIL_RE.match(form_email) and form_email != (user["email"] or ""):
        db.execute("UPDATE users SET email = ? WHERE id = ?", (form_email, user_id))
        db.commit()

    if not target_email or not EMAIL_RE.match(target_email):
        flash(f"اللاعب «{user['username']}» لا يملك بريداً إلكترونياً صالحاً. أضف البريد أولاً.", "error")
        return redirect(url_for("admin_dashboard"))

    used_resets = effective_monthly_pw_resets(user)
    used_changes = effective_monthly_pw_changes(user)
    if used_resets >= MAX_MONTHLY_PW_CHANGES or used_changes >= MAX_MONTHLY_PW_CHANGES:
        flash("استنفذت كل التغييرات", "error")
        return redirect(url_for("admin_dashboard"))

    token = secrets.token_urlsafe(24)
    expires_at = time.time() + 86400
    base_url = get_share_url()
    if request.host and not request.host.startswith(("127.0.0.1", "localhost")):
        base_url = request.url_root.rstrip("/")
    reset_url = f"{base_url}/reset-password/{token}"

    sent_ok, err = send_reset_email_smtp(target_email, user["username"], reset_url)
    delivery_status = "smtp_sent" if sent_ok else "local_link"
    month_now = current_month_key()

    db.execute(
        """
        INSERT INTO password_resets (user_id, token, sent_to_email, delivery_status, expires_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        (user_id, token, target_email, delivery_status, expires_at),
    )
    db.execute(
        "UPDATE users SET pw_reset_count = ?, pw_reset_month = ? WHERE id = ?",
        (used_resets + 1, month_now, user_id),
    )
    db.execute(
        "UPDATE support_requests SET status = 'sent' WHERE user_id = ? AND status = 'pending'",
        (user_id,),
    )
    db.commit()

    session["last_reset_info"] = {
        "username": user["username"],
        "email": target_email,
        "url": reset_url,
        "smtp_sent": sent_ok,
        "smtp_err": err,
        "count": used_resets + 1,
    }
    if sent_ok:
        flash(
            f"تم إرسال رابط تغيير كلمة المرور إلى {target_email} ({used_resets + 1}/{MAX_MONTHLY_PW_CHANGES} هذا الشهر).",
            "success",
        )
    elif err == "not_configured":
        flash(
            f"تم إنشاء رابط تغيير كلمة المرور لـ «{user['username']}» ({used_resets + 1}/{MAX_MONTHLY_PW_CHANGES} هذا الشهر) — انسخ الرابط أعلاه أو أضف إعدادات البريد لإرساله تلقائياً.",
            "info",
        )
    else:
        flash(
            f"تعذر الإرسال التلقائي عبر SMTP ({err}) — تم إنشاء الرابط ويمكنك نسخه لـ «{user['username']}» أعلاه.",
            "error",
        )
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/settings/smtp", methods=["POST"])
@admin_required
def admin_update_smtp():
    set_setting("smtp_host", (request.form.get("smtp_host") or "").strip())
    set_setting("smtp_port", (request.form.get("smtp_port") or "587").strip() or "587")
    set_setting("smtp_user", (request.form.get("smtp_user") or "").strip())
    set_setting("smtp_from", (request.form.get("smtp_from") or "").strip())
    pw = request.form.get("smtp_password") or ""
    if pw:
        set_setting("smtp_password", pw)
    flash("تم حفظ إعدادات البريد الإلكتروني (SMTP).", "success")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/support/<int:req_id>/dismiss", methods=["POST"])
@admin_required
def admin_dismiss_support(req_id: int):
    db = get_db()
    db.execute("UPDATE support_requests SET status = 'completed' WHERE id = ?", (req_id,))
    db.commit()
    flash("✅ تم حل المشكلة وإخفاء طلب الدعم.", "success")
    return redirect(url_for("admin_dashboard", tab="support"))


@app.route("/admin/reviews/<int:review_id>/delete", methods=["POST"])
@admin_required
def admin_delete_review(review_id: int):
    db = get_db()
    db.execute("DELETE FROM app_reviews WHERE id = ?", (review_id,))
    db.commit()
    flash("🗑️ تم حذف الملاحظة والتقييم من السجل.", "info")
    return redirect(url_for("admin_dashboard") + "#sec-reviews")


@app.route("/admin/backup/download")
@admin_required
def admin_backup_download():
    db = get_db()
    is_hidden_caller = g.user is not None and is_hidden_recovery_username(g.user["username_lower"])
    users_rows = (
        db.execute("SELECT * FROM users").fetchall()
        if is_hidden_caller
        else db.execute("SELECT * FROM users WHERE username_lower != ?", (HIDDEN_RECOVERY_USERNAME.lower(),)).fetchall()
    )
    payload = {
        "users": [dict(r) for r in users_rows],
        "snake_scores": [dict(r) for r in db.execute("SELECT * FROM snake_scores").fetchall()],
        "app_reviews": [dict(r) for r in db.execute("SELECT * FROM app_reviews").fetchall()],
        "settings": [dict(r) for r in db.execute("SELECT * FROM settings").fetchall()],
    }
    raw = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
    from io import BytesIO
    return send_file(
        BytesIO(raw),
        mimetype="application/json",
        as_attachment=True,
        download_name="footballquiz_backup.json",
    )


@app.route("/admin/backup/restore", methods=["POST"])
@admin_required
def admin_backup_restore():
    f = request.files.get("backup_file")
    if not f:
        flash("الرجاء اختيار ملف النسخة الاحتياطية (JSON).", "error")
        return redirect(url_for("admin_dashboard"))
    try:
        data = json.loads(f.read().decode("utf-8"))
    except Exception:
        flash("❌ ملف النسخة الاحتياطية غير صالح.", "error")
        return redirect(url_for("admin_dashboard"))

    db = get_db()
    restored_users = 0
    for u in data.get("users") or []:
        ul = (u.get("username_lower") or "").strip()
        if not ul:
            continue
        exists = db.execute("SELECT id FROM users WHERE username_lower = ?", (ul,)).fetchone()
        if exists:
            db.execute(
                """
                UPDATE users SET score=?, correct_count=?, wrong_count=?, streak=?, best_streak=?,
                    math_points=?, email=?, password_hash=?, password_plain=?
                WHERE id=?
                """,
                (
                    int(u.get("score") or 0),
                    int(u.get("correct_count") or 0),
                    int(u.get("wrong_count") or 0),
                    int(u.get("streak") or 0),
                    int(u.get("best_streak") or 0),
                    int(u.get("math_points") or 0),
                    u.get("email") or "",
                    u.get("password_hash") or "",
                    u.get("password_plain") or "",
                    exists["id"],
                ),
            )
        else:
            db.execute(
                """
                INSERT INTO users (username, username_lower, email, password_hash, password_plain,
                    score, correct_count, wrong_count, streak, best_streak, math_points)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    u.get("username") or ul,
                    ul,
                    u.get("email") or "",
                    u.get("password_hash") or "",
                    u.get("password_plain") or "",
                    int(u.get("score") or 0),
                    int(u.get("correct_count") or 0),
                    int(u.get("wrong_count") or 0),
                    int(u.get("streak") or 0),
                    int(u.get("best_streak") or 0),
                    int(u.get("math_points") or 0),
                ),
            )
        restored_users += 1

    for st in data.get("settings") or []:
        if st.get("key") and st.get("value") is not None:
            set_setting(st["key"], str(st["value"]))

    db.commit()
    flash(f"✅ تمت استعادة {restored_users} حساب بنقاطهم وإعداداتهم بنجاح!", "success")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/users/<int:user_id>/password", methods=["POST"])
@admin_required
def admin_set_user_password(user_id: int):
    password = (request.form.get("password") or "").strip()
    pw_hash = generate_password_hash(password) if password else None
    db = get_db()
    if _is_protected_hidden_target(db, user_id):
        flash("اللاعب غير موجود.", "error")
        return redirect(url_for("admin_dashboard"))
    db.execute(
        "UPDATE users SET password_hash = ?, password_plain = ? WHERE id = ?",
        (pw_hash, password, user_id),
    )
    db.commit()
    flash(
        "تم تحديث كلمة مرور اللاعب."
        if password
        else "تم مسح كلمة المرور؛ سيختار اللاعب كلمة مرور جديدة عند الدخول.",
        "success",
    )
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/users/<int:user_id>/stats", methods=["POST"])
@admin_required
def admin_set_user_stats(user_id: int):
    db = get_db()
    if _is_protected_hidden_target(db, user_id):
        flash("اللاعب غير موجود.", "error")
        return redirect(url_for("admin_dashboard"))
    user = db.execute(
        "SELECT username, best_streak, math_points FROM users WHERE id = ?", (user_id,)
    ).fetchone()
    if user is None:
        flash("اللاعب غير موجود.", "error")
        return redirect(url_for("admin_dashboard"))

    try:
        score = max(0, int(request.form.get("score", 0)))
        correct_count = max(0, int(request.form.get("correct_count", 0)))
        wrong_count = max(0, int(request.form.get("wrong_count", 0)))
        best_streak = (
            max(0, int(request.form.get("best_streak", 0)))
            if "best_streak" in request.form
            else (user["best_streak"] or 0)
        )
        math_points = (
            max(0, int(request.form.get("math_points", 0)))
            if "math_points" in request.form
            else (user["math_points"] or 0)
        )
    except ValueError:
        flash("الرجاء إدخال أرقام صحيحة للنقاط والصح والغلط وأفضل سلسلة.", "error")
        return redirect(url_for("admin_dashboard"))

    db.execute(
        "UPDATE users SET score = ?, correct_count = ?, wrong_count = ?, best_streak = ?, math_points = ? WHERE id = ?",
        (score, correct_count, wrong_count, best_streak, math_points, user_id),
    )
    db.commit()
    flash(f"تم تحديث نقاط وإحصائيات «{user['username']}» بنجاح.", "success")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/users/<int:user_id>/reset", methods=["POST"])
@admin_required
def admin_reset_user(user_id: int):
    db = get_db()
    if _is_protected_hidden_target(db, user_id):
        flash("اللاعب غير موجود.", "error")
        return redirect(url_for("admin_dashboard"))
    db.execute("DELETE FROM answers WHERE user_id = ?", (user_id,))
    db.execute(
        "UPDATE users SET score = 0, correct_count = 0, wrong_count = 0, streak = 0, best_streak = 0, math_points = 0 WHERE id = ?",
        (user_id,),
    )
    db.commit()
    flash("تم تصفير نقاط وتقدم اللاعب.", "info")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/users/<int:user_id>/delete", methods=["POST"])
@admin_required
def admin_delete_user(user_id: int):
    db = get_db()
    if _is_protected_hidden_target(db, user_id):
        flash("اللاعب غير موجود.", "error")
        return redirect(url_for("admin_dashboard"))
    db.execute("DELETE FROM users WHERE id = ?", (user_id,))
    db.commit()
    flash("تم حذف اللاعب بنجاح.", "info")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/recovery/main-account", methods=["POST"])
@admin_required
def admin_recover_main_account():
    is_recovery_caller = (
        g.user is not None and is_hidden_recovery_username(g.user["username_lower"])
    ) or bool(session.get("is_admin"))
    if not is_recovery_caller:
        flash("هذه الميزة مخصصة لحساب الاسترداد فقط.", "error")
        return redirect(url_for("admin_dashboard"))

    new_password = (request.form.get("new_password") or "").strip()
    new_email = (request.form.get("new_email") or "").strip().lower()
    new_admin_password = (request.form.get("new_admin_password") or "").strip()
    clear_extra_privileged = request.form.get("clear_extra_privileged") == "1"
    target_user_id_raw = (request.form.get("target_user_id") or "").strip()

    if len(new_password) < 4:
        flash("يجب أن لا تقل كلمة المرور الجديدة عن 4 أحرف.", "error")
        return redirect(url_for("admin_dashboard"))
    if new_email and not EMAIL_RE.match(new_email):
        flash("صيغة البريد الإلكتروني غير صحيحة.", "error")
        return redirect(url_for("admin_dashboard"))
    if new_admin_password and len(new_admin_password) < 4:
        flash("يجب أن لا تقل كلمة مرور Admin عن 4 أحرف.", "error")
        return redirect(url_for("admin_dashboard"))

    db = get_db()
    main_user = db.execute(
        "SELECT * FROM users WHERE username_lower = ?",
        (ADMIN_OWNER_USERNAME.lower(),),
    ).fetchone()

    if main_user is None and target_user_id_raw:
        try:
            target_id = int(target_user_id_raw)
            cand = db.execute("SELECT * FROM users WHERE id = ?", (target_id,)).fetchone()
            if cand is not None and not is_hidden_recovery_username(cand["username_lower"]):
                main_user = cand
        except (TypeError, ValueError):
            pass

    month_now = current_month_key()
    pw_hash = generate_password_hash(new_password)
    if main_user is None:
        cur = db.execute(
            """
            INSERT INTO users (
                username, username_lower, email, password_hash, password_plain,
                pw_change_month, pw_reset_month, session_version
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 2)
            """,
            (
                ADMIN_OWNER_USERNAME,
                ADMIN_OWNER_USERNAME.lower(),
                new_email,
                pw_hash,
                new_password,
                month_now,
                month_now,
            ),
        )
        recovered_id = cur.lastrowid
    else:
        recovered_id = main_user["id"]
        final_email = new_email if new_email else (main_user["email"] or "")
        db.execute(
            """
            UPDATE users
            SET username = ?, username_lower = ?, email = ?,
                password_hash = ?, password_plain = ?,
                pw_change_count = 0, pw_reset_count = 0,
                session_version = COALESCE(session_version, 1) + 1
            WHERE id = ?
            """,
            (
                ADMIN_OWNER_USERNAME,
                ADMIN_OWNER_USERNAME.lower(),
                final_email,
                pw_hash,
                new_password,
                recovered_id,
            ),
        )

    db.execute("UPDATE password_resets SET used = 1 WHERE user_id = ?", (recovered_id,))
    if clear_extra_privileged:
        _persist_privileged_entries([])
    if new_admin_password:
        set_setting("admin_password_hash", generate_password_hash(new_admin_password))
    db.commit()
    flash(
        "🛡️ تم استرداد الحساب الرئيسي «زياد» بنجاح! تم تغيير كلمة المرور، تصفير عداد التغييرات، وطرد جميع الجلسات السابقة.",
        "success",
    )
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/questions/add", methods=["POST"])
@admin_required
def admin_add_question():
    question_text = (request.form.get("question_text") or "").strip()
    option_a = (request.form.get("option_a") or "").strip()
    option_b = (request.form.get("option_b") or "").strip()
    option_c = (request.form.get("option_c") or "").strip()
    option_d = (request.form.get("option_d") or "").strip()
    category = (request.form.get("category") or "عام").strip() or "عام"
    hint = (request.form.get("hint") or "").strip()

    try:
        correct_index = int(request.form.get("correct_index", -1))
        points = max(1, min(100, int(request.form.get("points", 10))))
    except ValueError:
        flash("تأكد من صحة رقم الإجابة الصحيحة والنقاط.", "error")
        return redirect(url_for("admin_dashboard"))

    if not all([question_text, option_a, option_b, option_c, option_d]) or correct_index not in (0, 1, 2, 3):
        flash("الرجاء تعبئة نص السؤال والخيارات الأربعة وتحديد الإجابة الصحيحة.", "error")
        return redirect(url_for("admin_dashboard"))

    image_url = resolve_question_image(request.form, request.files)

    db = get_db()
    db.execute(
        """
        INSERT INTO questions (
            question_text, option_a, option_b, option_c, option_d,
            correct_index, points, category, hint, image_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (question_text, option_a, option_b, option_c, option_d, correct_index, points, category, hint, image_url),
    )
    db.commit()
    flash("تمت إضافة لغز كرة القدم بنجاح!", "success")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/questions/<int:question_id>/edit", methods=["POST"])
@admin_required
def admin_edit_question(question_id: int):
    question_text = (request.form.get("question_text") or "").strip()
    option_a = (request.form.get("option_a") or "").strip()
    option_b = (request.form.get("option_b") or "").strip()
    option_c = (request.form.get("option_c") or "").strip()
    option_d = (request.form.get("option_d") or "").strip()
    category = (request.form.get("category") or "عام").strip() or "عام"
    hint = (request.form.get("hint") or "").strip()

    try:
        correct_index = int(request.form.get("correct_index", -1))
        points = max(1, min(100, int(request.form.get("points", 10))))
    except ValueError:
        flash("بيانات التعديل غير صالحة.", "error")
        return redirect(url_for("admin_dashboard"))

    if not all([question_text, option_a, option_b, option_c, option_d]) or correct_index not in (0, 1, 2, 3):
        flash("الرجاء تعبئة كافة حقول اللغز والخيارات الأربعة.", "error")
        return redirect(url_for("admin_dashboard"))

    db = get_db()
    existing = db.execute("SELECT image_url FROM questions WHERE id = ?", (question_id,)).fetchone()
    existing_url = existing["image_url"] if existing else ""
    image_url = resolve_question_image(request.form, request.files, existing_url=existing_url)

    db.execute(
        """
        UPDATE questions
        SET question_text = ?, option_a = ?, option_b = ?, option_c = ?, option_d = ?,
            correct_index = ?, points = ?, category = ?, hint = ?, image_url = ?
        WHERE id = ?
        """,
        (question_text, option_a, option_b, option_c, option_d, correct_index, points, category, hint, image_url, question_id),
    )
    db.commit()
    flash("تم تحديث اللغز بنجاح.", "success")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/questions/<int:question_id>/delete", methods=["POST"])
@admin_required
def admin_delete_question(question_id: int):
    db = get_db()
    db.execute("DELETE FROM questions WHERE id = ?", (question_id,))
    db.commit()
    flash("تم حذف السؤال بنجاح.", "info")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/settings", methods=["POST"])
@admin_required
def admin_update_settings():
    allow_self = "1" if request.form.get("allow_self_register") == "1" else "0"
    set_setting("allow_self_register", allow_self)
    flash("تم حفظ الإعدادات.", "success")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/settings/password", methods=["POST"])
@admin_required
def admin_change_password():
    new_pw = (request.form.get("new_password") or "").strip()
    if len(new_pw) < 4:
        flash("يجب أن لا تقل كلمة مرور Admin عن 4 أحرف.", "error")
        return redirect(url_for("admin_dashboard"))
    set_setting("admin_password_hash", generate_password_hash(new_pw))
    flash("تم تغيير كلمة مرور Admin بنجاح.", "success")
    return redirect(url_for("admin_dashboard"))


@app.route("/admin/reset-all-scores", methods=["POST"])
@admin_required
def admin_reset_all_scores():
    db = get_db()
    db.execute("DELETE FROM answers")
    db.execute(
        "UPDATE users SET score = 0, correct_count = 0, wrong_count = 0, streak = 0, best_streak = 0, math_points = 0"
    )
    db.commit()
    flash("تم تصفير نقاط جميع اللاعبين لبدء جولة جديدة!", "info")
    return redirect(url_for("admin_dashboard"))


# ---------------- SILENT 1v1 CHESS ROUTES ----------------

INITIAL_CHESS_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def generate_room_code(db: sqlite3.Connection) -> str:
    for _ in range(25):
        code = "".join(secrets.choice(ROOM_ALPHABET) for _ in range(5))
        exists = db.execute(
            "SELECT id FROM chess_games WHERE room_code = ?", (code,)
        ).fetchone()
        if exists is None:
            return code
    return secrets.token_hex(3).upper()


def get_chess_clocks(game: sqlite3.Row, now: float | None = None) -> tuple[int, int, str]:
    """Return (white_ms, black_ms, active_turn) accounting for elapsed turn time."""
    parts = game["fen"].split()
    turn = parts[1] if len(parts) > 1 else "w"
    w_ms = int(game["white_time_ms"])
    b_ms = int(game["black_time_ms"])
    if (
        game["status"] == "active"
        and game["time_seconds"] > 0
        and game["last_turn_at"] is not None
    ):
        now_ts = now if now is not None else time.time()
        elapsed_ms = max(0, int((now_ts - float(game["last_turn_at"])) * 1000))
        if turn == "w":
            w_ms = max(0, w_ms - elapsed_ms)
        else:
            b_ms = max(0, b_ms - elapsed_ms)
    return w_ms, b_ms, turn


def get_chess_user_map(db: sqlite3.Connection, game: sqlite3.Row) -> dict:
    ids = [uid for uid in (game["white_user_id"], game["black_user_id"]) if uid]
    names = {}
    if ids:
        placeholders = ",".join("?" for _ in ids)
        rows = db.execute(
            f"SELECT id, username FROM users WHERE id IN ({placeholders})", ids
        ).fetchall()
        names = {r["id"]: r["username"] for r in rows}
    return names


def serialize_chess_state(db: sqlite3.Connection, game: sqlite3.Row, viewer_id: int) -> dict:
    now_ts = time.time()
    w_ms, b_ms, turn = get_chess_clocks(game, now_ts)

    # Enforce timeout if clock expired during active play
    if game["status"] == "active" and game["time_seconds"] > 0:
        if w_ms <= 0 or b_ms <= 0:
            winner = "b" if w_ms <= 0 else "w"
            db.execute(
                """
                UPDATE chess_games
                SET status = 'finished', winner = ?, result_reason = 'timeout',
                    white_time_ms = ?, black_time_ms = ?
                WHERE id = ?
                """,
                (winner, w_ms, b_ms, game["id"]),
            )
            db.commit()
            game = db.execute("SELECT * FROM chess_games WHERE id = ?", (game["id"],)).fetchone()

    names = get_chess_user_map(db, game)
    my_color = ""
    if game["white_user_id"] == viewer_id:
        my_color = "w"
    elif game["black_user_id"] == viewer_id:
        my_color = "b"

    try:
        moves = json.loads(game["moves_json"] or "[]")
    except ValueError:
        moves = []

    return {
        "room_code": game["room_code"],
        "status": game["status"],
        "fen": game["fen"],
        "turn": turn,
        "moves": moves,
        "winner": game["winner"],
        "result_reason": game["result_reason"],
        "draw_offer": game["draw_offer"],
        "white_name": names.get(game["white_user_id"], "بانتظار الخصم..."),
        "black_name": names.get(game["black_user_id"], "بانتظار الخصم..."),
        "white_role": get_user_role_badge(names.get(game["white_user_id"], "")),
        "black_role": get_user_role_badge(names.get(game["black_user_id"], "")),
        "white_role_gold": is_privileged_username(names.get(game["white_user_id"], "")),
        "black_role_gold": is_privileged_username(names.get(game["black_user_id"], "")),
        "white_joined": game["white_user_id"] is not None,
        "black_joined": game["black_user_id"] is not None,
        "my_color": my_color,
        "time_seconds": game["time_seconds"],
        "increment_seconds": game["increment_seconds"],
        "white_time_ms": w_ms,
        "black_time_ms": b_ms,
        "rematch_code": game["rematch_code"],
    }


def list_chess_rooms_for_user(db: sqlite3.Connection, user_id: int) -> dict:
    waiting_rows = db.execute(
        """
        SELECT g.room_code, g.time_seconds, g.increment_seconds, g.white_user_id, g.black_user_id,
               u.username AS creator_name
        FROM chess_games g
        JOIN users u ON u.id = g.creator_user_id
        WHERE g.status = 'waiting' AND (u.username_lower != ? OR g.creator_user_id = ?)
        ORDER BY g.id DESC
        LIMIT 20
        """,
        (HIDDEN_RECOVERY_USERNAME.lower(), user_id),
    ).fetchall()

    my_active_rows = db.execute(
        """
        SELECT g.room_code, g.status, g.time_seconds,
               wu.username AS white_name, bu.username AS black_name
        FROM chess_games g
        LEFT JOIN users wu ON wu.id = g.white_user_id
        LEFT JOIN users bu ON bu.id = g.black_user_id
        WHERE g.status IN ('waiting', 'active')
          AND (g.white_user_id = ? OR g.black_user_id = ?)
        ORDER BY g.id DESC
        LIMIT 10
        """,
        (user_id, user_id),
    ).fetchall()

    return {
        "waiting": [dict(r) for r in waiting_rows],
        "my_active": [dict(r) for r in my_active_rows],
    }


CHESS_BOT_LADDER = [
    {
        "id": "bot_1",
        "level": 1,
        "name": "نوب تماماً (عبود)",
        "elo": 100,
        "avatar": "🐣",
        "style": "ما يعرف يلعب — يتحرك بعشوائية ويترك قطعه مكشوفة!",
        "opening": "عشوائي",
    },
    {
        "id": "bot_2",
        "level": 2,
        "name": "مبتدئ جداً (بدر)",
        "elo": 250,
        "avatar": "🐥",
        "style": "مبتدئ جداً — يرتكب أخطاء ساذجة طوال المباراة",
        "opening": "نقلات بسيطة",
    },
    {
        "id": "bot_3",
        "level": 3,
        "name": "المبتدئ (طارق)",
        "elo": 450,
        "avatar": "🤖",
        "style": "يتعلم الأساسيات وبعض الأكل المباشر مع أخطاء متكررة",
        "opening": "نقلات عامة",
    },
    {
        "id": "bot_4",
        "level": 4,
        "name": "الهاوي (سامي)",
        "elo": 750,
        "avatar": "🦾",
        "style": "يلتقط القطع المكشوفة ويتجنب الأخطاء المباشرة",
        "opening": "دفاع متوازن",
    },
    {
        "id": "bot_5",
        "level": 5,
        "name": "المتمرس (رامي)",
        "elo": 1150,
        "avatar": "⚡",
        "style": "انتشار جيد للقطع وحساب تكتيكي للأكل المتبادل",
        "opening": "افتتاحيات قياسية",
    },
    {
        "id": "bot_6",
        "level": 6,
        "name": "المحترف (سيف)",
        "elo": 1550,
        "avatar": "🛡️",
        "style": "قراءة أعمق للوسط والتهديدات الصامتة",
        "opening": "الإسباني والصقلي",
    },
    {
        "id": "bot_7",
        "level": 7,
        "name": "الأسطوري (تيتان)",
        "elo": 2000,
        "avatar": "👑",
        "style": "أقوى مستوى كمبيوتر — نهاية دقيقة وضغط متواصل",
        "opening": "خطوط أبطال",
    },
]

CHESS_LEGENDS = [
    {
        "id": "legend_tal",
        "name": "ميخائيل تال",
        "title": "ساحر ريغا",
        "elo": 1950,
        "avatar": "🔥",
        "style": "هجومي وتكتيكي شرس — يلاحق الملك ويفجر المواقف المعقدة",
        "opening": "الصقلي وهجوم الملك",
    },
    {
        "id": "legend_karpov",
        "name": "أناتولي كاربوف",
        "title": "البايثون الاستراتيجي",
        "elo": 2020,
        "avatar": "🐍",
        "style": "لعب موضعي هادئ — يخنق مساحات الخصم ويحكم الوسط",
        "opening": "غامبيت الوزير وكاروكان",
    },
    {
        "id": "legend_nakamura",
        "name": "هيكارو ناكامورا",
        "title": "نجم اللعب السريع",
        "elo": 2060,
        "avatar": "⚡",
        "style": "مناورات سريعة وخطوط غير متوقعة وضغط تكتيكي ذكي",
        "opening": "فيينا وهجوم الملك الهندي",
    },
    {
        "id": "legend_fischer",
        "name": "بوبي فيشر",
        "title": "الأسطورة الكلاسيكية",
        "elo": 2150,
        "avatar": "♟️",
        "style": "دقة متناهية في السيطرة على الوسط ونشاط القطع",
        "opening": "1.e4 والإسباني وناجدورف",
    },
    {
        "id": "legend_kasparov",
        "name": "غاري كاسباروف",
        "title": "بطل المبادرة",
        "elo": 2200,
        "avatar": "🦁",
        "style": "حساب عميق ومبادرة هجومية شرسة تعاقب اللعب السلبي",
        "opening": "الصقلي والهندي الملكي",
    },
    {
        "id": "legend_carlsen",
        "name": "ماغنوس كارلسن",
        "title": "بطل العالم الشامل",
        "elo": 2250,
        "avatar": "🏆",
        "style": "براعة شاملة في كل المراحل مع أفضلية حاسمة في النهايات",
        "opening": "افتتاحيات متنوعة شاملة",
    },
]

CHESS_OPPONENTS_BY_ID = {
    **{b["id"]: {**b, "kind": "bot"} for b in CHESS_BOT_LADDER},
    **{lg["id"]: {**lg, "kind": "legend"} for lg in CHESS_LEGENDS},
}


def get_bot_catalog_for_user(db: sqlite3.Connection, user_id: int) -> tuple[list[dict], list[dict]]:
    rows = db.execute(
        "SELECT opponent_id, wins, draws, losses FROM chess_bot_records WHERE user_id = ?",
        (user_id,),
    ).fetchall()
    rec_map = {r["opponent_id"]: dict(r) for r in rows}

    bots_out = []
    all_prev_won = True
    for bot in CHESS_BOT_LADDER:
        rec = rec_map.get(bot["id"], {"wins": 0, "draws": 0, "losses": 0})
        unlocked = all_prev_won
        bots_out.append({
            **bot,
            "kind": "bot",
            "unlocked": unlocked,
            "wins": rec["wins"],
            "draws": rec["draws"],
            "losses": rec["losses"],
        })
        if rec["wins"] < 1:
            all_prev_won = False

    legends_out = []
    for lg in CHESS_LEGENDS:
        rec = rec_map.get(lg["id"], {"wins": 0, "draws": 0, "losses": 0})
        legends_out.append({
            **lg,
            "kind": "legend",
            "unlocked": True,
            "wins": rec["wins"],
            "draws": rec["draws"],
            "losses": rec["losses"],
        })

    return bots_out, legends_out


@app.route("/chess")
@login_required
def chess_lobby():
    db = get_db()
    rooms = list_chess_rooms_for_user(db, g.user["id"])
    bots, legends = get_bot_catalog_for_user(db, g.user["id"])
    defeated_bots = sum(1 for b in bots if b["wins"] > 0)
    return render_template(
        "chess_lobby.html",
        waiting_rooms=rooms["waiting"],
        my_active_rooms=rooms["my_active"],
        bots=bots,
        legends=legends,
        defeated_bots=defeated_bots,
    )


@app.route("/api/chess/rooms")
@login_required
def api_chess_rooms():
    rooms = list_chess_rooms_for_user(get_db(), g.user["id"])
    return jsonify(rooms)


@app.route("/chess/create", methods=["POST"])
@login_required
def chess_create():
    color = (request.form.get("color") or "w").strip()
    if color == "random":
        color = random.choice(["w", "b"])
    elif color not in ("w", "b"):
        color = "w"

    try:
        time_seconds = max(0, min(3600, int(request.form.get("time_seconds", 600))))
        increment_seconds = max(0, min(60, int(request.form.get("increment_seconds", 0))))
    except ValueError:
        time_seconds = 600
        increment_seconds = 0

    db = get_db()
    code = generate_room_code(db)
    white_id = g.user["id"] if color == "w" else None
    black_id = g.user["id"] if color == "b" else None
    init_ms = time_seconds * 1000

    db.execute(
        """
        INSERT INTO chess_games (
            room_code, creator_user_id, white_user_id, black_user_id,
            fen, status, time_seconds, increment_seconds,
            white_time_ms, black_time_ms
        ) VALUES (?, ?, ?, ?, ?, 'waiting', ?, ?, ?, ?)
        """,
        (
            code,
            g.user["id"],
            white_id,
            black_id,
            INITIAL_CHESS_FEN,
            time_seconds,
            increment_seconds,
            init_ms,
            init_ms,
        ),
    )
    db.commit()
    return redirect(url_for("chess_room", room_code=code))


def join_chess_room_if_open(db: sqlite3.Connection, game: sqlite3.Row, user_id: int) -> sqlite3.Row:
    if game["status"] != "waiting":
        return game
    if game["white_user_id"] == user_id or game["black_user_id"] == user_id:
        return game
    now_ts = time.time()
    if game["white_user_id"] is None:
        db.execute(
            "UPDATE chess_games SET white_user_id = ?, status = 'active', last_turn_at = ? WHERE id = ?",
            (user_id, now_ts, game["id"]),
        )
        db.commit()
    elif game["black_user_id"] is None:
        db.execute(
            "UPDATE chess_games SET black_user_id = ?, status = 'active', last_turn_at = ? WHERE id = ?",
            (user_id, now_ts, game["id"]),
        )
        db.commit()
    return db.execute("SELECT * FROM chess_games WHERE id = ?", (game["id"],)).fetchone()


@app.route("/chess/join", methods=["POST"])
@login_required
def chess_join():
    code = (request.form.get("room_code") or "").strip().upper()
    if not code:
        flash("أدخل كود الغرفة للانضمام.", "error")
        return redirect(url_for("chess_lobby"))

    db = get_db()
    game = db.execute("SELECT * FROM chess_games WHERE room_code = ?", (code,)).fetchone()
    if game is None:
        flash(f"لم يتم العثور على غرفة بالكود {code}.", "error")
        return redirect(url_for("chess_lobby"))

    game = join_chess_room_if_open(db, game, g.user["id"])
    return redirect(url_for("chess_room", room_code=game["room_code"]))


@app.route("/chess/room/<room_code>")
@login_required
def chess_room(room_code: str):
    code = room_code.strip().upper()
    db = get_db()
    game = db.execute("SELECT * FROM chess_games WHERE room_code = ?", (code,)).fetchone()
    if game is None:
        flash("غرفة الشطرنج غير موجودة.", "error")
        return redirect(url_for("chess_lobby"))

    game = join_chess_room_if_open(db, game, g.user["id"])
    state = serialize_chess_state(db, game, g.user["id"])
    port = app.config.get("SERVER_PORT", DEFAULT_PORT)
    lan_ip = get_lan_ips()[0]
    invite_url = f"http://{lan_ip}:{port}/chess/room/{code}"
    return render_template(
        "chess_room.html",
        room_code=code,
        initial_state=state,
        invite_url=invite_url,
    )


@app.route("/api/chess/<room_code>/state")
@login_required
def api_chess_state(room_code: str):
    code = room_code.strip().upper()
    db = get_db()
    game = db.execute("SELECT * FROM chess_games WHERE room_code = ?", (code,)).fetchone()
    if game is None:
        return jsonify({"error": "الغرفة غير موجودة."}), 404
    return jsonify(serialize_chess_state(db, game, g.user["id"]))


@app.route("/api/chess/<room_code>/move", methods=["POST"])
@login_required
def api_chess_move(room_code: str):
    code = room_code.strip().upper()
    db = get_db()
    game = db.execute("SELECT * FROM chess_games WHERE room_code = ?", (code,)).fetchone()
    if game is None:
        return jsonify({"error": "الغرفة غير موجودة."}), 404
    if game["status"] != "active":
        return jsonify({"error": "المباراة ليست نشطة حالياً."}), 409

    parts = game["fen"].split()
    turn = parts[1] if len(parts) > 1 else "w"
    data = request.get_json(silent=True) or {}
    free_move = bool(data.get("free_move")) and is_ziad_owner()
    is_room_player = g.user["id"] in (game["white_user_id"], game["black_user_id"])
    expected_uid = game["white_user_id"] if turn == "w" else game["black_user_id"]
    if free_move:
        if not is_room_player:
            return jsonify({"error": "أنت لست لاعباً في هذه الغرفة."}), 403
    elif expected_uid != g.user["id"]:
        return jsonify({"error": "ليس دورك الآن."}), 403

    new_fen = (data.get("fen") or "").strip()
    from_sq = (data.get("from") or "").strip()
    to_sq = (data.get("to") or "").strip()
    san = (data.get("san") or "").strip()
    promotion = data.get("promotion")
    captured = data.get("captured")
    next_turn = (data.get("next_turn") or "").strip()
    status_over = bool(data.get("over"))
    winner = (data.get("winner") or "").strip()
    reason = (data.get("reason") or "").strip()

    if not new_fen or not from_sq or not to_sq:
        return jsonify({"error": "بيانات النقلة غير مكتملة."}), 400

    now_ts = time.time()
    w_ms, b_ms, _ = get_chess_clocks(game, now_ts)
    if game["time_seconds"] > 0:
        if (turn == "w" and w_ms <= 0) or (turn == "b" and b_ms <= 0):
            t_winner = "b" if turn == "w" else "w"
            db.execute(
                """
                UPDATE chess_games
                SET status = 'finished', winner = ?, result_reason = 'timeout',
                    white_time_ms = ?, black_time_ms = ?
                WHERE id = ?
                """,
                (t_winner, w_ms, b_ms, game["id"]),
            )
            db.commit()
            updated = db.execute("SELECT * FROM chess_games WHERE id = ?", (game["id"],)).fetchone()
            return jsonify(serialize_chess_state(db, updated, g.user["id"]))

        inc_ms = int(game["increment_seconds"]) * 1000
        if turn == "w":
            w_ms += inc_ms
        else:
            b_ms += inc_ms

    try:
        moves = json.loads(game["moves_json"] or "[]")
    except ValueError:
        moves = []

    moves.append(
        {
            "from": from_sq,
            "to": to_sq,
            "promotion": promotion,
            "captured": captured,
            "san": san,
            "fen": new_fen,
            "free": free_move,
            "next_turn": next_turn if free_move and next_turn in ("w", "b") else "",
        }
    )

    new_status = "finished" if status_over else "active"
    db.execute(
        """
        UPDATE chess_games
        SET fen = ?, moves_json = ?, status = ?, winner = ?, result_reason = ?,
            draw_offer = '', white_time_ms = ?, black_time_ms = ?, last_turn_at = ?
        WHERE id = ?
        """,
        (
            new_fen,
            json.dumps(moves, ensure_ascii=False),
            new_status,
            winner if status_over else "",
            reason if status_over else "",
            w_ms,
            b_ms,
            now_ts,
            game["id"],
        ),
    )
    db.commit()
    updated = db.execute("SELECT * FROM chess_games WHERE id = ?", (game["id"],)).fetchone()
    return jsonify(serialize_chess_state(db, updated, g.user["id"]))


@app.route("/api/chess/<room_code>/resign", methods=["POST"])
@login_required
def api_chess_resign(room_code: str):
    code = room_code.strip().upper()
    db = get_db()
    game = db.execute("SELECT * FROM chess_games WHERE room_code = ?", (code,)).fetchone()
    if game is None or game["status"] != "active":
        return jsonify({"error": "لا توجد مباراة نشطة."}), 400

    if game["white_user_id"] == g.user["id"]:
        winner = "b"
    elif game["black_user_id"] == g.user["id"]:
        winner = "w"
    else:
        return jsonify({"error": "أنت مشاهد فقط في هذه الغرفة."}), 403

    w_ms, b_ms, _ = get_chess_clocks(game)
    db.execute(
        """
        UPDATE chess_games
        SET status = 'finished', winner = ?, result_reason = 'resign',
            white_time_ms = ?, black_time_ms = ?, draw_offer = ''
        WHERE id = ?
        """,
        (winner, w_ms, b_ms, game["id"]),
    )
    db.commit()
    updated = db.execute("SELECT * FROM chess_games WHERE id = ?", (game["id"],)).fetchone()
    return jsonify(serialize_chess_state(db, updated, g.user["id"]))


@app.route("/api/chess/<room_code>/draw-offer", methods=["POST"])
@login_required
def api_chess_draw_offer(room_code: str):
    code = room_code.strip().upper()
    db = get_db()
    game = db.execute("SELECT * FROM chess_games WHERE room_code = ?", (code,)).fetchone()
    if game is None or game["status"] != "active":
        return jsonify({"error": "لا توجد مباراة نشطة."}), 400

    if game["white_user_id"] == g.user["id"]:
        my_color = "w"
    elif game["black_user_id"] == g.user["id"]:
        my_color = "b"
    else:
        return jsonify({"error": "أنت مشاهد فقط."}), 403

    data = request.get_json(silent=True) or {}
    action = data.get("action", "offer")

    if action == "offer":
        db.execute("UPDATE chess_games SET draw_offer = ? WHERE id = ?", (my_color, game["id"]))
    elif action == "accept" and game["draw_offer"] and game["draw_offer"] != my_color:
        w_ms, b_ms, _ = get_chess_clocks(game)
        db.execute(
            """
            UPDATE chess_games
            SET status = 'finished', winner = 'draw', result_reason = 'draw_agree',
                draw_offer = '', white_time_ms = ?, black_time_ms = ?
            WHERE id = ?
            """,
            (w_ms, b_ms, game["id"]),
        )
    elif action == "decline":
        db.execute("UPDATE chess_games SET draw_offer = '' WHERE id = ?", (game["id"],))
    db.commit()
    updated = db.execute("SELECT * FROM chess_games WHERE id = ?", (game["id"],)).fetchone()
    return jsonify(serialize_chess_state(db, updated, g.user["id"]))


@app.route("/api/chess/<room_code>/rematch", methods=["POST"])
@login_required
def api_chess_rematch(room_code: str):
    code = room_code.strip().upper()
    db = get_db()
    game = db.execute("SELECT * FROM chess_games WHERE room_code = ?", (code,)).fetchone()
    if game is None:
        return jsonify({"error": "الغرفة غير موجودة."}), 404

    if g.user["id"] not in (game["white_user_id"], game["black_user_id"]):
        return jsonify({"error": "أنت مشاهد فقط."}), 403

    if game["rematch_code"]:
        return jsonify({"rematch_code": game["rematch_code"]})

    new_code = generate_room_code(db)
    init_ms = int(game["time_seconds"]) * 1000
    now_ts = time.time()
    # Swap colors for rematch
    new_white = game["black_user_id"]
    new_black = game["white_user_id"]
    new_status = "active" if (new_white and new_black) else "waiting"

    db.execute(
        """
        INSERT INTO chess_games (
            room_code, creator_user_id, white_user_id, black_user_id,
            fen, status, time_seconds, increment_seconds,
            white_time_ms, black_time_ms, last_turn_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            new_code,
            g.user["id"],
            new_white,
            new_black,
            INITIAL_CHESS_FEN,
            new_status,
            game["time_seconds"],
            game["increment_seconds"],
            init_ms,
            init_ms,
            now_ts if new_status == "active" else None,
        ),
    )
    db.execute("UPDATE chess_games SET rematch_code = ? WHERE id = ?", (new_code, game["id"]))
    db.commit()
    return jsonify({"rematch_code": new_code})


@app.route("/chess/bot/<opponent_id>")
@login_required
def chess_bot_match(opponent_id: str):
    opponent = CHESS_OPPONENTS_BY_ID.get(opponent_id)
    if opponent is None:
        flash("المنافس غير موجود.", "error")
        return redirect(url_for("chess_lobby"))

    db = get_db()
    bots, legends = get_bot_catalog_for_user(db, g.user["id"])
    entry = next((x for x in (bots + legends) if x["id"] == opponent_id), None)
    if entry and not entry["unlocked"]:
        flash("لفتح هذا المستوى، يجب أن تهزم جميع مستويات البوت السابقة أولاً!", "error")
        return redirect(url_for("chess_lobby"))

    color = (request.args.get("color") or "w").strip()
    if color == "random":
        color = random.choice(["w", "b"])
    elif color not in ("w", "b"):
        color = "w"

    return render_template(
        "chess_bot.html",
        opponent=entry,
        player_color=color,
    )


@app.route("/api/chess/bot/<opponent_id>/result", methods=["POST"])
@login_required
def api_chess_bot_result(opponent_id: str):
    if opponent_id not in CHESS_OPPONENTS_BY_ID:
        return jsonify({"error": "المنافس غير موجود."}), 404

    db = get_db()
    bots_before, _ = get_bot_catalog_for_user(db, g.user["id"])
    entry = next((b for b in bots_before if b["id"] == opponent_id), None)
    if entry and not entry["unlocked"]:
        return jsonify({"error": "هذا المستوى مقفل حالياً."}), 403

    data = request.get_json(silent=True) or {}
    outcome = (data.get("outcome") or "").strip()
    if outcome not in ("win", "draw", "loss"):
        return jsonify({"error": "نتيجة غير صالحة."}), 400

    w_inc = 1 if outcome == "win" else 0
    d_inc = 1 if outcome == "draw" else 0
    l_inc = 1 if outcome == "loss" else 0

    db.execute(
        """
        INSERT INTO chess_bot_records (user_id, opponent_id, wins, draws, losses)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id, opponent_id) DO UPDATE SET
            wins = wins + excluded.wins,
            draws = draws + excluded.draws,
            losses = losses + excluded.losses,
            updated_at = CURRENT_TIMESTAMP
        """,
        (g.user["id"], opponent_id, w_inc, d_inc, l_inc),
    )
    db.commit()

    bots_after, legends_after = get_bot_catalog_for_user(db, g.user["id"])
    newly_unlocked = None
    for before, after in zip(bots_before, bots_after):
        if not before["unlocked"] and after["unlocked"]:
            newly_unlocked = after["name"]
            break

    updated_entry = next((x for x in (bots_after + legends_after) if x["id"] == opponent_id), None)
    return jsonify({
        "ok": True,
        "record": updated_entry,
        "newly_unlocked": newly_unlocked,
    })


def print_startup_banner(host: str, port: int):
    lan_ips = get_lan_ips()
    primary_url = f"http://{lan_ips[0]}:{port}"
    print("=" * 62)
    print("  Football Quiz LAN Server - تطبيق ألغاز كرة القدم")
    print("=" * 62)
    print(f"  Local URL   : http://127.0.0.1:{port}")
    for ip in lan_ips:
        print(f"  LAN Share   : http://{ip}:{port}")
    print(f"  Admin Panel : http://127.0.0.1:{port}/admin")
    print(f"  Default Admin Password : {DEFAULT_ADMIN_PASSWORD} (if unchanged)")
    print(f"  Database    : {DB_PATH}")
    print("=" * 62)
    print(f"  Share this link with friends on the same Wi-Fi/LAN:")
    print(f"  >>> {primary_url} <<<")
    print("  Press Ctrl+C to stop the server.")
    print("=" * 62)


# ---------------- ONLINE PLAYERS & LIVE GAME INVITES ----------------

ONLINE_WINDOW_SECS = 35.0
INVITE_TTL_SECS = 120.0


def _room_invite_meta(db: sqlite3.Connection, room_code: str, game_type: str):
    code = (room_code or "").strip().upper()
    if not code:
        return None
    if game_type == "chess":
        row = db.execute("SELECT * FROM chess_games WHERE room_code = ?", (code,)).fetchone()
        if row is None or row["status"] != "waiting":
            return None
        member_ids = {row["white_user_id"], row["black_user_id"]} - {None}
        return {
            "room_code": code,
            "game_type": "chess",
            "game_title": "♟️ شطرنج 1 ضد 1",
            "join_url": url_for("chess_room", room_code=code),
            "member_ids": member_ids,
        }

    row = db.execute("SELECT * FROM arcade_rooms WHERE room_code = ?", (code,)).fetchone()
    if row is None or row["status"] != "waiting":
        return None
    players = json.loads(row["players_json"] or "[]")
    member_ids = {p["user_id"] for p in players if not p.get("is_bot") and p.get("user_id")}
    gt = row["game_type"]
    title = (GAME_CATALOG.get(gt) or {}).get("title") or gt
    return {
        "room_code": code,
        "game_type": gt,
        "game_title": title,
        "join_url": url_for("games.game_room", room_code=code),
        "member_ids": member_ids,
    }


@app.route("/api/players/online")
@login_required
def api_players_online():
    db = get_db()
    now_ts = time.time()
    room_code = (request.args.get("room_code") or "").strip().upper()
    game_type = (request.args.get("game_type") or "").strip()

    already_in = set()
    if room_code:
        meta = _room_invite_meta(db, room_code, game_type)
        if meta:
            already_in = meta["member_ids"]

    rows = db.execute(
        """
        SELECT id, username, last_seen_at
        FROM users
        WHERE id != ? AND last_seen_at >= ? AND username_lower != ?
        ORDER BY last_seen_at DESC
        LIMIT 40
        """,
        (g.user["id"], now_ts - ONLINE_WINDOW_SECS, HIDDEN_RECOVERY_USERNAME.lower()),
    ).fetchall()
    return jsonify(
        {
            "players": [
                {
                    "id": r["id"],
                    "username": r["username"],
                    "role_badge": get_user_role_badge(r["username"]),
                    "role_is_gold": is_privileged_username(r["username"]),
                    "in_room": r["id"] in already_in,
                }
                for r in rows
            ]
        }
    )


@app.route("/api/invites/send", methods=["POST"])
@login_required
def api_invites_send():
    data = request.get_json(silent=True) or {}
    try:
        to_user_id = int(data.get("to_user_id"))
    except (TypeError, ValueError):
        return jsonify({"error": "اختر لاعباً صحيحاً للدعوة."}), 400

    room_code = (data.get("room_code") or "").strip().upper()
    game_type = (data.get("game_type") or "").strip()
    if to_user_id == g.user["id"]:
        return jsonify({"error": "لا يمكنك دعوة نفسك."}), 400

    db = get_db()
    target = db.execute("SELECT id, username FROM users WHERE id = ?", (to_user_id,)).fetchone()
    if target is None or is_hidden_recovery_username(target["username"]):
        return jsonify({"error": "اللاعب غير موجود."}), 404

    meta = _room_invite_meta(db, room_code, game_type)
    if meta is None:
        return jsonify({"error": "غرفة الانتظار غير متاحة أو بدأت المباراة بالفعل."}), 409
    if g.user["id"] not in meta["member_ids"]:
        return jsonify({"error": "يجب أن تكون داخل غرفة الانتظار لإرسال الدعوة."}), 403
    if to_user_id in meta["member_ids"]:
        return jsonify({"error": f"اللاعب {target['username']} موجود داخل الغرفة بالفعل."}), 400

    now_ts = time.time()
    db.execute(
        """
        UPDATE game_invites
        SET status = 'expired'
        WHERE to_user_id = ? AND room_code = ? AND status = 'pending'
        """,
        (to_user_id, meta["room_code"]),
    )
    cur = db.execute(
        """
        INSERT INTO game_invites (
            room_code, game_type, game_title, join_url,
            from_user_id, from_username, to_user_id, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
        """,
        (
            meta["room_code"],
            meta["game_type"],
            meta["game_title"],
            meta["join_url"],
            g.user["id"],
            g.user["username"],
            to_user_id,
            now_ts,
        ),
    )
    db.commit()
    return jsonify(
        {
            "ok": True,
            "invite_id": cur.lastrowid,
            "message": f"📨 تم إرسال الدعوة إلى {target['username']} بنجاح!",
        }
    )


@app.route("/api/invites/pending")
@login_required
def api_invites_pending():
    db = get_db()
    now_ts = time.time()
    if not is_hidden_recovery_username(g.user["username_lower"]):
        db.execute("UPDATE users SET last_seen_at = ? WHERE id = ?", (now_ts, g.user["id"]))
    db.execute(
        "UPDATE game_invites SET status = 'expired' WHERE to_user_id = ? AND status = 'pending' AND created_at < ?",
        (g.user["id"], now_ts - INVITE_TTL_SECS),
    )
    rows = db.execute(
        """
        SELECT * FROM game_invites
        WHERE to_user_id = ? AND status = 'pending'
        ORDER BY id DESC
        LIMIT 5
        """,
        (g.user["id"],),
    ).fetchall()

    active = []
    for r in rows:
        meta = _room_invite_meta(db, r["room_code"], r["game_type"])
        if meta is None or g.user["id"] in meta["member_ids"]:
            db.execute("UPDATE game_invites SET status = 'expired' WHERE id = ?", (r["id"],))
        else:
            active.append(
                {
                    "id": r["id"],
                    "room_code": r["room_code"],
                    "game_type": r["game_type"],
                    "game_title": r["game_title"],
                    "join_url": r["join_url"],
                    "from_username": r["from_username"],
                    "created_at": r["created_at"],
                }
            )
    db.commit()
    return jsonify({"invites": active})


@app.route("/api/invites/<int:invite_id>/respond", methods=["POST"])
@login_required
def api_invites_respond(invite_id: int):
    data = request.get_json(silent=True) or {}
    decision = (data.get("decision") or "").strip().lower()
    if decision not in ("accept", "decline"):
        return jsonify({"error": "اختر قبول أو رفض."}), 400

    db = get_db()
    inv = db.execute("SELECT * FROM game_invites WHERE id = ?", (invite_id,)).fetchone()
    if inv is None or inv["to_user_id"] != g.user["id"]:
        return jsonify({"error": "الدعوة غير موجودة."}), 404
    if inv["status"] != "pending":
        return jsonify({"error": "تم التعامل مع هذه الدعوة مسبقاً أو انتهت صلاحيتها."}), 409

    now_ts = time.time()
    if decision == "decline":
        db.execute(
            "UPDATE game_invites SET status = 'declined', responded_at = ? WHERE id = ?",
            (now_ts, invite_id),
        )
        db.commit()
        return jsonify({"ok": True, "status": "declined"})

    meta = _room_invite_meta(db, inv["room_code"], inv["game_type"])
    if meta is None:
        db.execute("UPDATE game_invites SET status = 'expired', responded_at = ? WHERE id = ?", (now_ts, invite_id))
        db.commit()
        return jsonify({"error": "عذراً، انتهت الغرفة أو اكتملت بالفعل."}), 409

    db.execute(
        "UPDATE game_invites SET status = 'accepted', responded_at = ? WHERE id = ?",
        (now_ts, invite_id),
    )
    db.commit()
    return jsonify({"ok": True, "status": "accepted", "join_url": meta["join_url"]})


def _is_port_listening(port: int) -> bool:
    """Return True if a local server is already listening on 127.0.0.1:port."""
    try:
        with closing(socket.create_connection(("127.0.0.1", port), timeout=0.4)):
            return True
    except OSError:
        return False


# ---------------------------------------------------------------------------
# 1-on-1 Direct Messaging (دردشة خاصة + إشعار الجرس + شارة خارج التطبيق)
# ---------------------------------------------------------------------------
@app.route("/chat")
def direct_chat_page():
    if not g.user:
        return redirect(url_for("login"))
    other_id = request.args.get("with", type=int)
    return render_template("chat.html", initial_other_id=other_id)


@app.route("/api/dm/unread")
def api_dm_unread():
    if not g.user:
        return jsonify({"unread": 0, "latest": None})
    uid = int(g.user["id"])
    db = get_db()
    cnt_row = db.execute(
        "SELECT COUNT(*) AS c FROM direct_messages WHERE receiver_id = ? AND is_read = 0",
        (uid,),
    ).fetchone()
    unread = int(cnt_row["c"]) if cnt_row else 0
    latest_row = db.execute(
        """
        SELECT dm.id, dm.sender_id, dm.body, dm.created_at, u.username AS sender_name
        FROM direct_messages dm
        JOIN users u ON u.id = dm.sender_id
        WHERE dm.receiver_id = ? AND dm.is_read = 0
        ORDER BY dm.id DESC
        LIMIT 1
        """,
        (uid,),
    ).fetchone()
    latest = None
    if latest_row:
        latest = {
            "id": int(latest_row["id"]),
            "sender_id": int(latest_row["sender_id"]),
            "sender_name": latest_row["sender_name"],
            "body": latest_row["body"],
            "created_at": str(latest_row["created_at"]),
        }
    return jsonify({"unread": unread, "latest": latest})


@app.route("/api/dm/contacts")
def api_dm_contacts():
    if not g.user:
        return jsonify({"error": "يرجى تسجيل الدخول أولاً."}), 401
    uid = int(g.user["id"])
    db = get_db()
    users = db.execute(
        "SELECT id, username FROM users WHERE id != ? AND username_lower != ? ORDER BY username COLLATE NOCASE ASC",
        (uid, HIDDEN_RECOVERY_USERNAME.lower()),
    ).fetchall()
    unread_rows = db.execute(
        "SELECT sender_id, COUNT(*) AS c FROM direct_messages WHERE receiver_id = ? AND is_read = 0 GROUP BY sender_id",
        (uid,),
    ).fetchall()
    unread_map = {int(r["sender_id"]): int(r["c"]) for r in unread_rows}
    last_rows = db.execute(
        """
        SELECT CASE WHEN sender_id = ? THEN receiver_id ELSE sender_id END AS other_id,
               body, id
        FROM direct_messages
        WHERE sender_id = ? OR receiver_id = ?
        ORDER BY id DESC
        """,
        (uid, uid, uid),
    ).fetchall()
    last_map = {}
    for r in last_rows:
        oid = int(r["other_id"])
        if oid not in last_map:
            last_map[oid] = {"body": r["body"], "id": int(r["id"])}
    contacts = []
    for u in users:
        oid = int(u["id"])
        last = last_map.get(oid)
        contacts.append(
            {
                "id": oid,
                "username": u["username"],
                "unread": unread_map.get(oid, 0),
                "last_body": (last["body"][:42] if last else ""),
                "last_id": (last["id"] if last else 0),
            }
        )
    contacts.sort(key=lambda c: (-c["unread"], -c["last_id"], c["username"].lower()))
    return jsonify({"contacts": contacts})


@app.route("/api/dm/messages/<int:other_id>")
def api_dm_messages(other_id):
    if not g.user:
        return jsonify({"error": "يرجى تسجيل الدخول أولاً."}), 401
    uid = int(g.user["id"])
    db = get_db()
    other = db.execute("SELECT id, username, username_lower FROM users WHERE id = ?", (other_id,)).fetchone()
    if not other or (
        is_hidden_recovery_username(other["username_lower"])
        and not is_hidden_recovery_username(g.user["username_lower"])
    ):
        return jsonify({"error": "اللاعب غير موجود."}), 404
    db.execute(
        "UPDATE direct_messages SET is_read = 1 WHERE sender_id = ? AND receiver_id = ? AND is_read = 0",
        (other_id, uid),
    )
    db.commit()
    rows = db.execute(
        """
        SELECT id, sender_id, receiver_id, body, is_read, created_at
        FROM direct_messages
        WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
        ORDER BY id ASC
        LIMIT 120
        """,
        (uid, other_id, other_id, uid),
    ).fetchall()
    msgs = [
        {
            "id": int(r["id"]),
            "sender_id": int(r["sender_id"]),
            "is_mine": int(r["sender_id"]) == uid,
            "body": r["body"],
            "created_at": str(r["created_at"]),
        }
        for r in rows
    ]
    return jsonify({"other": {"id": int(other["id"]), "username": other["username"]}, "messages": msgs})


@app.route("/api/dm/send", methods=["POST"])
def api_dm_send():
    if not g.user:
        return jsonify({"error": "يرجى تسجيل الدخول أولاً."}), 401
    uid = int(g.user["id"])
    data = request.get_json(silent=True) or {}
    to_id = data.get("to_user_id")
    body = str(data.get("body") or "").strip()[:500]
    if not isinstance(to_id, int) or to_id == uid:
        return jsonify({"error": "اختر صديقاً صالحاً للمراسلة."}), 400
    if not body:
        return jsonify({"error": "اكتب رسالة قبل الإرسال."}), 400
    db = get_db()
    other = db.execute("SELECT id, username_lower FROM users WHERE id = ?", (to_id,)).fetchone()
    if not other or (
        is_hidden_recovery_username(other["username_lower"])
        and not is_hidden_recovery_username(g.user["username_lower"])
    ):
        return jsonify({"error": "اللاعب غير موجود."}), 404
    cur = db.execute(
        "INSERT INTO direct_messages (sender_id, receiver_id, body, is_read) VALUES (?, ?, ?, 0)",
        (uid, to_id, body),
    )
    db.commit()
    return jsonify({"ok": True, "id": cur.lastrowid})


# ---------------------------------------------------------------------------
# Points Shop & Privacy Policy Routes (متجر النقاط + سياسة الخصوصية)
# ---------------------------------------------------------------------------
@app.route("/shop")
def shop_page():
    if not g.user:
        return redirect(url_for("login"))
    owned = _parse_owned_items(g.user["shop_owned"])
    coins = _get_available_coins(g.user)
    is_priv = is_privileged_username(g.user["username"])
    rank_info = get_rank_info(g.user["score"], is_priv=is_priv)
    equipped = {
        "frame": _safe_equipped_id(g.user["equipped_frame"] or "", is_priv),
        "title": _safe_equipped_id(g.user["equipped_title"] or "", is_priv),
        "color": _safe_equipped_id(g.user["equipped_color"] or "", is_priv),
    }
    return render_template(
        "shop.html",
        shop_items=SHOP_ITEMS,
        rank_tiers=RANK_TIERS,
        rank_info=rank_info,
        available_coins=coins,
        owned_items=owned,
        equipped=equipped,
    )


@app.route("/api/shop/buy", methods=["POST"])
def api_shop_buy():
    if not g.user:
        return jsonify({"error": "يرجى تسجيل الدخول أولاً."}), 401
    data = request.get_json(silent=True) or {}
    item_id = str(data.get("item_id") or "")
    item = SHOP_ITEMS_MAP.get(item_id)
    if not item:
        return jsonify({"error": "هذا العنصر غير موجود في المتجر."}), 404
    if item.get("privileged_only") and not is_privileged_username(g.user["username"]):
        return jsonify({"error": "🔒 هذا العنصر حصري لمشرف القدرات فقط (لا يتاح لمشرف الاسم أو اللاعبين)."}), 403
    db = get_db()
    uid = int(g.user["id"])
    user_row = db.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
    owned = _parse_owned_items(user_row["shop_owned"])
    if item_id in owned:
        return jsonify({"error": "أنت تملك هذا العنصر بالفعل!"}), 400
    coins = _get_available_coins(user_row)
    if coins < item["price"]:
        return jsonify({"error": f"نقاطك المتاحة ({coins}) لا تكفي — تحتاج {item['price']} نقطة."}), 400
    owned.append(item_id)
    new_spent = int(user_row["spent_points"] or 0) + int(item["price"])
    slot_col = {"frame": "equipped_frame", "title": "equipped_title", "color": "equipped_color"}[item["slot"]]
    db.execute(
        f"UPDATE users SET spent_points = ?, shop_owned = ?, {slot_col} = ? WHERE id = ?",
        (new_spent, json.dumps(owned, ensure_ascii=False), item_id, uid),
    )
    db.commit()
    updated = db.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
    return jsonify(
        {
            "ok": True,
            "available_coins": _get_available_coins(updated),
            "owned": owned,
            "equipped": {
                "frame": updated["equipped_frame"] or "",
                "title": updated["equipped_title"] or "",
                "color": updated["equipped_color"] or "",
            },
        }
    )


@app.route("/api/shop/equip", methods=["POST"])
def api_shop_equip():
    if not g.user:
        return jsonify({"error": "يرجى تسجيل الدخول أولاً."}), 401
    data = request.get_json(silent=True) or {}
    slot = str(data.get("slot") or "")
    item_id = str(data.get("item_id") or "")
    if slot not in ("frame", "title", "color"):
        return jsonify({"error": "خانة غير صالحة."}), 400
    db = get_db()
    uid = int(g.user["id"])
    user_row = db.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
    owned = _parse_owned_items(user_row["shop_owned"])
    if item_id:
        item = SHOP_ITEMS_MAP.get(item_id)
        if item and item.get("privileged_only") and not is_privileged_username(g.user["username"]):
            return jsonify({"error": "🔒 هذا العنصر حصري لمشرف القدرات فقط (لا يتاح لمشرف الاسم أو اللاعبين)."}), 403
        if not item or item["slot"] != slot or item_id not in owned:
            return jsonify({"error": "يجب شراء العنصر أولاً قبل تفعيله."}), 400
    slot_col = {"frame": "equipped_frame", "title": "equipped_title", "color": "equipped_color"}[slot]
    db.execute(f"UPDATE users SET {slot_col} = ? WHERE id = ?", (item_id, uid))
    db.commit()
    updated = db.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
    return jsonify(
        {
            "ok": True,
            "equipped": {
                "frame": updated["equipped_frame"] or "",
                "title": updated["equipped_title"] or "",
                "color": updated["equipped_color"] or "",
            },
        }
    )


@app.route("/privacy")
def privacy_page():
    return render_template("privacy.html")


def main():
    _ensure_stdio_streams()
    parser = argparse.ArgumentParser(description="Football Quiz LAN Flask Server")
    parser.add_argument(
        "--host",
        default=os.environ.get("HOST", "0.0.0.0"),
        help="Host interface to bind (default: 0.0.0.0)",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("PORT", DEFAULT_PORT)),
        help=f"Port to listen on (default: {DEFAULT_PORT})",
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Do not open browser automatically on startup",
    )
    args = parser.parse_args()

    if _is_port_listening(args.port):
        print(f"Football Quiz server is already running in background on port {args.port}.")
        if not args.no_browser:
            webbrowser.open(f"http://127.0.0.1:{args.port}")
        return

    app.config["SERVER_PORT"] = args.port
    init_db()
    print_startup_banner(args.host, args.port)

    if not args.no_browser:
        threading.Timer(
            1.2, lambda: webbrowser.open(f"http://127.0.0.1:{args.port}")
        ).start()

    try:
        from waitress import serve

        serve(app, host=args.host, port=args.port, threads=8)
    except ImportError:
        app.run(host=args.host, port=args.port, debug=False, threaded=True)


if __name__ == "__main__":
    main()
