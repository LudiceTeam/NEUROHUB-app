import { h, icon, markdown, steadyMarkdown, morphBlocks } from "./dom.js";
import { mark, modelTitle } from "./model-picker.js";
import { lang } from "./i18n.js";

// Now and then the server answers a chat question with three answers side by side (the user's model and
// two others, names hidden). The user keeps the best one; it becomes the chat's answer and the names show.
// m.compare = { id, slots: [{ text, done, error }], ready, default, models, picked, busy }

const ru = lang === "ru";
const tr = (en, ruText) => (ru ? ruText : en);
const LETTERS = ["A", "B", "C"];

function slotBody(s) {
  if (s.error && !s.text) return h("p", { class: "cmp-failed" }, tr("This model couldn't answer.", "Эта нейросеть не смогла ответить."));
  if (!s.text) return h("div", { class: "thinking", role: "status" },
    h("span", { class: "thinking-text" }, tr("Thinking", "Думает")),
    h("span", { class: "typing", "aria-hidden": "true" }, h("span"), h("span"), h("span")));
  return markdown(s.done || s.error ? s.text : steadyMarkdown(s.text));
}

function pickLabel(c, s) {
  if (s.error && !s.text) return tr("No answer", "Нет ответа");
  return c.ready ? tr("This one is better", "Этот лучше") : tr("Writing…", "Пишет…");
}

/** The three answers while they stream and until the user picks one. */
export function compareBlock(m, { onPick, onSkip }) {
  const c = m.compare;
  const cards = c.slots.map((s, i) => {
    const body = h("div", { class: "cmp-card-body" }, slotBody(s));
    const btn = h("button", {
      class: "btn cmp-pick", type: "button", disabled: !c.ready || c.busy || (s.error && !s.text),
      onclick: () => onPick(m, i),
    }, icon("check"), h("span", {}, pickLabel(c, s)));
    const el = h("article", { class: `cmp-card${s.text && !s.done && !s.error ? " streaming" : ""}`, id: `cmp-${c.id}-${i}` },
      h("div", { class: "cmp-card-head" }, h("span", { class: "cmp-letter" }, LETTERS[i]), h("strong", {}, tr(`Answer ${LETTERS[i]}`, `Ответ ${LETTERS[i]}`))),
      body,
      h("div", { class: "cmp-card-foot" }, btn));
    return { el, body, btn };
  });
  const grid = h("div", { class: "cmp-grid" }, cards.map((x) => x.el));
  const dots = h("div", { class: "cmp-dots" }, LETTERS.map((l, i) => h("button", {
    type: "button", "aria-label": tr(`Answer ${l}`, `Ответ ${l}`),
    onclick: () => cards[i].el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }),
  }, l)));
  grid.addEventListener("scroll", () => {
    const i = Math.round(grid.scrollLeft / Math.max(1, grid.scrollWidth / cards.length));
    dots.querySelectorAll("button").forEach((b, k) => b.classList.toggle("on", k === i));
  }, { passive: true });
  dots.firstChild.classList.add("on");
  const skip = h("button", { class: "cmp-skip", type: "button", hidden: !c.ready, onclick: () => onSkip(m) }, tr("Skip", "Пропустить"));
  const el = h("div", { class: `cmp${c.entered ? "" : " enter"}` },
    h("div", { class: "cmp-head" },
      h("span", { class: "cmp-badge" }, icon("trophy")),
      h("div", { class: "cmp-head-text" },
        h("strong", {}, tr("Which answer is better?", "Какой ответ лучше?")),
        h("small", {}, tr("Three AIs answered at once. Pick the best one: it stays in the chat, and you'll see who wrote it.",
          "Три нейросети ответили одновременно. Выберите лучший ответ — он останется в чате, а вы узнаете, кто его написал."))),
      skip),
    grid,
    dots);
  c.entered = true;
  c.view = { el, cards, skip };
  return el;
}

/** Refreshes the cards on screen in place (keeps the swipe position on phones). False if not on screen. */
export function updateCompare(m) {
  const c = m.compare;
  const v = c?.view;
  if (!v || !v.el.isConnected) return false;
  c.slots.forEach((s, i) => {
    const card = v.cards[i];
    const next = slotBody(s);
    const md = card.body.firstElementChild;
    // Only the changed paragraph is swapped while typing, so the cards don't flash.
    if (md?.classList.contains("md") && next.classList.contains("md")) morphBlocks(md, next);
    else card.body.replaceChildren(next);
    card.el.classList.toggle("streaming", Boolean(s.text) && !s.done && !s.error);
    card.btn.disabled = !c.ready || c.busy || (s.error && !s.text);
    card.btn.querySelector("span").textContent = pickLabel(c, s);
  });
  v.skip.hidden = !c.ready;
  return true;
}

/** Under the kept answer: which model wrote it and who it was compared with. */
export function compareReveal(m) {
  const c = m.compare;
  if (!c.models) return null;
  const kept = c.picked ?? c.default;
  const others = c.models.filter((_, i) => i !== kept);
  return h("div", { class: "cmp-reveal" },
    icon("trophy"),
    h("span", {}, c.picked !== null && c.picked !== undefined ? tr("You picked", "Вы выбрали") : tr("Kept", "Оставлен ответ")),
    h("span", { class: "cmp-reveal-model" }, mark(c.models[kept], "sm"), h("strong", {}, modelTitle(c.models[kept]))),
    h("span", { class: "cmp-reveal-vs" }, tr("over", "вместо")),
    others.map((id) => h("span", { class: "cmp-reveal-model other" }, mark(id, "sm"), modelTitle(id))));
}
