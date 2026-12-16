import { api } from "./api.js";
import { h, icon, toast, errorText, confirmModal } from "./dom.js";
import { openVideoViewer } from "./video-viewer.js";
import { mark, foldModels } from "./model-picker.js";
import { openOffer, buyPackById } from "./billing.js";
import { PACKS, rubles, countdownText, startCountdowns } from "./plans.js";
import { improveButton } from "./prompt-improve.js";
import { VIDEO_ACCEPT, isVideoFile, isAnyVideoFile, videoSeconds } from "./files.js";
import { isImageFile, prepareImage } from "./image-prep.js";
import { CLIP_MODEL, clipButton, openClipDialog } from "./clip.js";

const SETTINGS_KEY = "veora_video_settings";
const MAX_FRAME_BYTES = 5 * 1024 * 1024;     // backend MAX_IMAGE_SIZE
// Any photo the browser or the server can read; big ones are scaled down here, small or very long ones
// are adjusted on the server (fit_for_video), so the user doesn't have to care about sizes.
const FRAME_ACCEPT = "image/*,.heic,.heif";
const FRAME_RULES = "JPG, PNG, WebP or HEIC up to 5 MB. Veora fits the size to the model automatically.";
const POLL_MS = 6000;
const PAID_PLANS = ["Starter", "Basic", "Plus", "Premium", "Max", "Elite"];
const IDEAS = [
  "A paper boat drifting down a rainy neon street at night, cinematic, slow camera follow",
  "Golden retriever puppy running through autumn leaves in slow motion",
  "Aerial shot over turquoise ocean waves crashing on black volcanic rocks",
  "A cozy coffee shop interior, steam rising from a latte, soft morning light",
];

const MAX_EDIT_BYTES = 100 * 1024 * 1024;    // backend MAX_VIDEO_EDIT_SIZE

// Mirrors video_edit_cost in backend/api/config.py.
export function videoEditCost(seconds, usdPerSecond, creditUsd = 0.75) {
  return Math.max(1, Math.ceil(Math.round((usdPerSecond * Math.ceil(seconds) / creditUsd) * 1e6) / 1e6));
}

// Mirrors video_credit_cost in backend/api/config.py: the model's price per second at that
// resolution, in video credits of `creditUsd` each.
export function videoCost(model, duration, resolution, creditUsd = 0.75) {
  const prices = model?.price || {};
  const perSecond = prices[resolution] ?? Math.max(creditUsd / 8, ...Object.values(prices));
  return Math.max(1, Math.ceil(Math.round((perSecond * duration / creditUsd) * 1e6) / 1e6));
}

function svg(d, cls = "icon") {
  const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  el.setAttribute("viewBox", "0 0 24 24");
  el.setAttribute("class", cls);
  el.setAttribute("aria-hidden", "true");
  for (const part of [].concat(d)) {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", part);
    el.append(p);
  }
  return el;
}
const ICON = {
  film: () => svg(["M4 5h16v14H4z", "M8 5v14", "M16 5v14", "M4 9h4", "M4 15h4", "M16 9h4", "M16 15h4"]),
  image: () => svg(["M4 5h16v14H4z", "M4 16l5-5 4 4 3-3 4 4", "M15 9h.01"]),
  download: () => svg(["M12 4v11", "M7 10.5l5 5 5-5", "M5 20h14"]),
  reuse: () => svg(["M4 12a8 8 0 0 1 14-5.3", "M18 3v4h-4", "M20 12a8 8 0 0 1-14 5.3", "M6 21v-4h4"]),
  trash: () => svg(["M5 7h14", "M9 7V4h6v3", "M7 7l1 13h8l1-13"]),
  close: () => svg(["M6 6l12 12", "M18 6L6 18"]),
  sound: () => svg(["M4 9v6h4l5 4V5L8 9z", "M16.5 8.5a5 5 0 0 1 0 7", "M19 6a8.5 8.5 0 0 1 0 12"]),
  mute: () => svg(["M4 9v6h4l5 4V5L8 9z", "M17 9l5 6", "M22 9l-5 6"]),
  alert: () => svg(["M12 3l10 18H2z", "M12 10v5", "M12 18h.01"]),
  spark: () => svg(["M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"]),
};

const ratioParts = (r) => r.split(":").map(Number);
const formatElapsed = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * Video studio shown instead of the chat when a video model is selected.
 * onSelectModel(id) -> Promise (rejects to revert); onChange() reloads the profile after spending credits.
 */
export function createVideoStudio({ onSelectModel, onChange = () => {}, getProfile = () => null, onItems = () => {} }) {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; } })();
  const st = {
    models: [],
    maxPrompt: 2000,
    creditUsd: 0.75,
    model: null,
    duration: saved.duration ?? 8,
    aspect: saved.aspect ?? "9:16",   // most clips go to TikTok, Reels and Shorts
    resolution: saved.resolution ?? "720p",
    audio: saved.audio ?? true,
    seed: "",
    frames: { first_frame: null, last_frame: null },   // { file, url }
    items: [],
    loaded: false,
    busy: false,
    credits: null,
    profile: null,
    visible: false,
    // The user's own clip to edit (e.g. from TikTok): { file, url, seconds }. With it the prompt says what
    // to change ("replace the man with the monkey from the picture") and the frames become pictures.
    ref: null,
    editSpec: { usd_per_second: 0.15, min_seconds: 4, max_seconds: 10, min_pixels: 407696, auto_fix: false, enabled: false },
  };
  let pollTimer = 0;
  let tickTimer = 0;

  const spec = () => st.models.find((m) => m.id === st.model) || st.models[0] || null;
  const cost = () => (st.ref
    ? videoEditCost(st.ref.seconds, st.editSpec.usd_per_second, st.creditUsd)
    : videoCost(spec(), st.duration, st.resolution, st.creditUsd));
  const paid = () => PAID_PLANS.some((k) => st.profile?.[k]);
  // Free accounts can make videos with the trial video credit or a bought pack;
  // editing their own clip needs a paying customer (a plan or any bought pack).
  const canCreate = () => paid() || (st.credits ?? 0) > 0;
  const canEdit = () => paid() || (st.profile?.["Packs Bought"] ?? 0) > 0;
  const canUse = () => (st.ref ? canEdit() : canCreate());
  // Accounts that never paid make the trial video with settings that fit their credit (and get the Veora mark).
  // What a pack adds (1080p, longer clips, no mark) stays visible behind a lock with the pack price.
  const trial = () => Boolean(st.profile) && !paid() && !((st.profile?.["Packs Bought"] ?? 0) > 0);
  const fits = (m, duration, resolution) => videoCost(m, duration, resolution, st.creditUsd) <= Math.max(1, st.credits ?? 1);
  const unlock = () => openOffer(st.profile, "video");
  const pending = () => st.items.some((v) => v.status === "pending" || v.status === "processing");

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ duration: st.duration, aspect: st.aspect, resolution: st.resolution, audio: st.audio }));
    } catch { /* private mode */ }
  }

  // Keeps the choices valid for the selected model.
  function clampToModel() {
    const m = spec();
    if (!m) return;
    if (!m.durations.includes(st.duration)) st.duration = m.durations.reduce((a, b) => (Math.abs(b - 8) < Math.abs(a - 8) ? b : a));
    if (!m.aspect_ratios.includes(st.aspect)) st.aspect = m.aspect_ratios[0];
    if (!m.resolutions.includes(st.resolution)) st.resolution = m.resolutions.at(-1);
    if (!m.audio) st.audio = false;
  }

  // ---------- prompt ----------
  const prompt = h("textarea", {
    class: "vs-prompt-input", rows: "5", "aria-label": "Video prompt",
    placeholder: "Describe the scene: subject, action, setting, camera movement, mood…",
    oninput: renderFooter,
    onkeydown: (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); generate(); } },
  });
  const counter = h("span", { class: "vs-counter" });

  // ---------- layout ----------
  const settings = h("div", { class: "vs-settings" });
  const costLine = h("div", { class: "vs-cost" });
  const genBtn = h("button", { class: "btn vs-generate", type: "button", onclick: generate });
  const footer = h("div", { class: "vs-footer" }, costLine, genBtn);
  const openClip = (idea = "") => openClipDialog({
    getProfile: () => st.profile || getProfile(),
    idea,
    onCreated: (item) => {
      st.items = [item, ...st.items.filter((v) => v.id !== item.id)];
      renderGallery();
      startPolling();
      onChange();
    },
  });
  const panel = h("aside", { class: "vs-panel" },
    h("div", { class: "vs-panel-scroll" },
      clipButton(() => openClip()),
      h("div", { class: "vs-field" },
        h("div", { class: "vs-field-head" }, h("span", {}, "Prompt"),
          h("span", { class: "vs-head-right" }, counter, improveButton({ field: prompt, kind: "video", getProfile, label: "Improve" }))),
        h("div", { class: "vs-prompt-wrap" }, prompt)),
      settings),
    footer);
  const gallery = h("div", { class: "vs-gallery" });
  const galleryHead = h("div", { class: "vs-gallery-head" });
  // "Liked it? Make more": above the clips, for whoever has run out of videos or is about to.
  const upsellSlot = h("div", { class: "vs-upsell-slot" });
  const el = h("div", { class: "vs" }, panel, h("section", { class: "vs-main" }, galleryHead, upsellSlot, gallery));
  addEventListener("veora:packs", () => drawUpsell());

  // ---------- settings ----------
  // locked(v): the option needs a pack; it shows a lock and opens the packs instead.
  function chipGroup(label, values, current, onPick, render = (v) => v, locked = () => false) {
    return h("div", { class: "vs-field" },
      h("div", { class: "vs-field-head" }, h("span", {}, label)),
      h("div", { class: "vs-chips", role: "radiogroup", "aria-label": label }, values.map((v) => locked(v)
        ? h("button", { class: "vs-chip locked", type: "button", title: "Available in a video pack", onclick: unlock }, render(v), icon("lock"))
        : h("button", {
          class: `vs-chip${v === current ? " selected" : ""}`, type: "button", role: "radio", "aria-checked": String(v === current),
          onclick: () => onPick(v),
        }, render(v)))));
  }

  // Trial: the best resolution and the longest clip that still fit the credit (without saving them as the user's choice).
  function fitTrial(m) {
    if (!trial()) return;
    if (!fits(m, m.durations[0], st.resolution)) st.resolution = [...m.resolutions].reverse().find((r) => fits(m, m.durations[0], r)) || m.resolutions[0];
    if (!fits(m, st.duration, st.resolution)) st.duration = [...m.durations].reverse().find((d) => d <= st.duration && fits(m, d, st.resolution)) ?? m.durations[0];
  }

  // "In a pack: 1080p · up to 15 s · no watermark — from 119 ₽", for the trial.
  function packPerks() {
    const res = st.models.flatMap((x) => x.resolutions).sort((a, b) => parseInt(b) - parseInt(a))[0];
    const longest = Math.max(...st.models.flatMap((x) => x.durations));
    const prices = PACKS.filter((p) => p.video > 0).map((p) => p.rub);
    return h("button", { class: "vs-locks", type: "button", onclick: unlock },
      h("span", { class: "vs-locks-icon" }, icon("lock")),
      h("span", { class: "vs-locks-text" },
        h("strong", {}, res, " · ", `up to ${longest} s`, " · ", "no watermark"),
        h("small", {}, `Available in a pack — from ${rubles(Math.min(...prices))}`)),
      h("span", { class: "vs-locks-go" }, "Unlock"));
  }

  function aspectIcon(r) {
    const [w, hh] = ratioParts(r);
    const scale = 18 / Math.max(w, hh);
    return h("span", { class: "vs-aspect" },
      h("i", { style: `width:${Math.round(w * scale)}px;height:${Math.round(hh * scale)}px`, "aria-hidden": "true" }), r);
  }

  function frameSlot(type, label) {
    const frame = st.frames[type];
    const input = h("input", {
      type: "file", accept: FRAME_ACCEPT, hidden: true,
      onchange: () => { setFrame(type, input.files[0]); input.value = ""; },
    });
    const slot = h("div", {
      class: `vs-frame${frame ? " filled" : ""}`, role: "button", tabindex: "0",
      "aria-label": frame ? `${label}: change image` : `${label}: add image`,
      onclick: () => input.click(),
      onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } },
      ondragover: (e) => { e.preventDefault(); slot.classList.add("drag"); },
      ondragleave: () => slot.classList.remove("drag"),
      ondrop: (e) => { e.preventDefault(); slot.classList.remove("drag"); setFrame(type, e.dataTransfer.files[0]); },
    },
      input,
      frame
        ? [h("img", { src: frame.url, alt: "" }),
          h("button", { class: "vs-frame-remove", type: "button", "aria-label": `Remove ${label.toLowerCase()}`,
            onclick: (e) => { e.stopPropagation(); setFrame(type, null); } }, ICON.close())]
        : [ICON.image(), h("span", {}, label)]);
    return slot;
  }

  async function setFrame(type, file) {
    const old = st.frames[type];
    if (old) URL.revokeObjectURL(old.url);
    st.frames[type] = null;
    if (file) {
      if (!isImageFile(file)) toast("This isn't a picture. Use a JPG, PNG, WebP or HEIC photo.");
      else {
        // Large photos are scaled down and re-encoded, so a 12 MB phone shot still fits the 5 MB limit.
        const ready = await prepareImage(file);
        if (ready.size > MAX_FRAME_BYTES) toast("The picture is larger than 5 MB. Take a screenshot of it or save it as JPG.");
        else st.frames[type] = { file: ready, url: URL.createObjectURL(ready) };
      }
    }
    renderSettings();
  }

  // ---------- the user's own clip ----------
  async function setRef(file) {
    if (st.ref) URL.revokeObjectURL(st.ref.url);
    st.ref = null;
    if (file) {
      const { min_seconds: min, max_seconds: max, auto_fix: fix } = st.editSpec;
      if (!(fix ? isAnyVideoFile(file) : isVideoFile(file))) toast("Send the video as MP4 or MOV.");
      else if (file.size > MAX_EDIT_BYTES) toast("The video is larger than 100 MB.");
      else {
        const url = URL.createObjectURL(file);
        const meta = await new Promise((resolve) => {
          const v = document.createElement("video");
          v.preload = "metadata";
          v.onloadedmetadata = () => resolve({ seconds: v.duration, w: v.videoWidth, hh: v.videoHeight });
          v.onerror = () => resolve(null);
          v.src = url;
        });
        const seconds = meta?.seconds ?? (await videoSeconds(file));
        // With auto_fix the server cuts long clips to the first seconds and scales small ones up.
        if (!fix && seconds && seconds > max + 0.5) { toast(`The video is longer than ${max} seconds. Trim it and try again.`); URL.revokeObjectURL(url); }
        else if (seconds && seconds < min) { toast(`The video is shorter than ${min} seconds.`); URL.revokeObjectURL(url); }
        else if (!fix && meta?.w && meta?.hh && meta.w * meta.hh < (st.editSpec.min_pixels || 0)) {
          toast("The video resolution is too low. Use at least 480p (854×480) or 640×640.");
          URL.revokeObjectURL(url);
        } else {
          // Unknown length: the highest price; the server charges the real one.
          st.ref = { file, url, seconds: Math.min(seconds || max, max) };
          if (fix && seconds > max + 0.5) toast(`Only the first ${max} seconds of the video will be used.`, "info");
        }
      }
    }
    prompt.placeholder = st.ref
      ? "What to change, e.g. “replace the man with the monkey from the picture” or “make it anime”"
      : "Describe the scene: subject, action, setting, camera movement, mood…";
    renderSettings();
  }

  function refField() {
    const { max_seconds: max, auto_fix: fix } = st.editSpec;
    const input = h("input", { type: "file", accept: fix ? "video/*" : VIDEO_ACCEPT, hidden: true,
      onchange: () => { setRef(input.files[0]); input.value = ""; } });
    const slot = h("div", {
      class: `vs-ref${st.ref ? " filled" : ""}`, role: "button", tabindex: "0",
      "aria-label": st.ref ? "Your video: change" : "Add your video",
      onclick: () => input.click(),
      onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } },
      ondragover: (e) => { e.preventDefault(); slot.classList.add("drag"); },
      ondragleave: () => slot.classList.remove("drag"),
      ondrop: (e) => { e.preventDefault(); slot.classList.remove("drag"); setRef(e.dataTransfer.files[0]); },
    }, input,
      st.ref
        ? [h("video", { src: st.ref.url, muted: true, playsinline: true, loop: true, autoplay: true }),
          h("button", { class: "vs-frame-remove", type: "button", "aria-label": "Remove video",
            onclick: (e) => { e.stopPropagation(); setRef(null); } }, ICON.close())]
        : [ICON.film(), h("span", { class: "vs-ref-text" }, h("strong", {}, "Add your video"),
          h("small", {}, fix ? `Any clip, e.g. from TikTok — the first ${max} s are used` : `MP4 or MOV, up to ${max} s`))]);
    return h("div", { class: "vs-field" },
      h("div", { class: "vs-field-head" }, h("span", {}, "Your video"), h("small", {}, "Optional")),
      slot,
      !st.ref && h("p", { class: "vs-hint" }, "Change a ready video: put a monkey in place of a person, restyle it, add something…"));
  }

  function renderSettings() {
    const m = spec();
    if (!m) {
      settings.replaceChildren(h("div", { class: "vs-field" }, h("span", { class: "skel" }), h("span", { class: "skel" }), h("span", { class: "skel skel-small" })));
      renderFooter();
      return;
    }
    if (!st.ref) fitTrial(m);
    const durations = m.durations;
    // On the trial the slider stops at the longest clip the credit covers; the rest is behind the lock.
    const top = trial() ? [...durations].reverse().find((d) => fits(m, d, st.resolution)) ?? durations[0] : durations.at(-1);
    const slider = h("input", {
      class: "vs-range", type: "range", min: String(durations[0]), max: String(top), step: "1",
      value: String(st.duration), "aria-label": "Duration in seconds", disabled: top === durations[0],
      style: `--p:${((st.duration - durations[0]) / (top - durations[0] || 1)) * 100}%`,
      oninput: () => {
        st.duration = Number(slider.value);
        durLabel.textContent = `${st.duration} s`;
        slider.style.setProperty("--p", `${((st.duration - durations[0]) / (top - durations[0] || 1)) * 100}%`);
        saveSettings();
        renderFooter();
      },
    });
    const durLabel = h("strong", { class: "vs-dur" }, `${st.duration} s`);

    // Editing the user's clip: the model, format and length come from the clip, so only the pictures stay.
    if (st.ref) {
      settings.replaceChildren(refField(),
        h("div", { class: "vs-field" },
          h("div", { class: "vs-field-head" }, h("span", {}, "Pictures"), h("small", {}, "Optional")),
          h("div", { class: "vs-frames" }, frameSlot("first_frame", "Picture"), frameSlot("last_frame", "Picture")),
          h("p", { class: "vs-hint" }, "E.g. a monkey, a cat or a cartoon hero that should be in the video. Then write what to do in the prompt."),
          h("p", { class: "vs-hint rules" }, FRAME_RULES)));
      renderFooter();
      return;
    }

    settings.replaceChildren(...[
      st.editSpec.enabled && refField(),
      m.frames.length && h("div", { class: "vs-field" },
        h("div", { class: "vs-field-head" }, h("span", {}, "Frames"), h("small", {}, "Optional")),
        h("div", { class: "vs-frames" },
          m.frames.includes("first_frame") && frameSlot("first_frame", "Start frame"),
          m.frames.includes("last_frame") && frameSlot("last_frame", "End frame")),
        h("p", { class: "vs-hint" }, "Add a photo to animate it. With an end frame the clip moves from one image to the other."),
        h("p", { class: "vs-hint rules" }, FRAME_RULES)),

      h("div", { class: "vs-field" },
        h("div", { class: "vs-field-head" }, h("span", {}, "Model")),
        foldModels(h("div", { class: "vs-models", role: "radiogroup", "aria-label": "Model" }, st.models.map((x) => {
          const selected = x.id === m.id;
          return h("button", {
            class: `vs-model${selected ? " selected" : ""}`, type: "button", role: "radio", "aria-checked": String(selected),
            onclick: () => pickModel(x.id),
          }, mark(x.id, "sm"), h("span", { class: "vs-model-text" }, h("strong", {}, x.name), h("small", {}, x.note)),
          // Price hint: credits for an 8-second clip (or the closest length) at the model's lowest resolution.
          h("span", { class: "ms-model-cost" }, `${videoCost(x, x.durations.reduce((a, b) => (Math.abs(b - 8) < Math.abs(a - 8) ? b : a)), x.resolutions[0], st.creditUsd)} cr`),
          selected && h("span", { class: "vs-check" }, icon("check")));
        })), "video")),

      chipGroup("Aspect ratio", m.aspect_ratios, st.aspect, (v) => { st.aspect = v; saveSettings(); renderSettings(); }, aspectIcon),
      chipGroup("Resolution", m.resolutions, st.resolution, (v) => { st.resolution = v; saveSettings(); renderSettings(); }, undefined,
        (v) => trial() && !fits(m, durations[0], v)),

      h("div", { class: "vs-field" },
        h("div", { class: "vs-field-head" }, h("span", {}, "Duration"), durLabel),
        slider,
        h("div", { class: "vs-range-ends" }, h("span", {}, `${durations[0]} s`),
          top < durations.at(-1)
            ? h("button", { class: "vs-range-lock", type: "button", title: "Available in a video pack", onclick: unlock },
              `${top} s`, icon("lock"), `up to ${durations.at(-1)} s`)
            : h("span", {}, `${durations.at(-1)} s`))),
      trial() && packPerks(),

      m.audio && h("label", { class: "vs-switch-row" },
        h("span", { class: "vs-switch-text" }, st.audio ? ICON.sound() : ICON.mute(),
          h("span", {}, h("strong", {}, "Sound"), h("small", {}, "Music, ambience and voices generated with the video"))),
        h("input", { type: "checkbox", class: "vs-switch", checked: st.audio,
          onchange: (e) => { st.audio = e.target.checked; saveSettings(); renderSettings(); } })),

      h("details", { class: "vs-advanced", open: Boolean(st.seed) },
        h("summary", {}, "Advanced"),
        h("label", { class: "vs-seed" },
          h("span", {}, h("strong", {}, "Seed"), h("small", {}, "Same seed and prompt give a similar result")),
          h("input", { class: "input", type: "number", min: "0", max: "2147483647", placeholder: "Random", value: st.seed,
            oninput: (e) => { st.seed = e.target.value.replace(/\D/g, "").slice(0, 10); } }))),
    ].filter(Boolean));
    renderFooter();
  }

  function renderFooter() {
    const n = prompt.value.length;
    counter.textContent = `${n} / ${st.maxPrompt}`;
    counter.classList.toggle("over", n > st.maxPrompt);
    const c = cost();
    const left = st.credits;
    const locked = st.profile && !canUse();
    const short = left != null && left < c;

    costLine.replaceChildren(...[
      h("span", { class: "vs-cost-main" }, ICON.film(), c ? `${c} video credit${c === 1 ? "" : "s"}` : "Add a video to see the price"),
      left != null && h("small", {}, paid() ? `${left} left this month` : `${left} left`),
      st.profile && !paid() && left > 0 && !st.ref && h("small", { class: "vs-trial" }, "Free video — pick a 1-credit model"),
    ].filter(Boolean));

    genBtn.replaceChildren(st.busy ? h("span", { class: "spinner" }) : ICON.spark(),
      locked ? "Unlock video" : st.busy ? "Starting…" : "Generate video");
    genBtn.classList.toggle("upgrade", Boolean(locked || short));
    genBtn.disabled = st.busy || ((!spec() && !st.ref) || (!locked && !short && (!prompt.value.trim() || n > st.maxPrompt)));
    genBtn.title = short && !locked ? "Not enough video credits for these settings" : "";
  }

  async function pickModel(id) {
    if (id === st.model) return;
    const prev = st.model;
    st.model = id;
    clampToModel();
    renderSettings();
    try { await onSelectModel?.(id); } catch (e) {
      st.model = prev;
      clampToModel();
      renderSettings();
      toast(errorText(e));
    }
  }

  // ---------- generate ----------
  async function generate() {
    if (st.busy) return;
    if (st.profile && !canUse()) { openOffer(st.profile, "video"); return; }
    if (st.credits != null && st.credits < cost()) {
      toast(st.credits > 0 ? "Not enough video credits for these settings. Try a shorter clip or 480p." : "You've used your video credits.", "info");
      if (!st.credits) openOffer(st.profile, "video");
      return;
    }
    const text = prompt.value.trim();
    if (!text || text.length > st.maxPrompt) { prompt.focus(); return; }

    const form = new FormData();
    form.append("prompt", text);
    form.append("model", spec()?.id || "");
    if (st.ref) form.append("reference_video", st.ref.file);
    form.append("duration", String(st.duration));
    form.append("aspect_ratio", st.aspect);
    form.append("resolution", st.resolution);
    form.append("generate_audio", st.audio ? "true" : "false");
    if (st.seed !== "") form.append("seed", st.seed);
    for (const [type, frame] of Object.entries(st.frames)) if (frame) form.append(type, frame.file);

    st.busy = true;
    renderFooter();
    try {
      const res = await api.generateVideo(form);
      const item = res?.result;
      if (item?.id) st.items = [item, ...st.items.filter((v) => v.id !== item.id)];
      if (st.credits != null) st.credits = Math.max(0, st.credits - (res?.cost ?? cost()));
      renderGallery();
      startPolling();
      onChange();
      if (st.ref) toast("Started. Your video will appear on the right in a few minutes.", "ok");
    } catch (e) {
      toast(errorText(e));
      if (/No video credits|Upgrade required/.test(e?.message || "")) openOffer(st.profile, "video");
    }
    st.busy = false;
    renderFooter();
  }

  // ---------- gallery ----------
  function card(v) {
    const [w, hh] = ratioParts(v.aspect_ratio || "16:9");
    const working = v.status === "pending" || v.status === "processing";
    const started = v.created_at ? Date.parse(v.created_at) : Date.now();
    let media;
    if (v.status === "completed" && v.url) {
      // "#t=0.1" makes browsers paint the first frame instead of a black box; a shimmer shows until it's there.
      const video = h("video", { src: `${v.url}#t=0.1`, muted: true, loop: true, playsinline: true, preload: "metadata" });
      video.muted = true;
      media = h("button", {
        class: "vs-media thumb", type: "button", style: `aspect-ratio:${w}/${hh}`, "aria-label": "Play video",
        onclick: () => openViewer(v),
        onmouseenter: () => video.play().catch(() => {}),
        onmouseleave: () => { video.pause(); },
      }, video, h("span", { class: "vs-play", "aria-hidden": "true" }, icon("play")), h("span", { class: "vs-badge" }, `${v.duration ?? ""}s`));
      video.addEventListener("loadeddata", () => media.classList.add("ready"), { once: true });
    } else if (working) {
      media = h("div", { class: "vs-media working", style: `aspect-ratio:${w}/${hh}` },
        h("div", { class: "vs-working" },
          h("span", { class: "spinner" }),
          h("strong", {}, v.status === "processing" ? "Generating…" : "In queue…"),
          h("small", { class: "vs-elapsed", "data-started": String(started) }, formatElapsed(Date.now() - started)),
          h("small", {}, v.model === CLIP_MODEL ? "Song, scenes and the cut take 3–6 minutes" : "Usually takes 1–3 minutes")));
    } else {
      media = h("div", { class: "vs-media failed", style: `aspect-ratio:${w}/${hh}` },
        h("div", { class: "vs-working" }, ICON.alert(),
          h("strong", {}, v.error || "The video couldn't be generated. Please try again."),
          h("small", {}, v.model === CLIP_MODEL ? "The credits for the clip were refunded."
            : v.cost > 1 ? `${v.cost} video credits were refunded.` : "Your video credit was refunded.")));
    }
    const model = v.model === CLIP_MODEL ? { name: "Clip in a minute" } : st.models.find((m) => m.id === v.model);
    return h("article", { class: `vs-card ${v.status}`, "data-id": v.id },
      media,
      h("div", { class: "vs-card-body" },
        h("p", { class: "vs-card-prompt", title: v.prompt }, v.prompt || "—"),
        h("div", { class: "vs-meta" }, ...[
          model && h("span", {}, model.name),
          v.duration && h("span", {}, `${v.duration}s`),
          v.resolution && h("span", {}, v.resolution),
          v.aspect_ratio && h("span", {}, v.aspect_ratio),
          v.audio && h("span", { class: "vs-meta-icon", title: "With sound" }, icon("music")),
        ].filter(Boolean)),
        h("div", { class: "vs-actions" }, ...[
          v.status === "completed" && v.url && h("a", { class: "icon-btn tiny", href: v.url, target: "_blank", rel: "noopener", download: "", "aria-label": "Download", title: "Download" }, ICON.download()),
          h("button", { class: "icon-btn tiny", type: "button", "aria-label": "Use these settings", title: "Use these settings", onclick: () => reuse(v) }, ICON.reuse()),
          !working && h("button", { class: "icon-btn tiny danger-hover", type: "button", "aria-label": "Delete video", title: "Delete", onclick: () => remove(v) }, ICON.trash()),
        ].filter(Boolean))));
  }

  function renderGallery() {
    drawGallery();
    onItems();
  }

  const UPSELL_KEY = "veora_upsell_hidden";
  function drawUpsell() {
    upsellSlot.replaceChildren(...[upsellCard()].filter(Boolean));
  }

  function upsellCard() {
    const latest = st.items.find((v) => v.status === "completed");
    const pack = PACKS.find((p) => p.id === "video5");
    if (!st.profile || !latest || !pack) return null;
    // Plans with plenty of videos don't need it; nor does someone who closed it for this clip.
    if (paid() && (st.credits ?? 0) > 1) return null;
    if (localStorage.getItem(UPSELL_KEY) === String(latest.id)) return null;
    const newcomer = pack.reason === "newcomer";
    const live = pack.until && countdownText(pack.until);
    if (live) startCountdowns();
    const btn = h("button", { class: "btn primary", type: "button", onclick: () => buyPackById(pack.id, btn) }, `Buy for ${rubles(pack.rub)}`);
    const card = h("div", { class: `vs-upsell${newcomer ? " newcomer" : ""}` },
      h("div", { class: "vs-upsell-text" },
        h("strong", {}, newcomer ? "Liked it? Your welcome price is on" : "Liked it? Make more"),
        h("span", {}, `${pack.video} videos for ${rubles(pack.rub)}`, pack.was && h("s", {}, rubles(pack.was)), h("span", {}, " · no subscription, never expire")),
        live && h("small", { "data-until-box": "" }, newcomer ? "Your welcome price ends in " : "The sale ends in ",
          h("span", { class: "countdown", "data-until": pack.until }, live))),
      h("div", { class: "vs-upsell-actions" },
        btn,
        h("button", { class: "btn ghost", type: "button", onclick: () => openOffer(st.profile, "video") }, "Other packs")),
      h("button", { class: "icon-btn tiny vs-upsell-close", type: "button", "aria-label": "Hide", title: "Hide",
        onclick: () => { try { localStorage.setItem(UPSELL_KEY, String(latest.id)); } catch { /* ignore */ } drawUpsell(); } }, icon("close")));
    return card;
  }

  function drawGallery() {
    drawUpsell();
    const done = st.items.filter((v) => v.status === "completed").length;
    galleryHead.replaceChildren(
      h("div", {}, h("h2", {}, "Video studio"), h("p", { class: "muted small" }, st.items.length ? `${done} ${done === 1 ? "video" : "videos"}` : "Turn a prompt or a photo into a short clip")));

    if (!st.loaded) {
      gallery.replaceChildren(...Array.from({ length: 3 }, () => h("div", { class: "vs-card skeleton" }, h("div", { class: "vs-media skel", style: "aspect-ratio:16/9" }))));
      return;
    }
    if (!st.items.length) {
      gallery.replaceChildren(h("div", { class: "vs-empty" },
        h("div", { class: "vs-empty-icon" }, ICON.film()),
        h("h3", {}, "Create your first video"),
        h("p", { class: "muted" }, "Describe a scene or add a photo, pick the format and press Generate."),
        h("div", { class: "vs-ideas" }, IDEAS.map((idea) => h("button", {
          class: "vs-idea", type: "button", onclick: () => { prompt.value = idea; renderFooter(); prompt.focus(); },
        }, idea)))));
      return;
    }
    gallery.replaceChildren(...st.items.map(card));
  }

  // Scrolls a card into view and flashes it (the sidebar list opens items this way).
  function reveal(id) {
    const card = el.querySelector(`[data-id="${CSS.escape(String(id))}"]`);
    if (!card) return;
    card.scrollIntoView({ block: "center", behavior: "smooth" });
    card.classList.remove("flash");
    void card.offsetWidth;
    card.classList.add("flash");
  }

  // Fullscreen player; the arrows go through every finished clip of the studio.
  function openViewer(v) {
    const done = st.items.filter((x) => x.status === "completed" && x.url);
    openVideoViewer(done.map((x) => ({
      url: x.url,
      prompt: x.prompt,
      ratio: x.aspect_ratio,
      name: `veora-video-${x.id}.mp4`,
      meta: [
        x.model === CLIP_MODEL ? "Clip in a minute" : st.models.find((m) => m.id === x.model)?.name,
        x.duration && `${x.duration}s`,
        x.resolution,
        x.aspect_ratio,
        x.audio && "With sound",
      ],
      actions: [{ label: "Use these settings", icon: "refresh", onClick: (close) => { close(); reuse(x); } }],
    })), Math.max(0, done.indexOf(v)));
  }

  function reuse(v) {
    if (v.model === CLIP_MODEL) { openClip(v.prompt || ""); return; }
    if (v.model && st.models.some((m) => m.id === v.model)) pickModel(v.model);
    if (v.duration) st.duration = v.duration;
    if (v.aspect_ratio) st.aspect = v.aspect_ratio;
    if (v.resolution) st.resolution = v.resolution;
    if (v.audio != null) st.audio = v.audio;
    clampToModel();
    saveSettings();
    if (v.prompt) prompt.value = v.prompt;
    renderSettings();
    prompt.focus();
  }

  async function remove(v) {
    if (!(await confirmModal("Delete video?", "It will be removed from your studio."))) return;
    try {
      await api.deleteVideo(v.id);
      st.items = st.items.filter((x) => x.id !== v.id);
      renderGallery();
    } catch (e) { toast(errorText(e)); }
  }

  // ---------- data ----------
  async function loadModels() {
    if (st.models.length) return;
    try {
      const res = await api.videoModels();
      st.models = res?.result || [];
      st.maxPrompt = res?.max_prompt || st.maxPrompt;
      st.creditUsd = res?.credit_usd || st.creditUsd;
      if (res?.video_edit) st.editSpec = res.video_edit;
      // The server can switch editing off (VIDEO_EDIT_ENABLED); then the "Your video" slot goes away.
      if (!st.editSpec.enabled && st.ref) setRef(null);
      if (!saved.duration && res?.defaults?.duration) st.duration = res.defaults.duration;
      if (!st.models.some((m) => m.id === st.model)) st.model = st.models[0]?.id || null;
      clampToModel();
    } catch (e) {
      if (e.status !== 401) toast(errorText(e));
    }
    renderSettings();
  }

  // Each open of the studio re-checks the list, but the cards are only rebuilt when something
  // really changed: links are signed anew on every request, so a rebuild would reload every preview.
  const itemsKey = (list) => list.map((v) => `${v.id}:${v.status}`).join("|");
  let itemsLoading = null;
  function loadItems(force = false) {
    if (force === true) return fetchItems(true);
    if (!itemsLoading) itemsLoading = fetchItems(false).finally(() => { itemsLoading = null; });
    return itemsLoading;
  }

  async function fetchItems(force) {
    let changed = true;
    try {
      const res = await api.videoList();
      const fresh = res?.result || [];
      changed = force || !st.loaded || itemsKey(fresh) !== itemsKey(st.items);
      const before = new Map(st.items.map((v) => [v.id, v.status]));
      if (changed) st.items = fresh;
      st.loaded = true;
      // A clip that just finished: refresh it in place and tell the user.
      const finished = st.items.filter((v) => before.get(v.id) && before.get(v.id) !== v.status && !["pending", "processing"].includes(v.status));
      if (finished.some((v) => v.status === "completed")) toast("Your video is ready", "ok");
      if (finished.some((v) => v.status === "failed")) onChange();
    } catch (e) {
      st.loaded = true;
      if (e.status !== 401) toast(errorText(e));
    }
    if (changed) renderGallery();
    if (pending()) startPolling(); else stopPolling();
  }

  function startPolling() {
    if (!st.visible) return;
    clearTimeout(pollTimer);
    pollTimer = setTimeout(loadItems, POLL_MS);
    if (!tickTimer) {
      tickTimer = setInterval(() => {
        el.querySelectorAll(".vs-elapsed[data-started]").forEach((n) => { n.textContent = formatElapsed(Date.now() - Number(n.dataset.started)); });
      }, 1000);
    }
  }

  function stopPolling() {
    clearTimeout(pollTimer);
    clearInterval(tickTimer);
    pollTimer = 0;
    tickTimer = 0;
  }

  // Clip links are presigned and expire; reload the list once when one fails.
  let mediaRefreshed = false;
  gallery.addEventListener("error", (e) => {
    if (mediaRefreshed || !(e.target instanceof HTMLVideoElement)) return;
    mediaRefreshed = true;
    loadItems(true);
  }, true);

  renderSettings();
  renderGallery();

  return {
    el,
    setModel(id) {
      st.model = id;
      clampToModel();
      renderSettings();
    },
    // Settings too: the trial's locks depend on the plan and the credits.
    setCredits(n) { st.credits = n; renderSettings(); drawUpsell(); },
    setPlan(profile) { st.profile = profile; renderSettings(); drawUpsell(); },
    // Loads models and the gallery while hidden, so the studio opens filled in.
    prefetch() { loadModels(); loadItems(); },
    show() {
      st.visible = true;
      loadModels();
      loadItems();
    },
    hide() {
      st.visible = false;
      stopPolling();
      el.querySelectorAll("video").forEach((v) => v.pause());
    },
    focus() { prompt.focus(); },
    // Fills the prompt (the welcome tour's examples) and puts the cursor at its end.
    setPrompt(text) { prompt.value = text; prompt.dispatchEvent(new Event("input")); prompt.focus(); },
    // The photo to animate ("Bring a photo to life" on the home screen, or a photo sent from the chat).
    setStartFrame(file) { return setFrame("first_frame", file); },
    // For the sidebar list: the clips, and opening one (the player, or the card while it renders).
    items: () => st.items,
    loaded: () => st.loaded,
    open(id) {
      const v = st.items.find((x) => x.id === id);
      if (v?.status === "completed" && v.url) openViewer(v); else reveal(id);
    },
  };
}
