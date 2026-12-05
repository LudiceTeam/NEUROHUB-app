"""
Builds static SEO landing pages into frontend/<slug>/index.html and rewrites frontend/sitemap.xml.

    python3 scripts/build_seo_pages.py

Each page targets one search query (e.g. "ChatGPT в России"), is plain HTML that crawlers
read without JavaScript, and sends visitors to the app at "/". Facts must match
frontend/js/plans.js and frontend/js/landing.js (free tier, Pro requests, video from Plus).
"""
import html
import json
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend")
BASE = "https://web.nexi.center"

PAGES = [
    {
        "slug": "chatgpt-v-rossii",
        "title": "ChatGPT в России без VPN и с оплатой российской картой — Veora",
        "description": "Модели GPT от OpenAI, а также Claude, Gemini, Llama и Grok в одном чате на русском. Работает в браузере, 25 бесплатных кредитов каждый день, подписка от 499 ₽ с оплатой картой РФ.",
        "h1": "ChatGPT в России: GPT-модели без VPN и оплата в рублях",
        "lead": "Оплатить ChatGPT Plus российской картой нельзя, а VPN и посредники неудобны. В Veora модели GPT от OpenAI доступны прямо в браузере, а рядом с ними Claude, Gemini, Llama, Mistral и ещё десятки нейросетей. Подписка оплачивается обычной российской картой или через СБП.",
        "sections": [
            ("Что вы получаете", [
                "Чат с моделями GPT на русском языке: тексты, код, переводы, учёба, работа с документами.",
                "Переключение модели прямо в диалоге: начали в GPT, продолжили в Claude или Gemini.",
                "Режим «Авто»: Veora сама подбирает модель под запрос.",
                "Анализ фото: прикрепите изображение и задайте вопрос.",
                "Картинки, озвучка и музыка в том же окне, без отдельных подписок.",
            ]),
            ("Сколько стоит", [
                "Бесплатно: 25 кредитов каждый день на быстрые модели, без привязки карты.",
                "Платные тарифы от 499 ₽ за 30 дней открывают все модели. Отменить можно в любой момент.",
                "Оплата через ЮKassa: российская банковская карта или СБП.",
            ]),
        ],
        "faq": [
            ("Это официальный ChatGPT?", "Нет. Veora — независимый сервис, который даёт доступ к моделям OpenAI GPT и другим нейросетям через их API в одном интерфейсе."),
            ("Нужен ли VPN?", "Нет, сайт открывается из России в обычном браузере на компьютере и телефоне."),
            ("Можно попробовать бесплатно?", "Да. После входа по email каждый день начисляется 25 бесплатных кредитов на быстрые модели."),
        ],
    },
    {
        "slug": "claude-v-rossii",
        "title": "Claude в России: Opus и Sonnet без VPN, оплата российской картой — Veora",
        "description": "Нейросеть Claude от Anthropic (Opus и Sonnet) в браузере без VPN и иностранной карты. Плюс GPT, Gemini и другие модели в одном чате. Подписка от 499 ₽, оплата в рублях.",
        "h1": "Claude в России: Opus и Sonnet без VPN и иностранной карты",
        "lead": "Claude от Anthropic хорошо пишет тексты, разбирает длинные документы и помогает с кодом, но из России к нему сложно подключиться и нечем заплатить. В Veora Claude Opus и Claude Sonnet работают в браузере, а подписка оплачивается российской картой.",
        "sections": [
            ("Для чего берут Claude", [
                "Длинные тексты, статьи и редактура на хорошем русском языке.",
                "Код: объяснение, рефакторинг, поиск ошибок.",
                "Разбор договоров, отчётов и больших документов.",
                "Сравнение ответов: тот же вопрос можно задать GPT или Gemini, не уходя из чата.",
            ]),
            ("Как получить доступ", [
                "Войдите по email, пароль не нужен.",
                "Claude Opus и Sonnet — топовые модели, они расходуют Pro-запросы. Один Pro-запрос в месяц есть даже на бесплатном тарифе, чтобы попробовать.",
                "На платных тарифах от 499 ₽ за 30 дней Pro-запросы обновляются каждый месяц.",
            ]),
        ],
        "faq": [
            ("Это официальный сайт Claude?", "Нет. Veora — независимый сервис, который подключает модели Anthropic Claude через API вместе с другими нейросетями."),
            ("Как оплатить?", "Российской банковской картой или через СБП, платёж проходит через ЮKassa."),
            ("Какие ещё модели есть?", "GPT от OpenAI, Gemini от Google, Llama, Mistral, Qwen, Grok, Kimi и другие, всего больше 30 моделей."),
        ],
    },
    {
        "slug": "generaciya-kartinok",
        "title": "Нейросеть для генерации картинок онлайн на русском — Veora",
        "description": "Генерация изображений по тексту: GPT Image, FLUX, Gemini Image, Seedream в одном окне. Пишите запрос по-русски, редактируйте фото. Работает без VPN, оплата российской картой.",
        "h1": "Нейросеть для картинок: несколько генераторов в одном окне",
        "lead": "Опишите картинку по-русски, и Veora нарисует её в выбранной модели: GPT Image, FLUX, Gemini Image или Seedream. Не нужно заводить аккаунты в каждом сервисе и платить за каждый отдельно.",
        "sections": [
            ("Что можно сделать", [
                "Картинки по текстовому описанию для соцсетей, презентаций и сайтов.",
                "Сравнить результат разных генераторов на одном запросе.",
                "Отредактировать своё фото: прикрепите изображение и опишите, что поменять.",
                "Улучшить запрос одной кнопкой (на тарифе Plus и выше).",
            ]),
            ("Условия", [
                "Генерация картинок входит во все платные тарифы, от 499 ₽ за 30 дней.",
                "На бесплатном тарифе есть 1 Pro-запрос в месяц, чтобы попробовать генерацию.",
                "С тарифа Plus картинки без водяного знака.",
            ]),
        ],
        "faq": [
            ("Можно писать запрос на русском?", "Да, запросы на русском понимают все генераторы в Veora."),
            ("Можно ли использовать картинки в работе?", "Да, картинки ваши. С тарифа Plus они сохраняются без водяного знака."),
        ],
    },
    {
        "slug": "generaciya-video",
        "title": "Генерация видео нейросетью: Google Veo и Kling онлайн — Veora",
        "description": "Создавайте короткие видео по тексту в Google Veo и Kling прямо в браузере. Без VPN и иностранной карты, оплата в рублях. Плюс чат с GPT, Claude и Gemini.",
        "h1": "Генерация видео нейросетью: Veo и Kling без VPN",
        "lead": "Google Veo и Kling делают короткие ролики по текстовому описанию. В Veora их можно запустить в браузере из России и оплатить подписку российской картой, без зарубежных аккаунтов.",
        "sections": [
            ("Для чего", [
                "Короткие ролики для Reels, Shorts и TikTok.",
                "Анимированные заставки и сцены для рекламы и презентаций.",
                "Быстрый прототип идеи до съёмки.",
            ]),
            ("Условия", [
                "Видео доступно с тарифа Plus (1 890 ₽ за 30 дней): 2 видео в месяц.",
                "На старших тарифах больше: Premium — 4, Max — 8, Elite — 18 видео в месяц.",
                "В том же аккаунте — чат с десятками моделей, картинки, озвучка и музыка.",
            ]),
        ],
        "faq": [
            ("Есть ли бесплатная генерация видео?", "Нет, видео дорогое в генерации и доступно с тарифа Plus. Чат с быстрыми моделями бесплатный: 25 кредитов в день."),
            ("Как оплатить?", "Российской картой или через СБП, платёж проходит через ЮKassa."),
        ],
    },
    {
        "slug": "ozvuchka-teksta",
        "title": "Озвучка текста нейросетью и клонирование голоса онлайн — Veora",
        "description": "Озвучивайте текст реалистичными голосами, клонируйте свой голос и генерируйте музыку. Работает в браузере, оплата российской картой. Плюс GPT, Claude и Gemini в одном чате.",
        "h1": "Озвучка текста нейросетью и клонирование голоса",
        "lead": "Вставьте текст и получите озвучку естественным голосом. Можно клонировать свой голос по образцу записи и озвучивать им что угодно. Всё в одном сервисе вместе с чат-ботами и генерацией картинок.",
        "sections": [
            ("Что умеет", [
                "Озвучка текста для видео, подкастов, обучающих курсов и презентаций.",
                "Клонирование голоса: запишите образец, и нейросеть будет говорить вашим голосом.",
                "Генерация музыки по описанию.",
                "Текст для озвучки можно сразу написать в GPT или Claude в том же окне.",
            ]),
            ("Условия", [
                "Озвучка и музыка входят во все платные тарифы, от 499 ₽ за 30 дней.",
                "Клонированные голоса — с тарифа Basic (890 ₽): 1 голос, на Plus — 3.",
                "Оплата российской картой или через СБП.",
            ]),
        ],
        "faq": [
            ("Можно ли клонировать чужой голос?", "Клонируйте только свой голос или голос человека, который дал на это согласие."),
            ("Поддерживается русский язык?", "Да, озвучка работает на русском и других языках."),
        ],
    },
]

CSS = """
:root{--bg:#f7f7f4;--surface:#fff;--border:#e4e4de;--text:#1b1c1a;--muted:#6d6e69;--accent:#5b4fc4;--accent-soft:#ecebf8}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:17px/1.65 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--accent)}
header,main,footer{max-width:760px;margin:0 auto;padding:0 20px}
header{display:flex;align-items:center;gap:10px;padding-top:20px;padding-bottom:20px}
header a.brand{display:inline-flex;align-items:center;gap:10px;color:var(--text);text-decoration:none;font:600 20px/1 Onest,Inter,sans-serif}
header img{width:30px;height:30px;border-radius:8px}
header .spacer{flex:1}
.btn{display:inline-block;background:var(--text);color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600}
.btn.small{padding:8px 16px;font-size:15px}
h1{font:600 clamp(30px,5vw,44px)/1.15 Onest,Inter,sans-serif;letter-spacing:-.03em;margin:28px 0 16px}
h2{font:600 24px/1.3 Onest,Inter,sans-serif;letter-spacing:-.02em;margin:40px 0 12px}
.lead{font-size:19px;color:#3a3b38}
.card{background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:8px 24px;margin-top:18px}
ul{padding-left:20px}li{margin:6px 0}
.cta{margin:28px 0;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.cta span{color:var(--muted);font-size:15px}
details{border-bottom:1px solid var(--border);padding:14px 0}
summary{cursor:pointer;font-weight:600}
nav.more{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
nav.more a{background:var(--accent-soft);border-radius:999px;padding:6px 14px;text-decoration:none;font-size:15px}
footer{color:var(--muted);font-size:14px;padding-top:40px;padding-bottom:40px}
"""


def esc(s):
    return html.escape(s, quote=True)


def page(p):
    url = f"{BASE}/{p['slug']}/"
    sections = "".join(
        f"<h2>{esc(h)}</h2><div class=\"card\"><ul>{''.join(f'<li>{esc(i)}</li>' for i in items)}</ul></div>"
        for h, items in p["sections"]
    )
    faq = "".join(f"<details><summary>{esc(q)}</summary><p>{esc(a)}</p></details>" for q, a in p["faq"])
    more = "".join(
        f'<a href="/{o["slug"]}/">{esc(o["h1"].split(":")[0])}</a>' for o in PAGES if o is not p
    )
    ld = [
        {
            "@context": "https://schema.org", "@type": "SoftwareApplication", "name": "Veora", "url": f"{BASE}/",
            "applicationCategory": "ProductivityApplication", "operatingSystem": "Web", "inLanguage": "ru",
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "RUB"},
        },
        {
            "@context": "https://schema.org", "@type": "FAQPage",
            "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in p["faq"]],
        },
    ]
    utm = f"/?utm_source=seo&utm_medium=landing&utm_campaign={p['slug']}"
    return f"""<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(p['title'])}</title>
<meta name="description" content="{esc(p['description'])}">
<link rel="canonical" href="{url}">
<link rel="icon" href="/logo.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Veora">
<meta property="og:url" content="{url}">
<meta property="og:title" content="{esc(p['h1'])}">
<meta property="og:description" content="{esc(p['description'])}">
<meta property="og:image" content="{BASE}/logo.png">
<meta property="og:locale" content="ru_RU">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=Onest:wght@600&display=swap" rel="stylesheet">
<style>{CSS}</style>
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
</head>
<body>
<header><a class="brand" href="/"><img src="/logo.png" alt="">Veora</a><span class="spacer"></span><a class="btn small" href="{utm}">Попробовать</a></header>
<main>
<h1>{esc(p['h1'])}</h1>
<p class="lead">{esc(p['lead'])}</p>
<div class="cta"><a class="btn" href="{utm}">Попробовать бесплатно</a><span>25 кредитов каждый день, без карты</span></div>
{sections}
<h2>Частые вопросы</h2>
{faq}
<div class="cta"><a class="btn" href="{utm}">Открыть Veora</a><span>Вход по email, пароль не нужен</span></div>
<h2>Ещё в Veora</h2>
<nav class="more">{more}</nav>
</main>
<footer>Veora — независимый сервис. Названия моделей и сервисов принадлежат их правообладателям.</footer>
</body>
</html>
"""


def main():
    for p in PAGES:
        d = os.path.join(ROOT, p["slug"])
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "index.html"), "w", encoding="utf-8") as f:
            f.write(page(p))
    urls = [f"  <url><loc>{BASE}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>"]
    urls += [f"  <url><loc>{BASE}/{p['slug']}/</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>" for p in PAGES]
    with open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "\n".join(urls) + "\n</urlset>\n")
    print("built", len(PAGES), "pages")


if __name__ == "__main__":
    main()
