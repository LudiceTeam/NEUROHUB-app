import { h, icon, toast } from "./dom.js";

/**
 * Fullscreen video player in the style of the image viewer (lightbox.js): dark blurred backdrop,
 * toolbar on top, the clip in the middle, its prompt and settings below, arrows between clips.
 *
 * items: [{ url, prompt?, meta?: string[], ratio?: "16:9", name?: "file.mp4", actions?: [{ label, icon, onClick(close) }] }]
 */
export function openVideoViewer(items, startIndex = 0) {
  items = items.filter((x) => x?.url);
  if (!items.length) return;
  let index = Math.min(Math.max(0, startIndex), items.length - 1);
  const previousFocus = document.activeElement;

  const video = h("video", { class: "vv-video", controls: true, autoplay: true, loop: true, playsinline: true, preload: "auto" });
  const loading = h("div", { class: "vv-state vv-loading", "aria-live": "polite" },
    h("span", { class: "spinner" }), h("span", {}, "Loading video…"));
  const failed = h("div", { class: "vv-state vv-failed", role: "alert" });
  const frame = h("div", { class: "vv-frame" }, video, loading, failed);

  const prompt = h("p", { class: "vv-prompt" });
  const chips = h("div", { class: "vv-chips" });
  const actions = h("div", { class: "vv-actions" });
  const info = h("div", { class: "vv-info" }, prompt, h("div", { class: "vv-row" }, chips, actions));
  const stage = h("div", { class: "vv-stage" }, frame, info);

  const counter = h("span", { class: "lb-counter" });
  const downloadBtn = h("button", { class: "lb-btn", type: "button", "aria-label": "Download", title: "Download", onclick: download }, icon("download"));
  const closeBtn = h("button", { class: "lb-btn", type: "button", "aria-label": "Close (Esc)", title: "Close (Esc)", onclick: close }, icon("close"));
  const toolbar = h("div", { class: "lb-toolbar" },
    counter,
    h("div", { class: "lb-tools" },
      downloadBtn,
      h("button", { class: "lb-btn", type: "button", "aria-label": "Open in a new tab", title: "Open in a new tab",
        onclick: () => window.open(items[index].url, "_blank", "noopener") }, icon("external")),
      h("span", { class: "lb-sep" }),
      closeBtn));
  const prevBtn = h("button", { class: "lb-nav prev", type: "button", "aria-label": "Previous video", onclick: () => go(-1) }, icon("chevron"));
  const nextBtn = h("button", { class: "lb-nav next", type: "button", "aria-label": "Next video", onclick: () => go(1) }, icon("chevron"));

  const root = h("div", { class: "lightbox vv", role: "dialog", "aria-modal": "true", "aria-label": "Video viewer" },
    toolbar, stage, prevBtn, nextBtn);

  // The frame keeps the clip's shape and fits the screen: no grey box, no jump when the video arrives.
  function setRatio(w, hh) {
    if (!(w > 0 && hh > 0)) return;
    frame.style.aspectRatio = `${w} / ${hh}`;
    frame.style.width = `min(1100px, 100%, calc((100dvh - var(--vv-chrome)) * ${w} / ${hh}))`;
  }

  function show(i) {
    index = (i + items.length) % items.length;
    const item = items[index];
    const [w, hh] = String(item.ratio || "16:9").split(":").map(Number);
    setRatio(w, hh);
    root.classList.add("loading");
    root.classList.remove("failed");
    video.src = item.url;

    prompt.textContent = item.prompt || "";
    prompt.hidden = !item.prompt;
    chips.replaceChildren(...(item.meta || []).filter(Boolean).map((m) => h("span", {}, m)));
    actions.replaceChildren(...[
      item.prompt && h("button", { class: "vv-btn", type: "button", onclick: copyPrompt }, icon("copy"), "Copy prompt"),
      ...(item.actions || []).map((a) => h("button", { class: "vv-btn", type: "button", onclick: () => a.onClick(close) }, a.icon && icon(a.icon), a.label)),
      h("button", { class: "vv-btn primary", type: "button", onclick: download }, icon("download"), "Download"),
    ].filter(Boolean));

    counter.textContent = items.length > 1 ? `${index + 1} / ${items.length}` : "";
    prevBtn.hidden = nextBtn.hidden = items.length < 2;
  }
  const go = (delta) => { if (items.length > 1) show(index + delta); };

  video.addEventListener("loadedmetadata", () => setRatio(video.videoWidth, video.videoHeight));
  video.addEventListener("loadeddata", () => root.classList.remove("loading"));
  video.addEventListener("error", () => {
    if (!video.getAttribute("src")) return;
    root.classList.remove("loading");
    root.classList.add("failed");
    failed.replaceChildren(icon("alert"),
      h("strong", {}, "Couldn't load the video."),
      h("small", {}, "The link may have expired. Close the viewer and open the video again."));
  });

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(items[index].prompt || "");
      toast("Prompt copied", "ok");
    } catch { toast("Couldn't copy to the clipboard."); }
  }

  let downloading = false;
  async function download() {
    if (downloading) return;
    const item = items[index];
    const name = item.name || `veora-video-${index + 1}.mp4`;
    downloading = true;
    root.classList.add("downloading");
    try {
      // Cross-origin links ignore the download attribute, so go through a blob.
      const res = await fetch(item.url, { mode: "cors" });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      const a = h("a", { href: url, download: name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      window.open(item.url, "_blank", "noopener");
    }
    downloading = false;
    root.classList.remove("downloading");
  }

  // A click on the dark area around the clip closes the viewer.
  stage.addEventListener("click", (e) => { if (e.target === stage) close(); });

  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    // Arrows seek inside the focused player; elsewhere they switch clips.
    if (document.activeElement !== video) {
      if (e.key === "ArrowRight" && items.length > 1) { e.preventDefault(); go(1); return; }
      if (e.key === "ArrowLeft" && items.length > 1) { e.preventDefault(); go(-1); return; }
    }
    if (e.key === "Tab") {
      // Keep focus inside the viewer.
      const focusables = [...root.querySelectorAll("button:not([hidden]), video")];
      const i = focusables.indexOf(document.activeElement);
      e.preventDefault();
      focusables[(i + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length]?.focus();
    }
  }

  function close() {
    document.removeEventListener("keydown", onKey, true);
    document.documentElement.classList.remove("lb-open");
    video.pause();
    root.classList.add("closing");
    setTimeout(() => { video.removeAttribute("src"); video.load(); root.remove(); }, 180);
    previousFocus?.focus?.();
  }

  document.addEventListener("keydown", onKey, true);
  document.documentElement.classList.add("lb-open");
  document.body.append(root);
  show(index);
  closeBtn.focus();
}
