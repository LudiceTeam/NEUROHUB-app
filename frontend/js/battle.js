import { api } from "./api.js";
import { h, icon, toast, errorText, markdown } from "./dom.js";
import { mark, modelTitle } from "./model-picker.js";
import { openOffer } from "./billing.js";
import { lang } from "./i18n.js";

// Model battle: one question, three models answer side by side with their names hidden. The user
// picks the best answer and only then sees who wrote what; the votes make a public leaderboard.

const ru = lang === "ru";
const tr = (en, ruText) => (ru ? ruText : en);
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  return b === 1 ? one : many;
}

const LETTERS = ["A", "B", "C"];
const LINEUP_KEY = "veora_battle_lineup";
const EXAMPLES = [
  ["Explain quantum entanglement to a 10-year-old", "Объясни квантовую запутанность десятилетнему ребёнку"],
  ["Write a funny toast for my friend's 30th birthday", "Напиши смешной тост на 30-летие друга"],
  ["Python or JavaScript for a beginner? Be specific", "Python или JavaScript для новичка? Коротко и по делу"],
  ["Plan a 3-day trip to Kazan on a budget", "Спланируй поездку в Казань на 3 дня с небольшим бюджетом"],
];

function costText(pro, credits) {
  const parts = [];
  if (pro) parts.push(ru ? `${pro} ${plural(pro, "Pro-запрос", "Pro-запроса", "Pro-запросов")}` : `${pro} Pro request${pro === 1 ? "" : "s"}`);
  if (credits) parts.push(ru ? `${credits} ${plural(credits, "кредит", "кредита", "кредитов")}` : `${credits} credit${credits === 1 ? "" : "s"}`);
  return parts.join(" + ");
}

/**
 * onContinue(chatId, model): open the new chat made from the chosen answer.
 * onClose(): back to the chat. onChange(): balances changed (reload the profile).
 */
export function createBattle({ getProfile, onChange, onContinue, onClose }) {
  let cfg = null;          // /battle/config: { lineup, models, pro, credits }
  let lineup = [];
  let tab = "battle";
  let busy = false;
  let run = null;          // { id, question, slots: [{ text, done, error }], models, winner }
  let board = null;        // /battle/leaderboard
  let cards = [];          // per slot: { el, body, foot, head }
  let frame = 0;

  const body = h("div", { class: "battle-body" });
  const tabs = [["battle", tr("Battle", "Баттл")], ["board", tr("Leaderboard", "Рейтинг")]].map(([id, label]) => h("button", {
    class: "battle-tab", type: "button", "data-tab": id, onclick: () => { tab = id; render(); if (id === "board") loadBoard(); },
  }, label));
  const textarea = h("textarea", {
    class: "composer-input", rows: "1", placeholder: tr("Ask the three models anything…", "Спросите что угодно у трёх моделей…"),
    "aria-label": tr("Question for the battle", "Вопрос для баттла"),
    oninput: () => autosize(),
    onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); start(); } },
  });
  const startBtn = h("button", { class: "battle-start", type: "submit" }, icon("bolt"), h("span", {}, tr("Start battle", "Начать баттл")));
  const costLine = h("div", { class: "battle-cost" });
  const composer = h("form", { class: "composer battle-composer", onsubmit: (e) => { e.preventDefault(); start(); } },
    h("div", { class: "composer-row" }, textarea, startBtn));
  const foot = h("div", { class: "composer-wrap battle-foot" }, composer, costLine);
  const el = h("section", { class: "battle", hidden: true, "aria-label": tr("Model battle", "Баттл нейросетей") },
    h("header", { class: "battle-head" },
      h("button", { class: "icon-btn", type: "button", "aria-label": tr("Back to chat", "Назад в чат"), title: tr("Back to chat", "Назад в чат"), onclick: () => onClose() }, icon("back")),
      h("div", { class: "battle-title" }, icon("trophy"), h("span", {}, tr("Model battle", "Баттл нейросетей"))),
      h("nav", { class: "battle-tabs" }, tabs)),
    h("div", { class: "battle-scroll" }, body),
    foot);

  function autosize() {
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`;
  }

  // ---------- lineup ----------
  const isPro = (id) => cfg?.pro.includes(id);
  function cost() {
    return [lineup.filter(isPro).length, lineup.filter((id) => !isPro(id)).reduce((s, id) => s + (cfg?.credits[id] || 1), 0)];
  }
  function restoreLineup() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(LINEUP_KEY)); } catch { /* ignore */ }
    const ok = Array.isArray(saved) && saved.length === 3 && new Set(saved).size === 3 && saved.every((id) => cfg.models.includes(id));
    lineup = ok ? saved : [...cfg.lineup];
  }
  function pick(slot, id) {
    const other = lineup.indexOf(id);
    if (other >= 0 && other !== slot) lineup[other] = lineup[slot];   // the same model twice: swap them
    lineup[slot] = id;
    try { localStorage.setItem(LINEUP_KEY, JSON.stringify(lineup)); } catch { /* ignore */ }
    render();
  }
  function lineupRow() {
    if (!cfg) return h("div", { class: "battle-lineup loading" }, [0, 1, 2].map(() => h("span", { class: "skel battle-slot-skel" })));
    return h("div", { class: "battle-lineup" },
      lineup.map((id, slot) => h("label", { class: "battle-slot", title: tr("Change the model", "Сменить модель") },
        mark(id, "sm"), h("span", { class: "battle-slot-name" }, modelTitle(id)), isPro(id) && h("span", { class: "battle-pro" }, "Pro"), icon("chevronDown"),
        h("select", {
          "aria-label": tr(`Model ${slot + 1}`, `Модель ${slot + 1}`),
          onchange: (e) => pick(slot, e.target.value),
        }, cfg.models.map((m) => h("option", { value: m, selected: m === id },
          `${modelTitle(m)}${isPro(m) ? " · Pro" : ` · ×${cfg.credits[m] || 1}`}`))))));
  }

  // ---------- battle ----------
  function intro() {
    return h("div", { class: "battle-intro" },
      h("div", { class: "battle-badge" }, icon("trophy")),
      h("h1", {}, tr("Which AI answers best?", "Какая нейросеть ответит лучше?")),
      h("p", {}, tr("Ask anything. Three models answer at once with their names hidden — pick the best answer, then see who wrote it.",
        "Задайте любой вопрос. Три модели ответят одновременно, но их имена скрыты — выберите лучший ответ и узнайте, кто его написал.")),
      lineupRow(),
      h("div", { class: "battle-examples" }, EXAMPLES.map(([en, r], i) => h("button", {
        class: "quick-chip", type: "button", style: `--i:${i}`,
        onclick: () => { textarea.value = ru ? r : en; autosize(); textarea.focus(); },
      }, ru ? r : en))));
  }

  function slotHead(i) {
    const revealed = run.models;
    const won = run.winner === i;
    return h("div", { class: "battle-card-head" },
      revealed
        ? h("span", { class: "battle-who" }, mark(run.models[i], "sm"), h("strong", {}, modelTitle(run.models[i])))
        : h("span", { class: "battle-who" }, h("span", { class: "battle-letter" }, LETTERS[i]), h("strong", {}, tr(`Model ${LETTERS[i]}`, `Модель ${LETTERS[i]}`))),
      won && h("span", { class: "battle-crown" }, icon("trophy"), tr("Your pick", "Ваш выбор")));
  }

  function slotBody(i) {
    const s = run.slots[i];
    if (s.error) return h("p", { class: "msg-error" }, tr("This model couldn't answer. It isn't charged.", "Эта модель не смогла ответить. Её ответ не списан."));
    if (!s.text) return h("div", { class: "thinking", role: "status" }, h("span", { class: "thinking-text" }, tr("Thinking", "Думает")),
      h("span", { class: "typing", "aria-hidden": "true" }, h("span"), h("span"), h("span")));
    return markdown(s.text);
  }

  function slotFoot(i) {
    const s = run.slots[i];
    const all = run.slots.every((x) => x.done || x.error);
    if (s.error) return null;
    if (!run.models) {
      return h("button", { class: "btn battle-vote", type: "button", disabled: !all || busy, onclick: () => vote(i) },
        icon("check"), all ? tr("This one is better", "Этот ответ лучше") : tr("Wait for all three", "Дождитесь всех трёх"));
    }
    return h("button", { class: `btn ${run.winner === i ? "primary" : ""}`, type: "button", onclick: () => continueWith(i) },
      icon("chat"), tr(`Continue with ${modelTitle(run.models[i])}`, `Продолжить с ${modelTitle(run.models[i])}`));
  }

  function card(i) {
    const s = run.slots[i];
    const c = {};
    c.head = slotHead(i);
    c.body = h("div", { class: "battle-card-body" }, slotBody(i));
    c.foot = h("div", { class: "battle-card-foot" }, slotFoot(i));
    c.el = h("article", {
      class: `battle-card${run.fresh ? " enter" : ""}${s.done ? " done" : ""}${!s.done && !s.error ? " streaming" : ""}${run.models ? " revealed" : ""}${run.winner === i ? " winner" : ""}${run.models && run.winner !== null && run.winner !== i ? " lost" : ""}`,
      style: `--i:${i}`, id: `battle-slot-${i}`,
    }, c.head, c.body, c.foot);
    return c;
  }

  function battleView() {
    if (!run) return intro();
    cards = run.slots.map((_, i) => card(i));
    run.fresh = false;
    const all = run.slots.every((x) => x.done || x.error);
    return h("div", { class: "battle-run" },
      h("div", { class: "battle-question" }, h("div", { class: "bubble" }, run.question)),
      h("div", { class: "battle-grid" }, cards.map((c) => c.el)),
      h("nav", { class: "battle-dots", "aria-label": tr("Answers", "Ответы") }, LETTERS.map((l, i) => h("a", { href: `#battle-slot-${i}`, onclick: (e) => {
        e.preventDefault();
        cards[i]?.el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      } }, run.models ? modelTitle(run.models[i]) : l))),
      all && !run.models && h("button", { class: "battle-skip", type: "button", onclick: () => vote(null) }, tr("Show the models without voting", "Показать модели без голоса")),
      run.models && h("div", { class: "battle-after" },
        h("button", { class: "btn primary", type: "button", onclick: () => reset() }, icon("bolt"), tr("New battle", "Новый баттл")),
        h("button", { class: "btn", type: "button", onclick: () => { tab = "board"; render(); loadBoard(); } }, icon("trophy"), tr("Leaderboard", "Рейтинг"))));
  }

  // ---------- leaderboard ----------
  function boardView() {
    if (!board) return h("div", { class: "battle-board" }, [0, 1, 2, 3, 4].map(() => h("div", { class: "skel-row" }, h("span", { class: "skel", style: "width:100%" }))));
    const rows = board.models || [];
    return h("div", { class: "battle-board" },
      h("h2", {}, tr("Which AI wins most often", "Какая нейросеть побеждает чаще")),
      h("p", { class: "muted" }, board.votes
        ? tr(`Blind battles of Veora users · ${board.votes} votes`, `Слепые баттлы пользователей Veora · ${board.votes} ${plural(board.votes, "голос", "голоса", "голосов")}`)
        : tr("Blind battles of Veora users", "Слепые баттлы пользователей Veora")),
      rows.length
        ? h("ol", { class: "battle-rank" }, rows.map((r, i) => h("li", { style: `--i:${i}` },
          h("span", { class: "battle-place" }, String(i + 1)),
          mark(r.model, "sm"),
          h("span", { class: "battle-rank-name" }, modelTitle(r.model)),
          h("span", { class: "battle-rank-bar" }, h("span", { style: `width:${Math.round(r.rate * 100)}%` })),
          h("span", { class: "battle-rank-num" }, `${Math.round(r.rate * 100)}%`,
            h("small", {}, ru ? `${r.wins} из ${r.games}` : `${r.wins} of ${r.games}`)))))
        : h("p", { class: "battle-empty" }, tr("Not enough votes yet. Every battle you vote in counts.", "Голосов пока мало. Каждый ваш баттл с голосом попадает в рейтинг.")),
      h("button", { class: "btn primary", type: "button", onclick: () => { tab = "battle"; render(); textarea.focus(); } }, icon("bolt"), tr("Start a battle", "Устроить баттл")));
  }

  async function loadBoard() {
    try { board = await api.battleLeaderboard(); } catch (e) { board = { models: [], votes: 0 }; toast(errorText(e)); }
    if (tab === "board") render();
  }

  // ---------- actions ----------
  function render() {
    for (const t of tabs) t.classList.toggle("on", t.dataset.tab === tab);
    body.replaceChildren(tab === "board" ? boardView() : battleView());
    foot.hidden = tab !== "battle" || Boolean(run);
    if (cfg) {
      const [pro, credits] = cost();
      costLine.textContent = tr(`Costs ${costText(pro, credits)} · only answers that arrive are charged`,
        `Стоит ${costText(pro, credits)} · списываются только пришедшие ответы`);
    }
    startBtn.disabled = busy || !cfg;
  }

  function paintStreaming() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      run?.slots.forEach((s, i) => {
        const c = cards[i];
        if (!c) return;
        c.body.replaceChildren(slotBody(i));
        c.el.classList.toggle("streaming", !s.done && !s.error);
        c.el.classList.toggle("done", s.done);
        c.foot.replaceChildren(slotFoot(i) || "");
      });
    });
  }

  async function start() {
    const question = textarea.value.trim();
    if (!question || busy || !cfg) return;
    busy = true;
    run = { fresh: true, id: null, question, slots: lineup.map(() => ({ text: "", done: false, error: false })), models: null, winner: null };
    textarea.value = "";
    autosize();
    render();
    try {
      const plain = await api.battleStart(question, lineup, (ev) => {
        if (ev.battle_id) run.id = ev.battle_id;
        else if (ev.slot !== undefined) {
          const s = run.slots[ev.slot];
          if (ev.delta) s.text += ev.delta;
          else if (ev.done) s.done = true;
          else if (ev.error) s.error = true;
          paintStreaming();
        }
      });
      if (plain) throw new Error("Unexpected response from server.");
    } catch (e) {
      const msg = e?.message || "";
      run.slots.forEach((s) => { if (!s.done) s.error = !s.text; s.done = Boolean(s.text); });
      if (!run.slots.some((s) => s.done)) {
        run = null;
        textarea.value = question;
        autosize();
      }
      if (/No premium requests|Upgrade required/.test(msg)) openOffer(getProfile(), "pro");
      else toast(errorText(e));
    }
    busy = false;
    render();
    onChange();
  }

  async function vote(winner) {
    if (!run?.id || run.models) return;
    busy = true;
    render();
    try {
      const res = await api.battleVote(run.id, winner);
      run.models = res.models;
      run.winner = winner;
      board = null;   // the leaderboard changed
    } catch (e) { toast(errorText(e)); }
    busy = false;
    render();
    if (winner !== null) cards[winner]?.el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }

  async function continueWith(slot) {
    try {
      const res = await api.battleContinue(run.id, slot);
      await onContinue(res.chat_id, res.model);
    } catch (e) { toast(errorText(e)); }
  }

  function reset() {
    run = null;
    cards = [];
    render();
    textarea.focus();
  }

  async function loadConfig() {
    try {
      cfg = await api.battleConfig();
      restoreLineup();
    } catch (e) { toast(errorText(e)); }
    render();
  }

  return {
    el,
    isOpen: () => !el.hidden,
    open() {
      el.hidden = false;
      if (!cfg) loadConfig();
      render();
      if (tab === "battle" && !run) setTimeout(() => textarea.focus(), 50);
    },
    close() { el.hidden = true; },
    /** The plan may have changed: reload the lineup and prices next time. */
    reset() { cfg = null; },
  };
}
