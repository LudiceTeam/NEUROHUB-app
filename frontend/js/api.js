import { config } from "./config.js";

const KEYS = { access: "veora_access", refresh: "veora_refresh", device: "veora_device_id" };

export const tokens = {
  get access() { return localStorage.getItem(KEYS.access); },
  get refresh() { return localStorage.getItem(KEYS.refresh); },
  set({ access_token, refresh_token }) {
    localStorage.setItem(KEYS.access, access_token);
    localStorage.setItem(KEYS.refresh, refresh_token);
  },
  clear() {
    localStorage.removeItem(KEYS.access);
    localStorage.removeItem(KEYS.refresh);
  },
};

export function deviceId() {
  let id = localStorage.getItem(KEYS.device);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(KEYS.device, id);
  }
  return id;
}

export function deviceName() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome"
    : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows"
    : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "";
  return `Web · ${browser}${os ? ` on ${os}` : ""}`;
}

export class ApiError extends Error {
  constructor(status, detail) {
    // HTTP/2 responses have no statusText, so an empty or non-JSON error body needs a fallback.
    super(typeof detail === "string" && detail ? detail : `Request failed (${status})`);
    this.status = status;
    this.detail = detail;
  }
}

let onLogout = () => {};
export function setOnLogout(fn) { onLogout = fn; }

// Every endpoint answers a banned account with 403 "Access denied"; the app swaps to the ban screen.
let onBanned = () => {};
export function setOnBanned(fn) { onBanned = fn; }

async function raw(path, { method = "GET", body, form, auth = true, apiKey = false } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && tokens.access) headers.Authorization = `Bearer ${tokens.access}`;
  if (apiKey && config.API_KEY) headers["X-API-KEY"] = config.API_KEY;

  const res = await fetch(config.API_BASE + path, {
    method,
    headers,
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });

  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }

  if (!res.ok) throw new ApiError(res.status, data?.detail ?? data?.error ?? res.statusText);
  return data;
}

let refreshing = null;
function refreshTokens() {
  refreshing ??= raw("/refresh", {
    method: "POST",
    body: { refresh_token: tokens.refresh },
    auth: false,
    apiKey: true,
  })
    .then((data) => tokens.set(data))
    .finally(() => { refreshing = null; });
  return refreshing;
}

async function request(path, opts = {}) {
  try {
    return await raw(path, opts);
  } catch (e) {
    if (e instanceof ApiError && e.status === 403 && e.message === "Access denied") onBanned();
    // Only a rejected access token should trigger a refresh; a 401 for a missing
    // X-API-KEY ("Invalid API key") says nothing about the session.
    const tokenRejected = e instanceof ApiError && e.status === 401
      && ["Token expired", "Could not validate credentials"].includes(e.message);
    if (!tokenRejected || opts.auth === false || !tokens.refresh) throw e;
    try {
      await refreshTokens();
    } catch (refreshError) {
      // Network or server trouble keeps the session; a refused refresh ends it.
      if (refreshError instanceof ApiError && refreshError.status === 401) {
        tokens.clear();
        onLogout();
      }
      throw e;
    }
    return raw(path, opts);
  }
}

const post = (path, body, extra) => request(path, { method: "POST", body, ...extra });

// A file's bytes through the API (with the session), for when the storage refuses the browser.
async function fetchBlob(path, retried = false) {
  const headers = tokens.access ? { Authorization: `Bearer ${tokens.access}` } : {};
  const res = await fetch(config.API_BASE + path, { headers });
  if (res.status === 401 && !retried && tokens.refresh) {
    await refreshTokens();
    return fetchBlob(path, true);
  }
  if (!res.ok) {
    let detail = res.statusText;
    try { detail = (await res.json()).detail || detail; } catch { /* not JSON */ }
    throw new ApiError(res.status, detail);
  }
  return res.blob();
}

// POST that may answer with server-sent events ({"delta"}…, then {"done"} or {"error"}); onDelta gets each piece.
// A JSON answer (images, voice, errors) is returned as is. Token refresh and bans work like request().
// POST that answers with server-sent events: onEvent gets every event (a JSON object).
// A plain JSON answer (e.g. a pointer to a studio) is returned as is; HTTP errors throw ApiError.
async function streamEvents(path, body, onEvent, retried = false) {
  const headers = { "Content-Type": "application/json" };
  if (tokens.access) headers.Authorization = `Bearer ${tokens.access}`;
  const res = await fetch(config.API_BASE + path, { method: "POST", headers, body: JSON.stringify(body) });
  if (!res.ok || !(res.headers.get("Content-Type") || "").includes("text/event-stream")) {
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (res.ok) return { plain: data };
    const error = new ApiError(res.status, data?.detail ?? data?.error ?? res.statusText);
    if (res.status === 403 && error.message === "Access denied") onBanned();
    const tokenRejected = res.status === 401 && ["Token expired", "Could not validate credentials"].includes(error.message);
    if (!tokenRejected || retried || !tokens.refresh) throw error;
    try { await refreshTokens(); } catch (refreshError) {
      if (refreshError instanceof ApiError && refreshError.status === 401) { tokens.clear(); onLogout(); }
      throw error;
    }
    return streamEvents(path, body, onEvent, true);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const line = buffer.slice(0, cut).replace(/^data: /, "");
      buffer = buffer.slice(cut + 2);
      if (line) onEvent(JSON.parse(line));
    }
  }
  return null;
}

// onCompare gets the events of a comparison (three answers at once): {compare, slots}, then {slot, delta|done|error}.
async function streamPost(path, body, onDelta, onCompare = null) {
  let result = null;
  const plain = await streamEvents(path, body, (event) => {
    if (event.slot !== undefined || (event.compare && !event.done)) onCompare?.(event);
    else if (event.delta) onDelta(event.delta);
    else if (event.error) throw new ApiError(400, event.error);
    else if (event.done) result = event;
  });
  if (plain) return plain.plain;
  if (!result) throw new ApiError(500, "The answer was cut off. Please try again.");
  return { streamed: true, model: result.model, compare: result.compare || null, default: result.default ?? null };
}

// Invite links (?ref=<code>): the code is kept until sign-up, where the backend rewards both friends.
const REF_KEY = "veora_ref";
export function rememberRef() {
  const ref = new URLSearchParams(location.search).get("ref");
  if (!ref) return;
  try { localStorage.setItem(REF_KEY, ref.slice(0, 32)); } catch { /* private mode */ }
  const url = new URL(location.href);
  url.searchParams.delete("ref");
  history.replaceState(null, "", url.pathname + url.search + url.hash);
}
function savedRef() {
  try { return localStorage.getItem(REF_KEY) || undefined; } catch { return undefined; }
}

export const api = {
  // auth
  sendCode: (email) => post("/send/code", { email }, { auth: false }),
  checkCode: (email, code) => post("/check/code", {
    email, code: Number(code), device_id: deviceId(), device_name: deviceName(), ref: savedRef(),
  }, { auth: false }),
  googleAuth: (idToken) => post("/auth/google", {
    id_token: idToken, method: "site", device_id: deviceId(), device_name: deviceName(), ref: savedRef(),
  }, { auth: false }),

  // profile
  profile: () => request("/profile"),
  banInfo: () => request("/ban/info"),
  changeName: (new_name) => post("/change/name", { new_name }),
  changeAvatar: (file) => {
    const form = new FormData();
    form.append("avatar", file);
    return request("/change_avatar", { method: "POST", form });
  },
  streak: () => request("/streak/get", { apiKey: true }),
  resumeStreak: () => request("/streak/resume", { apiKey: true }),
  devices: () => request("/get/user/devices", { apiKey: true }),
  deleteDevice: (device_id) => post("/delete/device", { device_id }),

  // models
  getModel: () => request("/get_model_name", { apiKey: true }),
  changeModel: (model_name) => post("/change_model", { model_name }),

  // chats
  chats: () => post("/get_user_chats"),
  messages: (chat_id) => post("/get_chat_messages", { chat_id }),
  renameChat: (chat_id, new_name) => post("/chat/rename", { chat_id, new_name }),
  pinChat: (chat_id, pin_value) => post("/chat/pin", { chat_id, pin_value }),
  deleteChat: (chat_id) => post("/delete/chat", { chat_id }),

  // speech -> text (Whisper); costs one regular request. Returns { result }.
  voiceToText: (file) => {
    const form = new FormData();
    form.append("audio", file);
    return request("/voice_to_text", { method: "POST", form });
  },

  // video jobs: status is "pending" | "processing" | "completed" (+ url) | "failed"
  videoStatus: (task_id, message_id) => post("/videos/task/status", { task_id, message_id }),
  videoModels: () => request("/videos/models"),
  musicModels: () => request("/music/models"),
  imageModels: () => request("/images/models"),
  yookassaCheckout: (plan, months = 1) => post("/yookassa/checkout", { plan, months }),
  yookassaSubscription: () => request("/yookassa/subscription"),
  yookassaCancel: () => post("/yookassa/cancel", {}),
  yookassaResume: () => post("/yookassa/resume", {}),
  yookassaUnlink: () => post("/yookassa/unlink", {}),
  // One-off packs: { packs: [{ id, rub, premium, video }] }; buying one returns { payment_url }.
  packs: () => request("/packs", { auth: false }),
  // The same with this user's prices (the newcomer price in the first hours after signing up).
  packOffer: () => request("/packs/offer"),
  buyPack: (pack) => post("/yookassa/pack", { pack }),
  // { code, invited, max, reward, streak_reward_days, streak_reward }
  referral: () => request("/referral"),

  // reminder emails: settings -> { emails }
  notifySettings: () => request("/notify/settings"),
  setEmails: (on) => post("/notify/emails", { on }),
  imageList: () => request("/images/list"),
  generateImages: (form) => request("/images/generate", { method: "POST", form }),
  deleteImages: (image_id) => post("/images/delete", { image_id }),
  musicList: () => request("/music/list"),
  generateMusic: (body) => post("/music/generate", body),
  deleteMusic: (music_id) => post("/music/delete", { music_id }),
  createShare: (chat_id) => post("/share/create", { chat_id, read_only: true }),
  deleteShare: (link_id) => post("/share/delete", { link_id }),
  share: (link_id) => request(`/share/${encodeURIComponent(link_id)}`, { apiKey: true }),
  gallery: (limit = 200, offset = 0) => request(`/galery?limit=${limit}&offset=${offset}`),
  improvePrompt: (prompht, kind = "chat") => post("/prompt/improve", { prompht, kind }),
  videoList: () => request("/videos/list"),
  generateVideo: (form) => request("/videos/generate", { method: "POST", form }),
  deleteVideo: (video_id) => post("/videos/delete", { video_id }),

  // billing (Stripe)
  stripePlans: () => request("/stripe/plans", { auth: false }),
  checkout: (sub_type) => post("/stripe/create/payment", { sub_type }),
  portal: () => post("/stripe/portal"),

  // custom GPTs: get -> { result: [{ gpt_id, gpt_name, gpt_promt }], selected }
  gpts: () => request("/custom_gpt/get"),
  createGpt: (gpt_name, gpt_promt) => post("/custom_gpt/create", { gpt_name, gpt_promt }),
  updateGpt: (gpt_id, gpt_name, gpt_promt) => post("/custom_gpt/settings/change", { gpt_id, gpt_name, gpt_promt }),
  deleteGpt: (gpt_id) => request("/custom_gpt/delete", { method: "DELETE", body: { gpt_id } }),
  selectGpt: (gpt_id) => post("/custom_gpt/select", { gpt_id }),
  unselectGpt: () => post("/custom_gpt/unselect"),

  // folders
  folders: () => request("/user/folders", { apiKey: true }),
  createFolder: (folder_name, folder_tags = []) => post("/folder/create", { folder_name, folder_tags }),
  folderChats: (folder_id) => post("/folder/get/chats", { folder_id }),
  // folder_id "" takes the chat out of its folder.
  moveChat: (chat_id, folder_id) => post("/folder/add_or_delte/chat", { chat_id, folder_id }),
  renameFolder: (folder_id, name) => post("/folder/rename", { folder_id, name }),
  deleteFolder: (folder_id) => post("/folder/delete", { folder_id }),
  addFolderTag: (folder_id, tag) => post("/folder/tag/add", { folder_id, tag }),
  removeFolderTag: (folder_id, tag) => post("/folder/tag/remove", { folder_id, tag }),

  // Returns the translated text as a plain string.
  translate: (text, target_language) => post("/translate", { text, target_language }),

  // voice_id: one of the user's own voices — the text is spoken in that voice with voice_model.
  // web_search: the model searches the web first (costs extra credits).
  // files: [{ name, text }] from readFiles(): attached documents.
  askText: (chat_id, text, voice_id = null, voice_model = null, web_search = false, files = null) => post("/ask_text", {
    chat_id, request: text, ...(voice_id ? { voice_id, voice_model } : {}), ...(web_search ? { web_search } : {}),
    ...(files?.length ? { files: files.map(({ name, text: body }) => ({ name, text: body })) } : {}),
  }),
  // Like askText, but the text answer arrives piece by piece through onDelta (see streamPost).
  askTextStream: (chat_id, text, files, onDelta, onCompare) => streamPost("/ask_text", {
    chat_id, request: text, stream: true,
    ...(files?.length ? { files: files.map(({ name, text: body }) => ({ name, text: body })) } : {}),
  }, onDelta, onCompare),
  // saving files: a link that downloads under a readable name, or the bytes for the share sheet
  downloadLink: (url, name) => post("/files/download", { url, name }),
  fileBlob: (url) => fetchBlob(`/files/blob?url=${encodeURIComponent(url)}`),
  // «Clip in a minute»: a song plus video shots cut to its beat (renders into the video studio)
  clipConfig: () => request("/clip/config"),
  clipGenerate: (idea, style, instrumental) => post("/clip/generate", { idea, style, instrumental }),
  // compare answers: now and then a chat question gets three blind answers; the user keeps the best
  comparePick: (compare_id, slot) => post("/compare/pick", { compare_id, slot }),
  readFiles: (files) => {
    const form = new FormData();
    for (const f of files) form.append("files", f);
    return request("/files/read", { method: "POST", form });
  },

  // own (cloned) voices
  voices: () => request("/voices/get"),
  voiceModels: () => request("/voices/models"),
  // transcript: what is said in the sample (the backend transcribes it when missing).
  createVoice: (file, name, transcript = null) => {
    const form = new FormData();
    form.append("voice_file", file);
    form.append("name", name);
    form.append("agree", "true");
    if (transcript) form.append("transcript", transcript);
    return request("/voice/create", { method: "POST", form });
  },
  renameVoice: (voice_id, new_name) => post("/voice/rename", { voice_id, new_name }),
  deleteVoice: (voice_id) => request("/voice/delete", { method: "DELETE", body: { voice_id } }),
  // A question about one short video (MP4/MOV); the backend picks a model that can watch it.
  askVideo: (chat_id, text, video) => {
    const form = new FormData();
    if (chat_id) form.append("chat_id_form", chat_id);
    if (text) form.append("request_text", text);
    form.append("video", video);
    return request("/ask_video", { method: "POST", form });
  },
  askPhoto: (chat_id, text, files, web_search = false, docs = null) => {
    const form = new FormData();
    if (chat_id) form.append("chat_id_form", chat_id);
    if (text) form.append("request_text", text);
    if (web_search) form.append("web_search", "true");
    if (docs?.length) form.append("files_json", JSON.stringify(docs.map(({ name, text: body }) => ({ name, text: body }))));
    for (const f of files) form.append("image_list", f);
    return request("/ask_photo", { method: "POST", form });
  },
};
