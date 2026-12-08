import { api } from "./api.js";
import { h, icon, toast, errorText } from "./dom.js";
import { openPlans } from "./billing.js";

const REWARD_DAYS = 30;                          // backend gives a free month of Starter at 30 days
const RESUME_PLANS = ["Plus", "Premium", "Max", "Elite"];  // restoring a streak needs Plus or higher
const RESUMES_PER_MONTH = 3;                                // backend refil_resumes: 3 every 30 days
export const BONUS_DAYS = 3;                     // backend STREAK_REWARD_DAYS: +1 Pro request every 3 days in a row

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * /streak/get only moves the streak when a message is sent, so a stale row still shows the old number.
 * Here a streak counts as alive only if the last active day was today or yesterday.
 */
export function streakInfo(s) {
  if (!s || typeof s !== "object" || s.streak == null) return null;
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const last = String(s.last_updated || "").slice(0, 10);
  const doneToday = last >= isoDay(today);
  const alive = doneToday || last === isoDay(yesterday);
  const streak = alive ? Number(s.streak) || 0 : 0;
  const record = Math.max(Number(s.record) || 0, streak);
  // null when the backend doesn't send it (older API): then the count just isn't shown.
  const resumesLeft = s.resumes_left == null ? null : Math.max(0, Number(s.resumes_left) || 0);
  return { streak, record, alive, doneToday, resumesLeft, canResume: record > streak && record > 1 };
}

export const canResumeStreak = (profile) => RESUME_PLANS.some((k) => profile?.[k]);

/** Streak block for the account dialog: current streak, record, 30-day reward, and restore with Plus. */
export function streakCard(state, { onChange = () => {} } = {}) {
  const card = h("section", { class: "streak-card loading" },
    h("div", { class: "streak-main" }, h("span", { class: "skel" }), h("span", { class: "skel skel-small" })));

  function render(info) {
    card.classList.remove("loading");
    // No streak yet (or the backend sent nothing / null): show a normal card with 0 days.
    info = info || { streak: 0, record: 0, alive: false, doneToday: false, resumesLeft: null, canResume: false };
    const free = !["Starter", "Basic", ...RESUME_PLANS].some((k) => state.profile?.[k]);
    const progress = Math.min(info.streak, REWARD_DAYS);

    card.replaceChildren(...[
      h("div", { class: "streak-main" },
        h("span", { class: `streak-flame${info.doneToday ? "" : " out"}`, "aria-hidden": "true" }, icon("flame")),
        h("div", { class: "stack tight grow" },
          h("strong", { class: "streak-count" }, `${info.streak} ${dayWord(info.streak)}`),
          h("span", { class: "muted small" }, info.doneToday
            ? "You're on fire — come back tomorrow to keep it going."
            : info.alive ? "Send a message today to keep your streak." : "Send a message to start a new streak.")),
        h("div", { class: "streak-record", title: "Your best streak" },
          h("span", { "aria-hidden": "true" }, icon("trophy")), h("strong", {}, String(info.record)), h("small", {}, "Best"))),

      h("div", { class: "streak-bonus" },
        h("span", { class: "streak-bonus-dots", "aria-hidden": "true" },
          Array.from({ length: BONUS_DAYS }, (_, i) => h("i", { class: i < info.streak % BONUS_DAYS || (info.streak && info.doneToday && info.streak % BONUS_DAYS === 0) ? "on" : "" }))),
        h("span", { class: "muted small" }, info.streak && info.doneToday && info.streak % BONUS_DAYS === 0
          ? "+1 Pro request earned today — it never expires"
          : `Every ${BONUS_DAYS} days in a row: +1 Pro request. ${BONUS_DAYS - (info.streak % BONUS_DAYS)} to go.`)),

      free && h("div", { class: "streak-reward" },
        h("div", { class: "streak-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(REWARD_DAYS), "aria-valuenow": String(progress) },
          h("span", { style: `width:${(progress / REWARD_DAYS) * 100}%` })),
        h("span", { class: "muted small" }, info.streak >= REWARD_DAYS
          ? "30 days! Starter is yours free for a month."
          : `${REWARD_DAYS - info.streak} more days to get Starter free for a month`)),

      info.canResume ? resumeBox(info) : restoresLine(info),
    ].filter(Boolean));
  }

  // Plus and higher always see how many restores are left, not only after losing a streak.
  function restoresLine(info) {
    if (!canResumeStreak(state.profile) || info.resumesLeft == null) return null;
    return h("div", { class: "streak-restores" },
      h("span", { class: "streak-restores-icon", "aria-hidden": "true" }, icon("lifebuoy")),
      h("span", { class: "grow" },
        h("strong", {}, `${info.resumesLeft} of ${RESUMES_PER_MONTH} restores left this month`),
        h("small", { class: "muted" }, "If you miss a day, you can bring your streak back.")),
      h("span", { class: "streak-resume-dots", "aria-hidden": "true" },
        Array.from({ length: RESUMES_PER_MONTH }, (_, i) => h("i", { class: i < info.resumesLeft ? "on" : "" }))));
  }

  function resumeBox(info) {
    const allowed = canResumeStreak(state.profile);
    const usedUp = allowed && info.resumesLeft === 0;
    const btn = h("button", {
      class: `btn ${allowed ? "primary" : "plus-btn"}`, type: "button", disabled: usedUp,
      onclick: async () => {
        if (!allowed) { openPlans(state.profile); return; }
        btn.disabled = true;
        try {
          const res = await api.resumeStreak();
          // The backend answers "no restores left" with a 200 and an "Error" field.
          if (res?.Error) throw new Error(res.Error);
          toast(`Streak restored: ${info.record} ${dayWord(info.record)}`, "ok");
          await load();
          onChange();
        } catch (e) {
          toast(errorText(e));
          btn.disabled = false;
        }
      },
    }, !allowed ? "Restore with Plus" : usedUp ? "No restores left" : "Restore streak");
    const left = info.resumesLeft;
    return h("div", { class: `streak-resume${usedUp ? " used-up" : ""}` },
      h("div", { class: "stack tight grow" },
        h("strong", {}, `Get your ${info.record}-day streak back`),
        h("span", { class: "muted small" }, !allowed
          ? "Restoring a lost streak is included with Plus, Premium, Max and Elite."
          : usedUp ? `You've used all ${RESUMES_PER_MONTH} restores this month. They refill every 30 days.`
          : left == null ? "Your plan lets you restore your best streak."
          : `${left} of ${RESUMES_PER_MONTH} restores left this month`),
        allowed && left != null && h("span", { class: "streak-resume-dots", "aria-hidden": "true" },
          Array.from({ length: RESUMES_PER_MONTH }, (_, i) => h("i", { class: i < left ? "on" : "" })))),
      btn);
  }

  async function load() {
    try { render(streakInfo(await api.streak())); }
    catch { render(null); }
  }

  load();
  return card;
}

function dayWord(n) { return n === 1 ? "day" : "days"; }
