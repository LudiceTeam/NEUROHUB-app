import { api } from "./api.js";
import { h, icon, modal, toast, errorText, confirmModal } from "./dom.js";
import { lang } from "./i18n.js";
import { PLANS, PACKS, planFeatures, rubles, refreshPacks, packPromo, countdownText, startCountdowns, yearDeal, YEAR_PERCENT } from "./plans.js";
import { CONTACT_EMAIL } from "./legal.js";

const PLAN_NAMES = Object.fromEntries(PLANS.map((p) => [p.id, p.name]));
// Payments go through YooKassa (Russian cards and SBP). false shows a "coming soon" notice instead.
const PAYMENTS_READY = true;

/** Pricing dialog with the ruble prices. months: 1 or 12, which period is shown first. */
export function openPlans(profile, months = 1) {
  const currentPlan = PLANS.find((p) => profile?.[p.name])?.id;
  // Someone on a monthly plan may pay the same plan for a year; we learn the period from the subscription.
  let currentMonths = currentPlan ? null : 1;
  return modal("Choose your plan", () => {
    const note = h("p", { class: "muted small" });
    const drawNote = () => note.replaceChildren(currentPlan
      ? (months === 12 && currentMonths === 1
        ? `You're on ${PLAN_NAMES[currentPlan]}. Pay it for a year: the year starts when the paid month ends.`
        : `You're on ${PLAN_NAMES[currentPlan]}. To switch plans, cancel it in "Manage subscription" first.`)
      : months === 12
        ? "The price is for a year (365 days). Pro requests and videos refill every 30 days."
        : "Prices in rubles for 30 days. Cancel anytime.");
    const soon = (!PAYMENTS_READY || null) && h("div", { class: "plans-soon", role: "status" },
      h("span", { class: "plans-soon-icon", "aria-hidden": "true" }, icon("spark")),
      h("span", { class: "plans-soon-text" },
        h("strong", {}, "Online payment is coming very soon"),
        h("span", {}, "We're connecting payment by Russian cards and SBP. Subscriptions will open in the next few days.")));

    const grid = h("div", { class: "plans-grid" });
    const card = (plan) => {
      const current = plan.id === currentPlan;
      const toYear = current && months === 12 && currentMonths === 1;
      const label = toYear ? "Pay for a year" : current ? "Current plan" : PAYMENTS_READY ? `Choose ${plan.name}` : "Coming soon";
      const deal = yearDeal(plan);
      const btn = h("button", {
        class: `plan-btn${plan.popular || toYear ? " primary" : ""}${PAYMENTS_READY || current ? "" : " soon"}`, type: "button",
        // One plan at a time: switching means turning off auto-renewal and waiting for the period to end.
        // The exception: the same plan paid for a year.
        disabled: !toYear && (current || (PAYMENTS_READY && Boolean(currentPlan))),
        onclick: async () => {
          if (!PAYMENTS_READY) {
            toast("Online payment is coming very soon. Subscriptions will open in the next few days.", "info");
            return;
          }
          btn.disabled = true;
          btn.textContent = "Opening payment…";
          try {
            const { payment_url } = await api.yookassaCheckout(plan.id, months);
            location.href = payment_url;
          } catch (e) {
            toast(errorText(e));
            btn.disabled = false;
            btn.textContent = label;
          }
        },
      }, label);
      return h("div", { class: `plan-card${plan.popular ? " popular" : ""}${current ? " current" : ""}` },
        h("div", { class: "plan-head" }, h("h3", {}, plan.name),
          plan.popular && h("span", { class: "plan-badge" }, "Popular")),
        h("p", { class: "plan-note" }, plan.note),
        months === 12
          ? h("div", { class: "plan-price year" },
            h("div", {}, h("strong", {}, rubles(plan.year)), h("span", {}, "/ year")),
            h("small", {}, h("s", {}, rubles(plan.rub * 12)), h("span", {}, `${rubles(deal.perMonth)} a month`),
              h("b", { class: "plan-save" }, `Save ${rubles(deal.save)}`)))
          : h("div", { class: "plan-price" }, h("strong", {}, rubles(plan.rub)), h("span", {}, "/ month")),
        h("ul", {},
          h("li", {}, `${plan.requests} credits / day · all models`),
          h("li", {}, `${plan.premium} Pro requests / month`),
          planFeatures(plan).slice(1).map((text) => h("li", {}, text))),
        btn);
    };
    const draw = () => { grid.replaceChildren(...PLANS.map(card)); drawNote(); };
    const periods = periodSwitch(months, (m) => { months = m; draw(); });
    draw();
    if (currentPlan) {
      api.yookassaSubscription().then((r) => { currentMonths = r?.result?.plan === currentPlan ? r.result.months || 1 : 12; draw(); })
        .catch(() => {});
    }
    // Soft light that follows the cursor, like the cards on the landing page.
    grid.addEventListener("pointermove", (e) => {
      const card = e.target.closest(".plan-card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });

    return h("div", { class: "stack plans" }, soon, compareNote(), periods, grid,
      h("div", { class: "plans-foot" }, note, plansConsent()),
      h("h3", { class: "packs-title" }, "No subscription? Buy a pack"),
      packsGrid());
  }, { wide: true });
}

/** Monthly / Yearly −20% switch above the plans. */
function periodSwitch(months, onChange) {
  const btn = (m, ...label) => h("button", {
    type: "button", class: `period-opt${m === months ? " active" : ""}`, "aria-pressed": String(m === months),
    onclick: (e) => {
      if (m === months) return;
      months = m;
      for (const b of e.currentTarget.parentElement.children) {
        const on = b === e.currentTarget;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
      }
      onChange(m);
    },
  }, ...label);
  return h("div", { class: "period-switch", role: "group", "aria-label": "Billing period" },
    btn(1, "Monthly"), btn(12, "Yearly", h("span", { class: "period-save" }, `−${YEAR_PERCENT}%`)));
}

// Price next to what people would otherwise pay: the strongest argument for Russian users.
function compareNote() {
  return h("p", { class: "plans-compare" }, icon("spark"),
    h("span", {}, "ChatGPT Plus alone costs about 2 000 ₽ a month and needs a foreign card. Veora gives you ChatGPT, Claude, Gemini, images and video from 499 ₽ — paid with a Russian card."));
}

const PACK_TEXT = {
  pro5: { title: "5 Pro requests", text: "5 images, songs or answers from top models (GPT-5, Claude Opus…)" },
  video1: { title: "1 video", text: "A short clip up to 8 seconds on the fast video models. Also lets you edit your own videos." },
};

// Video packs as rows: "5 videos · 118 ₽ per video · −21%" and the price on the button.
// Savings are counted from the usual price of a single video (or from the crossed-out price in a sale).
function videoPacks(packs) {
  const single = packs.find((p) => p.video === 1);
  const base = single ? single.list : packs[0].list / packs[0].video;
  return h("div", { class: "video-packs" },
    packs.map((pack) => {
      const each = Math.round(pack.rub / pack.video);
      // With a crossed-out price the badge is the discount from it, so it matches the sale banner.
      const saving = Math.round((1 - (pack.was ? pack.rub / pack.was : each / base)) * 100);
      const btn = h("button", { class: `plan-btn${pack.popular ? " primary" : ""}`, type: "button",
        "aria-label": `Buy for ${rubles(pack.rub)}`, onclick: () => buyPack(pack, btn) }, rubles(pack.rub));
      return h("div", { class: `video-pack${pack.popular ? " popular" : ""}${pack.reason === "newcomer" ? " newcomer" : ""}` },
        h("span", { class: "pack-icon" }, icon("film")),
        h("div", { class: "video-pack-text" },
          h("strong", {}, pack.video === 1 ? "1 video" : `${pack.video} videos`,
            pack.reason === "newcomer" ? h("span", { class: "video-pack-tag" }, "Your price")
              : pack.popular && h("span", { class: "video-pack-tag" }, "Popular")),
          h("small", {}, pack.video === 1 && !pack.was ? "To try it out" : `${rubles(each)} per video`,
            pack.was && h("s", { class: "video-pack-was" }, rubles(pack.was)),
            saving >= 5 && h("span", { class: "video-pack-save" }, `−${saving}%`))),
        btn);
    }),
    h("p", { class: "muted small video-packs-note" },
      "1 video = a clip up to 8 seconds on the fast models. Longer clips, 1080p and editing your own video take more. Videos from packs come without the Veora watermark."));
}

/** The running offer above the packs: the newcomer price or the sale, with its countdown. */
export function promoBanner(onClick = null) {
  const promo = packPromo();
  if (!promo) return null;
  startCountdowns();
  const timer = h("span", { class: "countdown", "data-until": promo.until }, countdownText(promo.until));
  const newcomer = promo.kind === "newcomer";
  return h(onClick ? "button" : "div", {
    class: `promo-banner ${promo.kind}`, "data-until-box": "", ...(onClick ? { type: "button", onclick: onClick } : {}),
  },
    h("span", { class: "promo-icon", "aria-hidden": "true" }, icon(newcomer ? "gift" : "spark")),
    h("span", { class: "promo-text" },
      h("strong", {}, newcomer
        ? `Only for you: ${promo.pack.video} videos for ${rubles(promo.pack.rub)} instead of ${rubles(promo.pack.list)}`
        : `New Year sale: videos up to −${promo.percent}%`),
      h("small", {}, newcomer ? "Your welcome price ends in " : "Ends in ", timer)),
    onClick && icon("chevron"));
}

/** Buys a pack right away (the studio's "make more" card). */
export function buyPackById(id, btn) {
  const pack = PACKS.find((p) => p.id === id);
  if (pack) buyPack(pack, btn);
}

async function buyPack(pack, btn) {
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = "Opening payment…";
  try {
    const { payment_url } = await api.buyPack(pack.id);
    location.href = payment_url;
  } catch (e) {
    toast(errorText(e));
    btn.disabled = false;
    btn.textContent = label;
  }
}

/**
 * One-off packs: no subscription, kept until spent. kind: "video" | "pro" | null (both).
 * Video packs are a compact price list (the more videos, the cheaper each one); Pro packs are cards.
 */
function packsGrid(kind = null) {
  const pro = PACKS.filter((p) => !p.video);
  const video = PACKS.filter((p) => p.video);
  return h("div", { class: "packs" },
    kind !== "pro" && promoBanner(),
    kind !== "video" && h("div", { class: "packs-grid" }, pro.map((pack) => {
      const btn = h("button", { class: `plan-btn${kind === "pro" ? " primary" : ""}`, type: "button",
        onclick: () => buyPack(pack, btn) }, `Buy for ${rubles(pack.rub)}`);
      return h("div", { class: `pack-card${kind === "pro" ? " popular" : ""}` },
        h("span", { class: "pack-icon" }, icon("spark")),
        h("div", { class: "pack-text" }, h("strong", {}, PACK_TEXT[pack.id]?.title || pack.id),
          h("span", {}, PACK_TEXT[pack.id]?.text || "")),
        btn);
    })),
    kind !== "pro" && videoPacks(video),
    h("p", { class: "muted small plans-legal" }, ...(lang === "ru"
      ? ["Разовая покупка без подписки и автосписаний, запросы не сгорают. Оплачивая, вы принимаете ",
        h("a", { href: `${location.pathname}#offer`, target: "_blank", rel: "noopener" }, "договор-оферту"), "."]
      : ["One-time purchase: no subscription, no automatic charges, never expires. By paying you accept the ",
        h("a", { href: `${location.pathname}#offer`, target: "_blank", rel: "noopener" }, "public offer"), "."])));
}

/**
 * Shown right when the user hits a limit: the matching pack first (cheapest way to continue),
 * then the plans. kind: "video" | "pro".
 */
export function openOffer(profile, kind = "pro") {
  const video = kind === "video";
  const all = kind === "all";   // "Buy a pack" in the account: every pack
  const which = all ? null : video ? "video" : "pro";
  // Drawn with the prices we have, redrawn once today's prices (sale, newcomer price) arrive.
  let packs = packsGrid(which);
  const redraw = () => {
    if (!packs.isConnected) { removeEventListener("veora:packs", redraw); return; }
    const next = packsGrid(which);
    packs.replaceWith(next);
    packs = next;
  };
  addEventListener("veora:packs", redraw);
  refreshPacks(true);
  return modal(all ? "Buy a pack" : video ? "Make your video" : "Keep creating", (close) => h("div", { class: "stack offer" },
    h("p", { class: "muted" }, all
      ? "One-time purchase: no subscription, and nothing expires."
      : video
      ? "Pick a video pack: no subscription, and the videos never expire. The bigger the pack, the cheaper each video."
      : "You've used today's Pro request. Get more without a subscription — or a plan with Pro requests every month."),
    packs,
    h("button", { class: "btn ghost offer-plans", type: "button", onclick: () => { close(); openPlans(profile); } },
      "See plans — from 499 ₽ / month")), { wide: true });
}

/** Subscription management: plan, next charge, saved card, auto-renewal. */
export function openPortal() {
  return modal("Subscription", (close) => {
    const body = h("div", { class: "sub" },
      h("div", { class: "sub-hero skeleton" }, h("span", { class: "skel" }), h("span", { class: "skel skel-small" })),
      h("span", { class: "skel" }));
    const date = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(lang === "ru" ? "ru-RU" : undefined, { day: "numeric", month: "long", year: "numeric" });

    async function setAutoRenew(sub, on, input) {
      if (!on && !(await confirmModal("Turn off auto-renewal?",
        `Your plan stays active until ${date(sub.period_end)}, then it switches to Free. No more charges.`, { confirm: "Turn off", danger: true }))) {
        input.checked = true;
        return;
      }
      input.disabled = true;
      try {
        await (on ? api.yookassaResume() : api.yookassaCancel());
        toast(on ? "Auto-renewal is on" : "Auto-renewal is off", "ok");
      } catch (e) { toast(errorText(e)); }
      load();
    }

    async function unlink(sub) {
      if (!(await confirmModal("Unlink card?",
        `The card will be removed from Veora and won't be charged again. Your plan stays active until ${date(sub.period_end)}.`,
        { confirm: "Unlink", danger: true }))) return;
      try {
        await api.yookassaUnlink();
        toast("Card unlinked", "ok");
        load();
      } catch (e) { toast(errorText(e)); }
    }

    function empty() {
      return h("div", { class: "sub-empty" },
        h("span", { class: "sub-empty-icon" }, icon("card")),
        h("h3", {}, "No active subscription"),
        h("p", { class: "muted" }, "Pick a plan to unlock every model, the studios and more requests."),
        h("button", { class: "plan-btn primary", type: "button", onclick: () => { close(); openPlans(null); } }, "Choose a plan"),
        h("p", { class: "muted small" }, `Paid another way or need help? Write to ${CONTACT_EMAIL}.`));
    }

    async function load() {
      let sub = null;
      try { sub = (await api.yookassaSubscription())?.result; } catch (e) { body.replaceChildren(h("p", { class: "muted" }, errorText(e))); return; }
      if (!sub) { body.replaceChildren(empty()); return; }

      const plan = PLANS.find((p) => p.id === sub.plan);
      const hasCard = Boolean(sub.card || sub.can_renew);
      const toggle = h("input", {
        type: "checkbox", class: "vs-switch", checked: sub.auto_renew, disabled: !sub.auto_renew && !sub.can_renew,
        "aria-label": "Auto-renewal", onchange: (e) => setAutoRenew(sub, e.target.checked, e.target),
      });

      body.replaceChildren(
        h("div", { class: "sub-hero" },
          h("div", { class: "sub-hero-top" },
            h("div", {}, h("small", {}, "Your plan"), h("strong", { class: "sub-plan" }, plan?.name || sub.plan)),
            h("span", { class: `sub-status ${sub.auto_renew ? "on" : "off"}` }, sub.auto_renew ? "Active" : "Ends soon")),
          sub.price && h("div", { class: "sub-price" }, h("strong", {}, rubles(sub.price)), h("span", {}, sub.months === 12 ? "/ year" : "/ month")),
          plan && h("div", { class: "sub-limits" },
            h("span", {}, `${plan.requests} credits / day`),
            h("span", {}, `${plan.premium} Pro requests / month`),
            plan.videos > 0 && h("span", {}, `${plan.videos} video${plan.videos === 1 ? "" : "s"} / month`))),

        h("div", { class: "sub-rows" },
          h("div", { class: "sub-row" },
            h("span", { class: "sub-row-icon" }, icon("calendar")),
            h("div", { class: "sub-row-text" },
              h("small", {}, sub.auto_renew ? "Next charge" : "Active until"),
              h("strong", {}, date(sub.period_end)))),
          h("div", { class: "sub-row" },
            h("span", { class: "sub-row-icon" }, icon("card")),
            h("div", { class: "sub-row-text" },
              h("small", {}, "Payment card"),
              h("strong", { class: hasCard ? "" : "muted" }, hasCard ? sub.card || "Linked" : "Not linked")),
            hasCard && h("button", { class: "sub-link danger-text", type: "button", onclick: () => unlink(sub) }, "Unlink card")),
          h("label", { class: "sub-row sub-toggle" },
            h("span", { class: "sub-row-icon" }, icon("refresh")),
            h("div", { class: "sub-row-text" },
              h("small", {}, "Auto-renewal"),
              h("strong", {}, sub.auto_renew ? (sub.months === 12 ? "Renews every year" : "Renews every 30 days") : sub.can_renew ? "Off" : "Off — no saved card")),
            toggle)),

        h("p", { class: "sub-note muted small" }, sub.auto_renew
          ? "You can turn auto-renewal off at any time: the plan stays until the end of the paid period."
          : "When the paid period ends, your account switches to the Free plan. Nothing will be charged."),
        // Monthly subscribers: the same plan for a year, cheaper.
        plan && sub.months !== 12 && h("div", { class: "sub-year" },
          h("span", { class: "sub-row-icon" }, icon("calendar")),
          h("div", { class: "sub-row-text" },
            h("strong", {}, `Pay for a year — save ${rubles(yearDeal(plan).save)}`, h("span", { class: "plan-save" }, `−${yearDeal(plan).percent}%`)),
            h("small", {}, `${rubles(plan.year)} instead of ${rubles(plan.rub * 12)}. The year starts when the paid month ends.`)),
          h("button", { class: "plan-btn primary", type: "button", onclick: () => { close(); openPlans({ [plan.name]: true }, 12); } }, "Pay for a year")),
        h("div", { class: "sub-actions" }, h("button", { class: "plan-btn", type: "button", onclick: () => close() }, "Close")));
    }

    load();
    return body;
  });
}

/**
 * Handles ?checkout=success|cancel and ?portal=return after the payment page sends the user back.
 * YooKassa returns here even if the payment page was just closed, so success is confirmed by polling.
 * The plan is switched on by the webhook, so on success we poll the profile until it shows up.
 */
export async function handleBillingReturn({ reloadProfile, hasPlan, packsBought = () => 0 }) {
  const params = new URLSearchParams(location.search);
  const checkout = params.get("checkout");
  const portal = params.get("portal");
  if (!checkout && !portal) return;
  history.replaceState(null, "", location.pathname + location.hash);

  if (checkout === "cancel") { toast("Checkout canceled — no charge was made.", "info"); return; }
  if (portal) { await reloadProfile(); toast("Subscription settings updated.", "info"); return; }

  if (checkout === "pack") {
    const before = packsBought();
    toast("Checking your payment…", "info");
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      await reloadProfile();
      if (packsBought() > before) { toast("Done! The pack is on your balance.", "ok"); return; }
    }
    toast("We couldn't confirm the payment yet. If you paid, the pack will appear in a minute; if you closed the payment page, nothing was charged.", "info");
    return;
  }

  toast("Checking your payment…", "info");
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    await reloadProfile();
    if (hasPlan()) { toast("Your plan is active. Enjoy Veora!", "ok"); return; }
  }
  toast("We couldn't confirm the payment yet. If you paid, the plan will appear in a minute; if you closed the payment page, nothing was charged.", "info");
}

// Required before paying: the offer, auto-renewal and refunds (opens in a new tab so checkout isn't lost).
function plansConsent() {
  const link = (hash, text) => h("a", { href: `${location.pathname}#${hash}`, target: "_blank", rel: "noopener" }, text);
  return h("p", { class: "muted small plans-legal" }, ...(lang === "ru"
    ? ["Оформляя подписку, вы принимаете ", link("offer", "договор-оферту"), ", соглашаетесь на автоматическое продление (раз в 30 дней или раз в год — по выбранному периоду) и ", link("refund", "условия возврата"), "."]
    : ["By subscribing you accept the ", link("offer", "public offer"), ", agree to automatic renewal (every 30 days or every year, as chosen) and the ", link("refund", "refund policy"), "."]));
}
