// Paid plans: one place for prices (rubles per 30 days) and limits.
// Limits mirror SUBSCRIPTIONS in backend/api/config.py.
import { api } from "./api.js";
import { lang } from "./i18n.js";

export const FREE_PLAN = { requests: 25 };

// One-off packs (mirror PACKS in backend/api/config.py): added on top of the balance, never expire.
export const PACKS = [
  { id: "pro5", rub: 99, premium: 5, video: 0 },
  { id: "video1", rub: 149, premium: 0, video: 1 },
  { id: "video5", rub: 590, premium: 0, video: 5, popular: true },
  { id: "video15", rub: 1490, premium: 0, video: 15 },
  { id: "video30", rub: 2790, premium: 0, video: 30 },
];

export const PLANS = [
  { id: "starter", year: 4790, name: "Starter", rub: 499, requests: 40, premium: 8, videos: 0, voices: 0, photos: 3, note: "Unlock every model" },
  { id: "basic", year: 8490, name: "Basic", rub: 890, requests: 80, premium: 18, videos: 0, voices: 1, photos: 5, note: "For everyday chats" },
  { id: "plus", year: 17990, name: "Plus", rub: 1890, requests: 150, premium: 40, videos: 2, voices: 3, photos: 5, note: "Add video & voices", popular: true },
  { id: "premium", year: 28690, name: "Premium", rub: 2990, requests: 260, premium: 75, videos: 4, voices: 5, photos: 5, note: "For power users" },
  { id: "max", year: 57490, name: "Max", rub: 5990, requests: 520, premium: 150, videos: 8, voices: 10, photos: 5, note: "For heavy creators" },
  { id: "elite", year: 124690, name: "Elite", rub: 12990, requests: 1100, premium: 330, videos: 18, voices: 15, photos: 5, note: "No compromises" },
];

// year: the price of 365 days paid at once (mirror PLAN_PRICES_YEAR_RUB); Pro requests and videos still refill every 30 days.
/** What a year costs against 12 monthly payments: { perMonth, save, percent }. */
export function yearDeal(plan) {
  const full = plan.rub * 12;
  return { perMonth: Math.round(plan.year / 12), save: full - plan.year, percent: Math.round((1 - plan.year / full) * 100) };
}
export const YEAR_PERCENT = Math.min(...PLANS.map((p) => yearDeal(p).percent));

// Everything a plan gives besides the daily credits and monthly Pro requests, best perks last.
// Mirrors the backend gates: themes from Basic (appearance.js), prompt improver and streak restores
// from Plus (/prompt/improve, /streak/resume), no watermark from Plus (WATERMARK_PLANS),
// web search from Premium (WEB_SEARCH_PLANS).
const RANK = Object.fromEntries(PLANS.map((p, i) => [p.id, i]));
const from = (plan, id) => RANK[plan.id] >= RANK[id];

export function planFeatures(plan, modelCount = "30+") {
  return [
    `All ${modelCount} models`,
    "Images, music & voice-over",
    `${plan.photos} photos per message`,
    plan.videos ? `${plan.videos} video${plan.videos === 1 ? "" : "s"} / month` : null,
    plan.voices ? `${plan.voices} cloned voice${plan.voices === 1 ? "" : "s"}` : null,
    from(plan, "basic") && "Custom themes & message colors",
    from(plan, "plus") && "Prompt improver",
    from(plan, "plus") && "Restore a lost streak",
    from(plan, "plus") ? "Images without watermark" : "Images with a small watermark",
    from(plan, "premium") && "Web search with sources",
  ].filter(Boolean);
}

// "1 890 ₽": narrow no-break space between thousands, so neither the number nor the ruble sign ever wraps.
export const rubles = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ₽`;

// ---------- today's pack prices ----------
// The server knows the sale and the newcomer price (and charges exactly that): refreshPacks() copies its
// prices into PACKS (rub, was = the usual price, until = when this price ends, reason = "sale" | "newcomer")
// and fires "veora:packs" so whatever shows prices can redraw.
for (const p of PACKS) p.list = p.rub;
let packsLoad = null;
export function refreshPacks(personal = false) {
  packsLoad = (personal ? api.packOffer() : api.packs()).then(({ packs }) => {
    for (const fresh of packs || []) {
      const p = PACKS.find((x) => x.id === fresh.id);
      if (p) Object.assign(p, { rub: fresh.rub, was: fresh.was || null, until: fresh.until || null, reason: fresh.reason || null });
    }
    dispatchEvent(new Event("veora:packs"));
  }).catch(() => {});
  return packsLoad;
}

/** The running offer to show in banners: the user's newcomer price first, then the sale. */
export function packPromo() {
  const now = Date.now();
  const live = PACKS.filter((p) => p.until && Date.parse(p.until) > now);
  const newcomer = live.find((p) => p.reason === "newcomer");
  if (newcomer) return { kind: "newcomer", pack: newcomer, until: newcomer.until };
  const sale = live.filter((p) => p.reason === "sale" && p.video);
  if (!sale.length) return null;
  const best = Math.max(...sale.map((p) => Math.round((1 - p.rub / p.list) * 100)));
  return { kind: "sale", until: sale[0].until, percent: best };
}

/** "17 d 05:12:33" until the given time; "" once it's over. */
export function countdownText(until) {
  const left = Math.floor((Date.parse(until) - Date.now()) / 1000);
  if (!(left > 0)) return "";
  const pad = (n) => String(n).padStart(2, "0");
  const days = Math.floor(left / 86400);
  const clock = `${pad(Math.floor((left % 86400) / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
  return days ? `${days} ${lang === "ru" ? "д" : "d"} ${clock}` : clock;
}

// One timer for every countdown on the page: elements with data-until tick every second.
// When one runs out, the banner around it (data-until-box) goes away and the prices are re-read.
let ticking = 0;
export function startCountdowns() {
  if (ticking) return;
  ticking = setInterval(() => {
    for (const el of document.querySelectorAll("[data-until]")) {
      const text = countdownText(el.dataset.until);
      if (text) { el.textContent = text; continue; }
      el.closest("[data-until-box]")?.remove();
      el.removeAttribute("data-until");
      refreshPacks(Boolean(localStorage.getItem("veora_access")));
    }
  }, 1000);
}
