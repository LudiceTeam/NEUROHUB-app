import { api, deviceId } from "./api.js";
import { h, icon, modal, toast, errorText, confirmModal } from "./dom.js";
import { planName } from "./chat.js";
import { openPlans, openPortal, openOffer } from "./billing.js";
import { canInstall, install } from "./pwa.js";
import { BASE_THEMES, CUSTOM_THEMES, BUBBLES, hasPerks, loadPrefs, savePrefs, applyAppearance } from "./appearance.js";
import { languageSwitch } from "./i18n.js";
import { streakCard } from "./streak.js";
import { creditsMeter } from "./credits-meter.js";

export function openProfile(state, { logout, onChange }) {
  return modal("Account", (close) => {
    const p = state.profile || {};
    const body = h("div", { class: "stack profile" });

    // Avatar + name
    const avatarInput = h("input", {
      type: "file", accept: "image/*", hidden: true,
      onchange: async () => {
        const file = avatarInput.files[0];
        if (!file) return;
        try {
          await api.changeAvatar(file);
          await onChange();
          avatar.replaceChildren(avatarImg(state.profile));
          toast("Avatar updated", "ok");
        } catch (e) { toast(errorText(e)); }
      },
    });
    const avatar = h("button", { class: "avatar-lg", type: "button", title: "Change avatar", onclick: () => avatarInput.click() }, avatarImg(p));

    // Mirrors /change/name: 3 to 15 characters.
    const NAME_MIN = 3;
    const NAME_MAX = 15;
    const nameInput = h("input", {
      class: "input", value: p.Name || "", maxlength: String(NAME_MAX), "aria-label": "Name",
      oninput: () => nameInput.removeAttribute("aria-invalid"),
    });
    const nameForm = h("form", {
      class: "row",
      onsubmit: async (e) => {
        e.preventDefault();
        const name = nameInput.value.trim();
        if (name === p.Name) return;
        if (name.length < NAME_MIN || name.length > NAME_MAX) {
          nameInput.setAttribute("aria-invalid", "true");
          nameInput.focus();
          toast(`Name must be ${NAME_MIN} to ${NAME_MAX} characters.`, "info");
          return;
        }
        try {
          await api.changeName(name);
          await onChange();
          toast("Name updated", "ok");
        } catch (err) { toast(errorText(err)); }
      },
    }, nameInput, h("button", { class: "btn", type: "submit" }, "Save"));

    body.append(
      h("div", { class: "profile-head" }, avatar, avatarInput,
        h("div", { class: "stack tight grow" }, nameForm, h("span", { class: "muted" }, p.Email || ""))),
    );

    // Plan + usage
    const subscribed = ["Starter", "Basic", "Plus", "Premium", "Max", "Elite"].some((k) => p[k]);
    body.append(h("div", { class: "stats" },
      stat("Plan", planName(p).replace(" plan", "")),
      creditsMeter(p, "card"),
      stat(subscribed ? "Pro requests / month" : "Pro requests", p["Nano Requests"] ?? 0),
      stat(subscribed ? "Videos / month" : "Videos", p["Video Credits"] ?? 0)));
    const bonus = (p["Bonus Requests"] ?? 0) + (p["Bonus Video"] ?? 0);
    if (bonus > 0) {
      body.append(h("p", { class: "muted small bonus-note" }, icon("gift"),
        h("span", {}, `Of these, ${[p["Bonus Requests"] && `${p["Bonus Requests"]} Pro`, p["Bonus Video"] && `${p["Bonus Video"]} video`].filter(Boolean).join(" and ")} are bought or earned — they never expire.`)));
    }
    body.append(streakCard(state, { onChange }));
    const manageBtn = h("button", { class: "pill-btn ghost", type: "button", onclick: () => openPortal(manageBtn) }, "Manage subscription");
    body.append(h("div", { class: "billing-row" },
      h("span", { class: "muted small" }, subscribed && p["Date End"]
        ? `Renews or ends on ${formatDate(p["Date End"])}.`
        : "Unlock more requests, voice cloning and custom themes."),
      h("div", { class: "row" },
        h("button", { class: "pill-btn ghost", type: "button", onclick: () => openOffer(p, "pro") }, "Buy a pack"),
        subscribed ? manageBtn : h("button", { class: "pill-btn glow", type: "button", onclick: () => openPlans(p) },
          h("span", { class: "pill-spark", "aria-hidden": "true" }, icon("spark")), "Upgrade plan"))));

    body.append(inviteSection(), notifySection());

    body.append(appearanceSection(state));

    // Devices
    const devices = h("ul", { class: "devices" }, h("li", { class: "muted" }, "Loading…"));
    body.append(h("h3", {}, "Signed-in devices"), devices);
    loadDevices(devices);

    body.append(h("div", { class: "row end" },
      h("button", { class: "btn danger", type: "button", onclick: () => { close(); logout(); } }, "Sign out")));
    return body;
  }, { wide: true });
}

// Invite a friend: both get Pro requests when the friend signs up with the link.
function inviteSection() {
  const wrap = h("section", { class: "invite" }, h("p", { class: "muted small" }, "Loading…"));
  api.referral().then((r) => {
    const link = `${location.origin}/?ref=${r.code}`;
    const copy = async () => {
      try { await navigator.clipboard.writeText(link); toast("Link copied", "ok"); } catch { toast(link, "info"); }
    };
    const share = () => navigator.share({ title: "Veora", text: "ChatGPT, Claude, картинки и видео в одном месте — заходи по моей ссылке и получи бонус:", url: link }).catch(() => {});
    wrap.replaceChildren(
      h("div", { class: "invite-head" },
        h("span", { class: "invite-icon" }, icon("gift")),
        h("div", {},
          h("h3", {}, "Invite friends"),
          h("p", { class: "muted small" }, `You and your friend each get ${r.reward} Pro requests when they sign up with your link.`))),
      h("div", { class: "invite-link" },
        h("input", { class: "input", value: link, readonly: true, "aria-label": "Invite link", onclick: (e) => e.target.select() }),
        h("button", { class: "btn", type: "button", onclick: copy }, icon("copy"), "Copy"),
        navigator.share && h("button", { class: "btn primary", type: "button", onclick: share }, icon("share"), "Share")),
      h("p", { class: "muted small" }, `Friends joined: ${r.invited} of ${r.max}`));
  }).catch(() => wrap.remove());
  return wrap;
}

// Reminder emails on/off, and Veora on the home screen.
function notifySection() {
  const wrap = h("section", { class: "notify-settings" }, h("h3", {}, "Notifications"));
  const rows = h("div", { class: "sub-rows" });
  wrap.append(rows);

  function row(iconName, title, text, control) {
    return h("div", { class: "sub-row" },
      h("span", { class: "sub-row-icon" }, icon(iconName)),
      h("div", { class: "sub-row-text" }, h("strong", {}, title), h("small", {}, text)),
      control);
  }

  api.notifySettings().then((s) => {
    rows.replaceChildren(...[
      canInstall() && row("phone", "Veora on your home screen", "Opens like an app, one tap away",
        h("button", { class: "btn small", type: "button", onclick: () => install() }, "Add")),
      row("mail", "Reminder emails", "Free requests and news, now and then",
        h("input", { type: "checkbox", class: "vs-switch", checked: s.emails, "aria-label": "Reminder emails",
          onchange: async (e) => {
            try { await api.setEmails(e.target.checked); } catch (err) { toast(errorText(err)); e.target.checked = !e.target.checked; }
          } })),
    ].filter(Boolean));
  }).catch(() => wrap.remove());
  return wrap;
}

const LOCKED_MESSAGE = "Custom themes and message colors come with Basic and above.";

function appearanceSection(state) {
  const perks = hasPerks(state.profile);
  const prefs = loadPrefs();
  const wrap = h("section", { class: "appearance" });

  const choose = (patch, locked) => {
    if (locked) { toast(LOCKED_MESSAGE, "info"); return; }
    Object.assign(prefs, patch);
    savePrefs(prefs);
    applyAppearance(prefs, perks, { animate: true });
    render();
  };

  // What is actually applied: locked saved choices show as the defaults.
  const activeTheme = () => (perks || !CUSTOM_THEMES.some((t) => t.id === prefs.theme) ? prefs.theme : "system");
  const activeBubble = () => (perks ? prefs.bubble : "default");

  const lock = () => h("span", { class: "lock", "aria-label": "Basic plan or higher" }, icon("lock"));

  function themeCard(theme, locked) {
    const selected = activeTheme() === theme.id;
    const [a, b, c] = theme.preview;
    return h("button", {
      class: `theme-card${selected ? " selected" : ""}${locked ? " locked" : ""}`, type: "button", "aria-pressed": String(selected),
      onclick: () => choose({ theme: theme.id }, locked),
    },
      h("span", { class: `theme-swatch${theme.id === "system" ? " split" : ""}`, style: `--a:${a};--b:${b};--c:${c}`, "aria-hidden": "true" },
        h("span", { class: "sw-side" }), h("span", { class: "sw-dot" })),
      h("span", { class: "theme-name" }, theme.name, locked && lock()));
  }

  function bubbleSwatch(bubble) {
    const locked = !perks && Boolean(bubble.value);
    const selected = activeBubble() === bubble.id;
    return h("button", {
      class: `bubble-swatch${selected ? " selected" : ""}${bubble.value ? "" : " default"}${locked ? " locked" : ""}`,
      type: "button", title: bubble.name, "aria-label": bubble.name, "aria-pressed": String(selected),
      style: bubble.value ? `--sw:${bubble.value}` : "",
      onclick: () => choose({ bubble: bubble.id }, locked),
    }, locked && lock());
  }

  function render() {
    // replaceChildren would print `false`, so conditional parts are filtered out.
    wrap.replaceChildren(...[
      h("div", { class: "appearance-row" }, h("h4", {}, "Language"), languageSwitch()),
      h("div", { class: "appearance-head" },
        h("h3", {}, "Appearance"),
        h("span", { class: `badge${perks ? "" : " muted-badge"}` }, perks ? "Basic+ unlocked" : "Custom looks: Basic+")),
      h("div", { class: "theme-grid" },
        BASE_THEMES.map((t) => themeCard(t, false)),
        CUSTOM_THEMES.map((t) => themeCard(t, !perks))),
      h("h4", {}, "Message color"),
      h("div", { class: "bubble-row" }, BUBBLES.map(bubbleSwatch)),
      h("div", { class: "appearance-preview", "aria-hidden": "true" },
        h("div", { class: "msg user" }, h("div", { class: "bubble" }, "Make my messages pop")),
        h("div", { class: "preview-reply" }, h("img", { src: "logo.png", alt: "" }), h("span", {}, "Done — your new look is saved on this device."))),
      !perks && h("p", { class: "muted small" }, "Custom themes and message colors are included with Basic, Plus, Premium, Max and Elite."),
    ].filter(Boolean));
  }

  render();
  return wrap;
}

async function loadDevices(list) {
  try {
    const items = (await api.devices()) || [];
    const current = deviceId();
    if (!items.length) { list.replaceChildren(h("li", { class: "muted" }, "No devices")); return; }
    list.replaceChildren(...items.map((d) => h("li", {},
      h("div", {},
        h("strong", {}, d.device_name || "Unknown device"),
        d.device_id === current && h("span", { class: "badge" }, "This device"),
        h("small", { class: "muted" }, `Last active ${formatDate(d.last_online)}`)),
      d.device_id !== current && h("button", {
        class: "btn ghost small", type: "button",
        onclick: async () => {
          if (!(await confirmModal("Sign out device?", `${d.device_name || "This device"} will be signed out.`, { confirm: "Sign out" }))) return;
          try { await api.deleteDevice(d.device_id); loadDevices(list); } catch (e) { toast(errorText(e)); }
        },
      }, "Sign out"))));
  } catch (e) {
    list.replaceChildren(h("li", { class: "muted" }, errorText(e)));
  }
}

function avatarImg(p) {
  const pic = p?.["Profile Picture"];
  return pic ? h("img", { src: pic, alt: "Avatar" }) : h("span", { class: "initials" }, (p?.Name || "?").slice(0, 1).toUpperCase());
}

function stat(label, value) {
  return h("div", { class: "stat" }, h("span", {}, label), h("strong", {}, String(value)));
}

function formatDate(value) {
  const d = new Date(value);
  return isNaN(d) ? String(value) : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
