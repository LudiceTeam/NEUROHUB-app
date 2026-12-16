import { api } from "./api.js";
import { h, icon, toast, errorText } from "./dom.js";
import { lang } from "./i18n.js";

// "Download" for every picture, video and track, in one place.
// - iPhone / iPad: the share sheet with the file itself → "Save Image" / "Save Video" puts it in Photos
//   (or send it straight to TikTok, Telegram…). Safari can't save into Photos any other way.
// - Computers and Android: the file is saved straight to Downloads under a readable name
//   (Android shows it in the gallery). The server signs a link with "Content-Disposition: attachment",
//   so the browser saves it instead of opening it in a tab.

const ru = lang === "ru";
const tr = (en, ruText) => (ru ? ruText : en);
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const MIME = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", flac: "audio/flac",
};
const KIND_WORD = { image: "image", video: "video", audio: "audio" };

const extOf = (url) => (/\.([a-z0-9]{2,4})(?:[?#]|$)/i.exec(String(url).split("?")[0])?.[1] || "").toLowerCase();
export const kindOf = (url) => {
  const ext = extOf(url);
  return /^(mp4|mov|webm)$/.test(ext) ? "video" : /^(mp3|wav|ogg|m4a|flac)$/.test(ext) ? "audio" : "image";
};

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function fileName(url, kind, name, blobType) {
  let ext = extOf(url);
  if (!MIME[ext] && blobType) ext = Object.keys(MIME).find((k) => MIME[k] === blobType) || ext;
  const base = (name || "").replace(/\.[a-z0-9]{2,4}$/i, "").trim() || `veora-${KIND_WORD[kind] || "file"}-${stamp()}`;
  return `${base}.${ext || "bin"}`;
}

async function getBlob(url) {
  if (url.startsWith("blob:") || url.startsWith("data:")) return (await fetch(url)).blob();
  try {
    const res = await fetch(url, { mode: "cors", credentials: "omit" });
    if (res.ok) return await res.blob();
  } catch { /* the storage didn't allow it: go through the API */ }
  return api.fileBlob(url);
}

function blobDownload(blob, filename) {
  const href = URL.createObjectURL(blob);
  const a = h("a", { href, download: filename, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

// Opening the share sheet needs a fresh tap; when the file took long to load, one more tap opens it.
let sheet = null;
function readySheet(file) {
  sheet?.remove();
  const close = () => { sheet?.remove(); sheet = null; };
  const btn = h("button", { class: "btn primary", type: "button", onclick: async () => {
    try { await navigator.share({ files: [file] }); } catch { /* closed */ }
    close();
  } }, icon("download"), h("span", {}, file.type.startsWith("video") ? tr("Save video", "Сохранить видео") : file.type.startsWith("audio") ? tr("Save audio", "Сохранить аудио") : tr("Save image", "Сохранить фото")));
  sheet = h("div", { class: "save-sheet", role: "dialog", "aria-label": tr("File is ready", "Файл готов") },
    h("span", { class: "save-sheet-text" }, icon("check"), tr("File is ready", "Файл готов")),
    btn,
    h("button", { class: "icon-btn", type: "button", "aria-label": tr("Close", "Закрыть"), onclick: close }, icon("close")));
  document.body.append(sheet);
  setTimeout(() => { if (sheet && !sheet.contains(document.activeElement)) close(); }, 20_000);
}

async function shareFile(file) {
  try {
    await navigator.share({ files: [file] });
  } catch (e) {
    if (e?.name === "AbortError") return;          // the user closed the sheet
    if (e?.name === "NotAllowedError") { readySheet(file); return; }
    throw e;
  }
}

const busy = new Set();

/**
 * Saves a file to the device the most convenient way for it (see the top of this file).
 * kind: image | video | audio (guessed from the link); name: file name without extension;
 * button: gets a spinner while the file loads; share: always open the share sheet when there is one.
 */
export async function saveMedia(url, { kind, name, button, share = false } = {}) {
  if (!url || busy.has(url)) return;
  busy.add(url);
  button?.classList.add("saving");
  button?.setAttribute("aria-busy", "true");
  const k = kind || kindOf(url);
  try {
    if ((IOS || share) && navigator.canShare) {
      const blob = await getBlob(url);
      const file = new File([blob], fileName(url, k, name, blob.type), { type: blob.type || MIME[extOf(url)] || "" });
      if (navigator.canShare({ files: [file] })) { await shareFile(file); return; }
      blobDownload(blob, file.name);
      return;
    }
    const filename = fileName(url, k, name);
    if (url.startsWith("blob:") || url.startsWith("data:")) { blobDownload(await getBlob(url), filename); return; }
    let link = null;
    try { link = (await api.downloadLink(url, filename)).url; } catch (e) { if (e?.status === 404) throw e; }
    if (link) {
      const a = h("a", { href: link, hidden: true });
      document.body.append(a);
      a.click();
      a.remove();
    } else {
      blobDownload(await getBlob(url), filename);
    }
    toast(tr("Downloading — it will be in your Downloads", "Скачивается — файл будет в «Загрузках»"), "ok");
  } catch (e) {
    toast(errorText(e) || tr("Couldn't save the file. Please try again.", "Не удалось сохранить файл. Попробуйте ещё раз."));
  } finally {
    busy.delete(url);
    button?.classList.remove("saving");
    button?.removeAttribute("aria-busy");
  }
}

/** Shares the file itself (TikTok, Telegram…); without a share sheet it is saved instead. */
export const shareMedia = (url, opts = {}) => saveMedia(url, { ...opts, share: true });

/**
 * A download button. url: the link or a function returning it (for players whose file changes).
 * className: the button classes of the place it goes into.
 */
export function saveButton(url, { className = "icon-btn", kind, name, label } = {}) {
  const title = IOS ? tr("Save to Photos", "Сохранить в «Фото»") : tr("Download", "Скачать");
  const btn = h("button", {
    class: `${className} save-btn`, type: "button", title, "aria-label": title,
    onclick: (e) => {
      e.preventDefault();
      e.stopPropagation();
      saveMedia(typeof url === "function" ? url() : url, { kind, name: typeof name === "function" ? name() : name, button: btn });
    },
  }, icon("download"), label && h("span", {}, label));
  return btn;
}
