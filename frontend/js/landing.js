import { MODEL_GROUPS } from "./config.js";
import { languageSwitch } from "./i18n.js";
import { SELLER as S, CONTACT_EMAIL } from "./legal.js";
import { PLANS, PACKS, FREE_PLAN, planFeatures, rubles, refreshPacks, packPromo, countdownText, startCountdowns, yearDeal, YEAR_PERCENT } from "./plans.js";

// Seller details required for payments (YooKassa) and consumer law (data lives in legal.js).
const SELLER = [
  ["Seller", S.name],
  ["Legal address", S.address],
  ["OGRNIP", S.ogrnip],
  ["INN", S.inn],
  ["Bank account", S.account],
  ["Bank", S.bank],
  ["Bank address", S.bankAddress],
  ["BIC", S.bic],
  ["Correspondent account", S.corrAccount],
  ["Contact email", `<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`],
];

const FEATURES = [
  { icon: "M12 3l2.5 5.5L20 9l-4.2 4 1 5.8L12 16l-4.8 2.8 1-5.8L4 9l5.5-.5z", title: "Every top model", text: "GPT, Claude, Gemini, Llama, Mistral, Qwen and more — switch in one tap, mid-conversation.", wide: true, art: "logos" },
  { icon: "M13 2L4 14h7l-1 8 9-12h-7z", title: "Auto mode", text: "Not sure which model to use? Veora picks the best one for every request." },
  { icon: "M4 6h16v12H4zM8 13l2.5-3 3 4 2-2.5L19 16", title: "Vision", text: "Attach up to five photos and ask anything about them." },
  { icon: "M4 5h16v14H4zM8 10a1.5 1.5 0 1 0 0-.01M20 15l-5-5-9 9", title: "Image generation", text: "Create images from a sentence with Gemini image models." },
  { icon: "M4 6h12v12H4zM16 10l4-2v8l-4-2", title: "Video generation", text: "Turn ideas into short clips with Google Veo 3.1." },
  { icon: "M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4", title: "Voice studio", text: "Lifelike speech in Russian, English and more — six voices, three models.", wide: true, art: "wave" },
  { icon: "M12 3a4 4 0 0 1 4 4v1a4 4 0 0 1-8 0V7a4 4 0 0 1 4-4zM5 21a7 7 0 0 1 14 0", title: "Custom GPTs", text: "Build your own assistants with custom instructions." },
  { icon: "M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM12 7v5l3 2", title: "Memory", text: "Veora remembers what matters about you, so answers get more personal." },
  { icon: "M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z", title: "Folders & pins", text: "Keep chats organized with folders, tags and pinned threads — drag and drop included.", wide: true },
  { icon: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z", title: "Encrypted history", text: "Messages are encrypted before they're stored. Delete any chat — with its images — whenever you want.", wide: true },
  { icon: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1", title: "Share chats", text: "Send a link to any conversation in one click." },
  { icon: "M5 4h9v16H5zM9 17h1M16 8h3v12h-6", title: "Any device", text: "Works in any browser — on your laptop, tablet or phone. Your chats follow you." },
];

const FAQ = [
  ["Can I pay without a subscription?", "Yes. Buy a video pack — 1, 5, 15 or 30 videos — or 5 Pro requests. It's a one-time payment with no automatic charges, works on any plan (the free one too), and nothing expires. The bigger the video pack, the cheaper each video: from 149 ₽ down to 93 ₽."],
  ["Is there a free plan?", "Yes. Every account gets 25 credits a day with fast models like GPT-6 Luna, Llama 4, Gemma and Mistral, plus a free Pro request every day for a top model, an image, a voice or music, and one free video. Any paid plan unlocks all 30+ models, images, video and voice."],
  ["What are credits?", "Your daily allowance. Fast models cost 1 credit per message; stronger ones cost a little more — for example Gemini 3 Flash 4 and GPT-5.4 mini 5. The cost is shown next to every model."],
  ["What is a Pro request?", "Top-tier models like Claude Opus and Sonnet, GPT-4o and Mistral Large — plus image and voice generation — use monthly Pro requests. Videos have their own monthly credits."],
  ["When do they refill?", "Credits refill every day; Pro requests and videos every month — automatically, up to your plan's limit."],
  ["Where do I subscribe?", "Right here on the site: open your account and pick a plan. Payments go through Stripe, and you can cancel anytime."],
  ["Is my chat history private?", "Messages are encrypted before they're saved to our database, and you can delete any chat — including its images — at any time."],
  ["Do I need a password?", "No. Sign in with Google or with a one-time code sent to your email. Sign in with Apple is coming to the web soon."],
];

// Logo strip under the hero (icons/models/*.svg, drawn in the text color).
const LABS = [
  ["openai", "OpenAI"], ["claude", "Anthropic"], ["gemini", "Google"], ["meta", "Meta"], ["mistral", "Mistral"],
  ["xai", "xAI"], ["qwen", "Qwen"], ["bytedance", "ByteDance"], ["kimi", "Moonshot"],
];

// Models the hero headline cycles through: "Ask GPT", "Ask Claude"…
const ROTATING = [
  ["openai", "GPT"], ["claude", "Claude"], ["gemini", "Gemini"], ["meta", "Llama"], ["mistral", "Mistral"], ["qwen", "Qwen"], ["xai", "Grok"],
];

const mark = (logo) => `<span class="l-logo-mark" style="-webkit-mask-image:url(icons/models/${logo}.svg);mask-image:url(icons/models/${logo}.svg)"></span>`;
const svgIcon = (d) => `<svg viewBox="0 0 24 24" class="l-icon" aria-hidden="true"><path d="${d}"/></svg>`;
const ARROW = `<svg viewBox="0 0 24 24" class="l-icon" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;

export function renderLanding(root, { onLogin, onSignup }) {
  const modelIds = MODEL_GROUPS.flatMap(([, ids]) => ids).filter((id) => id !== "auto");
  // "bytedance" and "bytedance-seed" are one lab.
  const providers = new Set(modelIds.map((id) => id.split("/")[0].replace(/-seed$/, "")));
  // Count distinct models: ":free" variants and voices of one TTS model aren't separate models.
  const unique = new Set(modelIds.map((id) => id.replace(/:[^/]+$/, "")));
  const modelCount = `${Math.floor(unique.size / 5) * 5}+`;
  const textGroups = MODEL_GROUPS.filter(([g]) => !["Smart", "Image generation", "Voice"].includes(g));

  const page = document.createElement("div");
  page.className = "landing";
  page.innerHTML = `
    <header class="l-nav">
      <a class="l-brand" href="#top"><img src="logo.png" alt="" width="28" height="28"><span>Veora</span></a>
      <nav class="l-links" aria-label="Sections">
        <a href="#features">Features</a><a href="#models">Models</a><a href="#plans">Plans</a><a href="#faq">FAQ</a>
      </nav>
      <div class="l-actions">
        <button class="l-btn ghost" type="button" data-action="login">Log in</button>
        <button class="l-btn primary" type="button" data-action="signup">Sign up</button>
      </div>
    </header>

    <main id="top">
      <section class="l-hero">
        <div class="l-emblem" aria-hidden="true">
          <span class="l-ring a"></span><span class="l-ring b"></span>
          <div class="l-orbit">
            ${LABS.slice(0, 8).map(([logo], i) => `<span style="--i:${i}"><span class="l-orbit-icon">${mark(logo)}</span></span>`).join("")}
          </div>
          <div class="l-emblem-core"><img src="logo.png" alt="" width="64" height="64"></div>
        </div>
        <div class="l-promo-slot"></div>
        <span class="l-eyebrow"><b>New</b>${modelCount} models · images · video · voice</span>
        <h1>Ask <span class="l-rot" aria-hidden="true">${ROTATING.map(([logo, name], i) => `<span${i === 0 ? ' class="on"' : ""}>${mark(logo)}${name}</span>`).join("")}</span><br><span class="l-dim">All in one subscription.</span></h1>
        <p class="l-lead">Chat with GPT, Claude, Gemini, Llama and dozens more. Generate images, videos and lifelike speech — all in one beautifully simple place.</p>
        <div class="l-cta">
          <button class="l-btn primary lg" type="button" data-action="signup">Get started — it's free ${ARROW}</button>
          <button class="l-btn ghost lg" type="button" data-action="login">I have an account</button>
        </div>
        <p class="l-fine">No credit card. 25 free credits every day.</p>
      </section>

      <section class="l-logos" aria-label="Models from the leading AI labs">
        <p>Models from the leading AI labs</p>
        <div class="l-logo-row">
          ${LABS.map(([logo, name]) => `<span class="l-logo"><span class="l-logo-mark" style="-webkit-mask-image:url(icons/models/${logo}.svg);mask-image:url(icons/models/${logo}.svg)"></span>${name}</span>`).join("")}
        </div>
      </section>

      <section class="l-preview" aria-hidden="true">
        <div class="l-preview-glow"></div>
        <div class="l-window">
          <div class="l-window-bar"><i></i><i></i><i></i><span>web.nexi.center</span></div>
          <div class="l-window-body">
            <aside class="l-window-side">
              <span class="l-side-new">New chat</span>
              <span class="l-side-label">Today</span>
              <span class="l-side-chat on">Pricing for a coffee shop</span>
              <span class="l-side-chat">Fix a React bug</span>
              <span class="l-side-chat">Logo ideas</span>
              <span class="l-side-label">Yesterday</span>
              <span class="l-side-chat">Summarize a PDF</span>
              <span class="l-side-chat">Workout plan</span>
            </aside>
            <div class="l-window-main">
              <span class="l-window-model"><span class="l-logo-mark" style="-webkit-mask-image:url(icons/models/openai.svg);mask-image:url(icons/models/openai.svg)"></span>GPT-5.4</span>
              <div class="l-msg user">Help me price a coffee subscription: 10 drinks a month.</div>
              <div class="l-msg bot">
                <p>Start at <b>1 490 ₽ a month</b> — about 25% below buying ten drinks one by one.</p>
                <p>Why it works:</p>
                <ul><li>regulars feel the saving right away</li><li>you get paid upfront, even for drinks they skip</li><li>a yearly plan can add a second discount later</li></ul>
              </div>
              <div class="l-window-input"><span>Message Veora…</span><b>${ARROW}</b></div>
            </div>
          </div>
        </div>
      </section>

      <section class="l-stats reveal" aria-label="Veora in numbers">
        <div><strong>${modelCount}</strong><span>AI models</span></div>
        <div><strong>${providers.size}</strong><span>AI labs</span></div>
        <div><strong>4</strong><span>Modalities: text, image, video, voice</span></div>
        <div><strong>1</strong><span>Subscription for everything</span></div>
      </section>

      <section class="l-section" id="features">
        <div class="l-head reveal">
          <span class="l-kicker">Features</span>
          <h2>Everything you'd want from AI.<br>Nothing you'd have to juggle.</h2>
        </div>
        <div class="l-bento reveal">
          ${FEATURES.map((f) => `
            <article class="l-card${f.wide ? " wide" : ""}${f.accent ? " accent" : ""}">
              <span class="l-card-icon">${svgIcon(f.icon)}</span>
              <h3>${f.title}</h3>
              <p>${f.text}</p>
              ${f.art ? cardArt(f.art) : ""}
            </article>`).join("")}
        </div>
      </section>

      <section class="l-section" id="models">
        <div class="l-head reveal">
          <span class="l-kicker">Models</span>
          <h2>The world's best models,<br>side by side.</h2>
          <p>New models land in Veora as soon as they're out. Pick one yourself or let Auto decide.</p>
        </div>
        <div class="l-marquee reveal" aria-hidden="true">
          <div class="l-marquee-track">
            ${[...modelIds, ...modelIds].filter((id) => !id.endsWith(":free")).map((id) => `<span class="l-model">${pretty(id)}</span>`).join("")}
          </div>
        </div>
        <div class="l-model-groups reveal">
          ${textGroups.map(([group, ids]) => `
            <div class="l-group">
              <h3>${group}</h3>
              <ul>${ids.filter((id) => !id.endsWith(":free")).map((id) => `<li>${pretty(id)}</li>`).join("")}</ul>
            </div>`).join("")}
        </div>
      </section>

      <section class="l-section" id="how">
        <div class="l-head reveal">
          <span class="l-kicker">How it works</span>
          <h2>From sign-up to answer in a minute.</h2>
        </div>
        <ol class="l-steps reveal">
          <li><span>01</span><h3>Sign up with email</h3><p>Enter your email, type the 6-digit code. No passwords to remember.</p></li>
          <li><span>02</span><h3>Pick a model — or Auto</h3><p>Choose from ${modelCount} models or let Veora route each request to the best one.</p></li>
          <li><span>03</span><h3>Chat, create, listen</h3><p>Ask questions, send photos, generate images, videos and speech.</p></li>
        </ol>
      </section>

      <section class="l-section" id="plans">
        <div class="l-head reveal">
          <span class="l-kicker">Plans</span>
          <h2>Start free. Upgrade when you're ready.</h2>
          <p>Credits refill every day; Pro requests and videos every month. Every paid plan unlocks all 30+ models.</p>
        </div>
        <div class="l-free reveal">
          <div><strong>Free</strong><b class="l-free-price">${rubles(0)}</b><span>${FREE_PLAN.requests} credits a day with fast models (GPT-6 Luna, Llama 4, Gemma, Mistral) plus a free Pro request every day and one free video. Every paid plan unlocks all models.</span><span class="l-free-perks">Custom GPTs · folders · shared chats · translation · voice input · daily streaks · encrypted history</span></div>
          <button class="l-btn ghost" type="button" data-action="signup">Start free</button>
        </div>
        <div class="l-period reveal" role="group" aria-label="Billing period">
          <button type="button" class="active" data-period="1" aria-pressed="true">Monthly</button>
          <button type="button" data-period="12" aria-pressed="false">Yearly <span>−${YEAR_PERCENT}%</span></button>
        </div>
        <div class="l-plans">
          ${PLANS.map((p) => `
            <article class="l-plan reveal${p.popular ? " popular" : ""}">
              ${p.popular ? '<span class="l-badge">Most popular</span>' : ""}
              <h3>${p.name}</h3>
              <p class="l-plan-note">${p.note}</p>
              <div class="l-plan-price l-month"><strong>${rubles(p.rub)}</strong><span>/ month</span></div>
              <div class="l-plan-price l-year"><div><strong>${rubles(p.year)}</strong><span>/ year</span></div><small><s>${rubles(p.rub * 12)}</s><span>${rubles(yearDeal(p).perMonth)} a month</span><b>Save ${rubles(yearDeal(p).save)}</b></small></div>
              <div class="l-plan-num small"><strong>${p.requests}</strong><span>credits / day</span></div>
              <div class="l-plan-num small"><strong>${p.premium}</strong><span>Pro requests / month</span></div>
              <ul>
                ${planFeatures(p, modelCount).map((text) => `<li>${text}</li>`).join("")}
              </ul>
              <button class="l-btn ${p.popular ? "primary" : "ghost"} block" type="button" data-action="signup">Get ${p.name}</button>
            </article>`).join("")}
        </div>
        <p class="l-plans-more reveal l-month">Prices in rubles for 30 days. Cancel anytime.</p>
        <p class="l-plans-more reveal l-year">The price is for a year (365 days). Pro requests and videos refill every 30 days.</p>
        ${packsBlock()}
      </section>

      <section class="l-section" id="faq">
        <div class="l-head reveal">
          <span class="l-kicker">FAQ</span>
          <h2>Questions, answered.</h2>
        </div>
        <div class="l-faq">
          ${FAQ.map(([q, a]) => `<details class="reveal"><summary>${q}<span class="l-plus" aria-hidden="true"></span></summary><p>${a}</p></details>`).join("")}
        </div>
      </section>

      <section class="l-final reveal">
        <h2>Try every model today.</h2>
        <p>Join Veora and get 25 free credits every day.</p>
        <div class="l-cta center">
          <button class="l-btn primary lg" type="button" data-action="signup">Create free account ${ARROW}</button>
          <button class="l-btn ghost lg" type="button" data-action="login">Log in</button>
        </div>
      </section>
    </main>

    <section class="l-section l-requisites" id="requisites">
      <div class="l-head">
        <span class="l-kicker">Legal</span>
        <h2>Seller details</h2>
      </div>
      <dl class="l-req-list">
        ${SELLER.map(([label, value]) => `<div class="l-req-row"><dt>${label}</dt><dd>${value}</dd></div>`).join("")}
      </dl>
      <p class="l-req-docs"><a href="#offer">Public offer</a><a href="#privacy">Privacy policy</a><a href="#refund">Refund policy</a></p>
    </section>

    <footer class="l-footer">
      <div class="l-brand"><img src="logo.png" alt="" width="24" height="24"><span>Veora</span></div>
      <nav aria-label="Footer"><a href="#features">Features</a><a href="#models">Models</a><a href="#plans">Plans</a><a href="#faq">FAQ</a><a href="#requisites">Seller details</a><a href="#offer">Public offer</a><a href="#privacy">Privacy policy</a><a href="#refund">Refund policy</a><a href="mailto:${CONTACT_EMAIL}">Contact us</a></nav>
      <span>© ${new Date().getFullYear()} Veora</span>
    </footer>`;

  root.replaceChildren(page);
  page.querySelector(".l-actions").prepend(languageSwitch("l-lang"));

  // Today's prices: the sale shows up at the top of the page and in the packs, with its countdown.
  function drawPromo() {
    const promo = packPromo();
    const slot = page.querySelector(".l-promo-slot");
    if (slot) {
      slot.innerHTML = promo?.kind === "sale" ? `
        <a class="l-promo" href="#plans" data-until-box>
          <b>−${promo.percent}%</b><span>New Year sale on videos</span>
          <span class="l-promo-timer">Ends in <span class="countdown" data-until="${promo.until}">${countdownText(promo.until)}</span></span>
        </a>` : "";
    }
    const packs = page.querySelector(".l-packs");
    if (packs) {
      const wrap = document.createElement("div");
      wrap.innerHTML = packsBlock();
      const fresh = wrap.firstElementChild;
      fresh.classList.add("in");
      packs.replaceWith(fresh);
    }
    if (promo) startCountdowns();
  }
  addEventListener("veora:packs", drawPromo);
  refreshPacks(false);
  document.documentElement.classList.add("landing-mode");

  // Buttons → auth screens.
  page.addEventListener("click", (e) => {
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (action === "login") onLogin();
    if (action === "signup") onSignup();
    // Monthly / Yearly prices.
    const period = e.target.closest("[data-period]");
    if (period) {
      for (const b of period.parentElement.children) b.setAttribute("aria-pressed", String(b === period));
      for (const b of period.parentElement.children) b.classList.toggle("active", b === period);
      period.closest("section").classList.toggle("yearly", period.dataset.period === "12");
    }
    // Section links scroll smoothly without touching the auth hash routes.
    // Links to the legal pages (#offer, …) have no section here and navigate normally.
    const link = e.target.closest('a[href^="#"]');
    const target = link && page.querySelector(link.getAttribute("href"));
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  // Sticky nav gets a backdrop once you scroll.
  const nav = page.querySelector(".l-nav");
  const onScroll = () => nav.classList.toggle("scrolled", scrollY > 12);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // Reveal-on-scroll.
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add("in");
        io.unobserve(entry.target);
      }
    }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  page.querySelectorAll(".reveal").forEach((el, i) => {
    el.style.setProperty("--d", `${(i % 4) * 70}ms`);
    io.observe(el);
  });

  // Hero headline: swap the model name every couple of seconds (the first one stays for reduced motion).
  const names = [...page.querySelectorAll(".l-rot > span")];
  let current = 0;
  const rotate = setInterval(() => {
    const prev = names[current];
    current = (current + 1) % names.length;
    prev.classList.replace("on", "out");
    // The leaving name slides up; once it's gone it waits below for its next turn.
    setTimeout(() => prev.classList.remove("out"), 600);
    names[current].classList.add("on");
  }, 2200);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) clearInterval(rotate);

  return () => {
    clearInterval(rotate);
    io.disconnect();
    removeEventListener("scroll", onScroll);
    document.documentElement.classList.remove("landing-mode");
  };
}

// Small illustrations at the bottom of the wide feature cards.
function cardArt(kind) {
  if (kind === "logos") {
    return `<div class="l-art l-art-logos" aria-hidden="true">${LABS.slice(0, 8).map(([logo]) => `<span>${mark(logo)}</span>`).join("")}</div>`;
  }
  // A fixed waveform so the card looks the same on every load.
  const bars = [8, 14, 22, 30, 18, 26, 36, 24, 14, 28, 34, 20, 12, 24, 32, 22, 16, 26, 18, 10, 20, 28, 14, 8];
  return `<div class="l-art l-art-wave" aria-hidden="true">${bars.map((h, i) => `<i style="height:${h}px;animation-delay:${(i % 6) * -0.2}s"></i>`).join("")}</div>`;
}

function pretty(id) {
  const name = id.split("/").pop().replace(/:free$/, "");
  return name
    .replace(/-/g, " ")
    .replace(/\b(gpt|glm|vl|it|ui|tts)\b/gi, (w) => w.toUpperCase())
    .replace(/\b([a-z])/g, (c) => c.toUpperCase());
}

// Pay once, no subscription: video packs (the more videos, the cheaper each) and the Pro pack.
// Savings are counted from the usual price of a single video; a sale shows the usual price crossed out.
function packsBlock() {
  const videos = PACKS.filter((p) => p.video);
  const base = videos.find((p) => p.video === 1)?.list || videos[0].list / videos[0].video;
  const promo = packPromo();
  const card = (p) => {
    const each = Math.round(p.rub / (p.video || 1));
    // With a crossed-out price the badge is the discount from it, so it matches the sale banner.
    const saving = p.video ? Math.round((1 - (p.was ? p.rub / p.was : each / base)) * 100) : 0;
    const title = p.video ? (p.video === 1 ? "1 video" : `${p.video} videos`) : `${p.premium} Pro requests`;
    const note = p.video ? (p.video === 1 && !p.was ? "To try it out" : `${rubles(each)} per video`) : "Images, songs, top models";
    return `
      <button class="l-pack${p.popular ? " popular" : ""}" type="button" data-action="signup">
        ${p.popular ? '<span class="l-pack-tag">Popular</span>' : ""}
        <span class="l-pack-title">${title}</span>
        <span class="l-pack-price"><strong>${rubles(p.rub)}</strong>${p.was ? `<s>${rubles(p.was)}</s>` : ""}</span>
        <span class="l-pack-note">${note}${saving >= 5 ? ` <em>−${saving}%</em>` : ""}</span>
      </button>`;
  };
  return `
        <div class="l-packs reveal">
          <div class="l-packs-head">
            <h3>No subscription? Buy videos in packs</h3>
            <p>Pay once, no automatic charges, nothing expires. The bigger the pack, the cheaper each video.</p>
            ${promo?.kind === "sale" ? `<p class="l-packs-sale" data-until-box>New Year prices · ends in <span class="countdown" data-until="${promo.until}">${countdownText(promo.until)}</span></p>` : ""}
          </div>
          <div class="l-packs-grid">${[...videos, ...PACKS.filter((p) => !p.video)].map(card).join("")}</div>
        </div>`;
}
