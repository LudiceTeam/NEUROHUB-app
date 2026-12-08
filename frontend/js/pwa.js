// Veora on the phone's home screen (manifest.webmanifest).
//  - listenForInstall(): keeps the browser's install prompt for later.
//  - offerInstall(): after something worked, a small bar suggests adding Veora to the home screen
//    (Android: the browser's install prompt; iPhone: how to do it from the Share menu).
import { h, icon, modal, toast } from "./dom.js";

const INSTALL_DISMISSED_KEY = "veora_install_dismissed";
const SNOOZE_MS = 7 * 24 * 3600 * 1000;

let installEvent = null;

export function listenForInstall() {
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; });
  addEventListener("appinstalled", () => { installEvent = null; removeBar(); });
}

const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isPhone = () => matchMedia("(max-width: 820px)").matches && matchMedia("(pointer: coarse)").matches;

function snoozed(key) {
  try { return Date.now() - Number(localStorage.getItem(key) || 0) < SNOOZE_MS; } catch { return false; }
}
function snooze(key) {
  try { localStorage.setItem(key, String(Date.now())); } catch { /* private mode */ }
}

// ---------- small bar at the bottom ----------
let bar = null;
function removeBar() { bar?.remove(); bar = null; }

function showBar(key, iconName, title, text, actions) {
  if (bar) return;
  bar = h("div", { class: "app-bar", role: "dialog", "aria-label": title },
    h("span", { class: "app-bar-icon" }, icon(iconName)),
    h("div", { class: "app-bar-text" }, h("strong", {}, title), h("span", {}, text)),
    h("div", { class: "app-bar-actions" }, ...actions,
      h("button", { class: "icon-btn", type: "button", "aria-label": "Close",
        onclick: () => { snooze(key); removeBar(); } }, icon("close"))));
  document.body.append(bar);
}

// ---------- install ----------
export function canInstall() {
  return !isStandalone() && (Boolean(installEvent) || isIOS());
}

export async function install() {
  if (installEvent) {
    installEvent.prompt();
    const { outcome } = await installEvent.userChoice.catch(() => ({}));
    installEvent = null;
    if (outcome === "accepted") toast("Veora is on your home screen", "ok");
    return;
  }
  modal("Add Veora to your home screen", () => h("div", { class: "stack install-steps" },
    h("ol", {},
      h("li", {}, "Tap the Share button at the bottom of Safari (a square with an arrow)"),
      h("li", {}, "Scroll down and choose “Add to Home Screen”"),
      h("li", {}, "Tap “Add” — Veora opens like an app, full screen")),
    h("p", { class: "muted small" }, "Then Veora is one tap away, like any other app.")));
}

/** After something worked: on a phone, suggest putting Veora on the home screen (once a week at most). */
export function offerInstall() {
  if (!isPhone() || !canInstall() || snoozed(INSTALL_DISMISSED_KEY)) return;
  showBar(INSTALL_DISMISSED_KEY, "phone", "Veora as an app",
    "Add it to your home screen — one tap to open, no browser.",
    [h("button", { class: "btn primary small", type: "button",
      onclick: () => { snooze(INSTALL_DISMISSED_KEY); removeBar(); install(); } }, "Add")]);
}
