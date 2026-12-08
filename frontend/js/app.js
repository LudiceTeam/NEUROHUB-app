import { startI18n } from "./i18n.js";
import { api, tokens, setOnLogout, setOnBanned, rememberRef } from "./api.js";
import { listenForInstall } from "./pwa.js";
import { renderLogin } from "./auth.js";
import { renderApp, clearChatsCache } from "./chat.js";
import { renderLanding } from "./landing.js";
import { resetAppearance, cachePerks } from "./appearance.js";
import { renderSharedChat, SHARE_PARAM } from "./share.js";
import { toast } from "./dom.js";
import { renderLegal, LEGAL_ROUTES } from "./legal.js";
import { renderBanned } from "./ban.js";

const root = document.getElementById("app");
let cleanup = null;

// Signed out: landing page, or #login / #signup for the auth screens. Signed in: the app.
function start() {
  cleanup?.();
  cleanup = null;
  scrollTo(0, 0);

  // ?share=<link_id>: a read-only shared chat. Viewing needs an account, so guests sign in first
  // and land back on the shared chat (the parameter stays in the URL through the login).
  // #offer, #privacy, #refund: legal documents, open for everyone (signed in or not).
  const legal = location.hash.slice(1);
  onLegal = LEGAL_ROUTES.has(legal);
  if (onLegal) {
    cleanup = renderLegal(root, legal, { onBack: leaveLegal });
    return;
  }

  const shareId = new URLSearchParams(location.search).get(SHARE_PARAM);
  if (shareId) {
    if (tokens.access || tokens.refresh) {
      cleanup = renderSharedChat(root, shareId, { onExit: leaveShare });
    } else {
      renderLogin(root, start, { mode: "login", onBack: leaveShare });
      toast("Sign in to view the shared chat.", "info");
    }
    return;
  }

  if (tokens.access || tokens.refresh) {
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    openApp();
    return;
  }

  const route = location.hash.slice(1);
  if (route === "login" || route === "signup") {
    renderLogin(root, start, { mode: route, onBack: () => { location.hash = ""; } });
  } else {
    cleanup = renderLanding(root, {
      onLogin: () => { location.hash = "login"; },
      onSignup: () => { location.hash = "signup"; },
    });
  }
}

// A banned account sees only the ban notice. The app opens at once and the ban is checked alongside
// (not before it: that cost every visit a whole round trip). The server refuses every request from a
// banned account anyway, and that 403 brings the notice up too (showBanned).
let banned = false;
let openRun = 0;
const signedIn = () => Boolean(tokens.access || tokens.refresh);

async function banDetails() {
  try {
    const res = await api.banInfo();
    return res?.status === "banned" ? res.ban_info : null;
  } catch { return null; }
}

function showBanNotice(info) {
  banned = true;
  document.querySelectorAll("dialog").forEach((d) => d.remove());
  renderBanned(root, info, { onLogout: logout });
}

async function openApp() {
  const run = ++openRun;
  banned = false;
  renderApp(root, logout);
  const info = await banDetails();
  if (run === openRun && signedIn() && info) showBanNotice(info);
}

// Any request answered with 403 "Access denied".
async function showBanned() {
  if (banned || !signedIn()) return;
  banned = true;   // the other 403s of the same page load wait for this check
  const run = ++openRun;
  const info = await banDetails();
  if (run !== openRun || !signedIn()) return;
  if (info) showBanNotice(info);
  else banned = false;
}

let onLegal = false;
function leaveLegal() {
  history.replaceState(null, "", location.pathname + location.search);
  start();
}

function leaveShare() {
  history.replaceState(null, "", location.pathname);
  start();
}

function logout() {
  banned = false;
  openRun++;
  tokens.clear();
  clearChatsCache();
  cachePerks(false);
  resetAppearance();
  document.querySelectorAll("dialog").forEach((d) => d.remove());
  history.replaceState(null, "", location.pathname + location.search);
  start();
}

addEventListener("hashchange", () => {
  if (!(tokens.access || tokens.refresh) || onLegal || LEGAL_ROUTES.has(location.hash.slice(1))) start();
});

setOnLogout(logout);
setOnBanned(showBanned);
startI18n();   // before the first render, so nothing flashes in English
rememberRef();
start();
listenForInstall();
