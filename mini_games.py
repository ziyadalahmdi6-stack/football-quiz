"""Arcade Mini-Games (1v1 / Multiplayer / Bot) with Exclusive Privileged Admin Powers:
1. rps       - حجر ورقة مقص (مع مشهد سينمائي)
2. connect4  - أربع في صف
3. memory    - لعبة الذاكرة (مع دوران ثلاثي الأبعاد)
4. mines     - كاسحة الألغام (8×8 مع 3 قلوب + كشف وإلغاء الألغام للمسؤول)
5. quiz_duel - تحدي أسئلة وجواب 1 ضد 1 (أسرع إجابة صحيحة تفوز)
6. auction   - لعبة المزاد (سيارات / سيت أب PC / بيوت / مختلط — +1$ / +5$ / روح)
"""

import random

MINI_GAME_TYPES = {"rps", "connect4", "memory", "mines", "quiz_duel", "auction"}

AUCTION_CATEGORY_LABELS = {
    "pc": "🖥️ سيت أب قيمنق كامل",
    "cars": "🏎️ تعديل سيارة في الشارع",
    "houses": "🏢 تأثيث شقة كاملة",
    "mixed": "🎁 مزاد مختلط",
}

DEFAULT_FREE_POOL = [
    {"icon": "📦", "name": "قطعة متواضعة مجانية", "value": 6, "tier": "junk"},
    {"icon": "🎁", "name": "قطعة عادية مجانية", "value": 12, "tier": "basic"},
    {"icon": "✨", "name": "قطعة جيدة مجانية", "value": 18, "tier": "mid"},
]

AUCTION_SLOT_POOLS = {
    "pc": [
        {
            "slot": "desk",
            "variants": [
                {"tier": "basic", "icon": "🪵", "img": "/static/images/auction/free_desk.png", "name": "1️⃣ طاولة خشب بسيطة", "hint": "نبدأ بالطاولة أولاً! طاولة عملية للبدء", "value": 14},
                {"tier": "mid", "icon": "🪑", "img": "/static/images/auction/setup_desk.png", "name": "1️⃣ طاولة مكتب عصرية واسعة", "hint": "نبدأ بالطاولة أولاً! سطح أنيق مع تنظيم أسلاك", "value": 26},
                {"tier": "pro", "icon": "✨", "img": "/static/images/auction/setup_desk.png", "name": "1️⃣ طاولة قيمنق RGB فاخرة", "hint": "نبدأ بالطاولة أولاً! سطح كاربون بإضاءة RGB كاملة", "value": 46},
            ],
            "free_pool": [
                {"icon": "📦", "img": "/static/images/auction/free_desk.png", "name": "كرتون مقوّى بدل طاولة", "value": 6, "tier": "junk"},
                {"icon": "🪑", "img": "/static/images/auction/free_desk.png", "name": "طاولة بلاستيك متواضعة", "value": 12, "tier": "basic"},
                {"icon": "🪵", "img": "/static/images/auction/setup_desk.png", "name": "طاولة قيمنق بسيطة", "value": 19, "tier": "mid"},
            ],
        },
        {
            "slot": "chair",
            "variants": [
                {"tier": "basic", "icon": "🪑", "img": "/static/images/auction/free_chair.png", "name": "2️⃣ كرسي مكتب عادي", "hint": "كرسي دوّار بسيط يفي بالغرض", "value": 12},
                {"tier": "mid", "icon": "🛋️", "img": "/static/images/auction/setup_chair.png", "name": "2️⃣ كرسي شبك مريح للظهر", "hint": "دعم ممتاز للرقبة والظهر لساعات طويلة", "value": 24},
                {"tier": "pro", "icon": "🏎️", "img": "/static/images/auction/setup_chair.png", "name": "2️⃣ كرسي قيمنق جلدي احترافي", "hint": "وسادات فخمة وإمالة 180 درجة", "value": 42},
            ],
            "free_pool": [
                {"icon": "🪑", "img": "/static/images/auction/free_chair.png", "name": "كرسي حديقة بلاستيك", "value": 6, "tier": "junk"},
                {"icon": "🛋️", "img": "/static/images/auction/free_chair.png", "name": "كرسي بلاستيك عادي", "value": 12, "tier": "basic"},
                {"icon": "💺", "img": "/static/images/auction/setup_chair.png", "name": "كرسي مكتب مريح", "value": 18, "tier": "mid"},
            ],
        },
        {
            "slot": "monitor",
            "variants": [
                {"tier": "basic", "icon": "🖥️", "img": "/static/images/auction/free_monitor.png", "name": "3️⃣ شاشة 24 بوصة عادية", "hint": "دقة HD مناسبة للألعاب الخفيفة", "value": 16},
                {"tier": "mid", "icon": "🖥️", "img": "/static/images/auction/setup_monitor.png", "name": "3️⃣ شاشة 144Hz سريعة", "hint": "استجابة 1ms وألوان IPS جميلة", "value": 30},
                {"tier": "pro", "icon": "🌈", "img": "/static/images/auction/setup_monitor.png", "name": "3️⃣ شاشة OLED منحنية 240Hz", "hint": "شاشة ستريمر فخمة بألوان خيالية", "value": 50},
            ],
            "free_pool": [
                {"icon": "📺", "img": "/static/images/auction/free_monitor.png", "name": "تلفزيون قديم مربع", "value": 6, "tier": "junk"},
                {"icon": "🖥️", "img": "/static/images/auction/free_monitor.png", "name": "شاشة قديمة 60Hz", "value": 13, "tier": "basic"},
                {"icon": "🖥️", "img": "/static/images/auction/setup_monitor.png", "name": "شاشة عريضة جيدة", "value": 21, "tier": "mid"},
            ],
        },
        {
            "slot": "pc_tower",
            "variants": [
                {"tier": "basic", "icon": "💻", "img": "/static/images/auction/free_pc.png", "name": "4️⃣ جهاز مكتبي عملي", "hint": "مواصفات اقتصادية لتشغيل الألعاب الخفيفة", "value": 18},
                {"tier": "mid", "icon": "🖥️", "img": "/static/images/auction/setup_pc.png", "name": "4️⃣ بي سي ألعاب RTX 4060", "hint": "أداء قوي وممتاز لكل الألعاب الحديثة", "value": 34},
                {"tier": "pro", "icon": "⚡", "img": "/static/images/auction/setup_pc.png", "name": "4️⃣ بي سي وحش RTX 4090 RGB", "hint": "تبريد مائي وكيس زجاجي مضيء بأعلى قوة", "value": 54},
            ],
            "free_pool": [
                {"icon": "🧮", "img": "/static/images/auction/free_pc.png", "name": "كمبيوتر قديم من 2005", "value": 7, "tier": "junk"},
                {"icon": "💻", "img": "/static/images/auction/free_pc.png", "name": "جهاز قديم مستعمل", "value": 14, "tier": "basic"},
                {"icon": "🖥️", "img": "/static/images/auction/setup_pc.png", "name": "بي سي متوسط نظيف", "value": 22, "tier": "mid"},
            ],
        },
        {
            "slot": "peripherals",
            "variants": [
                {"tier": "basic", "icon": "⌨️", "img": "/static/images/auction/free_peripherals.png", "name": "5️⃣ طقم كيبورد وماوس سلكي", "hint": "أداء عملي وبسيط بدون إضاءة", "value": 12},
                {"tier": "mid", "icon": "🎧", "img": "/static/images/auction/setup_peripherals.png", "name": "5️⃣ طقم قيمنق مضيء", "hint": "كيبورد وماوس ألعاب مع سماعة خفيفة", "value": 22},
                {"tier": "pro", "icon": "🎮", "img": "/static/images/auction/setup_peripherals.png", "name": "5️⃣ كيبورد ميكانيكي + ماوس برو + سماعة", "hint": "أفضل طقم بطولات ومايك احترافي", "value": 36},
            ],
            "free_pool": [
                {"icon": "🖱️", "img": "/static/images/auction/free_peripherals.png", "name": "ماوس كورة قديم", "value": 5, "tier": "junk"},
                {"icon": "⌨️", "img": "/static/images/auction/free_peripherals.png", "name": "طقم مكتب سلكي", "value": 11, "tier": "basic"},
                {"icon": "🎧", "img": "/static/images/auction/setup_peripherals.png", "name": "كيبورد وماوس قيمنق بسيط", "value": 17, "tier": "mid"},
            ],
        },
        {
            "slot": "decor",
            "variants": [
                {"tier": "basic", "icon": "💡", "img": "/static/images/auction/free_decor.png", "name": "6️⃣ إضاءة مكتب لطيفة", "hint": "أباجورة مكتب دافئة وبسيطة", "value": 11},
                {"tier": "mid", "icon": "🪴", "img": "/static/images/auction/setup_decor.png", "name": "6️⃣ لوحات جدارية ونبتة ديكور", "hint": "ترتيب أنيق لزاوية الغرفة", "value": 20},
                {"tier": "pro", "icon": "🌈", "img": "/static/images/auction/setup_decor.png", "name": "6️⃣ شريط ليد RGB + لوحات نيون", "hint": "جو ستريمر احترافي متكامل", "value": 32},
            ],
            "free_pool": [
                {"icon": "💡", "img": "/static/images/auction/free_decor.png", "name": "لمبة قديمة معلقة", "value": 5, "tier": "junk"},
                {"icon": "🖼️", "img": "/static/images/auction/free_decor.png", "name": "بوستر ورقي بسيط", "value": 10, "tier": "basic"},
                {"icon": "🪴", "img": "/static/images/auction/setup_decor.png", "name": "نبتة وإضاءة هادئة", "value": 16, "tier": "mid"},
            ],
        },
    ],
    "cars": [
        {
            "slot": "car_body",
            "variants": [
                {"tier": "basic", "icon": "🚗", "img": "/static/images/auction/car_body_basic.png", "name": "1️⃣ سيارة سيدان اقتصادية", "hint": "نبدأ باختيار السيارة أولاً! هيكل عملي وأنيق للشارع", "value": 15},
                {"tier": "mid", "icon": "🏎️", "img": "/static/images/auction/car_body_mid.png", "name": "1️⃣ سيارة سبورت كوبيه رياضية", "hint": "نبدأ باختيار السيارة أولاً! سيارة سريعة بمظهر هجومي", "value": 28},
                {"tier": "pro", "icon": "🏁", "img": "/static/images/auction/car_body_pro.png", "name": "1️⃣ سوبركار خارقة GT", "hint": "نبدأ باختيار السيارة أولاً! هيكل أيروديناميكي فائق السرعة", "value": 48},
            ],
            "free_pool": [
                {"icon": "🚗", "img": "/static/images/auction/car_body_basic.png", "name": "سيارة قديمة تمشي الحال", "value": 6, "tier": "junk"},
                {"icon": "🚙", "img": "/static/images/auction/car_body_basic.png", "name": "هاتشباك عملية", "value": 12, "tier": "basic"},
                {"icon": "🚘", "img": "/static/images/auction/car_body_mid.png", "name": "كوبيه رياضية جيدة", "value": 20, "tier": "mid"},
            ],
        },
        {
            "slot": "wheels",
            "variants": [
                {"tier": "basic", "icon": "🛞", "img": "/static/images/auction/car_wheels_basic.png", "name": "2️⃣ جنوط ألمنيوم عادية", "hint": "ترقية عملية لعجلات السيارة على الشارع", "value": 14},
                {"tier": "mid", "icon": "🏎️", "img": "/static/images/auction/car_wheels_pro.png", "name": "2️⃣ جنوط سبورت رياضية", "hint": "إطارات عريضة بتحكم رياضي بالمنعطفات", "value": 26},
                {"tier": "pro", "icon": "🔥", "img": "/static/images/auction/car_wheels_pro.png", "name": "2️⃣ جنوط كاربون + كاليبر أحمر", "hint": "خفة وزن وأداء سباقات حلبات حقيقي", "value": 44},
            ],
            "free_pool": [
                {"icon": "🛞", "img": "/static/images/auction/car_wheels_basic.png", "name": "طيس بلاستيك قديمة", "value": 6, "tier": "junk"},
                {"icon": "🛞", "img": "/static/images/auction/car_wheels_basic.png", "name": "جنوط ستيل عادية", "value": 12, "tier": "basic"},
                {"icon": "🏎️", "img": "/static/images/auction/car_wheels_pro.png", "name": "جنوط سبورت متوسطة", "value": 19, "tier": "mid"},
            ],
        },
        {
            "slot": "paint",
            "variants": [
                {"tier": "basic", "icon": "🎨", "name": "3️⃣ بوية فضية لامعة", "hint": "رشّ بوية نظيفة وأنيقة للهيكل", "value": 14},
                {"tier": "mid", "icon": "🚙", "name": "3️⃣ لون أزرق ميتاليك رياضي", "hint": "لمعة معدنية تلفت الأنظار في الشارع", "value": 28},
                {"tier": "pro", "icon": "✨", "name": "3️⃣ تغليف ذهبي ونيون فاخر", "hint": "أفخم تغليف لسيارات السوبركار", "value": 46},
            ],
            "free_pool": [
                {"icon": "🧽", "name": "بوية مطفية باهتة", "value": 6, "tier": "junk"},
                {"icon": "🎨", "name": "دهان عادي بسيط", "value": 12, "tier": "basic"},
                {"icon": "🚘", "name": "تلميع وبوية جيدة", "value": 20, "tier": "mid"},
            ],
        },
        {
            "slot": "spoiler",
            "variants": [
                {"tier": "basic", "icon": "🏁", "img": "/static/images/auction/car_spoiler_mid.png", "name": "4️⃣ جناح خلفي صغير", "hint": "لمسة رياضية خفيفة في الخلف", "value": 12},
                {"tier": "mid", "icon": "✈️", "img": "/static/images/auction/car_spoiler_mid.png", "name": "4️⃣ جناح سبورت عريض", "hint": "ثبات إضافي عند السرعات العالية", "value": 25},
                {"tier": "pro", "icon": "🔥", "img": "/static/images/auction/car_spoiler_pro.png", "name": "4️⃣ جناح كاربون GT سباقات", "hint": "أيروديناميك سباقات احترافي بالكامل", "value": 42},
            ],
            "free_pool": [
                {"icon": "📏", "name": "بدون جناح (عادي)", "value": 5, "tier": "junk"},
                {"icon": "🏁", "img": "/static/images/auction/car_spoiler_mid.png", "name": "شفة خلفية بسيطة", "value": 11, "tier": "basic"},
                {"icon": "✈️", "img": "/static/images/auction/car_spoiler_pro.png", "name": "جناح رياضي جيد", "value": 18, "tier": "mid"},
            ],
        },
        {
            "slot": "lights",
            "variants": [
                {"tier": "basic", "icon": "💡", "img": "/static/images/auction/car_lights_basic.png", "name": "5️⃣ أنوار زينون أمامية", "hint": "إضاءة ليلية واضحة على الطريق", "value": 13},
                {"tier": "mid", "icon": "🔦", "img": "/static/images/auction/car_lights_pro.png", "name": "5️⃣ أنوار ليد ماتريكس حادة", "hint": "مظهر عصري وإضاءة قوية جداً", "value": 24},
                {"tier": "pro", "icon": "🌈", "img": "/static/images/auction/car_lights_pro.png", "name": "5️⃣ أنوار ليد + نيون تحت السيارة", "hint": "إضاءة أندرغلو أسفل السيارة مثل أفلام السباق!", "value": 40},
            ],
            "free_pool": [
                {"icon": "🕯️", "img": "/static/images/auction/car_lights_basic.png", "name": "أنوار عادية بسيطة", "value": 6, "tier": "junk"},
                {"icon": "💡", "img": "/static/images/auction/car_lights_basic.png", "name": "أنوار هالوجين نظيفة", "value": 11, "tier": "basic"},
                {"icon": "🔦", "img": "/static/images/auction/car_lights_pro.png", "name": "كشافات ليد مع نيون", "value": 18, "tier": "mid"},
            ],
        },
        {
            "slot": "engine",
            "variants": [
                {"tier": "basic", "icon": "🔧", "img": "/static/images/auction/car_engine_mid.png", "name": "6️⃣ فلتر رياضي وعادم نظيف", "hint": "تحسين بسيط في عزم المحرك", "value": 16},
                {"tier": "mid", "icon": "💨", "img": "/static/images/auction/car_engine_mid.png", "name": "6️⃣ تيربو مزدوج وعادم رباعي", "hint": "تسارع قوي وصوت رياضي ممتع", "value": 32},
                {"tier": "pro", "icon": "🚀", "img": "/static/images/auction/car_engine_pro.png", "name": "6️⃣ محرك V12 سوبرتشارجر ناري", "hint": "أقوى محرك مع لهب عادم وسرعة خيالية!", "value": 54},
            ],
            "free_pool": [
                {"icon": "🐌", "name": "محرك 4 سلندر اقتصادي", "value": 7, "tier": "junk"},
                {"icon": "🔧", "img": "/static/images/auction/car_engine_mid.png", "name": "تعديل عادم خفيف", "value": 13, "tier": "basic"},
                {"icon": "💨", "img": "/static/images/auction/car_engine_pro.png", "name": "تيربو رياضي ناري", "value": 22, "tier": "mid"},
            ],
        },
    ],
    "houses": [
        {
            "slot": "bed",
            "variants": [
                {"tier": "basic", "icon": "🛏️", "name": "1️⃣ سرير فردي خشبي", "hint": "سرير عملي ومرتب لزاوية الشقة", "value": 15},
                {"tier": "mid", "icon": "🛏️", "name": "1️⃣ سرير مزدوج مريح", "hint": "فرشة طبية ووسائد مريحة جداً", "value": 28},
                {"tier": "pro", "icon": "👑", "name": "1️⃣ سرير فندقي ملكي فاخر", "hint": "تصميم 5 نجوم بإضاءة جانبية فخمة", "value": 48},
            ],
            "free_pool": [
                {"icon": "🛋️", "name": "مرتبة إسفنج أرضية", "value": 6, "tier": "junk"},
                {"icon": "🛏️", "name": "سرير حديد بسيط", "value": 12, "tier": "basic"},
                {"icon": "🛏️", "name": "سرير خشبي جيد", "value": 20, "tier": "mid"},
            ],
        },
        {
            "slot": "sofa",
            "variants": [
                {"tier": "basic", "icon": "🛋️", "name": "2️⃣ كنبة قماش بسيطة", "hint": "كنبة صغيرة ومريحة لاستقبال صديق", "value": 14},
                {"tier": "mid", "icon": "🛋️", "name": "2️⃣ طقم كنب مودرن", "hint": "تصميم عصري أنيق بألوان هادئة", "value": 27},
                {"tier": "pro", "icon": "✨", "name": "2️⃣ كنب جلدي فاخر + طاولة رخام", "hint": "صالة فخمة متكاملة داخل الشقة", "value": 46},
            ],
            "free_pool": [
                {"icon": "🪑", "name": "وسائد جلوس بسيطة", "value": 6, "tier": "junk"},
                {"icon": "🛋️", "name": "كنبة قماش صغيرة", "value": 12, "tier": "basic"},
                {"icon": "🛋️", "name": "كنبة صالة جيدة", "value": 19, "tier": "mid"},
            ],
        },
        {
            "slot": "tv",
            "variants": [
                {"tier": "basic", "icon": "📺", "name": "3️⃣ تلفزيون 43 بوصة", "hint": "شاشة واضحة لمشاهدة المباريات", "value": 14},
                {"tier": "mid", "icon": "📺", "name": "3️⃣ شاشة 65 بوصة 4K ذكية", "hint": "صورة فائقة الوضوح وتطبيقات البث", "value": 28},
                {"tier": "pro", "icon": "🎬", "name": "3️⃣ سينما منزلية 85 بوصة + ساوندبار", "hint": "تجربة سينما حقيقية داخل شقتك!", "value": 50},
            ],
            "free_pool": [
                {"icon": "📺", "name": "تلفزيون صغير قديم", "value": 6, "tier": "junk"},
                {"icon": "📺", "name": "تلفزيون 32 بوصة عادي", "value": 12, "tier": "basic"},
                {"icon": "📺", "name": "شاشة ذكية متوسطة", "value": 20, "tier": "mid"},
            ],
        },
        {
            "slot": "ac",
            "variants": [
                {"tier": "basic", "icon": "🌀", "name": "4️⃣ مروحة تبريد عمودية", "hint": "هواء منعش وبسيط للغرفة", "value": 11},
                {"tier": "mid", "icon": "❄️", "name": "4️⃣ مكيف شباك بارد", "hint": "تبريد سريع وقوي للصيف", "value": 24},
                {"tier": "pro", "icon": "❄️", "name": "4️⃣ مكيف سبليت إنفرتر ذكي", "hint": "هدوء تام وتبريد وتوزيع هواء مثالي", "value": 42},
            ],
            "free_pool": [
                {"icon": "🌬️", "name": "مروحة طاولة صغيرة", "value": 5, "tier": "junk"},
                {"icon": "🌀", "name": "مروحة عمودية جيدة", "value": 11, "tier": "basic"},
                {"icon": "❄️", "name": "مكيف صحراوي نظيف", "value": 18, "tier": "mid"},
            ],
        },
        {
            "slot": "carpet",
            "variants": [
                {"tier": "basic", "icon": "🧶", "name": "5️⃣ سجادة أرضية بسيطة", "hint": "تغطي أرضية الشقة بشكل مرتب", "value": 11},
                {"tier": "mid", "icon": "🪟", "name": "5️⃣ سجادة تركية وستائر أنيقة", "hint": "دفء وأناقة رائعة لأرضية الشقة", "value": 22},
                {"tier": "pro", "icon": "💎", "name": "5️⃣ سجادة فخمة + نجفة كريستال", "hint": "لمسة القصور التي تكمل جمال الشقة!", "value": 38},
            ],
            "free_pool": [
                {"icon": "🧹", "name": "حصيرة خفيفة صغيرة", "value": 5, "tier": "junk"},
                {"icon": "🧶", "name": "سجادة صغيرة بسيطة", "value": 10, "tier": "basic"},
                {"icon": "🪟", "name": "سجادة وستاير متوسطة", "value": 16, "tier": "mid"},
            ],
        },
    ],
}

RPS_CHOICES = ("rock", "paper", "scissors")
RPS_LABELS = {"rock": "✊ حجر", "paper": "✋ ورقة", "scissors": "✌️ مقص"}
RPS_BEATS = {"rock": "scissors", "paper": "rock", "scissors": "paper"}
RPS_SCENES = {
    ("rock", "scissors"): "✊ الحجر يحطّم ✌️ المقص بقوة!",
    ("scissors", "paper"): "✌️ المقص يقصّ ✋ الورقة إلى نصفين!",
    ("paper", "rock"): "✋ الورقة تلفّ ✊ الحجر وتسيطر عليه!",
}

MEMORY_EMOJIS = ["⚽", "🏆", "🚀", "🔥", "💎", "🦁", "🎯", "👑"]

QUIZ_DUEL_BANK = [
    ("ما هي عاصمة المملكة العربية السعودية؟", ["جدة", "الرياض", "مكة المكرمة", "الدمام"], 1),
    ("ما هي الدولة المصنّعة لسيارات تويوتا؟", ["ألمانيا", "اليابان", "كوريا", "أمريكا"], 1),
    ("كم عدد قارات العالم؟", ["5", "6", "7", "8"], 2),
    ("ما هو أكبر كوكب في المجموعة الشمسية؟", ["الأرض", "المريخ", "المشتري", "زحل"], 2),
    ("ما هو الحيوان الموجود في شعار لامبورغيني؟", ["الأسد", "الثور", "النمر", "الصقر"], 1),
    ("من هو اللاعب الوحيد الفائز بـ 8 كرات ذهبية؟", ["كريستيانو رونالدو", "ليونيل ميسي", "بيليه", "مارادونا"], 1),
    ("ما هو أسرع حيوان بري في العالم؟", ["الأسد", "الفهد الصياد", "الحصان", "الغزال"], 1),
    ("كم عدد ساعات اليوم الواحد؟", ["12", "20", "24", "30"], 2),
    ("ما هو أكبر محيط في العالم؟", ["الأطلسي", "الهندي", "الهادئ", "المتجمد"], 2),
    ("شيء يمشي بلا أرجل ويبكي بلا عيون، ما هو؟", ["السحاب", "الريح", "الوقت", "الظل"], 0),
    ("ما هو الشيء الذي كلما أخذت منه كبر؟", ["البحر", "الحفرة", "الجبل", "النار"], 1),
    ("ما هو الكوكب المعروف بالكوكب الأحمر؟", ["الزهرة", "المريخ", "عطارد", "نبتون"], 1),
    ("كم عدد الحلقات في شعار سيارات أودي؟", ["3", "4", "5", "6"], 1),
    ("ما هو العضو الذي يضخ الدم في جسم الإنسان؟", ["الرئة", "الكبد", "القلب", "المعدة"], 2),
    ("كم عدد أيام السنة الميلادية العادية؟", ["360", "364", "365", "366"], 2),
    ("ما هو الحيوان الذي يُلقب بسفينة الصحراء؟", ["الحصان", "الجمل", "الصقر", "الثعلب"], 1),
]


def _pick_duel_question(used_idxs):
    avail = [i for i in range(len(QUIZ_DUEL_BANK)) if i not in used_idxs]
    if not avail:
        avail = list(range(len(QUIZ_DUEL_BANK)))
    idx = random.choice(avail)
    q_txt, opts, ans = QUIZ_DUEL_BANK[idx]
    return idx, {"text": q_txt, "options": list(opts), "correct": ans}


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
            "last_event": "✊✋✌️ اختر حجر أو ورقة أو مقص — الأول إلى 5 نقاط يفوز!",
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
        mines = sorted(random.sample(range(64), 10))
        return {
            "size": 8,
            "mines": mines,
            "opened": [False] * 64,
            "hearts": [3, 3],
            "scores": [0, 0],
            "target": 12,
            "turn_seat": 0,
            "winner_seat": None,
            "priv_radar": [False, False],
            "last_event": "💣 شبكة 8×8 — لكل لاعب 3 قلوب ❤️❤️❤️! اجمع 12 جوهرة 💎 أو تجنّب فقدان قلوبك!",
        }
    if game_type == "quiz_duel":
        q_idx, q_obj = _pick_duel_question([])
        return {
            "scores": [0, 0],
            "target": 5,
            "round": 1,
            "used": [q_idx],
            "question": q_obj,
            "answered_wrong": [False, False],
            "winner_seat": None,
            "priv_peeked": [False, False],
            "last_event": "⚡ أسرع من يجيب صح يفوز بالجولة! الأول إلى 5 نقاط هو الفائز!",
        }
    if game_type == "auction":
        n = max(2, len(players))
        return {
            "phase": "pick_category",  # pick_category | bidding | finished
            "category": None,
            "items": [],
            "item_idx": 0,
            "budgets": [100] * n,
            "display_budgets": [100] * n,
            "scores": [0] * n,  # total true market value won
            "won_items": [[] for _ in range(n)],
            "current_bid": 0,
            "highest_bidder": None,
            "passed": [False] * n,
            "turn_seat": 0,
            "winner_seat": None,
            "is_draw": False,
            "priv_peeked": [False] * n,
            "bot_caps": {},
            "bid_seq": 0,
            "last_bid_banner": None,
            "self_buy_queue": [],
            "self_buy_options": [],
            "self_buy_winner_note": "",
            "last_event": "🔨 اختر نوع المزاد للبدء! كل لاعب معاه 100$ — والمخالف عن الشراء بالمزاد يروح يشتري لنفسه!",
        }
    return {}


def _auction_build_round_items(cat: str) -> list[dict]:
    if cat in ("pc", "cars", "houses"):
        slots = AUCTION_SLOT_POOLS[cat]
    else:
        all_slots = [s for sub in AUCTION_SLOT_POOLS.values() for s in sub]
        slots = random.sample(all_slots, min(5, len(all_slots)))
    tier_weights = {"basic": 50, "mid": 35, "pro": 15}
    pro_count = 0
    built = []
    for entry in slots:
        variants = list(entry["variants"])
        if pro_count >= 2:
            non_pro = [v for v in variants if v.get("tier") != "pro"]
            if non_pro:
                variants = non_pro
        weights = [tier_weights.get(v.get("tier"), 30) for v in variants]
        chosen_var = dict(random.choices(variants, weights=weights, k=1)[0])
        if chosen_var.get("tier") == "pro":
            pro_count += 1
        chosen_var["value"] = max(6, int(chosen_var.get("value", 15)) + random.randint(-3, 3))
        chosen_var["slot"] = entry["slot"]
        chosen_var["free_pool"] = list(entry.get("free_pool") or DEFAULT_FREE_POOL)
        chosen_var["slot_variants"] = [dict(v) for v in entry["variants"]]
        built.append(chosen_var)
    return built


def _auction_build_self_buy_options(item: dict) -> list[dict]:
    """Build 3 priced self-buy shop options (basic / mid / pro) for non-winners of this slot."""
    slot = item.get("slot", "")
    variants = list(item.get("slot_variants") or [])
    free_pool = list(item.get("free_pool") or DEFAULT_FREE_POOL)

    def _by_tier(src_list, tier):
        for x in src_list:
            if x.get("tier") == tier:
                return dict(x)
        return dict(src_list[0]) if src_list else {"icon": "📦", "name": "قطعة عادية", "value": 10, "tier": tier}

    eco = _by_tier(free_pool, "basic")
    if not eco.get("img") and variants:
        eco_v = _by_tier(variants, "basic")
        eco["img"] = eco_v.get("img", "")
    mid = _by_tier(variants, "mid")
    pro = _by_tier(variants, "pro")

    specs = [
        ("basic", eco, max(2, min(6, int(eco.get("value", 12)) // 3))),
        ("mid", mid, max(7, min(14, int(mid.get("value", 24)) // 2))),
        ("pro", pro, max(15, min(24, int(round(int(pro.get("value", 40)) * 0.55))))),
    ]
    out = []
    for tier, src, price in specs:
        out.append({
            "slot": slot,
            "tier": tier,
            "icon": src.get("icon", "🛒"),
            "name": src.get("name", "قطعة"),
            "img": src.get("img", ""),
            "value": int(src.get("value", 12)),
            "price": int(price),
            "hint": src.get("hint", f"اشترِ هذه القطعة لنفسك مقابل {price}$"),
        })
    return out


def _auction_start_self_buy(state: dict, players: list[dict], item: dict, exclude_seat: int | None, winner_msg: str):
    n = len(state["budgets"])
    queue = [i for i in range(n) if i != exclude_seat]
    if not queue:
        _auction_advance_item_or_finish(state, players, winner_msg)
        return
    state["phase"] = "self_buy"
    state["self_buy_queue"] = queue
    state["self_buy_options"] = _auction_build_self_buy_options(item)
    state["self_buy_winner_note"] = winner_msg
    state["turn_seat"] = queue[0]
    next_name = players[queue[0]]["username"] if queue[0] < len(players) else f"لاعب {queue[0] + 1}"
    state["last_event"] = f"{winner_msg} | 🛒 الآن دور {next_name} يروح يشتري لنفسه قطعة!"


def _auction_set_banner(state: dict, seat: int, actor: str, kind: str, amount: int, total: int, text: str):
    state["bid_seq"] = int(state.get("bid_seq") or 0) + 1
    state["last_bid_banner"] = {
        "seq": state["bid_seq"],
        "seat": seat,
        "actor": actor,
        "kind": kind,
        "amount": amount,
        "total": total,
        "text": text,
    }


def _auction_next_active_seat(passed: list[bool], after_seat: int) -> int | None:
    n = len(passed)
    for offset in range(1, n + 1):
        cand = (after_seat + offset) % n
        if not passed[cand]:
            return cand
    return None


def _auction_award_free_to_others(state: dict, players: list[dict], item: dict, exclude_seat: int | None) -> str:
    n = len(state["budgets"])
    pool = item.get("free_pool") or DEFAULT_FREE_POOL
    slot = item.get("slot", "")
    notes = []
    for p in range(n):
        if p == exclude_seat:
            continue
        fg = random.choice(pool)
        state["scores"][p] += fg["value"]
        state["won_items"][p].append(
            {
                "slot": slot,
                "icon": fg["icon"],
                "name": fg["name"],
                "img": fg.get("img", ""),
                "paid": 0,
                "value": fg["value"],
                "is_free": True,
                "tier": fg.get("tier", "basic"),
            }
        )
        pname = players[p]["username"] if p < len(players) else f"لاعب {p + 1}"
        notes.append(f"🎁 حصل {pname} مجاناً على {fg['icon']} {fg['name']}")
    return (" | " + " • ".join(notes)) if notes else ""


def _auction_advance_item_or_finish(state: dict, players: list[dict], sale_msg: str):
    n = len(state["budgets"])
    state["item_idx"] += 1
    state["current_bid"] = 0
    state["highest_bidder"] = None
    state["passed"] = [False] * n
    state["priv_peeked"] = [False] * n
    state["bot_caps"] = {}
    if state["item_idx"] >= len(state["items"]):
        state["phase"] = "finished"
        best_tuple = max((state["scores"][i], state["budgets"][i]) for i in range(n))
        winners = [i for i in range(n) if (state["scores"][i], state["budgets"][i]) == best_tuple]
        if len(winners) > 1:
            state["is_draw"] = True
            state["last_event"] = f"{sale_msg} — 🤝 انتهى المزاد بالتعادل!"
        else:
            w = winners[0]
            wname = players[w]["username"] if w < len(players) else f"لاعب {w + 1}"
            state["winner_seat"] = w
            state["last_event"] = f"{sale_msg} — 🏆 انتهى المزاد وفاز {wname} بثروة قيمتها {state['scores'][w]}$!"
    else:
        nxt_item = state["items"][state["item_idx"]]
        state["turn_seat"] = state["item_idx"] % n
        tname = players[state["turn_seat"]]["username"] if state["turn_seat"] < len(players) else f"لاعب {state['turn_seat'] + 1}"
        state["last_event"] = f"{sale_msg} | القطعة #{state['item_idx'] + 1}: {nxt_item['icon']} {nxt_item['name']} — دور {tname}!"


def _auction_settle_after_pass(state: dict, players: list[dict], actor_seat: int, pass_note: str):
    n = len(state["budgets"])
    active = [i for i in range(n) if not state["passed"][i]]
    item = state["items"][state["item_idx"]]
    if len(active) == 0:
        _auction_set_banner(state, actor_seat, "", "pass", 0, 0, "⏭️ انسحب الجميع — يروح كل لاعب يشتري لنفسه!")
        _auction_start_self_buy(state, players, item, None, f"⏭️ انسحب الجميع من {item['icon']} {item['name']}!")
        return
    if len(active) == 1 and state["highest_bidder"] == active[0]:
        w = active[0]
        paid = state["current_bid"]
        state["budgets"][w] = max(0, state["budgets"][w] - paid)
        disp = state.get("display_budgets")
        if isinstance(disp, list) and w < len(disp):
            disp[w] = max(0, disp[w] - paid)
        state["scores"][w] += item["value"]
        state["won_items"][w].append(
            {
                "slot": item.get("slot", ""),
                "icon": item["icon"],
                "name": item["name"],
                "img": item.get("img", ""),
                "paid": paid,
                "value": item["value"],
                "is_free": False,
                "tier": item.get("tier", "pro"),
            }
        )
        wname = players[w]["username"] if w < len(players) else f"لاعب {w + 1}"
        _auction_set_banner(state, w, wname, "sold", paid, paid, f"🔨 مبروك لـ {wname}! اشترى {item['name']} بـ {paid}$!")
        _auction_start_self_buy(
            state,
            players,
            item,
            w,
            f"🔨 مبروك لـ {wname}! اشترى {item['icon']} {item['name']} بـ {paid}$ (قيمتها {item['value']}$)",
        )
        return
    nxt = _auction_next_active_seat(state["passed"], actor_seat)
    state["turn_seat"] = nxt if nxt is not None else active[0]
    tname = players[state["turn_seat"]]["username"] if state["turn_seat"] < len(players) else f"لاعب {state['turn_seat'] + 1}"
    actor_name = players[actor_seat]["username"] if actor_seat < len(players) else f"لاعب {actor_seat + 1}"
    _auction_set_banner(state, actor_seat, actor_name, "pass", 0, state["current_bid"], f"⏭️ {actor_name} قال: روح! (انسحب)")
    state["last_event"] = f"{pass_note} — الدور الآن على {tname}."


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


def mini_apply_action(game_type: str, state: dict, seat: int, action: dict, players: list[dict], is_privileged: bool = False):
    max_seats = max(2, len(players)) if game_type == "auction" else 2
    if not isinstance(seat, int) or seat < 0 or seat >= max_seats:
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

    # -------- 1. RPS (Cinematic Duel) --------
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
            if len(players) > opp and players[opp].get("is_bot") and state["picks"][opp] is None:
                state["picks"][opp] = random.choice(RPS_CHOICES)
            if state["picks"][0] and state["picks"][1]:
                p0, p1 = state["picks"]
                p0_name = players[0]["username"]
                p1_name = players[1]["username"]
                if p0 == p1:
                    scene = f"🤝 تعادل! كلاكما اختار {RPS_LABELS[p0]}"
                    r_win = None
                elif RPS_BEATS[p0] == p1:
                    state["scores"][0] += 1
                    scene = RPS_SCENES.get((p0, p1), "")
                    r_win = 0
                else:
                    state["scores"][1] += 1
                    scene = RPS_SCENES.get((p1, p0), "")
                    r_win = 1
                state["last_round"] = {
                    "p0": p0,
                    "p1": p1,
                    "p0_name": p0_name,
                    "p1_name": p1_name,
                    "winner": r_win,
                    "scene": scene,
                    "seq": state["round"],
                }
                state["last_event"] = scene if r_win is None else f"🏆 {players[r_win]['username']} فاز بالجولة! {scene}"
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

    # -------- 4. MINES (8x8 + 3 Hearts + Admin Radar & Defuse) --------
    if game_type == "mines":
        if act == "priv_radar":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["priv_radar"][seat] = True
            return state, None
        if act == "priv_defuse":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            idx = action.get("idx")
            if isinstance(idx, int) and idx in state["mines"]:
                state["mines"].remove(idx)
                state["last_event"] = f"🛠️ ألغى المسؤول {pname} لغماً من الخريطة!"
            elif state["mines"]:
                state["mines"].pop(0)
                state["last_event"] = f"🛠️ ألغى المسؤول {pname} أحد الألغام المخفية!"
            else:
                return state, "لا توجد ألغام متبقية لإلغائها!"
            return state, None
        if state["turn_seat"] != seat:
            return state, "ليس دورك الآن."
        if act == "open":
            idx = action.get("idx")
            if not isinstance(idx, int) or not (0 <= idx < 64):
                return state, "مربع غير صالح."
            if state["opened"][idx]:
                return state, "هذا المربع مفتوح مسبقاً."
            state["opened"][idx] = True
            if idx in state["mines"]:
                state["hearts"][seat] = max(0, state["hearts"][seat] - 1)
                if state["hearts"][seat] <= 0:
                    state["winner_seat"] = opp
                    state["last_event"] = f"💥 فقد {pname} جميع قلوبه! فاز {players[opp]['username']}!"
                else:
                    state["turn_seat"] = opp
                    state["last_event"] = f"💥 لغم! خسر {pname} قلباً (المتبقي {state['hearts'][seat]} ❤️) — دور {players[opp]['username']}."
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

    # -------- 5. QUIZ DUEL (1v1 أسئلة وجواب — أسرع إجابة صح تفوز) --------
    if game_type == "quiz_duel":
        if act == "priv_peek":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["priv_peeked"][seat] = True
            return state, None
        if act == "answer":
            try:
                opt = int(action.get("opt"))
            except (TypeError, ValueError):
                return state, "اختر إجابة صحيحة."
            if not (0 <= opt <= 3):
                return state, "خيار غير صالح."
            q = state["question"]
            if opt == q["correct"]:
                state["scores"][seat] += 1
                if state["scores"][seat] >= state["target"]:
                    state["winner_seat"] = seat
                    state["last_event"] = f"🏆 أنت الفائز يا {pname}! حسمت تحدي الأسئلة بـ {state['scores'][seat]} نقاط!"
                else:
                    nxt_idx, nxt_q = _pick_duel_question(state["used"])
                    state["used"].append(nxt_idx)
                    state["question"] = nxt_q
                    state["round"] += 1
                    state["answered_wrong"] = [False, False]
                    state["priv_peeked"] = [False, False]
                    state["last_event"] = f"⚡ أسرع إجابة صح من {pname}! انتقلنا للسؤال التالي!"
            else:
                state["answered_wrong"][seat] = True
                if len(players) > opp and players[opp].get("is_bot"):
                    # Bot answers on human mistake
                    state["scores"][opp] += 1
                    if state["scores"][opp] >= state["target"]:
                        state["winner_seat"] = opp
                        state["last_event"] = f"🤖 فاز {players[opp]['username']} بتحدي الأسئلة!"
                    else:
                        nxt_idx, nxt_q = _pick_duel_question(state["used"])
                        state["used"].append(nxt_idx)
                        state["question"] = nxt_q
                        state["round"] += 1
                        state["answered_wrong"] = [False, False]
                        state["priv_peeked"] = [False, False]
                        state["last_event"] = f"❌ إجابة خاطئة من {pname} — خطف {players[opp]['username']} النقطة!"
                elif all(state["answered_wrong"]):
                    nxt_idx, nxt_q = _pick_duel_question(state["used"])
                    state["used"].append(nxt_idx)
                    state["question"] = nxt_q
                    state["round"] += 1
                    state["answered_wrong"] = [False, False]
                    state["priv_peeked"] = [False, False]
                    state["last_event"] = "❌ أخطأ كلاكما — ننتقل للسؤال التالي!"
                else:
                    state["last_event"] = f"❌ إجابة خاطئة من {pname} — الفرصة الآن لـ {players[opp]['username']}!"
            return state, None
        return state, "إجراء غير معروف."

    # -------- 6. AUCTION (لعبة المزاد) --------
    if game_type == "auction":
        if act == "priv_peek":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["priv_peeked"][seat] = True
            return state, None
        if act == "priv_add_1000":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["budgets"][seat] += 1000
            return state, None
        if act == "priv_add_billion":
            if not is_privileged:
                return state, "متاحة للمسؤول بالقدرات فقط."
            state["budgets"][seat] += 1_000_000_000
            return state, None

        if state.get("phase") == "pick_category":
            if act != "select_category":
                return state, "اختر نوع المزاد أولاً!"
            cat = action.get("category")
            if cat not in AUCTION_CATEGORY_LABELS:
                return state, "قسم غير صالح."
            state["items"] = _auction_build_round_items(cat)
            state["category"] = cat
            state["item_idx"] = 0
            state["phase"] = "bidding"
            state["turn_seat"] = 0
            first_item = state["items"][0]
            tname = players[0]["username"] if players else "لاعب 1"
            state["last_event"] = (
                f"🔨 بدأ مزاد «{AUCTION_CATEGORY_LABELS[cat]}»! "
                f"القطعة #1: {first_item['icon']} {first_item['name']} — دور {tname} للمزايدة!"
            )
            return state, None

        if state.get("phase") == "self_buy":
            if state.get("turn_seat") != seat:
                return state, "ليس دورك للشراء الآن."
            if act != "self_buy":
                return state, "اختر قطعة تشتريها لنفسك أولاً!"
            opts = list(state.get("self_buy_options") or [])
            if not opts:
                state["phase"] = "bidding"
                _auction_advance_item_or_finish(state, players, state.get("self_buy_winner_note") or "")
                return state, None
            try:
                opt_idx = int(action.get("opt_idx"))
            except (TypeError, ValueError):
                return state, "اختر قطعة صحيحة."
            budget = state["budgets"][seat]
            min_price = min(o["price"] for o in opts)
            if opt_idx == -1:
                if budget >= min_price:
                    return state, f"لديك رصيد كافٍ ({budget}$) للشراء — اختر إحدى القطع!"
                chosen = dict(min(opts, key=lambda o: o["price"]))
                paid = max(0, budget)
                is_free_emerg = paid == 0
            elif 0 <= opt_idx < len(opts):
                chosen = dict(opts[opt_idx])
                if budget < chosen["price"]:
                    if budget < min_price and opt_idx == 0:
                        paid = max(0, budget)
                        is_free_emerg = paid == 0
                    else:
                        return state, f"رصيدك المتبقي ({budget}$) لا يكفي لشراء هذه القطعة ({chosen['price']}$)!"
                else:
                    paid = chosen["price"]
                    is_free_emerg = False
            else:
                return state, "خيار غير صالح."

            state["budgets"][seat] = max(0, state["budgets"][seat] - paid)
            disp = state.get("display_budgets")
            if isinstance(disp, list) and seat < len(disp):
                disp[seat] = max(0, disp[seat] - paid)
            state["scores"][seat] += chosen["value"]
            state["won_items"][seat].append(
                {
                    "slot": chosen.get("slot", ""),
                    "icon": chosen["icon"],
                    "name": chosen["name"],
                    "img": chosen.get("img", ""),
                    "paid": paid,
                    "value": chosen["value"],
                    "is_free": is_free_emerg,
                    "tier": chosen.get("tier", "basic"),
                }
            )
            buy_note = f"🛒 اشترى {pname} لنفسه: {chosen['icon']} {chosen['name']} بـ {paid}$!"
            _auction_set_banner(state, seat, pname, "sold", paid, paid, buy_note)
            q = [s_i for s_i in (state.get("self_buy_queue") or []) if s_i != seat]
            state["self_buy_queue"] = q
            if q:
                state["turn_seat"] = q[0]
                nxt_name = players[q[0]]["username"] if q[0] < len(players) else f"لاعب {q[0] + 1}"
                state["last_event"] = f"{buy_note} | 🛒 الدور الآن على {nxt_name} ليشتري لنفسه!"
            else:
                state["phase"] = "bidding"
                state["self_buy_options"] = []
                state["self_buy_winner_note"] = ""
                _auction_advance_item_or_finish(state, players, buy_note)
            return state, None

        if state.get("phase") != "bidding":
            return state, "المزاد غير نشط حالياً."
        if state.get("turn_seat") != seat:
            return state, "ليس دورك الآن."
        if state["passed"][seat]:
            return state, "لقد انسحبت من هذه القطعة — انتظر القطعة التالية!"

        if act == "bid":
            try:
                amt = int(action.get("amount"))
            except (TypeError, ValueError):
                return state, "مبلغ غير صالح."
            if amt < 1 or amt > 1_000_000_000:
                return state, "أدخل مبلغ زيادة صحيح (1$ فأكثر)!"
            new_bid = state["current_bid"] + amt
            if new_bid > state["budgets"][seat]:
                return state, f"رصيدك المتبقي ({state['budgets'][seat]}$) لا يكفي للمزايدة بـ {new_bid}$! اضغط «روح»."
            state["current_bid"] = new_bid
            state["highest_bidder"] = seat
            n = len(state["budgets"])
            other_active = [i for i in range(n) if i != seat and not state["passed"][i]]
            if not other_active:
                item = state["items"][state["item_idx"]]
                state["budgets"][seat] = max(0, state["budgets"][seat] - new_bid)
                disp = state.get("display_budgets")
                if isinstance(disp, list) and seat < len(disp):
                    disp[seat] = max(0, disp[seat] - new_bid)
                state["scores"][seat] += item["value"]
                state["won_items"][seat].append(
                    {
                        "slot": item.get("slot", ""),
                        "icon": item["icon"],
                        "name": item["name"],
                        "img": item.get("img", ""),
                        "paid": new_bid,
                        "value": item["value"],
                        "is_free": False,
                        "tier": item.get("tier", "pro"),
                    }
                )
                _auction_set_banner(state, seat, pname, "sold", amt, new_bid, f"🔨 {pname} زايد بـ {amt}$ وحسمها مقابل {new_bid}$!")
                _auction_start_self_buy(
                    state,
                    players,
                    item,
                    seat,
                    f"🔨 فاز {pname} بـ {item['icon']} {item['name']} مقابل {new_bid}$ (قيمتها {item['value']}$)",
                )
            else:
                nxt = _auction_next_active_seat(state["passed"], seat)
                state["turn_seat"] = nxt if nxt is not None else other_active[0]
                tname = players[state["turn_seat"]]["username"] if state["turn_seat"] < len(players) else f"لاعب {state['turn_seat'] + 1}"
                emo_bid = "🔥" if amt >= 5 else "💵"
                _auction_set_banner(state, seat, pname, "bid", amt, new_bid, f"{emo_bid} {pname} زايد بـ {amt}$! (السعر الآن {new_bid}$)")
                state["last_event"] = f"{emo_bid} {pname} زايد بـ {amt}$! السعر الآن {new_bid}$ — الدور على {tname}."
            return state, None

        if act == "pass":
            state["passed"][seat] = True
            _auction_settle_after_pass(state, players, seat, f"⏭️ ضغط {pname} «روح» وانسحب من القطعة")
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
        closed = [i for i in range(64) if not state["opened"][i]]
        if closed:
            safe = [i for i in closed if i not in state["mines"]]
            pick = random.choice(safe) if (safe and difficulty == "hard" and random.random() < 0.78) else random.choice(closed)
            state, _ = mini_apply_action("mines", state, bot_seat, {"type": "open", "idx": pick}, players)
    elif game_type == "auction":
        if state.get("phase") == "pick_category":
            cat = random.choice(list(AUCTION_CATEGORY_LABELS.keys()))
            state, _ = mini_apply_action("auction", state, bot_seat, {"type": "select_category", "category": cat}, players)
        elif state.get("phase") == "self_buy":
            opts = state.get("self_buy_options") or []
            budget = state["budgets"][bot_seat]
            remaining_slots = max(1, len(state["items"]) - state["item_idx"])
            fair_share = max(2, budget / remaining_slots)
            affordable = [(i, o) for i, o in enumerate(opts) if budget >= o["price"]]
            if not affordable:
                chosen_idx = -1
            elif difficulty == "easy":
                chosen_idx = affordable[0][0]
            elif difficulty == "hard":
                under_share = [i for i, o in affordable if o["price"] <= fair_share * 1.45]
                chosen_idx = under_share[-1] if under_share else affordable[0][0]
            else:
                under_share = [i for i, o in affordable if o["price"] <= fair_share * 1.15]
                chosen_idx = under_share[-1] if under_share else affordable[0][0]
            state, _ = mini_apply_action("auction", state, bot_seat, {"type": "self_buy", "opt_idx": chosen_idx}, players)
        elif state.get("phase") == "bidding":
            item = state["items"][state["item_idx"]]
            val = item["value"]
            budget = state["budgets"][bot_seat]
            cur = state["current_bid"]
            caps = state.setdefault("bot_caps", {})
            cap_key = f"{state['item_idx']}:{bot_seat}"
            if cap_key not in caps:
                remaining = max(1, len(state["items"]) - state["item_idx"])
                fair_share = budget / remaining
                if difficulty == "easy":
                    cap = min(budget, random.randint(3, 12))
                elif difficulty == "hard":
                    cap = min(budget, max(6, int(round(val * random.uniform(0.38, 0.62)))), max(8, int(round(fair_share * 1.35))))
                else:
                    cap = min(budget, max(4, int(round(val * random.uniform(0.26, 0.50)))), max(6, int(round(fair_share * 1.15))))
                caps[cap_key] = cap
            cap = caps[cap_key]
            # Realistic bot folding behavior: folds naturally once price reaches its item limit
            early_fold = difficulty in ("easy", "medium") and cur >= max(5, int(cap * 0.78)) and random.random() < 0.28
            if cur + 1 > cap or early_fold:
                state, _ = mini_apply_action("auction", state, bot_seat, {"type": "pass"}, players)
            elif cur + 5 <= cap and random.random() < 0.35:
                state, _ = mini_apply_action("auction", state, bot_seat, {"type": "bid", "amount": 5}, players)
            else:
                state, _ = mini_apply_action("auction", state, bot_seat, {"type": "bid", "amount": 1}, players)
    return state


def mini_sanitize(game_type: str, state: dict, viewer_seat, players: list[dict], is_privileged: bool = False) -> dict:
    n_players = max(2, len(players)) if game_type == "auction" else 2
    my_seat = viewer_seat if isinstance(viewer_seat, int) and 0 <= viewer_seat < n_players else 0
    opp = 1 - (my_seat if my_seat in (0, 1) else 0)
    finished = state.get("winner_seat") is not None or bool(state.get("is_draw"))
    out = dict(state)
    out["is_privileged"] = bool(is_privileged)

    if game_type == "rps":
        peeked = bool(is_privileged and (state.get("priv_peeked") or [False, False])[my_seat])
        out["my_pick"] = state["picks"][my_seat]
        out["opp_picked"] = state["picks"][opp] is not None
        out["priv_opp_pick"] = RPS_LABELS.get(state["picks"][opp]) if ((peeked or finished) and state["picks"][opp]) else None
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
    elif game_type == "quiz_duel":
        peeked = bool(is_privileged and (state.get("priv_peeked") or [False, False])[my_seat])
        q = dict(state.get("question") or {})
        correct_idx = q.pop("correct", None)
        out["question"] = q
        out["priv_correct_idx"] = correct_idx if (finished or peeked) else None
    elif game_type == "auction":
        peeked_arr = state.get("priv_peeked") or [False] * n_players
        peeked = bool(is_privileged and my_seat < len(peeked_arr) and peeked_arr[my_seat])
        items = state.get("items") or []
        idx = int(state.get("item_idx") or 0)
        real_budgets = list(state.get("budgets") or [100] * n_players)
        disp_budgets = list(state.get("display_budgets") or real_budgets)
        visible_budgets = [
            (real_budgets[i] if (is_privileged and i == my_seat) else disp_budgets[i])
            for i in range(n_players)
        ]
        out["budgets"] = visible_budgets
        out["my_secret_cash"] = real_budgets[my_seat] if (is_privileged and real_budgets[my_seat] != disp_budgets[my_seat]) else None
        out["items_total"] = len(items)
        out["category_label"] = AUCTION_CATEGORY_LABELS.get(state.get("category") or "", "")
        cur_item = dict(items[idx]) if 0 <= idx < len(items) else None
        true_val = cur_item.pop("value", None) if cur_item else None
        if cur_item:
            cur_item.pop("free_pool", None)
            cur_item.pop("slot_variants", None)
        out["current_item"] = cur_item
        out["priv_true_value"] = true_val if (cur_item and (finished or peeked)) else None
        if state.get("phase") == "self_buy":
            out["self_buy_options"] = [
                {k: o[k] for k in ("slot", "tier", "icon", "name", "img", "price", "hint") if k in o}
                for o in (state.get("self_buy_options") or [])
            ]
        else:
            out["self_buy_options"] = []
        out.pop("items", None)
        out.pop("priv_peeked", None)
        out.pop("display_budgets", None)
        out.pop("bot_caps", None)
    return out
