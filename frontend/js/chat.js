import { api } from "./api.js";
import { createModelPicker, gptSwitch, modelLabel, VOICE_MODELS, IMAGE_MODELS, VIDEO_MODELS, MUSIC_MODELS } from "./model-picker.js";
import { FREE_MODELS, PREMIUM_MODELS, WEB_SEARCH_PLANS, webSearchModel, MODEL_GROUPS, NON_CHAT_GROUPS } from "./config.js";
// Chat models that still exist: a model saved in the browser may have been retired since.
const CHAT_MODELS = new Set(MODEL_GROUPS.filter(([g]) => !NON_CHAT_GROUPS.has(g)).flatMap(([, ids]) => ids));
import { h, icon, toast, errorText, markdown, steadyMarkdown, morphBlocks, modal, promptModal, confirmModal } from "./dom.js";
import { openProfile } from "./profile.js";
import { streakInfo, BONUS_DAYS } from "./streak.js";
import { setupSidebar } from "./sidebar.js";
import { createTtsStudio } from "./tts-studio.js";
import { createVideoStudio } from "./video-studio.js";
import { createMusicStudio } from "./music-studio.js";
import { createPhotoStudio } from "./photo-studio.js";
import { improveButton } from "./prompt-improve.js";
import { openGallery } from "./gallery.js";
import { creditsMeter } from "./credits-meter.js";
import { isImageFile, prepareImage } from "./image-prep.js";
import { DOC_ACCEPT, MAX_DOCS, MAX_DOC_SIZE, isDocFile, splitFiles, fileChip, fileChips, VIDEO_ACCEPT, MAX_VIDEO_SIZE, MAX_VIDEO_SECONDS, isVideoFile, isVideoUrl, videoSeconds } from "./files.js";
import { shareChatModal } from "./share.js";
import { moveToFolderModal, tagsModal } from "./folders.js";
import { applyAppearance, cachedPerks, cachePerks, hasPerks, loadPrefs } from "./appearance.js";
import { LANGUAGES, languageName, preferredLanguage, setPreferredLanguage, translateMarkdown } from "./translate.js";
import { lang } from "./i18n.js";
import { openLightbox } from "./lightbox.js";
import { audioCard } from "./audio-card.js";
import { handleBillingReturn, openPlans, openOffer, promoBanner } from "./billing.js";
import { PACKS, refreshPacks } from "./plans.js";
import { offerInstall } from "./pwa.js";
import { createVoiceInput } from "./voice-input.js";
import { gptEditor, gptAvatar } from "./gpts.js";
import { compareBlock, updateCompare, compareReveal } from "./compare.js";
import { saveButton } from "./save.js";

// Photos per message by plan (mirrors "photos" in SUBSCRIPTIONS / FREE_PLAN).
const PLAN_PHOTOS = { Starter: 3, Basic: 5, Plus: 5, Premium: 5, Max: 5, Elite: 5 };
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const PINNED_KEY = "veora_pinned";
const WELCOMED_KEY = "veora_welcomed";   // the welcome tour was shown in this browser
// Welcome tour: one example per mode; a tap opens the mode with the prompt filled in.
const WELCOME_TRIES = [
  { mode: "chat", icon: "chat", title: "Ask anything", text: "Study, work, code, advice — answers from the best models",
    en: "Explain how compound interest works with a simple example", ru: "Объясни на простом примере, как работают сложные проценты" },
  { mode: "photo", icon: "gallery", title: "Create an image", text: "Describe a picture and get it in seconds",
    en: "A cozy wooden cabin in snowy mountains at night, warm light in the windows, photorealistic",
    ru: "Уютный деревянный домик в заснеженных горах ночью, тёплый свет в окнах, фотореализм" },
  { mode: "video", icon: "film", title: "Make a video", text: "Turn an idea or a photo into a short clip",
    en: "A golden retriever puppy running through autumn leaves, slow motion, cinematic",
    ru: "Щенок золотистого ретривера бежит по осенним листьям, замедленная съёмка, кинематографично" },
  { mode: "music", icon: "music", title: "Write a song", text: "Pick a mood and get a track with vocals",
    en: "Upbeat summer pop song about a road trip with friends", ru: "Весёлая летняя поп-песня о поездке с друзьями на машине" },
];
const MODE_MODELS_KEY = "veora_mode_models";   // { chat, photo, video, music, voice }: last model per mode
// Ready-made tasks on the empty chat screen: most people don't know what to ask, so one tap
// opens the right mode with a prompt to start from. hint: what to add before sending.
const SCENARIOS = [
  { mode: "video", icon: "film", title: "Replace someone in a video",
    en: "Replace the person in my video with the monkey from the picture, same moves",
    ru: "Замени человека в моём видео на обезьяну с картинки, движения те же",
    hint: "Add your video (e.g. from TikTok) and a picture, then tap Generate." },
  { mode: "photo", icon: "gallery", title: "Make an avatar",
    en: "Turn my photo into a stylish 3D cartoon avatar, bright background, Pixar style",
    ru: "Сделай из моего фото стильную аватарку в стиле 3D-мультфильма Pixar, яркий фон",
    hint: "Add your photo with the + button, then tap Generate." },
  { mode: "video", icon: "film", title: "Bring a photo to life",
    en: "The person in the photo smiles and waves, light wind in the hair, cinematic",
    ru: "Человек на фото улыбается и машет рукой, лёгкий ветер в волосах, кинематографично",
    hint: "Add a photo as the first frame, then tap Generate." },
  { mode: "music", icon: "music", title: "A birthday song",
    en: "Cheerful pop song for my friend Alex's birthday, catchy chorus with his name",
    ru: "Весёлая поп-песня на день рождения моего друга Саши, запоминающийся припев с его именем" },
  { mode: "chat", icon: "bulb", title: "Help with homework",
    en: "Explain step by step and solve: ",
    ru: "Объясни по шагам простыми словами и реши: " },
  { mode: "chat", icon: "edit", title: "Write a CV",
    en: "Help me write a CV. Ask me questions one at a time about my experience, then put it together.",
    ru: "Помоги составить резюме. Задавай мне вопросы по одному про мой опыт, а потом собери всё в резюме." },
  { mode: "chat", icon: "mail", title: "A post for social media",
    en: "Write a short, lively Instagram post about ",
    ru: "Напиши короткий живой пост для Telegram-канала про " },
];
// The home screen's four doors: the studio most people came for is one tap away.
const HOME_CARDS = [
  { id: "video", mode: "video", icon: "film", title: "Make a video", text: "Describe a scene and get a clip with sound" },
  { id: "animate", mode: "video", icon: "spark", title: "Bring a photo to life", text: "Add a photo and it starts to move" },
  { id: "photo", mode: "photo", icon: "gallery", title: "Create an image", text: "Pictures, avatars, posters and edits" },
  { id: "chat", mode: "chat", icon: "chat", title: "Just ask", text: "Questions, texts, homework, advice" },
];
// The home screen's one row of quick actions: the three studios people come for, plus the two most loved ideas.
const QUICK_ACTIONS = [
  { card: "video" }, { card: "animate" }, { card: "photo" },
  { scenario: "Replace someone in a video", label: "Replace someone in a video" },
  { scenario: "A birthday song", label: "A birthday song" },
];
const ANIMATE_PROMPT = {
  en: "The photo comes to life: natural movement, light wind, the camera slowly moves closer, cinematic",
  ru: "Фото оживает: естественные движения, лёгкий ветер, камера медленно приближается, кинематографично",
};
// "Make a video of…", "animate this photo": requests the chat can't fulfil itself.
const VIDEO_INTENT = /(?:сгенерир|созда|сдела|сними|смонтир|make|create|generate|render)\S*\s+(?:\S+\s+){0,3}?(?:видео|ролик|клип|video|clip)|оживи|анимируй|\banimate\b|bring .{0,30}to life/i;
// …but not "a description for a video", "how to edit a video".
const NOT_VIDEO_INTENT = /(?:^|\s)(?:для|под|к|for|about)\s+(?:\S+\s+)?(?:видео|ролик|клип|video|clip)|монтаж|описани|сценари|как\s+(?:сделать|снять|создать|смонтировать)|how (?:do i |to )|script|caption|description/i;
const EXPANDED_KEY = "veora_open_folders";
const CHATS_CACHE_KEY = "veora_chats_cache";

// Signing out must not leave the chat titles of this account for the next one.
export function clearChatsCache() {
  try { localStorage.removeItem(CHATS_CACHE_KEY); } catch { /* ignore */ }
}
const DRAG_TYPE = "text/veora-chat";

export function renderApp(root, logout) {
  const state = {
    chats: [],            // [[chat_id, title], ...] in backend order (pinned first)
    chatId: null,
    messages: [],         // { role: "user"|"assistant", text?, images?, image?, video?, model?, pending?, error? }
    model: "auto",
    profile: null,
    attachments: [],      // File[] (images)
    docs: [],             // File[] (PDF, Word, text) read through /files/read
    video: null,          // File (MP4/MOV) sent on its own through /ask_video
    sending: false,
    pinned: new Set(JSON.parse(localStorage.getItem(PINNED_KEY) || "[]")),
    folders: [],          // [{ folder_id, folder_name, tags }]
    folderOf: new Map(),  // chat_id -> folder_id
    expanded: new Set(JSON.parse(localStorage.getItem(EXPANDED_KEY) || "[]")),
    loading: { chats: true, folders: true, profile: true },
    gpts: [],             // custom GPTs: [{ gpt_id, gpt_name, gpt_promt }]
    activeGpt: null,      // gpt_id the next messages are answered with
    streak: null,         // streakInfo() of /streak/get
  };
  const arrived = new Set();   // chat ids that animate in on the next render

  // The last chat list and folders are kept in localStorage and shown at once on the next visit,
  // while the fresh ones load. Cleared on logout (clearChatsCache in app.js).
  function saveChatsCache() {
    try {
      localStorage.setItem(CHATS_CACHE_KEY, JSON.stringify({
        chats: state.chats, folders: state.folders, folderOf: [...state.folderOf],
      }));
    } catch { /* full or private mode: just no cache */ }
  }
  const fromCache = (() => {
    try {
      const cached = JSON.parse(localStorage.getItem(CHATS_CACHE_KEY));
      if (!Array.isArray(cached?.chats)) return false;
      state.chats = cached.chats;
      state.folders = Array.isArray(cached.folders) ? cached.folders : [];
      state.folderOf = new Map(Array.isArray(cached.folderOf) ? cached.folderOf : []);
      state.loading.chats = false;
      state.loading.folders = false;
      return true;
    } catch { return false; }
  })();

  // ---------- layout ----------
  const chatList = h("nav", { class: "chat-list", "aria-label": "Chats" });
  // In a studio the sidebar lists that studio's work instead of the chats (filled once the studios exist).
  let studioLists = null;
  const newBtnLabel = h("span", {}, "New chat");
  const newBtn = h("button", { class: "btn new-chat", type: "button", onclick: () => {
    const cfg = studioLists?.[modeOf(state.model)];
    if (!cfg) { newChat(); return; }
    toggleSidebar(false);
    cfg.studio.setPrompt("");
  } }, icon("plus"), newBtnLabel);
  const profileBtn = h("button", { class: "profile-btn", type: "button", onclick: () => openProfile(state, { logout, onChange: loadProfile }) });
  const sidebar = h("aside", { class: "sidebar" },
    h("div", { class: "sidebar-top" },
      h("div", { class: "brand small" }, h("img", { src: "logo.svg", alt: "", width: "28", height: "28" }), h("span", {}, "Veora")),
      h("button", { class: "icon-btn only-desktop", type: "button", "aria-label": "Close sidebar", title: "Close sidebar (⌘⇧S)", onclick: () => sidebarCtl.collapse() }, icon("sidebar")),
      h("button", { class: "icon-btn only-mobile", type: "button", "aria-label": "Close menu", onclick: () => toggleSidebar(false) }, icon("close"))),
    newBtn,
    h("button", { class: "sidebar-link", type: "button", onclick: () => { toggleSidebar(false); openGallery({ onOpenChat: openChat }); } }, icon("gallery"), "Gallery"),
    chatList,
    profileBtn,
  );
  const scrim = h("div", { class: "scrim", onclick: () => toggleSidebar(false) });

  const PAID_PLANS = ["Starter", "Basic", "Plus", "Premium", "Max", "Elite"];
  const isPaid = () => PAID_PLANS.some((k) => state.profile?.[k]);
  // Free plan: FREE_MODELS, plus everything paid with Pro requests (its daily Pro request);
  // other models (PLUS daily-credit models, video) open the plans dialog.
  const freeProModel = (id) => PREMIUM_MODELS.has(id) || IMAGE_MODELS.has(id) || VOICE_MODELS.has(id) || MUSIC_MODELS.has(id);
  // Video models open up on the free plan while there are video credits (the trial video or a bought pack).
  const hasVideoCredits = () => (state.profile?.["Video Credits"] ?? 0) > 0;
  const isLockedModel = (id) => Boolean(state.profile) && !isPaid() && id !== "auto" && !FREE_MODELS.has(id) && !freeProModel(id)
    && !(VIDEO_MODELS.has(id) && hasVideoCredits());
  const picker = createModelPicker({
    value: state.model,
    chatOnly: true,
    onSelect: onModelChange,
    isLocked: isLockedModel,
    onLocked: () => {
      toast("This model is included with every paid plan.", "info");
      openPlans(state.profile);
    },
    // Custom GPTs live at the top of the model menu.
    gpt: {
      onToggle: (g, on) => (on ? selectGpt(g) : turnOffGpt()),
      onCreate: () => createGpt(),
      onEdit: (g) => editGpt(g),
      onDelete: (g) => removeGpt(g),
    },
  });

  // What do you want to make? One tap opens the right studio with the last model used there,
  // so nobody has to know that images live behind an image model in the picker.
  const MODES = [
    { id: "chat", label: "Chat", icon: "chat" },
    { id: "photo", label: "Images", icon: "gallery", models: IMAGE_MODELS },
    { id: "video", label: "Video", icon: "film", models: VIDEO_MODELS },
    { id: "music", label: "Music", icon: "music", models: MUSIC_MODELS },
    { id: "voice", label: "Voice-over", icon: "mic", models: VOICE_MODELS },
  ];
  const modeOf = (id) => MODES.find((m) => m.models?.has(id))?.id || "chat";
  // Model-change bookkeeping (see onModelChange).
  let modelSeq = 0;
  let modelQueue = Promise.resolve();
  let confirmedModel = null;   // the last model the server accepted
  let modeModels = {};
  try { modeModels = JSON.parse(localStorage.getItem(MODE_MODELS_KEY) || "{}"); } catch { /* ignore */ }

  // The model a mode opens with: the last one used there, else the first one this plan can use.
  function modeModel(mode) {
    if (mode.id === "chat") return CHAT_MODELS.has(modeModels.chat) ? modeModels.chat : "auto";
    const all = [...mode.models];
    const last = modeModels[mode.id];
    if (all.includes(last) && !isLockedModel(last)) return last;
    return all.find((id) => !isLockedModel(id)) || all[0];
  }

  async function switchMode(mode) {
    if (modeOf(state.model) === mode.id) return;
    const id = modeModel(mode);
    if (isLockedModel(id)) {
      if (mode.id === "video") { openOffer(state.profile, "video"); return; }
      toast("This mode is included with every paid plan.", "info");
      openPlans(state.profile);
      return;
    }
    toggleSidebar(false);
    // The studio opens right away; the server learns about the model in the background
    // and a refusal (e.g. the plan ended) switches back.
    const prev = confirmedModel || state.model;
    state.model = id;
    picker.setValue(id);
    updateMode();
    try {
      await onModelChange(id);
    } catch {
      // Back to what the server really has, not to a studio that was only clicked through.
      state.model = confirmedModel || prev;
      picker.setValue(state.model);
      updateMode();
    }
  }

  const modeButtons = MODES.map((mode) => h("button", {
    class: "mode-btn", type: "button", "data-mode": mode.id, onclick: () => switchMode(mode),
  }, icon(mode.icon), h("span", {}, mode.label)));
  const modeBar = h("nav", { class: "mode-bar", "aria-label": "What to create" }, modeButtons);
  function renderModes() {
    const current = modeOf(state.model);
    for (const btn of modeButtons) {
      const on = btn.dataset.mode === current;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
    }
  }

  const title = h("div", { class: "chat-title" });
  const topNewBtn = h("button", { class: "icon-btn only-mobile top-new", type: "button", "aria-label": "New chat", title: "New chat", onclick: () => newBtn.click() }, icon("edit"));
  const shareBtn = h("button", {
    class: "icon-btn share-btn", type: "button", "aria-label": "Share chat", title: "Share chat", hidden: true,
    onclick: () => state.chatId && shareChatModal(state.chatId),
  }, icon("share"));
  const header = h("header", { class: "topbar" },
    h("button", { class: "icon-btn only-mobile", type: "button", "aria-label": "Open menu", onclick: () => toggleSidebar(true) }, icon("menu")),
    h("button", { class: "icon-btn when-collapsed", type: "button", "aria-label": "Open sidebar", title: "Open sidebar (⌘⇧S)", onclick: () => sidebarCtl.expand() }, icon("sidebar")),
    h("button", { class: "icon-btn when-collapsed", type: "button", "aria-label": "New chat", title: "New chat", onclick: newChat }, icon("plus")),
    title,
    shareBtn,
    picker.el,
    // Phones: a new chat (or a fresh prompt in a studio) is one tap away, top right, like ChatGPT.
    topNewBtn);

  const thread = h("div", { class: "thread", "aria-live": "polite" });
  // Images open in the fullscreen viewer (with every image of the chat) instead of a new tab.
  const IMAGE_SELECTOR = ".msg-images img, .gen-image img";
  thread.addEventListener("click", (e) => {
    const img = e.target.closest(IMAGE_SELECTOR);
    if (!img || e.metaKey || e.ctrlKey) return;   // Cmd/Ctrl-click still opens a tab
    e.preventDefault();
    const all = [...thread.querySelectorAll(IMAGE_SELECTOR)];
    openLightbox(all.map((el) => ({ src: el.currentSrc || el.src, alt: el.alt })), all.indexOf(img));
  });
  const scroller = h("div", { class: "scroller" }, thread);
  // Phones: reading down the chat hides the mode bar for more room; scrolling up brings it back.
  let lastScroll = 0;
  scroller.addEventListener("scroll", () => {
    const y = scroller.scrollTop;
    const delta = y - lastScroll;
    if (Math.abs(delta) < 8) return;
    lastScroll = y;
    main.classList.toggle("bar-hidden", delta > 0 && y > 80 && state.messages.length > 0);
  }, { passive: true });

  // File links are presigned and expire after a few hours. When one fails in a chat that has been
  // open for a while, re-read the chat once to get fresh links (once per chat, so files that are
  // really gone don't cause a reload loop).
  const refreshedChats = new Set();
  async function refreshExpiredMedia() {
    const id = state.chatId;
    if (!id || refreshedChats.has(id) || state.sending) return;
    refreshedChats.add(id);
    try {
      const data = await api.messages(id);
      if (state.chatId !== id) return;
      const fresh = (data?.result || []).flatMap(fromHistory);
      // Only swap in the history if nothing new was added locally meanwhile.
      if (fresh.length >= state.messages.filter((m) => !m.pending).length) {
        state.messages = fresh;
        renderThread();
      }
    } catch { /* the broken file just stays broken */ }
  }
  thread.addEventListener("error", (e) => {
    if (e.target instanceof HTMLImageElement || e.target instanceof HTMLVideoElement) refreshExpiredMedia();
  }, true);
  thread.addEventListener("media-expired", refreshExpiredMedia);

  const textarea = h("textarea", {
    class: "composer-input", rows: "1", placeholder: "Message Veora…", "aria-label": "Message",
    oninput: autosize,
    onkeydown: (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
    },
    onpaste: (e) => {
      const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/") || isDocFile(f));
      if (files.length) { e.preventDefault(); addFiles(files); }
    },
  });
  const fileInput = h("input", {
    type: "file", accept: `image/*,.heic,.heif,${VIDEO_ACCEPT},${DOC_ACCEPT}`, multiple: true, hidden: true,
    onchange: () => { addFiles([...fileInput.files]); fileInput.value = ""; },
  });
  const previews = h("div", { class: "previews" });
  const attachBtn = h("button", { class: "icon-btn", type: "button", "aria-label": "Attach files", title: "Attach photos, videos or files", onclick: () => fileInput.click() }, icon("clip"));
  // Web search toggle: remembered per browser, sent with every text answer while it's on.
  const WEB_SEARCH_KEY = "veora_web_search";
  let webSearch = false;
  try { webSearch = localStorage.getItem(WEB_SEARCH_KEY) === "1"; } catch { /* ignore */ }
  const webBtn = h("button", {
    class: "icon-btn web-btn", type: "button", "aria-label": "Search the web", title: "Search the web",
    onclick: () => {
      webSearch = !webSearch;
      webBtn.classList.toggle("on", webSearch);
      webBtn.setAttribute("aria-pressed", String(webSearch));
      try { localStorage.setItem(WEB_SEARCH_KEY, webSearch ? "1" : "0"); } catch { /* ignore */ }
      toast(webSearch ? "Web search on: answers use fresh results from the internet." : "Web search off.", "info");
    },
  }, icon("globe"));
  webBtn.classList.toggle("on", webSearch);
  webBtn.setAttribute("aria-pressed", String(webSearch));
  // Only the top plans get web search, and only with cheap models; otherwise it isn't sent.
  const canWebSearch = () => WEB_SEARCH_PLANS.some((k) => state.profile?.[k]) && webSearchModel(state.model);
  function renderWebBtn() {
    webBtn.hidden = !WEB_SEARCH_PLANS.some((k) => state.profile?.[k]);
    webBtn.disabled = !webSearchModel(state.model);
    webBtn.title = webBtn.disabled ? "Web search works with fast models" : "Search the web";
  }
  renderWebBtn();
  const sendBtn = h("button", { class: "send-btn", type: "submit", "aria-label": "Send" }, icon("send"));
  const composer = h("form", { class: "composer", onsubmit: (e) => { e.preventDefault(); send(); } },
    previews,
    h("div", { class: "composer-row" },
      attachBtn, webBtn, textarea, fileInput, sendBtn),
  );
  const quota = h("div", { class: "quota" });
  const gptBar = h("div", { class: "gpt-bar", hidden: true });

  // Dictation: the transcript is inserted at the cursor so it can be edited before sending.
  const voiceInput = createVoiceInput({
    composer,
    onText: (text) => {
      const { selectionStart: a, selectionEnd: b, value } = textarea;
      const before = value.slice(0, a);
      const sep = before && !/\s$/.test(before) ? " " : "";
      textarea.value = before + sep + text + value.slice(b);
      const caret = (before + sep + text).length;
      autosize();
      textarea.focus();
      textarea.setSelectionRange(caret, caret);
    },
  });
  sendBtn.before(voiceInput.button);

  // The improve button rewrites the draft for the selected kind of model; shown once there's something to improve.
  const improveBtn = improveButton({
    field: textarea,
    kind: () => (IMAGE_MODELS.has(state.model) ? "image" : VIDEO_MODELS.has(state.model) ? "video" : "chat"),
    getProfile: () => state.profile,
  });
  voiceInput.button.before(improveBtn);

  // Voice models get a text-to-speech studio instead of the chat thread.
  const studio = createTtsStudio({
    onGenerate: generateSpeech,
    onSelectModel: (id) => onModelChange(id),
  });
  // Video models get the video studio (settings, frames, gallery of clips).
  const videoStudio = createVideoStudio({
    onSelectModel: (id) => onModelChange(id),
    onItems: () => onStudioItems("video"),
    onChange: () => loadProfile(),
    getProfile: () => state.profile,
  });
  // Music models get the music studio (Lyria): prompt, genre, vocals, tracks.
  const musicStudio = createMusicStudio({
    onSelectModel: (id) => onModelChange(id),
    onItems: () => onStudioItems("music"),
    onChange: () => loadProfile(),
    getProfile: () => state.profile,
  });
  // Image models get the photo studio: references, ratio, quality, variants, gallery.
  const photoStudio = createPhotoStudio({
    onSelectModel: (id) => onModelChange(id),
    onItems: () => onStudioItems("photo"),
    onChange: () => loadProfile(),
    getProfile: () => state.profile,
  });
  studioLists = {
    video: { studio: videoStudio, title: "My videos", empty: "Your videos will appear here", newLabel: "New video", icon: "film" },
    photo: { studio: photoStudio, title: "My images", empty: "Your images will appear here", newLabel: "New image", icon: "gallery" },
    music: { studio: musicStudio, title: "My tracks", empty: "Your tracks will appear here", newLabel: "New track", icon: "music" },
  };
  const chatView = h("div", { class: "chat-view" }, scroller, h("div", { class: "composer-wrap" }, gptBar, composer, quota));
  const main = h("main", { class: "main" }, header, modeBar, chatView, studio.el, videoStudio.el, musicStudio.el, photoStudio.el);
  // Shown only if the first load takes longer than a moment, so fast loads don't flash.
  const splash = h("div", { class: "boot-splash", hidden: true, role: "status", "aria-live": "polite" },
    h("div", { class: "boot-inner" },
      h("img", { class: "boot-logo", src: "logo.svg", alt: "", width: "72", height: "72" }),
      h("p", {}, "Loading your chats…"),
      h("div", { class: "boot-bar" })));
  // Splash after 300 ms of loading; after 2.5 s it gives way to the skeletons below it.
  const splashTimer = setTimeout(() => { if (booting()) splash.hidden = false; }, 300);
  const splashCap = setTimeout(() => hideSplash(), 2500);
  const shell = h("div", { class: "shell" }, sidebar, scrim, main, splash);
  root.replaceChildren(shell);
  const sidebarCtl = setupSidebar(shell);

  // Phones: the model is chosen right in the message box (like the Claude app), not in the top bar.
  const phone = matchMedia("(max-width: 640px)");
  function placePicker() {
    if (phone.matches) webBtn.after(picker.el);
    else shareBtn.after(picker.el);
  }
  placePicker();
  phone.addEventListener("change", placePicker);

  // Drag & drop photos and documents anywhere on the chat.
  main.addEventListener("dragover", (e) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    main.classList.add("dragging");
  });
  main.addEventListener("dragleave", (e) => { if (e.target === main) main.classList.remove("dragging"); });
  main.addEventListener("drop", (e) => {
    e.preventDefault();
    main.classList.remove("dragging");
    addFiles([...e.dataTransfer.files].filter((f) => isImageFile(f) || isDocFile(f) || isVideoFile(f)));
  });

  // ---------- rendering ----------
  function toggleSidebar(open) { shell.classList.toggle("sidebar-open", open); }

  // The splash waits for chats and profile; folders keep the sidebar skeleton until they arrive.
  function booting() {
    // With cached chats the app is usable right away; the profile fills in by itself.
    return state.loading.chats || (state.loading.profile && !fromCache);
  }

  function hideSplash() {
    clearTimeout(splashTimer);
    clearTimeout(splashCap);
    if (!splash.isConnected) return;
    if (splash.hidden) { splash.remove(); return; }
    splash.classList.add("hide");
    setTimeout(() => splash.remove(), 400);
  }

  function finishBoot() {
    if (!booting()) hideSplash();
  }

  const skel = (width, cls = "") => h("span", { class: `skel ${cls}`, style: `width:${width}` });

  function sidebarSkeleton() {
    const rows = (widths) => widths.map((w) => h("div", { class: "skel-row" }, skel(w)));
    return [
      h("div", { class: "side-section", "aria-hidden": "true" },
        h("div", { class: "side-head" }, h("span", {}, "Folders")), rows(["58%", "44%"])),
      h("div", { class: "side-section", "aria-hidden": "true" },
        h("div", { class: "side-head" }, h("span", {}, "Chats")), rows(["72%", "55%", "84%", "61%", "47%", "76%", "58%", "66%"])),
    ];
  }

  function threadSkeleton() {
    const assistant = (widths) => h("div", { class: "msg assistant skel-msg" },
      h("span", { class: "skel skel-avatar" }),
      h("div", { class: "msg-body" }, widths.map((w) => skel(w, "skel-line"))));
    return h("div", { class: "thread-skeleton", "aria-label": "Loading messages", role: "status" },
      h("div", { class: "msg user" }, skel("42%", "skel-bubble")),
      assistant(["92%", "86%", "64%"]),
      h("div", { class: "msg user" }, skel("28%", "skel-bubble")),
      assistant(["88%", "74%"]));
  }

  // The studio's list redraws when its gallery changes, only while that studio is open.
  function onStudioItems(mode) {
    if (studioLists && modeOf(state.model) === mode) renderChats();
  }

  function renderStudioList(mode) {
    const cfg = studioLists[mode];
    const items = cfg.studio.items();
    const rows = !cfg.studio.loaded()
      ? ["70%", "54%", "82%", "60%"].map((w) => h("div", { class: "skel-row" }, skel(w)))
      : items.length ? items.map((it) => studioItem(mode, it))
      : h("p", { class: "empty-list" }, cfg.empty);
    chatList.replaceChildren(h("div", { class: "side-section studio-list" },
      h("div", { class: "side-head" }, h("span", {}, cfg.title), items.length > 0 && h("span", { class: "side-count" }, String(items.length))),
      rows));
  }

  function studioItem(mode, it) {
    const cfg = studioLists[mode];
    const working = it.status === "pending" || it.status === "processing";
    const failed = !working && it.status !== "completed";
    const title = (it.prompt || "").replace(/\s*Genre: [^.]+\.|\s*Mood: [^.]+\./g, "").trim() || "Untitled";
    const thumb = mode === "photo" && !working && it.urls?.[0];
    const meta = working ? "Generating…" : failed ? "Didn't work out"
      : mode === "video" ? [it.duration && `${it.duration}s`, it.aspect_ratio].filter(Boolean).join(" · ")
      : mode === "photo" ? [it.urls?.length > 1 && `×${it.urls.length}`, it.aspect_ratio].filter(Boolean).join(" · ")
      : it.instrumental ? "Instrumental" : "With vocals";
    return h("button", {
      class: `studio-item${failed ? " failed" : ""}${working ? " working" : ""}`, type: "button", title,
      onclick: () => { toggleSidebar(false); cfg.studio.open(it.id); },
    },
      h("span", { class: `studio-thumb ${mode}`, "aria-hidden": "true" },
        thumb ? h("img", { src: thumb, alt: "", loading: "lazy" })
          : working ? h("span", { class: "spinner" }) : icon(failed ? "alert" : cfg.icon)),
      h("span", { class: "studio-item-text" },
        h("span", { class: "studio-item-title" }, title),
        meta && h("small", {}, meta)));
  }

  function renderChats() {
    const studioMode = modeOf(state.model);
    if (studioLists?.[studioMode]) { renderStudioList(studioMode); return; }
    if (state.loading.chats || state.loading.folders) {
      chatList.replaceChildren(...sidebarSkeleton());
      return;
    }
    const loose = state.chats.filter(([id]) => !state.folderOf.get(id));

    const folderSection = h("div", { class: "side-section" },
      h("div", { class: "side-head" },
        h("span", {}, "Folders"),
        h("button", { class: "icon-btn tiny", type: "button", "aria-label": "New folder", title: "New folder", onclick: () => newFolder() }, icon("folderPlus"))),
      state.folders.length ? state.folders.map(folderBlock) : h("p", { class: "empty-list" }, "Group chats into folders"));

    const chatsSection = h("div", { class: "side-section" },
      h("div", { class: "side-head" }, h("span", {}, "Chats")),
      loose.length ? loose.map(([id, name]) => chatItem(id, name))
        : h("p", { class: "empty-list" }, state.chats.length ? "All chats are in folders" : "No chats yet"));
    // Dropping a chat on the "Chats" section takes it out of its folder.
    dropTarget(chatsSection, "");

    chatList.replaceChildren(folderSection, chatsSection);

    // First real render after the skeleton: items cascade in once.
    if (!state.listIntroDone) {
      state.listIntroDone = true;
      chatList.querySelectorAll(".chat-item").forEach((el, i) => el.style.setProperty("--i", String(Math.min(i, 16))));
      chatList.classList.add("intro");
      setTimeout(() => chatList.classList.remove("intro"), 1400);
    }
  }

  function chatItem(id, name) {
    const pinned = state.pinned.has(id);
    const item = h("div", {
      class: `chat-item${id === state.chatId ? " active" : ""}${arrived.has(id) ? " arrive" : ""}`, draggable: "true", "data-chat": id,
      ondragstart: (e) => {
        e.dataTransfer.setData(DRAG_TYPE, id);
        e.dataTransfer.effectAllowed = "move";
        item.classList.add("dragging");
      },
      ondragend: () => item.classList.remove("dragging"),
    },
      h("button", { class: "chat-link", type: "button", title: name, onclick: () => openChat(id) },
        pinned && icon("pin"), h("span", {}, name || "New chat")),
      h("button", { class: "icon-btn chat-more", type: "button", "aria-label": "Chat options", onclick: (e) => { e.stopPropagation(); chatMenu(item, id, name); } }, icon("dots")));
    return item;
  }

  function folderBlock(f) {
    const open = state.expanded.has(f.folder_id);
    const chats = state.chats.filter(([id]) => state.folderOf.get(id) === f.folder_id);
    const tags = f.tags?.length ? f.tags.join(", ") : "";
    const row = h("div", { class: "chat-item folder-item" },
      h("button", {
        class: "chat-link", type: "button", "aria-expanded": String(open), title: tags ? `${f.folder_name} · ${tags}` : f.folder_name,
        onclick: () => toggleFolder(f.folder_id),
      },
        h("span", { class: `folder-chevron${open ? " open" : ""}` }, icon("chevron")),
        icon("folder"),
        h("span", {}, f.folder_name),
        h("small", { class: "folder-count" }, String(chats.length))),
      h("button", { class: "icon-btn chat-more", type: "button", "aria-label": "Folder options", onclick: (e) => { e.stopPropagation(); folderMenu(row, f); } }, icon("dots")));
    const block = h("div", { class: "folder", "data-folder": f.folder_id }, row,
      open && h("div", { class: "folder-chats" },
        chats.length ? chats.map(([id, name]) => chatItem(id, name)) : h("p", { class: "empty-list" }, "Drag chats here")));
    dropTarget(block, f.folder_id);
    return block;
  }

  function dropTarget(el, folderId) {
    el.addEventListener("dragover", (e) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.stopPropagation();
      el.classList.add("drop");
    });
    el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("drop"); });
    el.addEventListener("drop", (e) => {
      const id = e.dataTransfer.getData(DRAG_TYPE);
      if (!id) return;
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove("drop");
      moveChat(id, folderId);
    });
  }

  // ---------- custom GPTs ----------
  const activeGpt = () => state.gpts.find((g) => g.gpt_id === state.activeGpt) || null;

  // Only what a GPT changes: the menu, the bar above the message box, the placeholder and the empty chat.
  function renderGptState() {
    picker.setGpts(state.gpts, state.activeGpt);
    renderGptBar();
    renderPlaceholder();
    if (!state.messages.length) renderThread();
  }

  async function loadGpts() {
    try {
      const res = await api.gpts();
      state.gpts = res?.result || [];
      state.activeGpt = res?.selected || null;
    } catch { /* the GPT group just stays empty */ }
    renderGptState();
  }

  // The switch answers at once; the server is told in the background, in order, and only the last
  // flip of a quick series is sent. If the server refuses, the real state is loaded back.
  let gptSeq = 0;
  let gptQueue = Promise.resolve();
  function setActiveGpt(id) {
    if (state.activeGpt === id) return;
    const seq = ++gptSeq;
    state.activeGpt = id;
    renderGptState();
    gptQueue = gptQueue.then(async () => {
      if (seq !== gptSeq) return;
      try {
        if (id) await api.selectGpt(id);
        else await api.unselectGpt();
      } catch (e) {
        if (seq !== gptSeq) return;
        toast(errorText(e));
        await loadGpts();
      }
    });
  }
  const selectGpt = (g) => setActiveGpt(g.gpt_id);
  const turnOffGpt = () => setActiveGpt(null);

  // Above the message box while a custom GPT is on: whose instructions apply, which model answers,
  // and a switch to turn it off.
  function renderGptBar() {
    const g = activeGpt();
    gptBar.hidden = !g || modeOf(state.model) !== "chat";
    if (!g) { gptBar.replaceChildren(); return; }
    gptBar.replaceChildren(
      gptAvatar(g, "sm"),
      h("span", { class: "gpt-bar-text" },
        h("strong", {}, g.gpt_name),
        h("small", {}, h("span", {}, "Custom GPT on"), h("span", { "aria-hidden": "true" }, " · "), h("span", { class: "gpt-bar-model" }, modelLabel(state.model)))),
      h("button", { class: "icon-btn tiny", type: "button", title: "Edit GPT", "aria-label": "Edit GPT", onclick: () => editGpt(g) }, icon("edit")),
      h("button", { class: "gpt-bar-toggle", type: "button", title: "Turn off", "aria-label": `Turn off ${g.gpt_name}`, onclick: () => {
        // The knob slides first, then the bar folds away.
        gptBar.querySelector(".gpt-switch")?.classList.remove("on");
        gptBar.classList.add("leaving");
        setTimeout(() => { gptBar.classList.remove("leaving"); turnOffGpt(); }, 260);
      } }, gptSwitch(true)));
  }

  async function createGpt() {
    const data = await gptEditor();
    if (!data) return;
    try {
      const res = await api.createGpt(data.name, data.prompt);
      if (res?.custom_gpt_id) await api.selectGpt(res.custom_gpt_id);
      await loadGpts();
      toast(`${data.name} is ready and switched on`, "ok");
    } catch (e) { toast(errorText(e)); }
  }

  async function editGpt(g) {
    const data = await gptEditor(g);
    if (!data) return;
    try {
      await api.updateGpt(g.gpt_id, data.name, data.prompt);
      await loadGpts();
    } catch (e) { toast(errorText(e)); }
  }

  async function removeGpt(g) {
    if (!(await confirmModal("Delete GPT?", `“${g.gpt_name}” will be deleted. Your chats stay.`))) return;
    try {
      await api.deleteGpt(g.gpt_id);
      await loadGpts();
    } catch (e) { toast(errorText(e)); }
  }

  function showMenu(item, entries) {
    document.querySelector(".menu")?.remove();
    const menu = h("div", { class: "menu", role: "menu" },
      entries.map(([label, action, danger]) => h("button", { type: "button", class: danger ? "danger" : "", onclick: action }, label)));
    item.append(menu);
    setTimeout(() => document.addEventListener("click", () => menu.remove(), { once: true }));
  }

  function chatMenu(item, id, name) {
    const pinned = state.pinned.has(id);
    showMenu(item, [
      ["Rename", () => rename(id, name)],
      [pinned ? "Unpin" : "Pin", () => togglePin(id, !pinned)],
      ["Move to folder…", () => moveChatDialog(id)],
      ["Share…", () => shareChatModal(id)],
      ["Delete", () => remove(id), true],
    ]);
  }

  function folderMenu(item, f) {
    showMenu(item, [
      ["Rename", () => renameFolder(f)],
      ["Tags…", () => editTags(f)],
      ["Delete folder", () => removeFolder(f), true],
    ]);
  }

  // In a studio the top bar names the studio; the open chat has nothing to do with it there.
  const STUDIO_TITLES = { video: "Video studio", photo: "Photo studio", music: "Music studio", voice: "Voice-over" };
  function renderTitle() {
    const studioTitle = STUDIO_TITLES[modeOf(state.model)];
    const current = state.chats.find(([id]) => id === state.chatId);
    title.textContent = studioTitle || (current ? current[1] : "New chat");
    shareBtn.hidden = Boolean(studioTitle) || !state.chatId;
  }

  function renderThread() {
    if (!state.messages.length) main.classList.remove("bar-hidden");
    if (!state.messages.length) {
      const name = state.profile?.Name ? `, ${state.profile.Name}` : "";
      thread.replaceChildren(h("div", { class: "welcome" },
        h("div", { class: "welcome-logo" }, h("img", { src: "logo.svg", alt: "", width: "52", height: "52" })),
        activeGpt()
          ? h("h1", { class: "gpt-name" }, activeGpt().gpt_name)
          : h("h1", {}, `How can I help${name}?`),
        activeGpt() && h("p", { class: "gpt-welcome-note" }, "Your custom GPT is on. Its instructions apply to every message."),
        // Minimal on purpose: one row of quick actions, the message box does the rest.
        !activeGpt() && h("div", { class: "quick-row" }, QUICK_ACTIONS.map((q, i) => {
          const card = q.card && HOME_CARDS.find((c) => c.id === q.card);
          const idea = q.scenario && SCENARIOS.find((s) => s.title === q.scenario);
          if (!card && !idea) return null;
          return h("button", {
            class: "quick-chip", type: "button", style: `--i:${i}`,
            onclick: () => (card ? openHomeCard(card) : tryExample(idea)),
          }, icon((card || idea).icon), card ? card.title : q.label);
        })),
        !activeGpt() && promoBanner(() => openOffer(state.profile, "video"))));
      return;
    }
    thread.replaceChildren(...state.messages.map(renderMessage));
    requestAnimationFrame(() => { scroller.scrollTop = scroller.scrollHeight; });
  }

  function renderMessage(m) {
    if (m.role === "user") {
      const { text, files } = splitFiles(m.text);
      const el = h("div", { class: `msg user${m.fresh ? " enter" : ""}` },
        m.images?.length > 0 && h("div", { class: "msg-images" }, m.images.map((src) => h("a", { href: src, target: "_blank", rel: "noopener" }, fadeImg(src, "Attached image")))),
        m.videos?.length > 0 && h("div", { class: "msg-images" }, m.videos.map((src) => h("video", { class: "msg-video", src, controls: true, playsinline: true, preload: "metadata" }))),
        fileChips(m.files || files),
        text && h("div", { class: "bubble" }, text));
      m.fresh = false;
      return el;
    }
    const body = [];
    if (m.pending) body.push(h("div", { class: "thinking", role: "status" },
      h("span", { class: "thinking-text" }, m.pendingLabel || "Thinking"),
      h("span", { class: "typing", "aria-hidden": "true" }, h("span"), h("span"), h("span"))));
    if (m.error) body.push(h("p", { class: "msg-error" }, m.error));
    if (m.compare && !m.compare.resolved) body.push(compareBlock(m, { onPick: pickCompare, onSkip: (x) => pickCompare(x, null) }));
    if (m.text) body.push(markdown(m.showTranslated && m.translation ? m.translation.text : m.streaming ? steadyMarkdown(m.text) : m.text));
    if (m.compare?.resolved) body.push(compareReveal(m));
    if (m.image) body.push(h("div", { class: "media-wrap" },
      h("a", { href: m.image, target: "_blank", rel: "noopener", class: "gen-image" }, fadeImg(m.image, "Generated image")),
      saveButton(m.image, { className: "media-save", kind: "image" })));
    if (m.audio) body.push(h("div", { class: "gen-audio" }, audioCard(m.audio, { label: voiceLabel(m.model) })));
    if (m.video) body.push(h("div", { class: "media-wrap" },
      h("video", { src: m.video, controls: true, playsinline: true, class: "gen-video" }),
      saveButton(m.video, { className: "media-save", kind: "video" })));
    if (m.videoTask || m.videoPending) body.push(videoGeneratingCard(m));
    if (m.studioHint) body.push(studioHintCard(m));
    const el = h("div", { class: `msg assistant${m.fresh ? " enter" : ""}${m.arrived ? " arrive" : ""}${m.streaming ? " streaming" : ""}` },
      h("div", { class: "avatar" }, h("img", { src: "logo.svg", alt: "" })),
      h("div", { class: "msg-body" },
        m.model && h("div", { class: "msg-model" }, modelLabel(m.model)),
        body,
        m.text && !m.pending && !m.streaming && messageActions(m)));
    // A reply that just arrived reveals its blocks one after another.
    if (m.arrived) {
      el.querySelectorAll(".md > *, .gen-image, .gen-audio, .gen-video, .msg-error").forEach((block, i) => block.style.setProperty("--i", String(Math.min(i, 12))));
    }
    m.fresh = false;
    m.arrived = false;
    m.el = el;
    return el;
  }

  // Images fade in once loaded instead of popping in.
  function fadeImg(src, alt) {
    const done = (e) => e.target.classList.add("loaded");
    return h("img", { src, alt, loading: "lazy", class: "fade-img", onload: done, onerror: done });
  }

  // Re-renders one message in place (used by copy/translate state changes).
  function rerenderMessage(m) {
    const old = m.el;
    const fresh = renderMessage(m);
    if (old?.isConnected) old.replaceWith(fresh);
  }

  function messageActions(m) {
    const shownText = () => (m.showTranslated && m.translation ? m.translation.text : m.text);
    const copyBtn = h("button", {
      class: "msg-action", type: "button",
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(shownText());
          copyBtn.replaceChildren(icon("check"), "Copied");
          setTimeout(() => copyBtn.replaceChildren(icon("copy"), "Copy"), 1500);
        } catch { toast("Couldn't copy to the clipboard."); }
      },
    }, icon("copy"), "Copy");

    const lang = preferredLanguage();
    const label = m.translating ? "Translating…"
      : m.showTranslated ? "Show original"
      : `Translate · ${languageName(lang)}`;
    const wrap = h("div", { class: "msg-actions" },
      copyBtn,
      h("span", { class: "msg-action-group" },
        h("button", { class: "msg-action", type: "button", disabled: Boolean(m.translating), onclick: () => toggleTranslation(m, lang) },
          icon("translate"), label),
        h("button", {
          class: "msg-action caret", type: "button", "aria-label": "Choose translation language", disabled: Boolean(m.translating),
          onclick: (e) => {
            e.stopPropagation();
            languageMenu(wrap, (code) => {
              setPreferredLanguage(code);
              toggleTranslation(m, code, true);
            });
          },
        }, icon("chevronDown"))),
      m.showTranslated && m.translation && h("span", { class: "msg-translated-note" }, `Translated to ${languageName(m.translation.lang)}`));
    return wrap;
  }

  async function toggleTranslation(m, lang, forceLang = false) {
    if (m.showTranslated && !forceLang) {
      m.showTranslated = false;
      rerenderMessage(m);
      return;
    }
    if (m.translation?.lang === lang) {
      m.showTranslated = true;
      rerenderMessage(m);
      return;
    }
    m.translating = true;
    rerenderMessage(m);
    try {
      m.translation = { lang, text: await translateMarkdown(m.text, lang) };
      m.showTranslated = true;
    } catch (e) {
      toast(errorText(e));
    }
    m.translating = false;
    rerenderMessage(m);
  }

  function languageMenu(anchor, onPick) {
    document.querySelector(".menu")?.remove();
    const current = preferredLanguage();
    // Open upwards when there isn't room below (e.g. the last message above the composer).
    const up = anchor.getBoundingClientRect().bottom > innerHeight * 0.55;
    const menu = h("div", { class: `menu lang-menu${up ? " up" : ""}`, role: "menu" },
      LANGUAGES.map(([code, name]) => h("button", { type: "button", class: code === current ? "selected" : "", onclick: () => onPick(code) }, name)));
    anchor.append(menu);
    setTimeout(() => document.addEventListener("click", () => menu.remove(), { once: true }));
  }

  function renderPreviews() {
    const docs = state.docs.map((file, i) => fileChip(file.name, () => { state.docs.splice(i, 1); renderPreviews(); }));
    const video = state.video && (() => {
      const url = URL.createObjectURL(state.video);
      return h("div", { class: "preview video" },
        h("video", { src: url, muted: true, playsinline: true, preload: "metadata", onloadeddata: () => URL.revokeObjectURL(url) }),
        h("span", { class: "preview-play", "aria-hidden": "true" }, icon("play")),
        h("button", { type: "button", "aria-label": "Remove video", onclick: () => { state.video = null; renderPreviews(); } }, icon("close")));
    })();
    previews.replaceChildren(...docs, ...(video ? [video] : []), ...state.attachments.map((file, i) => {
      const url = URL.createObjectURL(file);
      return h("div", { class: "preview" },
        h("img", { src: url, alt: file.name, onload: () => URL.revokeObjectURL(url),
          // HEIC can't be shown in Chrome/Firefox: show the file type instead (the server converts it).
          onerror: (e) => { URL.revokeObjectURL(url); e.target.replaceWith(h("span", { class: "preview-file" }, (file.name.split(".").pop() || "IMG").slice(0, 4).toUpperCase())); } }),
        h("button", { type: "button", "aria-label": "Remove image", onclick: () => { state.attachments.splice(i, 1); renderPreviews(); } }, icon("close")));
    }));
  }

  function renderQuota() {
    const p = state.profile;
    if (!p) { quota.replaceChildren(); return; }
    quota.replaceChildren(creditsMeter(p, "compact"));
  }

  function renderProfileBtn() {
    if (state.loading.profile && !state.profile) {
      profileBtn.replaceChildren(
        h("span", { class: "skel skel-avatar" }),
        h("span", { class: "profile-meta grow" }, skel("70%"), skel("45%", "skel-small")));
      return;
    }
    const p = state.profile || {};
    const pic = p["Profile Picture"];
    profileBtn.replaceChildren(
      pic ? h("img", { class: "avatar-img", src: pic, alt: "", onerror: refreshAvatar }) : h("span", { class: "avatar-img initials" }, (p.Name || "?").slice(0, 1).toUpperCase()),
      h("span", { class: "profile-meta" }, h("strong", {}, p.Name || "Account"), h("small", {}, planName(p))),
      streakBadge() || "");
  }

  // Flame + N next to the account; a dot means a lost streak can be restored.
  let litBefore = null;
  function streakBadge() {
    const s = state.streak;
    if (!s || (!s.streak && !s.canResume)) return null;
    // Grey until today's message extends the streak; it lights up (with a pop) once it does.
    const justLit = s.doneToday && litBefore === false;
    litBefore = s.doneToday;
    return h("span", {
      class: `streak-badge${s.doneToday ? "" : " out"}${justLit ? " lit" : ""}`,
      title: s.canResume ? `Best streak: ${s.record} days. Restore it in your account.` : `${s.streak}-day streak`,
    }, h("span", { class: "streak-badge-icon", "aria-hidden": "true" }, icon("flame")), String(s.streak), s.canResume && h("i", { class: "streak-dot", "aria-hidden": "true" }));
  }

  async function loadStreak() {
    const before = state.streak;
    try { state.streak = streakInfo(await api.streak()); } catch { /* the badge just stays hidden */ }
    renderProfileBtn();
    // The backend adds a Pro request every BONUS_DAYS days in a row: say so the moment it happens.
    const s = state.streak;
    if (before && s?.doneToday && !before.doneToday && s.streak > 0 && s.streak % BONUS_DAYS === 0) {
      toast(`${s.streak} days in a row — +1 Pro request!`, "ok");
      loadProfile();
    }
  }

  // Voice models open the TTS studio; the chat composer also refuses images for them.
  let listMode = null;   // the mode the sidebar list was drawn for
  function renderPlaceholder() {
    textarea.placeholder = VOICE_MODELS.has(state.model) ? "Text to read aloud…"
      : VIDEO_MODELS.has(state.model) ? "Describe the video you want — attach a photo to animate it…"
      : activeGpt() ? `Message ${activeGpt().gpt_name}…`
      : "Message Veora…";
  }

  function updateMode() {
    renderWebBtn();
    renderGptBar();
    renderModes();
    const mode = modeOf(state.model);
    main.classList.remove("bar-hidden");   // a studio always shows the modes
    newBtnLabel.textContent = studioLists?.[mode]?.newLabel || "New chat";
    topNewBtn.setAttribute("aria-label", newBtnLabel.textContent);
    topNewBtn.title = newBtnLabel.textContent;
    renderTitle();
    if (mode !== listMode && (studioLists?.[mode] || studioLists?.[listMode])) {
      listMode = mode;
      renderChats();
    }
    listMode = mode;
    const voice = VOICE_MODELS.has(state.model);
    const wasVoice = main.classList.contains("tts-mode");
    main.classList.toggle("tts-mode", voice);
    if (voice) {
      studio.setModel(state.model);
      if (!wasVoice) {
        studio.setGenerations(collectGenerations());
        studio.loadVoices();
      }
    } else if (wasVoice) {
      studio.stop();
      renderThread();
    }
    const video = VIDEO_MODELS.has(state.model);
    const wasVideo = main.classList.contains("video-mode");
    main.classList.toggle("video-mode", video);
    if (video) {
      videoStudio.setModel(state.model);
      if (!wasVideo) videoStudio.show();
    } else if (wasVideo) {
      videoStudio.hide();
      renderThread();
    }
    const photo = IMAGE_MODELS.has(state.model);
    const wasPhoto = main.classList.contains("photo-mode");
    main.classList.toggle("photo-mode", photo);
    if (photo) {
      photoStudio.setModel(state.model);
      if (!wasPhoto) photoStudio.show();
    } else if (wasPhoto) {
      photoStudio.hide();
      renderThread();
    }
    const music = MUSIC_MODELS.has(state.model);
    const wasMusic = main.classList.contains("music-mode");
    main.classList.toggle("music-mode", music);
    if (music) {
      musicStudio.setModel(state.model);
      if (!wasMusic) musicStudio.show();
    } else if (wasMusic) {
      musicStudio.hide();
      renderThread();
    }
    renderPlaceholder();
    attachBtn.disabled = voice;
    attachBtn.title = voice ? "Voice models don't accept files" : "Attach photos, videos or files";
    if (voice && (state.attachments.length || state.docs.length || state.video)) {
      state.attachments = [];
      state.docs = [];
      state.video = null;
      renderPreviews();
    }
  }

  function autosize() {
    textarea.style.height = "auto";
    textarea.style.height = Math.min(textarea.scrollHeight, 220) + "px";
    composer.classList.toggle("has-text", Boolean(textarea.value.trim()));
  }

  function setSending(value) {
    state.sending = value;
    sendBtn.disabled = value;
    composer.classList.toggle("busy", value);
  }

  // ---------- data ----------
  // The avatar link expires like every file; fetch the profile again once if it fails to load.
  let avatarRefreshed = false;
  function refreshAvatar() {
    if (avatarRefreshed) return;
    avatarRefreshed = true;
    loadProfile();
  }

  let studiosPrefetched = false;
  let packsFor = null;   // "Packs Bought" the prices were last read for
  async function loadProfile() {
    try {
      state.profile = await api.profile();
    } catch (e) {
      if (e.status !== 401) toast(errorText(e));
    }
    // Today's pack prices (sale, newcomer price); a purchase ends the newcomer price, so re-read then.
    if (state.profile && packsFor !== (state.profile["Packs Bought"] ?? 0)) {
      packsFor = state.profile["Packs Bought"] ?? 0;
      refreshPacks(true);
    }
    state.loading.profile = false;
    picker.refresh();
    // Once per session, a moment after the chat is up: fill the studios so switching modes is instant.
    if (state.profile && !studiosPrefetched) {
      studiosPrefetched = true;
      setTimeout(() => { photoStudio.prefetch(); videoStudio.prefetch(); musicStudio.prefetch(); }, 1500);
    }
    // A free account still set to a PLUS model (e.g. after the plan ended) goes back to Auto.
    if (isLockedModel(state.model)) {
      onModelChange("auto").catch(() => {});
    }
    if (state.profile) {
      const perks = hasPerks(state.profile);
      cachePerks(perks);
      applyAppearance(loadPrefs(), perks);
    }
    renderProfileBtn();
    renderQuota();
    renderWebBtn();
    finishBoot();
    if (state.profile) loadStreak();
    studio.setCredits(state.profile?.["Nano Requests"] ?? null);
    if (state.profile) studio.setPlan(state.profile);
    videoStudio.setCredits(state.profile?.["Video Credits"] ?? null);
    if (state.profile) videoStudio.setPlan(state.profile);
    musicStudio.setCredits(state.profile?.["Nano Requests"] ?? null);
    if (state.profile) musicStudio.setPlan(state.profile);
    photoStudio.setCredits(state.profile?.["Nano Requests"] ?? null);
    if (state.profile) photoStudio.setPlan(state.profile);
    if (!state.messages.length) renderThread();
  }

  let welcomeChecked = false;
  async function loadChats() {
    try {
      const data = (await api.chats()) || {};
      state.chats = Object.entries(data);
      saveChatsCache();
    } catch (e) {
      toast(errorText(e));
    }
    // A brand-new account (no chats yet) gets the welcome tour once.
    if (!welcomeChecked) {
      welcomeChecked = true;
      let seen = true;
      try { seen = Boolean(localStorage.getItem(WELCOMED_KEY)); localStorage.setItem(WELCOMED_KEY, "1"); } catch { /* ignore */ }
      if (!seen && !state.chats.length) setTimeout(openWelcome, 500);
    }
    state.loading.chats = false;
    renderChats();
    renderTitle();
    finishBoot();
  }

  async function loadModel() {
    try {
      const { model_name } = await api.getModel();
      // A mode picked while this was loading wins over the saved model.
      if (!modelSeq) {
        if (model_name) state.model = confirmedModel = model_name;
        updateMode();
      }
    } catch {
      // Needs X-API-KEY; without it we just keep the default.
    }
    picker.setValue(state.model);
    picker.el.classList.remove("is-loading");
    if (isLockedModel(state.model)) {
      onModelChange("auto").catch(() => {});
    }
  }

  // Model changes reach the server one at a time and only the latest choice counts: quick clicks
  // through the modes collapse into one request, and a late answer for an older choice never
  // pulls the screen back to a studio the user already left.
  async function onModelChange(id) {
    const seq = ++modelSeq;
    const run = modelQueue.then(async () => {
      if (seq !== modelSeq) return false;   // a newer choice came in while waiting: skip this one
      // A custom GPT that is on stays on: it now answers with the newly picked model.
      await api.changeModel(id);
      confirmedModel = id;
      return true;
    });
    modelQueue = run.catch(() => {});
    try {
      const sent = await run;
      if (!sent || seq !== modelSeq) return;
      state.model = id;
      picker.setValue(id);
      modeModels[modeOf(id)] = id;
      try { localStorage.setItem(MODE_MODELS_KEY, JSON.stringify(modeModels)); } catch { /* ignore */ }
      updateMode();
    } catch (e) {
      if (seq !== modelSeq) return;   // the user has already moved on; nothing to undo
      toast(errorText(e));
      if (String(e.message).includes("Upgrade required")) openPlans(state.profile);
      throw e;
    }
  }

  async function openChat(id) {
    toggleSidebar(false);
    state.chatId = id;
    renderChats();
    renderTitle();
    thread.replaceChildren(threadSkeleton());
    try {
      const data = await api.messages(id);
      if (state.chatId !== id) return;
      state.messages = (data?.result || []).flatMap(fromHistory);
    } catch (e) {
      state.messages = [];
      toast(errorText(e));
    }
    renderThread();
    // Replay the fade-in for the freshly opened chat.
    thread.classList.remove("thread-in");
    void thread.offsetWidth;
    thread.classList.add("thread-in");
    // Only once: left on, every message drawn later (each frame of a typed answer) would replay the fade.
    clearTimeout(threadInTimer);
    threadInTimer = setTimeout(() => thread.classList.remove("thread-in"), 700);
    if (VOICE_MODELS.has(state.model)) studio.setGenerations(collectGenerations());
    watchPendingVideos(id);
  }

  // ---------- video ----------
  // Placeholder while a video renders: a 9:16 frame with a shimmer and an elapsed-time counter.
  function videoGeneratingCard(m) {
    const time = h("span", { class: "vg-time" });
    const tick = () => {
      if (!m.videoTask) { time.textContent = ""; return; }
      const sec = Math.floor((Date.now() - m.videoTask.started) / 1000);
      time.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
    };
    tick();
    const timer = setInterval(() => (time.isConnected ? tick() : clearInterval(timer)), 1000);
    return h("div", { class: "video-gen", role: "status" },
      h("div", { class: "vg-frame", "aria-hidden": "true" }, h("span", { class: "vg-icon" }, icon("film"))),
      h("div", { class: "vg-text" },
        h("strong", {}, "Generating your video"),
        h("span", { class: "muted small" }, "Usually takes 1–3 minutes. You can keep chatting — it will appear here."),
        time));
  }

  // Polls a job started in this session until the clip is ready (or fails / times out).
  async function pollVideo(reply) {
    const { task_id, message_id, started } = reply.videoTask;
    while (reply.videoTask && Date.now() - started < 16 * 60 * 1000) {
      await new Promise((r) => setTimeout(r, 5000));
      let res;
      try { res = await api.videoStatus(task_id, message_id); } catch { continue; }
      if (res?.status === "completed" && res.url) {
        reply.videoTask = null;
        reply.video = res.url;
      } else if (res?.status === "failed" || res?.message === "error") {
        reply.videoTask = null;
        reply.error = "The video couldn't be generated. Your video credit was refunded — please try again.";
      } else {
        continue;
      }
      reply.arrived = true;
      rerenderMessage(reply);
      loadProfile();
      return;
    }
  }

  // History shows unfinished videos without a job id: re-read the chat until they resolve.
  async function watchPendingVideos(chatId) {
    const started = Date.now();
    while (state.chatId === chatId && state.messages.some((m) => m.videoPending) && Date.now() - started < 16 * 60 * 1000) {
      await new Promise((r) => setTimeout(r, 10000));
      if (state.chatId !== chatId) return;
      try {
        const data = await api.messages(chatId);
        const fresh = (data?.result || []).flatMap(fromHistory);
        if (state.chatId !== chatId) return;
        if (fresh.filter((m) => m.videoPending).length < state.messages.filter((m) => m.videoPending).length) {
          state.messages = fresh;
          renderThread();
        }
      } catch { /* try again on the next tick */ }
    }
  }

  function newChat() {
    toggleSidebar(false);
    state.chatId = null;
    state.messages = [];
    renderChats();
    renderTitle();
    renderThread();
    if (VOICE_MODELS.has(state.model)) {
      studio.setGenerations([]);
      studio.focus();
    } else if (VIDEO_MODELS.has(state.model)) {
      videoStudio.focus();
    } else if (MUSIC_MODELS.has(state.model)) {
      musicStudio.focus();
    } else if (IMAGE_MODELS.has(state.model)) {
      photoStudio.focus();
    } else {
      textarea.focus();
    }
  }

  // ---------- folders ----------
  async function loadFolders() {
    try {
      const res = await api.folders();
      state.folders = res?.result || [];
      const lists = await Promise.all(state.folders.map((f) =>
        api.folderChats(f.folder_id).then((r) => r?.result || []).catch(() => [])));
      state.folderOf = new Map();
      state.folders.forEach((f, i) => lists[i].forEach((chatId) => state.folderOf.set(chatId, f.folder_id)));
      saveChatsCache();
    } catch (e) {
      if (e.status !== 401) toast(errorText(e));
    }
    state.loading.folders = false;
    renderChats();
    finishBoot();
  }

  function saveExpanded() {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify([...state.expanded]));
  }

  function toggleFolder(id) {
    state.expanded.has(id) ? state.expanded.delete(id) : state.expanded.add(id);
    saveExpanded();
    renderChats();
  }

  // Folder endpoints answer {"messsage": "error"} (sic) when the folder isn't the user's.
  function checkFolderResult(res) {
    if (res?.message === "error" || res?.messsage === "error") throw new Error("This folder is not available.");
  }

  async function newFolder(presetName) {
    const name = presetName ?? await promptModal("New folder", { placeholder: "Folder name", confirm: "Create" });
    if (!name) return null;
    try {
      const { folder_id } = await api.createFolder(name);
      state.folders.push({ folder_id, folder_name: name, tags: [] });
      state.expanded.add(folder_id);
      saveExpanded();
      renderChats();
      return folder_id;
    } catch (e) {
      toast(errorText(e));
      return null;
    }
  }

  async function moveChat(chatId, folderId) {
    if ((state.folderOf.get(chatId) || "") === folderId) return;
    try {
      checkFolderResult(await api.moveChat(chatId, folderId));
      if (folderId) {
        state.folderOf.set(chatId, folderId);
        state.expanded.add(folderId);
        saveExpanded();
      } else {
        state.folderOf.delete(chatId);
      }
      renderChats();
    } catch (e) { toast(errorText(e)); }
  }

  async function moveChatDialog(chatId) {
    const choice = await moveToFolderModal(state.folders, state.folderOf.get(chatId) || "");
    if (!choice) return;
    const target = choice.newName ? await newFolder(choice.newName) : choice.folderId;
    if (target != null) moveChat(chatId, target);
  }

  async function renameFolder(f) {
    const name = await promptModal("Rename folder", { value: f.folder_name });
    if (!name || name === f.folder_name) return;
    try {
      checkFolderResult(await api.renameFolder(f.folder_id, name));
      f.folder_name = name;
      renderChats();
    } catch (e) { toast(errorText(e)); }
  }

  async function editTags(f) {
    await tagsModal(f, {
      onAdd: async (tag) => {
        checkFolderResult(await api.addFolderTag(f.folder_id, tag));
        f.tags = [...(f.tags || []), tag];
      },
      onRemove: async (tag) => {
        checkFolderResult(await api.removeFolderTag(f.folder_id, tag));
        f.tags = (f.tags || []).filter((t) => t !== tag);
      },
    });
    renderChats();
  }

  async function removeFolder(f) {
    const ok = await confirmModal("Delete folder?", `“${f.folder_name}” will be deleted. Its chats stay in your chat list.`);
    if (!ok) return;
    const block = chatList.querySelector(`.folder[data-folder="${CSS.escape(f.folder_id)}"]`);
    block?.classList.add("removing");
    try {
      checkFolderResult(await api.deleteFolder(f.folder_id));
      await collapseOut(block);
      state.folders = state.folders.filter((x) => x.folder_id !== f.folder_id);
      const freed = [];
      for (const [chatId, folderId] of state.folderOf) if (folderId === f.folder_id) { state.folderOf.delete(chatId); freed.push(chatId); }
      markArrived(freed);
      state.expanded.delete(f.folder_id);
      saveExpanded();
      renderChats();
    } catch (e) {
      block?.classList.remove("removing");
      shake(block?.querySelector(".folder-item"));
      toast(errorText(e));
    }
  }

  async function rename(id, current) {
    const name = await promptModal("Rename chat", { value: current });
    if (!name) return;
    try {
      await api.renameChat(id, name);
      await loadChats();
    } catch (e) { toast(errorText(e)); }
  }

  async function togglePin(id, value) {
    try {
      await api.pinChat(id, value);
      value ? state.pinned.add(id) : state.pinned.delete(id);
      localStorage.setItem(PINNED_KEY, JSON.stringify([...state.pinned]));
      await loadChats();
    } catch (e) { toast(errorText(e)); }
  }

  async function remove(id) {
    const ok = await confirmModal("Delete chat?", "This chat and all its messages and images will be permanently deleted.");
    if (!ok) return;
    const row = chatList.querySelector(`.chat-item[data-chat="${CSS.escape(id)}"]`);
    row?.classList.add("removing");
    const open = state.chatId === id;
    if (open) main.classList.add("chat-leaving");
    try {
      await api.deleteChat(id);
      state.pinned.delete(id);
      state.folderOf.delete(id);
      localStorage.setItem(PINNED_KEY, JSON.stringify([...state.pinned]));
      // The row folds away while the open chat fades out; then the list is rebuilt without it.
      await Promise.all([collapseOut(row), open && wait(180)]);
      state.chats = state.chats.filter(([cid]) => cid !== id);
      if (open) newChat(); else renderChats();
      main.classList.remove("chat-leaving");
      toast("Chat deleted", "ok");
      loadChats();
    } catch (e) {
      row?.classList.remove("removing");
      main.classList.remove("chat-leaving");
      shake(row);
      toast(errorText(e));
    }
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Folds a sidebar row to zero height (slide left + fade), resolving when it's done.
  function collapseOut(el) {
    if (!el?.isConnected || reducedMotion()) return Promise.resolve();
    el.style.height = `${el.offsetHeight}px`;
    el.getBoundingClientRect();   // commit the start height before transitioning
    el.classList.add("collapsing");
    el.style.height = "0px";
    return new Promise((resolve) => {
      const done = () => { clearTimeout(t); el.removeEventListener("transitionend", onEnd); resolve(); };
      const onEnd = (e) => { if (e.target === el && e.propertyName === "height") done(); };
      const t = setTimeout(done, 450);
      el.addEventListener("transitionend", onEnd);
    });
  }

  function shake(el) {
    if (!el || reducedMotion()) return;
    el.classList.remove("shake");
    el.getBoundingClientRect();
    el.classList.add("shake");
    el.addEventListener("animationend", () => el.classList.remove("shake"), { once: true });
  }

  // Chats that just landed back in the main list (e.g. their folder was deleted) pop in once.
  function markArrived(ids) {
    ids.forEach((id) => arrived.add(id));
    setTimeout(() => ids.forEach((id) => arrived.delete(id)), 600);
  }

  async function addFiles(files) {
    if (VOICE_MODELS.has(state.model)) {
      if (files.length) toast("Voice models don't accept files. Pick another model to send photos or documents.");
      return;
    }
    for (const original of files) {
      if (isVideoFile(original)) {
        // A video goes on its own: models watch one clip per message, without photos or documents.
        if (IMAGE_MODELS.has(state.model) || VIDEO_MODELS.has(state.model) || MUSIC_MODELS.has(state.model)) { toast("Videos work with chat models. Pick a chat model or Auto."); continue; }
        if (original.size > MAX_VIDEO_SIZE) { toast(`${original.name} is larger than 20 MB`); continue; }
        const seconds = await videoSeconds(original);
        if (seconds && seconds > MAX_VIDEO_SECONDS) { toast("The video is longer than 3 minutes. Trim it and try again."); continue; }
        if (state.attachments.length || state.docs.length) toast("A video is sent on its own, so the photos and files were removed.", "info");
        state.attachments = [];
        state.docs = [];
        state.video = original;
        continue;
      }
      if (state.video) { toast("Send the video on its own, then the other files.", "info"); continue; }
      if (isDocFile(original)) {
        if (original.size > MAX_DOC_SIZE) { toast(`${original.name} is larger than 10 MB`); continue; }
        if (state.docs.length >= MAX_DOCS) { toast(`You can attach up to ${MAX_DOCS} files.`, "info"); break; }
        state.docs.push(original);
        continue;
      }
      if (!isImageFile(original)) { toast(`${original.name}: this file type isn't supported`); continue; }
      // Big photos are scaled down to JPEG first, so a 12 MB phone photo still fits the 5 MB limit.
      const f = await prepareImage(original);
      if (f.size > MAX_IMAGE_SIZE) { toast(`${f.name} is larger than 5 MB`); continue; }
      const maxImages = Object.entries(PLAN_PHOTOS).find(([plan]) => state.profile?.[plan])?.[1] ?? 1;
      if (state.attachments.length >= maxImages) {
        toast(maxImages === 1 ? "Free plan: 1 photo per message. Upgrade to send up to 5." : `You can attach up to ${maxImages} photos.`, "info");
        break;
      }
      state.attachments.push(f);
    }
    renderPreviews();
    textarea.focus();
  }

  async function send() {
    const text = textarea.value.trim();
    const files = [...state.attachments];
    const docs = [...state.docs];
    const video = state.video;
    if (state.sending || (!text && !files.length && !docs.length && !video)) return;
    // Moving on without picking keeps the answer that is already in the chat.
    for (const m of state.messages) if (m.compare?.ready && !m.compare.resolved) pickCompare(m, null);

    setSending(true);
    const knownChats = new Set(state.chats.map(([id]) => id));
    const userMsg = { role: "user", text, images: files.map((f) => URL.createObjectURL(f)), videos: video ? [URL.createObjectURL(video)] : [], files: docs.map((f) => f.name), fresh: true };
    const reply = {
      role: "assistant", pending: true, fresh: true, ask: { text, files },
      pendingLabel: video ? "Watching your video"
        : VIDEO_MODELS.has(state.model) ? "Starting your video"
        : docs.length ? "Reading your files"
        : files.length ? "Looking at your images"
        : IMAGE_MODELS.has(state.model) ? "Creating your image"
        : webSearch && canWebSearch() ? "Searching the web" : "Thinking",
    };
    state.messages.push(userMsg, reply);
    textarea.value = "";
    autosize();
    state.attachments = [];
    state.docs = [];
    state.video = null;
    renderPreviews();
    renderThread();

    // Text answers are printed as the model writes them; web search sends its sources at the end, so it waits.
    const streaming = !video && !files.length && !(webSearch && canWebSearch());
    let res = null;
    try {
      // Documents are read into text first; the answer request carries that text.
      const read = docs.length ? (await api.readFiles(docs)).files : null;
      res = video
        ? await api.askVideo(state.chatId, text, video)
        : files.length
        ? await api.askPhoto(state.chatId, text, files, webSearch && canWebSearch(), read)
        : streaming
        ? await api.askTextStream(state.chatId, text, read, (piece) => {
          reply.full = (reply.full || "") + piece;
          reply.pending = false;
          reply.streaming = true;
          typeOut(reply);
        }, (ev) => onCompareEvent(reply, ev))
        : await api.askText(state.chatId, text, null, null, webSearch && canWebSearch(), read);
      if (reply.full) await typed(reply);   // let the typing catch up before the answer is finished
      if (res?.streamed && res.compare && reply.compare) {
        reply.compare.ready = true;
        reply.compare.default = res.default;
        reply.model = res.model;
      } else if (res?.streamed) reply.model = res.model || (state.model === "auto" ? null : state.model);
      else applyReply(reply, res);
      setTimeout(offerInstall, 1500);
    } catch (e) {
      if (reply.full) { reply.typingStop = true; reply.text = reply.full; }
      reply.error = errorText(e);
      // Out of Pro requests: the cheapest way on is a pack, right here.
      if (/No premium requests|Upgrade required/.test(e?.message || "")) openOffer(state.profile, "pro");
      else if (/No video credits/.test(e?.message || "")) openOffer(state.profile, "video");
    }
    // Asked the chat for a video: point to the studio (the server already did if Auto chose a video model).
    if (!reply.studioHint && !reply.videoTask && !video && VIDEO_INTENT.test(text) && !NOT_VIDEO_INTENT.test(text)) reply.studioHint = "video";
    // A streamed answer is already on screen; only the others reveal their blocks.
    reply.arrived = !reply.streaming;
    reply.streaming = false;
    reply.pending = false;
    renderThread();
    setSending(false);
    await afterSend(knownChats);
  }

  // Videos live in the video studio: one tap takes the request (and its photo) there.
  function studioHintCard(m) {
    const redirect = m.studioHint === "redirect";
    return h("div", { class: `studio-hint${redirect ? " is-redirect" : ""}` },
      h("span", { class: "studio-hint-icon", "aria-hidden": "true" }, icon("film")),
      h("div", { class: "studio-hint-text" },
        h("strong", {}, redirect ? "Videos are made in the video studio" : "Want a real video?"),
        h("span", {}, "There you choose the format (9:16 for TikTok and Reels), the length and the sound, and all your clips stay in one place.")),
      h("button", { class: `btn ${redirect ? "primary" : ""}`, type: "button", onclick: () => openInVideoStudio(m) }, icon("film"), "Open in video studio"));
  }

  async function openInVideoStudio(m) {
    const mode = MODES.find((x) => x.id === "video");
    await switchMode(mode);
    if (modeOf(state.model) !== "video") return;   // locked: the offer opened instead
    const photo = m.ask?.files?.find((f) => isImageFile(f));
    if (photo) await videoStudio.setStartFrame(photo);
    videoStudio.setPrompt(m.ask?.text || "");
  }

  // ---------- home screen ----------
  // "Bring a photo to life" asks for the photo first (the picker has to open inside the click),
  // then the video studio opens with it as the first frame and a prompt to start from.
  const animateInput = h("input", { type: "file", accept: "image/*,.heic,.heif", hidden: true,
    onchange: async () => {
      const file = animateInput.files[0];
      animateInput.value = "";
      if (!file) return;
      await videoStudio.setStartFrame(file);
      videoStudio.setPrompt(lang === "ru" ? ANIMATE_PROMPT.ru : ANIMATE_PROMPT.en);
      toast("Photo added as the first frame. Change the text if you like and tap Generate.", "info");
    } });
  main.append(animateInput);

  function openHomeCard(card) {
    if (card.id === "chat") { textarea.focus(); return; }
    const mode = MODES.find((m) => m.id === card.mode);
    if (card.id === "animate") {
      // A locked mode opens the offer instead; then there's no point asking for a photo.
      if (isLockedModel(modeModel(mode))) { switchMode(mode); return; }
      switchMode(mode);
      animateInput.click();
      return;
    }
    switchMode(mode).then(() => {
      if (modeOf(state.model) === card.mode) studioLists[card.mode]?.studio.focus();
    });
  }

  // ---------- welcome tour ----------
  // Opens the example's mode with its prompt filled in (chat: in the composer).
  async function tryExample(item) {
    const example = lang === "ru" ? item.ru : item.en;
    if (item.mode === "chat") {
      await switchMode(MODES[0]);
      textarea.value = example;
      autosize();
      textarea.focus();
      textarea.setSelectionRange(example.length, example.length);
      return;
    }
    await switchMode(MODES.find((m) => m.id === item.mode));
    const studios = { photo: photoStudio, video: videoStudio, music: musicStudio };
    if (modeOf(state.model) !== item.mode) return;
    studios[item.mode].setPrompt(example);
    if (item.hint) toast(item.hint, "info");
  }

  function openWelcome() {
    return modal("Welcome to Veora", (close) => h("div", { class: "welcome-tour" },
      h("p", { class: "muted" }, "Here's what you can do. Tap a card to try it right away."),
      h("div", { class: "welcome-cards" }, WELCOME_TRIES.map((tryIt) => h("button", {
        class: "welcome-card", type: "button",
        onclick: () => { close(); tryExample(tryIt); },
      }, h("span", { class: "welcome-card-icon" }, icon(tryIt.icon)),
        h("strong", {}, tryIt.title),
        h("small", {}, tryIt.text)))),
      h("p", { class: "welcome-free" }, isPaid()
        ? "Your plan unlocks every model and studio. Switch modes at the top any time."
        : "Free plan: 25 credits a day for chat, a free Pro request every day for an image or a song, and one free video."),
      h("div", { class: "row end" }, h("button", { class: "btn primary", type: "button", onclick: () => close() }, "Start"))), { wide: true });
  }

  // Redraws only the answer being streamed, at most once a frame, and keeps the view pinned to the bottom.
  let streamFrame = 0;
  let threadInTimer = 0;
  function renderStreaming(m) {
    if (streamFrame) return;
    streamFrame = requestAnimationFrame(() => {
      streamFrame = 0;
      paintStreaming(m);
    });
  }
  function paintStreaming(m) {
    const el = thread.children[state.messages.indexOf(m)];
    if (!el) return;   // another chat is open now
    const atBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
    thread.classList.remove("thread-in");
    // Three answers are updated in place, so a swipe between them on a phone isn't reset.
    if (m.compare && updateCompare(m)) { /* done */ }
    else {
      // While typing only the text block changes: the message itself stays put, nothing re-animates.
      const md = el === m.el && el.classList.contains("streaming") && !m.compare && el.querySelector(".msg-body > .md");
      if (md) morphBlocks(md, markdown(steadyMarkdown(m.text)));
      else el.replaceWith(renderMessage(m));
    }
    if (atBottom) scroller.scrollTop = scroller.scrollHeight;
  }

  // Typing: models send text in uneven bursts (a word, then half a paragraph). The answer is shown at an
  // even pace instead, a few letters a frame, speeding up when it falls behind so it never lags much.
  function typeOut(m) {
    if (m.typing) return;
    m.typing = true;
    const step = () => {
      const full = m.full || "";
      const shown = (m.text || "").length;
      const backlog = full.length - shown;
      if (backlog <= 0 || m.typingStop) {
        m.typing = false;
        const done = m.onTyped;
        m.onTyped = null;
        done?.();
        return;
      }
      let end = shown + Math.max(2, Math.ceil(backlog / 16));
      if (end < full.length && /[\uDC00-\uDFFF]/.test(full[end])) end += 1;   // don't split an emoji
      m.text = full.slice(0, end);
      paintStreaming(m);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function typed(m) {
    if (!m.typing) return Promise.resolve();
    // A tab in the background doesn't animate: show the whole answer at once.
    if (document.hidden) { m.typingStop = true; m.text = m.full; m.typing = false; return Promise.resolve(); }
    return new Promise((resolve) => { m.onTyped = resolve; });
  }

  // ---------- compare answers ----------
  function onCompareEvent(m, ev) {
    if (ev.compare && !m.compare) {
      m.compare = { id: ev.compare, slots: Array.from({ length: ev.slots || 3 }, () => ({ text: "", done: false, error: false })),
        ready: false, default: null, models: null, picked: null, resolved: false, busy: false };
      m.pending = false;
      m.streaming = true;
      renderStreaming(m);
      return;
    }
    const s = m.compare?.slots[ev.slot];
    if (!s) return;
    if (ev.delta) s.text += ev.delta;
    else if (ev.done) s.done = true;
    else if (ev.error) s.error = true;
    renderStreaming(m);
  }

  // slot null: keep the answer already stored (the user's model), just reveal the names.
  async function pickCompare(m, slot) {
    const c = m.compare;
    if (!c || c.busy || c.resolved) return;
    c.busy = true;
    updateCompare(m);
    let res = null;
    try { res = await api.comparePick(c.id, slot); } catch (e) {
      if (slot !== null && e?.status !== 404) { c.busy = false; updateCompare(m); toast(errorText(e)); return; }
    }
    const kept = res && slot !== null ? slot : c.default ?? c.slots.findIndex((x) => x.text);
    c.models = res?.models || null;
    c.picked = res ? slot : null;
    c.resolved = true;
    c.busy = false;
    m.text = c.slots[kept]?.text || "";
    if (res?.model) m.model = res.model;
    const el = thread.children[state.messages.indexOf(m)];
    if (el) el.replaceWith(renderMessage(m));
  }

  // Studio "Generate speech": a voice-model /ask_text call stored in the open chat.
  async function generateSpeech(text, voiceId = null, voiceModel = null) {
    const knownChats = new Set(state.chats.map(([id]) => id));
    const res = await api.askText(state.chatId, text, voiceId, voiceModel);
    if (!res?.audio) {
      throw new Error(res?.message === "error" ? "This chat is not available." : "Unexpected response from server.");
    }
    state.messages.push({ role: "user", text }, { role: "assistant", audio: res.audio, model: voiceId ? "custom:custom" : state.model });
    afterSend(knownChats);
    return res.audio;
  }

  // Generations for the studio: every audio reply paired with the text before it.
  function collectGenerations() {
    const out = [];
    state.messages.forEach((m, i) => {
      if (m.role === "assistant" && m.audio) {
        const prev = state.messages[i - 1];
        out.push({ url: m.audio, text: prev?.role === "user" ? prev.text : "", model: m.model || state.model });
      }
    });
    return out;
  }

  async function afterSend(knownChats) {
    // The backend doesn't return the id of a newly created chat; find it by diffing the list.
    await loadChats();
    if (!state.chatId) {
      const created = state.chats.find(([id]) => !knownChats.has(id));
      if (created) {
        state.chatId = created[0];
        renderChats();
        renderTitle();
      }
    }
    loadProfile();
  }

  function applyReply(reply, res) {
    // /ask_video may answer with another model than the picked one (not every model watches video).
    reply.model = res?.model || (state.model === "auto" ? null : state.model);
    if (!res || typeof res !== "object") { reply.error = "Empty response from server."; return; }
    if (res.audio) reply.audio = res.audio;
    else if (res.image) reply.image = res.image;
    else if (res.open_studio === "video") reply.studioHint = "redirect";
    else if (res.video_task_id) {
      reply.videoTask = { task_id: res.video_task_id, message_id: res.message_id, started: Date.now() };
      pollVideo(reply);
    }
    else if (res.message === "error") reply.error = "This chat is not available.";
    else if (res.message === "None") reply.error = "Account not found. Try signing in again.";
    else if (typeof res.message === "string") reply.text = res.message;
    else reply.error = "Unexpected response from server.";
  }

  // ---------- boot ----------
  applyAppearance(loadPrefs(), cachedPerks());
  picker.el.classList.add("is-loading");
  renderChats();
  renderTitle();
  renderThread();
  renderProfileBtn();
  loadProfile();
  loadChats();
  loadFolders();
  loadGpts();
  loadModel();
  textarea.focus();
  // The home banner shows today's offer once the prices are in.
  addEventListener("veora:packs", () => { if (!state.messages.length) renderThread(); });
  // "Finish your purchase" from the reminder email: ?buy=<pack> opens that pack's offer.
  const buyParam = new URLSearchParams(location.search).get("buy");
  if (buyParam) {
    const url = new URL(location.href);
    url.searchParams.delete("buy");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
    const pack = PACKS.find((p) => p.id === buyParam);
    if (pack) openOffer(state.profile, pack.video ? "video" : "pro");
  }
  // Back from Stripe Checkout / Customer Portal.
  handleBillingReturn({
    reloadProfile: loadProfile,
    hasPlan: () => ["Starter", "Basic", "Plus", "Premium", "Max", "Elite"].some((k) => state.profile?.[k]),
    packsBought: () => state.profile?.["Packs Bought"] ?? 0,
  });
}

export function fromHistory(m) {
  const out = [];
  if (m.message || m.image_message?.length) {
    const attached = m.image_message || [];
    out.push({ role: "user", text: m.message && m.message !== "None" ? m.message : "",
      images: attached.filter((url) => !isVideoUrl(url)), videos: attached.filter(isVideoUrl) });
  }
  const reply = { role: "assistant", model: m.model };
  if (m.response) reply.text = m.response.replace(/^\u26a0\ufe0f?\s*/, "");
  if (m.image_response) {
    if (/\.mp4(\?|$)/i.test(m.image_response)) reply.video = m.image_response;
    else if (/\.(mp3|wav)(\?|$)/i.test(m.image_response)) reply.audio = m.image_response;
    else reply.image = m.image_response;
  }
  // Only video jobs leave a reply without text or media while they run.
  if (!m.response && !m.image_response && (VIDEO_MODELS.has(m.model) || /veo|video|seedance/i.test(m.model || ""))) reply.videoPending = true;
  out.push(reply);
  return out;
}

// "google/gemini-3.8-flash-tts:kore" -> "Kore voice"; own voices -> "Voice clone"
// (the message header above already says "Your voice").
export function voiceLabel(model) {
  if (!model) return "Voice";
  if (model.endsWith(":custom")) return "Voice clone";
  const voice = model.includes(":") ? model.split(":").pop() : "";
  return voice ? `${voice.charAt(0).toUpperCase()}${voice.slice(1)} voice` : "Voice";
}

export function planName(p) {
  if (!p) return "";
  const plans = ["Elite", "Max", "Premium", "Plus", "Basic", "Starter"];
  return plans.find((k) => p[k]) ? `${plans.find((k) => p[k])} plan` : "Free plan";
}
