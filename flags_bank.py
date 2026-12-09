"""60 additional crisp SVG country flags served dynamically via /flag/<code>.svg."""

import math


def _wrap(body: str) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200">'
        f"{body}</svg>"
    )


def _hstripes(*colors: str) -> str:
    n = len(colors)
    h = 200.0 / n
    return "".join(
        f'<rect x="0" y="{i * h:.2f}" width="300" height="{h + 0.6:.2f}" fill="{c}"/>'
        for i, c in enumerate(colors)
    )


def _vstripes(*colors: str) -> str:
    n = len(colors)
    w = 300.0 / n
    return "".join(
        f'<rect x="{i * w:.2f}" y="0" width="{w + 0.6:.2f}" height="200" fill="{c}"/>'
        for i, c in enumerate(colors)
    )


def _star(cx: float, cy: float, r_outer: float, color: str, r_inner: float | None = None) -> str:
    if r_inner is None:
        r_inner = r_outer * 0.382
    pts = []
    for k in range(10):
        ang = math.radians(-90 + k * 36)
        r = r_outer if k % 2 == 0 else r_inner
        pts.append(f"{cx + r * math.cos(ang):.2f},{cy + r * math.sin(ang):.2f}")
    return f'<polygon points="{" ".join(pts)}" fill="{color}"/>'


def _crescent(cx: float, cy: float, r: float, color: str, bg: str, dx: float, r2: float | None = None) -> str:
    if r2 is None:
        r2 = r * 0.80
    return (
        f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{color}"/>'
        f'<circle cx="{cx + dx}" cy="{cy}" r="{r2}" fill="{bg}"/>'
    )


def _nordic(bg: str, outer: str, inner: str | None = None) -> str:
    parts = [
        f'<rect width="300" height="200" fill="{bg}"/>',
        f'<rect x="82" y="0" width="38" height="200" fill="{outer}"/>',
        f'<rect x="0" y="81" width="300" height="38" fill="{outer}"/>',
    ]
    if inner:
        parts.append(f'<rect x="91" y="0" width="20" height="200" fill="{inner}"/>')
        parts.append(f'<rect x="0" y="90" width="300" height="20" fill="{inner}"/>')
    return _wrap("".join(parts))


def _union_jack_svg() -> str:
    return (
        '<rect width="300" height="200" fill="#012169"/>'
        '<path d="M0,0 L300,200 M300,0 L0,200" stroke="#FFFFFF" stroke-width="34"/>'
        '<path d="M0,0 L300,200 M300,0 L0,200" stroke="#C8102E" stroke-width="18"/>'
        '<rect x="122" y="0" width="56" height="200" fill="#FFFFFF"/>'
        '<rect x="0" y="72" width="300" height="56" fill="#FFFFFF"/>'
        '<rect x="132" y="0" width="36" height="200" fill="#C8102E"/>'
        '<rect x="0" y="82" width="300" height="36" fill="#C8102E"/>'
    )


def _us_flag() -> str:
    stripes = []
    sh = 200.0 / 13.0
    for i in range(13):
        c = "#B22234" if i % 2 == 0 else "#FFFFFF"
        stripes.append(f'<rect x="0" y="{i * sh:.2f}" width="300" height="{sh + 0.5:.2f}" fill="{c}"/>')
    stripes.append(f'<rect x="0" y="0" width="128" height="{7 * sh:.2f}" fill="#3C3B6E"/>')
    for r in range(5):
        cy = 10.5 + r * 20.5
        for c_i in range(6):
            cx = 12 + c_i * 20.5
            stripes.append(_star(cx, cy, 4.3, "#FFFFFF"))
    for r in range(4):
        cy = 20.5 + r * 20.5
        for c_i in range(5):
            cx = 22.2 + c_i * 20.5
            stripes.append(_star(cx, cy, 4.3, "#FFFFFF"))
    return _wrap("".join(stripes))


def _kr_flag() -> str:
    return _wrap(
        '<rect width="300" height="200" fill="#FFFFFF"/>'
        '<path d="M150,56 A44,44 0 1,1 150,144 A22,22 0 1,1 150,100 A22,22 0 1,0 150,56 Z" fill="#CD2E3A"/>'
        '<path d="M150,144 A44,44 0 1,1 150,56 A22,22 0 1,0 150,100 A22,22 0 1,1 150,144 Z" fill="#0047A0"/>'
        '<g stroke="#000000" stroke-width="5.5" stroke-linecap="butt">'
        '<g transform="translate(65,50) rotate(-34)"><line x1="-18" y1="-8" x2="18" y2="-8"/><line x1="-18" y1="0" x2="18" y2="0"/><line x1="-18" y1="8" x2="18" y2="8"/></g>'
        '<g transform="translate(235,50) rotate(34)"><line x1="-18" y1="-8" x2="-3" y2="-8"/><line x1="3" y1="-8" x2="18" y2="-8"/><line x1="-18" y1="0" x2="18" y2="0"/><line x1="-18" y1="8" x2="-3" y2="8"/><line x1="3" y1="8" x2="18" y2="8"/></g>'
        '<g transform="translate(65,150) rotate(34)"><line x1="-18" y1="-8" x2="18" y2="-8"/><line x1="-18" y1="0" x2="-3" y2="0"/><line x1="3" y1="0" x2="18" y2="0"/><line x1="-18" y1="8" x2="18" y2="8"/></g>'
        '<g transform="translate(235,150) rotate(-34)"><line x1="-18" y1="-8" x2="-3" y2="-8"/><line x1="3" y1="-8" x2="18" y2="-8"/><line x1="-18" y1="0" x2="-3" y2="0"/><line x1="3" y1="0" x2="18" y2="0"/><line x1="-18" y1="8" x2="-3" y2="8"/><line x1="3" y1="8" x2="18" y2="8"/></g>'
        '</g>'
    )


def _gr_flag() -> str:
    parts = []
    sh = 200.0 / 9.0
    for i in range(9):
        parts.append(f'<rect x="0" y="{i * sh:.2f}" width="300" height="{sh + 0.5:.2f}" fill="{"#0D5EAF" if i % 2 == 0 else "#FFFFFF"}"/>')
    parts.append(f'<rect x="0" y="0" width="{5 * sh:.2f}" height="{5 * sh:.2f}" fill="#0D5EAF"/>')
    parts.append(f'<rect x="{2 * sh:.2f}" y="0" width="{sh:.2f}" height="{5 * sh:.2f}" fill="#FFFFFF"/>')
    parts.append(f'<rect x="0" y="{2 * sh:.2f}" width="{5 * sh:.2f}" height="{sh:.2f}" fill="#FFFFFF"/>')
    return _wrap("".join(parts))


def _my_flag() -> str:
    parts = []
    sh = 200.0 / 14.0
    for i in range(14):
        parts.append(f'<rect x="0" y="{i * sh:.2f}" width="300" height="{sh + 0.5:.2f}" fill="{"#CC0001" if i % 2 == 0 else "#FFFFFF"}"/>')
    parts.append(f'<rect x="0" y="0" width="150" height="{8 * sh:.2f}" fill="#010066"/>')
    parts.append(_crescent(66, 57, 30, "#FFCC00", "#010066", 10, 26))
    parts.append(_star(102, 57, 20, "#FFCC00"))
    return _wrap("".join(parts))


def _au_nz_flag(is_nz: bool = False) -> str:
    uj = (
        '<svg x="0" y="0" width="150" height="100" viewBox="0 0 300 200">'
        + _union_jack_svg()
        + "</svg>"
    )
    parts = ['<rect width="300" height="200" fill="#00008B"/>', uj]
    if is_nz:
        for sx, sy in [(225, 42), (195, 86), (255, 76), (225, 152)]:
            parts.append(_star(sx, sy, 13, "#FFFFFF"))
            parts.append(_star(sx, sy, 9.5, "#CC142B"))
    else:
        parts.append(_star(75, 150, 22, "#FFFFFF"))
        for sx, sy, sr in [(225, 38, 10), (196, 86, 10), (254, 78, 10), (225, 154, 10), (242, 114, 6)]:
            parts.append(_star(sx, sy, sr, "#FFFFFF"))
    return _wrap("".join(parts))


EXTRA_FLAGS_META = [
    # Arab & Gulf (15)
    ("sa", "السعودية", "عربي"),
    ("eg", "مصر", "عربي"),
    ("ps", "فلسطين", "عربي"),
    ("iq", "العراق", "عربي"),
    ("sy", "سوريا", "عربي"),
    ("lb", "لبنان", "عربي"),
    ("ye", "اليمن", "عربي"),
    ("om", "سلطنة عُمان", "عربي"),
    ("bh", "البحرين", "عربي"),
    ("ly", "ليبيا", "عربي"),
    ("sd", "السودان", "عربي"),
    ("mr", "موريتانيا", "عربي"),
    ("so", "الصومال", "عربي"),
    ("dj", "جيبوتي", "عربي"),
    ("km", "جزر القمر", "عربي"),
    # Europe (21)
    ("es", "إسبانيا", "أوروبي"),
    ("pt", "البرتغال", "أوروبي"),
    ("gb", "بريطانيا (المملكة المتحدة)", "أوروبي"),
    ("tr", "تركيا", "أوروبي"),
    ("gr", "اليونان", "أوروبي"),
    ("ru", "روسيا", "أوروبي"),
    ("ua", "أوكرانيا", "أوروبي"),
    ("pl", "بولندا", "أوروبي"),
    ("no", "النرويج", "أوروبي"),
    ("dk", "الدنمارك", "أوروبي"),
    ("fi", "فنلندا", "أوروبي"),
    ("is", "آيسلندا", "أوروبي"),
    ("ie", "أيرلندا", "أوروبي"),
    ("at", "النمسا", "أوروبي"),
    ("cz", "التشيك", "أوروبي"),
    ("hu", "المجر", "أوروبي"),
    ("ro", "رومانيا", "أوروبي"),
    ("bg", "بلغاريا", "أوروبي"),
    ("hr", "كرواتيا", "أوروبي"),
    ("rs", "صربيا", "أوروبي"),
    ("sk", "سلوفاكيا", "أوروبي"),
    # Americas (10)
    ("us", "الولايات المتحدة الأمريكية", "أمريكي"),
    ("ca", "كندا", "أمريكي"),
    ("mx", "المكسيك", "أمريكي"),
    ("uy", "أوروغواي", "أمريكي"),
    ("cl", "تشيلي", "أمريكي"),
    ("pe", "بيرو", "أمريكي"),
    ("ec", "الإكوادور", "أمريكي"),
    ("ve", "فنزويلا", "أمريكي"),
    ("cu", "كوبا", "أمريكي"),
    ("jm", "جامايكا", "أمريكي"),
    # Asia & Oceania (10)
    ("kr", "كوريا الجنوبية", "آسيوي"),
    ("cn", "الصين", "آسيوي"),
    ("in", "الهند", "آسيوي"),
    ("pk", "باكستان", "آسيوي"),
    ("id", "إندونيسيا", "آسيوي"),
    ("my", "ماليزيا", "آسيوي"),
    ("th", "تايلاند", "آسيوي"),
    ("vn", "فيتنام", "آسيوي"),
    ("au", "أستراليا", "أوقيانوسي"),
    ("nz", "نيوزيلندا", "أوقيانوسي"),
    # Africa (4)
    ("ng", "نيجيريا", "إفريقي"),
    ("za", "جنوب إفريقيا", "إفريقي"),
    ("gh", "غانا", "إفريقي"),
    ("cm", "الكاميرون", "إفريقي"),
]


EXTRA_FLAGS_SVG = {
    # Arab & Gulf
    "sa": _wrap(
        '<rect width="300" height="200" fill="#006C35"/>'
        '<g fill="#FFFFFF">'
        '<rect x="70" y="64" width="160" height="8" rx="4"/>'
        '<rect x="86" y="79" width="22" height="16" rx="3"/>'
        '<rect x="116" y="76" width="44" height="19" rx="3"/>'
        '<rect x="168" y="79" width="26" height="16" rx="3"/>'
        '<rect x="200" y="68" width="16" height="27" rx="3"/>'
        '<rect x="64" y="132" width="170" height="7" rx="3.5"/>'
        '<polygon points="64,135 50,127 56,143"/>'
        '<rect x="208" y="123" width="6" height="24" rx="2"/>'
        '<circle cx="222" cy="135" r="5"/>'
        '</g>'
    ),
    "eg": _wrap(
        _hstripes("#CE1126", "#FFFFFF", "#000000")
        + '<polygon points="150,74 136,86 141,118 150,126 159,118 164,86" fill="#C09300"/>'
        '<rect x="147" y="88" width="6" height="26" fill="#FDE047"/>'
    ),
    "ps": _wrap(_hstripes("#000000", "#FFFFFF", "#007A3D") + '<polygon points="0,0 112,100 0,200" fill="#CE1126"/>'),
    "iq": _wrap(
        _hstripes("#CE1126", "#FFFFFF", "#000000")
        + '<g fill="#007A3D">'
        '<rect x="92" y="88" width="28" height="24" rx="4"/>'
        '<rect x="128" y="88" width="44" height="24" rx="4"/>'
        '<rect x="180" y="88" width="28" height="24" rx="4"/>'
        '</g>'
    ),
    "sy": _wrap(
        _hstripes("#CE1126", "#FFFFFF", "#000000")
        + _star(110, 100, 16, "#007A3D")
        + _star(190, 100, 16, "#007A3D")
    ),
    "lb": _wrap(
        '<rect width="300" height="50" y="0" fill="#EE161F"/>'
        '<rect width="300" height="100" y="50" fill="#FFFFFF"/>'
        '<rect width="300" height="50" y="150" fill="#EE161F"/>'
        '<polygon points="150,58 118,128 182,128" fill="#00A651"/>'
        '<rect x="145" y="128" width="10" height="16" fill="#00A651"/>'
    ),
    "ye": _wrap(_hstripes("#CE1126", "#FFFFFF", "#000000")),
    "om": _wrap(
        _hstripes("#FFFFFF", "#DB161B", "#008000")
        + '<rect x="0" y="0" width="84" height="200" fill="#DB161B"/>'
        '<path d="M26,22 L54,50 M54,22 L26,50" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>'
        '<circle cx="40" cy="36" r="8" fill="none" stroke="#FFFFFF" stroke-width="3"/>'
    ),
    "bh": _wrap(
        '<rect width="300" height="200" fill="#CE1126"/>'
        '<polygon points="0,0 78,0 105,20 78,40 105,60 78,80 105,100 78,120 105,140 78,160 105,180 78,200 0,200" fill="#FFFFFF"/>'
    ),
    "ly": _wrap(
        '<rect x="0" y="0" width="300" height="50" fill="#E70013"/>'
        '<rect x="0" y="50" width="300" height="100" fill="#000000"/>'
        '<rect x="0" y="150" width="300" height="50" fill="#239E46"/>'
        + _crescent(144, 100, 26, "#FFFFFF", "#000000", 8, 21)
        + _star(166, 100, 12, "#FFFFFF")
    ),
    "sd": _wrap(_hstripes("#D21034", "#FFFFFF", "#000000") + '<polygon points="0,0 112,100 0,200" fill="#007229"/>'),
    "mr": _wrap(
        '<rect width="300" height="200" fill="#00A95C"/>'
        '<rect x="0" y="0" width="300" height="24" fill="#D01C1F"/>'
        '<rect x="0" y="176" width="300" height="24" fill="#D01C1F"/>'
        '<path d="M105,94 A45,45 0 0,0 195,94 A45,35 0 0,1 105,94 Z" fill="#FFD700"/>'
        + _star(150, 82, 16, "#FFD700")
    ),
    "so": _wrap('<rect width="300" height="200" fill="#4189DD"/>' + _star(150, 100, 44, "#FFFFFF")),
    "dj": _wrap(
        '<rect x="0" y="0" width="300" height="100" fill="#6AB2E7"/>'
        '<rect x="0" y="100" width="300" height="100" fill="#12AD2B"/>'
        '<polygon points="0,0 135,100 0,200" fill="#FFFFFF"/>'
        + _star(48, 100, 22, "#D7141A")
    ),
    "km": _wrap(
        _hstripes("#FFC61E", "#FFFFFF", "#CE1126", "#3A75C4")
        + '<polygon points="0,0 135,100 0,200" fill="#3D8E33"/>'
        + _crescent(48, 100, 30, "#FFFFFF", "#3D8E33", 10, 27)
        + _star(68, 78, 5.5, "#FFFFFF")
        + _star(68, 92, 5.5, "#FFFFFF")
        + _star(68, 108, 5.5, "#FFFFFF")
        + _star(68, 122, 5.5, "#FFFFFF")
    ),
    # Europe
    "es": _wrap(
        '<rect x="0" y="0" width="300" height="50" fill="#AA151B"/>'
        '<rect x="0" y="50" width="300" height="100" fill="#F1BF00"/>'
        '<rect x="0" y="150" width="300" height="50" fill="#AA151B"/>'
        '<rect x="64" y="76" width="34" height="48" rx="6" fill="#C8102E" stroke="#78350F" stroke-width="3"/>'
        '<rect x="68" y="64" width="26" height="10" rx="3" fill="#D97706"/>'
    ),
    "pt": _wrap(
        '<rect x="0" y="0" width="115" height="200" fill="#006600"/>'
        '<rect x="115" y="0" width="185" height="200" fill="#FF0000"/>'
        '<circle cx="115" cy="100" r="34" fill="#FFCC00" stroke="#B45309" stroke-width="3"/>'
        '<rect x="102" y="84" width="26" height="32" rx="5" fill="#FFFFFF" stroke="#B91C1C" stroke-width="3"/>'
    ),
    "gb": _wrap(_union_jack_svg()),
    "tr": _wrap('<rect width="300" height="200" fill="#E30A17"/>' + _crescent(126, 100, 42, "#FFFFFF", "#E30A17", 11, 33) + _star(178, 100, 20, "#FFFFFF")),
    "gr": _gr_flag(),
    "ru": _wrap(_hstripes("#FFFFFF", "#0039A6", "#D52B1E")),
    "ua": _wrap(_hstripes("#005BBB", "#FFD500")),
    "pl": _wrap(_hstripes("#FFFFFF", "#DC143C")),
    "no": _nordic("#BA0C2F", "#FFFFFF", "#00205B"),
    "dk": _nordic("#C60C30", "#FFFFFF"),
    "fi": _nordic("#FFFFFF", "#002F6C"),
    "is": _nordic("#02529C", "#FFFFFF", "#DC1E35"),
    "ie": _wrap(_vstripes("#169B62", "#FFFFFF", "#FF883E")),
    "at": _wrap(_hstripes("#ED2939", "#FFFFFF", "#ED2939")),
    "cz": _wrap(_hstripes("#FFFFFF", "#D7141A") + '<polygon points="0,0 140,100 0,200" fill="#11457E"/>'),
    "hu": _wrap(_hstripes("#CD2A3E", "#FFFFFF", "#436F4D")),
    "ro": _wrap(_vstripes("#002B7F", "#FCD116", "#CE1126")),
    "bg": _wrap(_hstripes("#FFFFFF", "#00966E", "#D62612")),
    "hr": _wrap(
        _hstripes("#FF0000", "#FFFFFF", "#171796")
        + '<rect x="128" y="72" width="44" height="52" rx="8" fill="#FFFFFF" stroke="#B91C1C" stroke-width="4"/>'
        '<rect x="132" y="78" width="12" height="12" fill="#DC2626"/>'
        '<rect x="156" y="78" width="12" height="12" fill="#DC2626"/>'
        '<rect x="144" y="90" width="12" height="12" fill="#DC2626"/>'
        '<rect x="132" y="102" width="12" height="12" fill="#DC2626"/>'
        '<rect x="156" y="102" width="12" height="12" fill="#DC2626"/>'
    ),
    "rs": _wrap(
        _hstripes("#C6363C", "#0C4076", "#FFFFFF")
        + '<rect x="86" y="70" width="36" height="56" rx="8" fill="#B91C1C" stroke="#FACC15" stroke-width="3"/>'
    ),
    "sk": _wrap(
        _hstripes("#FFFFFF", "#0B4EA2", "#EE1C25")
        + '<rect x="82" y="72" width="40" height="52" rx="8" fill="#EE1C25" stroke="#FFFFFF" stroke-width="3"/>'
        '<rect x="99" y="80" width="6" height="34" fill="#FFFFFF"/>'
        '<rect x="91" y="88" width="22" height="6" fill="#FFFFFF"/>'
    ),
    # Americas
    "us": _us_flag(),
    "ca": _wrap(
        '<rect x="0" y="0" width="75" height="200" fill="#FF0000"/>'
        '<rect x="75" y="0" width="150" height="200" fill="#FFFFFF"/>'
        '<rect x="225" y="0" width="75" height="200" fill="#FF0000"/>'
        '<polygon points="150,42 162,74 190,68 174,98 194,114 164,124 166,140 153,138 153,164 147,164 147,138 134,140 136,124 106,114 126,98 110,68 138,74" fill="#FF0000"/>'
    ),
    "mx": _wrap(
        _vstripes("#006847", "#FFFFFF", "#CE1126")
        + '<circle cx="150" cy="100" r="24" fill="#A16207"/>'
        '<circle cx="150" cy="96" r="14" fill="#78350F"/>'
    ),
    "uy": _wrap(
        _hstripes("#FFFFFF", "#0038A8", "#FFFFFF", "#0038A8", "#FFFFFF", "#0038A8", "#FFFFFF", "#0038A8", "#FFFFFF")
        + '<rect x="0" y="0" width="112" height="111" fill="#FFFFFF"/>'
        '<circle cx="56" cy="56" r="26" fill="#FCD116" stroke="#B45309" stroke-width="2.5"/>'
    ),
    "cl": _wrap(
        '<rect x="0" y="0" width="300" height="100" fill="#FFFFFF"/>'
        '<rect x="0" y="100" width="300" height="100" fill="#D52B1E"/>'
        '<rect x="0" y="0" width="100" height="100" fill="#0039A6"/>'
        + _star(50, 50, 26, "#FFFFFF")
    ),
    "pe": _wrap(_vstripes("#D91023", "#FFFFFF", "#D91023")),
    "ec": _wrap(
        '<rect x="0" y="0" width="300" height="100" fill="#FFDD00"/>'
        '<rect x="0" y="100" width="300" height="50" fill="#034EA2"/>'
        '<rect x="0" y="150" width="300" height="50" fill="#ED1C24"/>'
        '<ellipse cx="150" cy="100" rx="22" ry="28" fill="#854D0E" stroke="#FACC15" stroke-width="3"/>'
    ),
    "ve": _wrap(
        _hstripes("#FCE300", "#00247D", "#CF142B")
        + _star(108, 106, 6.5, "#FFFFFF")
        + _star(124, 96, 6.5, "#FFFFFF")
        + _star(141, 90, 6.5, "#FFFFFF")
        + _star(159, 90, 6.5, "#FFFFFF")
        + _star(176, 96, 6.5, "#FFFFFF")
        + _star(192, 106, 6.5, "#FFFFFF")
    ),
    "cu": _wrap(
        _hstripes("#002A8F", "#FFFFFF", "#002A8F", "#FFFFFF", "#002A8F")
        + '<polygon points="0,0 148,100 0,200" fill="#CF142B"/>'
        + _star(50, 100, 24, "#FFFFFF")
    ),
    "jm": _wrap(
        '<rect width="300" height="200" fill="#009B3A"/>'
        '<polygon points="0,12 126,100 0,188" fill="#000000"/>'
        '<polygon points="300,12 174,100 300,188" fill="#000000"/>'
        '<path d="M0,0 L300,200 M300,0 L0,200" stroke="#FED100" stroke-width="26"/>'
    ),
    # Asia & Oceania
    "kr": _kr_flag(),
    "cn": _wrap(
        '<rect width="300" height="200" fill="#DE2910"/>'
        + _star(50, 50, 24, "#FFDE00")
        + _star(94, 24, 8, "#FFDE00")
        + _star(108, 42, 8, "#FFDE00")
        + _star(108, 66, 8, "#FFDE00")
        + _star(94, 84, 8, "#FFDE00")
    ),
    "in": _wrap(
        _hstripes("#FF9933", "#FFFFFF", "#138808")
        + '<circle cx="150" cy="100" r="24" fill="none" stroke="#000080" stroke-width="3.5"/>'
        '<circle cx="150" cy="100" r="4" fill="#000080"/>'
    ),
    "pk": _wrap(
        '<rect x="0" y="0" width="75" height="200" fill="#FFFFFF"/>'
        '<rect x="75" y="0" width="225" height="200" fill="#01411C"/>'
        + _crescent(188, 102, 42, "#FFFFFF", "#01411C", 13, 35)
        + _star(214, 80, 15, "#FFFFFF")
    ),
    "id": _wrap(_hstripes("#FF0000", "#FFFFFF")),
    "my": _my_flag(),
    "th": _wrap(
        '<rect x="0" y="0" width="300" height="33" fill="#A51931"/>'
        '<rect x="0" y="33" width="300" height="33" fill="#F4F5F8"/>'
        '<rect x="0" y="66" width="300" height="68" fill="#2D2A4A"/>'
        '<rect x="0" y="134" width="300" height="33" fill="#F4F5F8"/>'
        '<rect x="0" y="167" width="300" height="33" fill="#A51931"/>'
    ),
    "vn": _wrap('<rect width="300" height="200" fill="#DA251D"/>' + _star(150, 100, 48, "#FFFF00")),
    "au": _au_nz_flag(is_nz=False),
    "nz": _au_nz_flag(is_nz=True),
    # Africa
    "ng": _wrap(_vstripes("#008751", "#FFFFFF", "#008751")),
    "za": _wrap(
        '<rect x="0" y="0" width="300" height="100" fill="#E03C31"/>'
        '<rect x="0" y="100" width="300" height="100" fill="#001489"/>'
        '<path d="M0,25 L125,100 L0,175 M125,100 L300,100" fill="none" stroke="#FFFFFF" stroke-width="46"/>'
        '<path d="M0,25 L125,100 L0,175 M125,100 L300,100" fill="none" stroke="#007749" stroke-width="32"/>'
        '<polygon points="0,28 84,100 0,172" fill="#000000" stroke="#FFB81C" stroke-width="10"/>'
    ),
    "gh": _wrap(_hstripes("#CF0921", "#FCD20F", "#006B3D") + _star(150, 100, 24, "#000000")),
    "cm": _wrap(_vstripes("#007A5E", "#CE1126", "#FCD116") + _star(150, 100, 22, "#FCD116")),
}
