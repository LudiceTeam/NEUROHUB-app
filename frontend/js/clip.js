import { api } from "./api.js";
import { h, icon, toast, errorText, modal } from "./dom.js";
import { openOffer, openPlans } from "./billing.js";
import { lang } from "./i18n.js";

// «Клип за минуту»: an idea becomes a short song plus video shots cut to its beat, with the lyrics as
// captions. The clip renders on the server and lands in the video studio like any other video.

export const CLIP_MODEL = "veora/clip";
const ru = lang === "ru";
const tr = (en, ruText) => (ru ? ruText : en);
const STYLE_KEY = "veora_clip_style";
const IDEAS = [
  ["My cat flies to space and comes back for dinner", "Мой кот летит в космос и возвращается к ужину"],
  ["A summer night drive through a neon city", "Летняя ночь, поездка по неоновому городу"],
  ["Monday morning: coffee saves the world", "Утро понедельника: кофе спасает мир"],
  ["A song for my best friend's birthday", "Песня на день рождения лучшего друга"],
];

function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  return b === 1 ? one : many;
}
function costText(cfg) {
  if (!ru) return `${cfg.video} video credit${cfg.video === 1 ? "" : "s"} + ${cfg.pro} Pro request${cfg.pro === 1 ? "" : "s"}`;
  return `${cfg.video} ${plural(cfg.video, "видео-кредит", "видео-кредита", "видео-кредитов")} + ${cfg.pro} ${plural(cfg.pro, "Pro-запрос", "Pro-запроса", "Pro-запросов")}`;
}

let config = null;
async function loadConfig() {
  if (!config) config = await api.clipConfig();
  return config;
}

/** The "Clip in a minute" card for the top of the video studio panel. */
export function clipButton(onClick) {
  return h("button", { class: "clip-cta", type: "button", onclick: onClick },
    h("span", { class: "clip-cta-icon" }, icon("film")),
    h("span", { class: "clip-cta-text" },
      h("strong", {}, tr("Clip in a minute", "Клип за минуту")),
      h("small", {}, tr("A song and a video cut to its beat", "Песня и видео, смонтированное под бит"))),
    h("span", { class: "clip-cta-new" }, tr("New", "Новое")));
}

/**
 * Opens the clip dialog. onCreated(item) gets the studio row of the clip being made.
 * idea: text to start with (e.g. "Use these settings" on a clip).
 */
export async function openClipDialog({ getProfile, onCreated, idea = "" }) {
  let cfg;
  try { cfg = await loadConfig(); } catch (e) { toast(errorText(e)); return; }
  if (!cfg.enabled) { toast(tr("Clips are unavailable right now. Please try later.", "Клипы сейчас недоступны. Попробуйте позже.")); return; }
  const profile = getProfile();
  const allowed = cfg.plans.some((plan) => profile?.[plan.charAt(0).toUpperCase() + plan.slice(1)]);
  let style = localStorage.getItem(STYLE_KEY) || "pop";
  if (!cfg.styles.some((s) => s.id === style)) style = cfg.styles[0].id;
  let instrumental = false;

  await modal(tr("Clip in a minute", "Клип за минуту"), (close) => {
    const field = h("textarea", {
      class: "clip-idea", rows: "3", maxlength: String(cfg.max_prompt), value: idea,
      placeholder: tr("What is the clip about? A story, a mood, a joke…", "О чём клип? История, настроение, шутка…"),
      "aria-label": tr("Clip idea", "Идея клипа"),
      oninput: () => draw(),
      onkeydown: (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); create(); } },
    });
    field.value = idea;
    const styles = h("div", { class: "vs-chips clip-styles", role: "radiogroup", "aria-label": tr("Music style", "Стиль музыки") });
    const vocals = h("div", { class: "vs-chips", role: "radiogroup", "aria-label": tr("Vocals", "Вокал") });
    const ideas = h("div", { class: "clip-ideas" }, IDEAS.map(([en, r]) => h("button", {
      class: "vs-idea", type: "button", onclick: () => { field.value = ru ? r : en; draw(); field.focus(); },
    }, ru ? r : en)));
    const go = h("button", { class: "btn primary clip-go", type: "button", onclick: () => create() });
    const note = h("p", { class: "muted small clip-note" });

    function chip(label, on, onPick) {
      return h("button", { class: `vs-chip${on ? " selected" : ""}`, type: "button", role: "radio", "aria-checked": String(on), onclick: onPick }, label);
    }
    function draw() {
      styles.replaceChildren(...cfg.styles.map((s) => chip(s.name, s.id === style, () => {
        style = s.id;
        try { localStorage.setItem(STYLE_KEY, style); } catch { /* ignore */ }
        draw();
      })));
      vocals.replaceChildren(
        chip(tr("With lyrics", "С текстом"), !instrumental, () => { instrumental = false; draw(); }),
        chip(tr("Instrumental", "Без слов"), instrumental, () => { instrumental = true; draw(); }));
      go.replaceChildren(icon("film"), h("span", {}, allowed ? tr("Make the clip", "Создать клип") : tr("Available from Plus", "Доступно с тарифа Plus")));
      go.disabled = allowed && !field.value.trim();
      note.textContent = allowed
        ? tr(`Costs ${costText(cfg)} · ready in 3–6 minutes · anything that fails is refunded`,
          `Стоит ${costText(cfg)} · готово за 3–6 минут · что не получилось, вернём`)
        : tr("Clips come with the Plus, Premium, Max and Elite plans.", "Клипы входят в тарифы Plus, Premium, Max и Elite.");
    }

    async function create() {
      if (!allowed) { close(); openPlans(profile); return; }
      const text = field.value.trim();
      if (!text || go.classList.contains("busy")) return;
      go.classList.add("busy");
      go.disabled = true;
      try {
        const res = await api.clipGenerate(text, style, instrumental);
        close();
        toast(tr("The clip is being made: it will appear in the studio", "Клип создаётся: он появится в студии"), "ok");
        onCreated(res.result);
      } catch (e) {
        const msg = e?.message || "";
        if (/Upgrade required/.test(msg)) { close(); openPlans(profile); return; }
        if (/No premium requests/.test(msg)) { close(); openOffer(profile, "pro"); return; }
        if (/No video credits/.test(msg)) { close(); openOffer(profile, "video"); return; }
        toast(errorText(e));
      } finally {
        go.classList.remove("busy");
        draw();
      }
    }

    draw();
    setTimeout(() => field.focus(), 30);
    return h("div", { class: "clip-dialog" },
      h("p", { class: "muted clip-lead" }, tr(
        "Describe an idea: AI writes the lyrics, sings the song, films four scenes and cuts them to the beat. A vertical clip for Reels, TikTok and Shorts.",
        "Опишите идею: нейросеть напишет текст, споёт песню, снимет четыре сцены и смонтирует их под бит. Вертикальный клип для Reels, TikTok и Shorts.")),
      field,
      ideas,
      h("div", { class: "vs-field" }, h("div", { class: "vs-field-head" }, h("span", {}, tr("Music style", "Стиль музыки"))), styles),
      h("div", { class: "vs-field" }, h("div", { class: "vs-field-head" }, h("span", {}, tr("Vocals", "Вокал"))), vocals),
      h("div", { class: "clip-foot" }, note, go));
  });
}
