/**
 * Troubleshooting recorder: keeps a short list of what went wrong and what was clicked, so a problem at the table can
 * be looked up later. It only watches. The list is a world setting, so every connected client receives it: no chat
 * text, no roll results and no web address details are stored.
 */
const ID = "diamond-dice-tavern";
const SOCKET = `module.${ID}`;
const LIMIT = 300;
const SAVE_DELAY = 3000;

/** Strip what should not be stored: query strings of web addresses, long key-like strings, markup. */
export const clean = (text) => String(text ?? "")
  .replace(/<[^>]*>/g, " ")
  .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, "$1")
  .replace(/[A-Za-z0-9_-]{40,}/g, "[removed]")
  .replace(/\s+/g, " ").trim().slice(0, 400);

/** Add an entry to the end of the list. A repeat of the newest entry only raises its count. */
export function append(list, entry, limit = LIMIT) {
  const last = list.at(-1);
  const same = last && ["user", "kind", "text", "where"].every((k) => last[k] === entry[k]);
  if (same) list[list.length - 1] = { ...last, count: (last.count ?? 1) + 1, last: entry.time };
  else list.push(entry);
  return list.slice(-limit);
}

let queue = [];
let timer = null;
let recording = false;
let lastCrash = { text: "", at: 0 };

const enabled = () => game.settings.get(ID, "recorder");
/** Exactly one client saves, so entries from several GMs cannot overwrite each other. */
const isKeeper = () => game.users.activeGM?.isSelf === true;

async function save() {
  timer = null;
  if (!queue.length || !isKeeper()) return;
  const waiting = queue;
  queue = [];
  let list = [...game.settings.get(ID, "log")];
  for (const entry of waiting) list = append(list, entry);
  await game.settings.set(ID, "log", list);
}

function keep(entry) {
  queue.push(entry);
  if (queue.length > LIMIT) queue = queue.slice(-LIMIT);
  timer ??= setTimeout(() => save().catch(() => {}), SAVE_DELAY);
}

export function record(kind, text, where = "") {
  // The recorder must never cause a fault, nor record one of its own.
  if (recording || !game.ready || !enabled()) return;
  recording = true;
  try {
    const entry = { time: new Date().toISOString(), user: game.user.name, kind, text: clean(text), where: clean(where) };
    // Foundry also prints most crashes to the console: do not record the same one twice.
    if (kind === "crash") lastCrash = { text: entry.text, at: Date.now() };
    else if (kind === "console" && Date.now() - lastCrash.at < 2000 && lastCrash.text && entry.text.includes(lastCrash.text)) return;
    if (isKeeper()) keep(entry);
    else game.socket.emit(SOCKET, entry);
  } catch { /* nothing useful to do */ } finally { recording = false; }
}

/** Only known fields of a sensible size are accepted from other clients. */
function receive(entry) {
  if (!isKeeper() || !enabled() || typeof entry !== "object" || !entry) return;
  const field = (k) => clean(entry[k]);
  keep({ time: field("time"), user: field("user"), kind: field("kind"), text: field("text"), where: field("where") });
}

const charges = (item) => (item?.system?.uses?.max ? `${item.system.uses.value}/${item.system.uses.max}` : "none");
const label = (activity) => `${activity?.item?.name} > ${activity?.name}`;
/**
 * Readable text for anything thrown or rejected. Plain objects used to show as "[object Object]" (2026-12-21):
 * now their message, name or a short list of their keys is used.
 */
export function errorText(error) {
  if (error == null) return "unknown error";
  if (typeof error !== "object") return String(error);
  const msg = error.message ?? error.error?.message ?? error.reason?.message;
  if (msg) return String(msg);
  if (typeof globalThis.Event === "function" && error instanceof Event) return `${error.type} event on ${error.target?.tagName ?? error.target?.constructor?.name ?? "page"}${error.target?.src ? ` (${error.target.src})` : ""}`;
  const name = error.constructor?.name && error.constructor.name !== "Object" ? error.constructor.name : "";
  let body = "";
  try { body = JSON.stringify(error, (k, v) => (typeof v === "object" && v !== null && k ? "{…}" : v)); } catch { /* circular */ }
  if (!body || body === "{}") body = `keys: ${Object.keys(error).slice(0, 8).join(", ") || "none"}`;
  return [name, body].filter(Boolean).join(" ");
}
const errorPlace = (error) => String(error?.stack ?? "").split("\n").slice(1, 4).join(" ");
/** Which module a stack or message points at, from its "modules/<id>/" path. */
export const packageOf = (text) => /\/(modules|systems)\/([\w-]+)\//.exec(String(text ?? ""))?.[2] ?? "";

/**
 * Long jobs, such as a DDB Muncher import, mostly report trouble with console.error rather than by throwing.
 * Those are recorded too, as "console", and the browser's memory is noted when it has grown by 300 MB or more.
 */
export function watchLongJobs({ console: c = globalThis.console, performance: p = globalThis.performance, every = 60000 } = {}) {
  const original = c.error;
  c.error = function(...args) {
    try {
      const err = args.find((a) => a instanceof Error);
      const text = args.map((a) => (typeof a === "string" ? a : errorText(a))).join(" ");
      const place = errorPlace(err ?? new Error());
      record("console", text, [packageOf(place) || packageOf(text), err ? place : ""].filter(Boolean).join(" "));
    } catch { /* never break the console */ }
    return original.apply(this, args);
  };
  let last = p?.memory?.usedJSHeapSize ?? 0;
  const check = () => {
    const now = p?.memory?.usedJSHeapSize;
    if (!now) return;
    if (now - last >= 300 * 1048576) { record("memory", `browser memory ${Math.round(now / 1048576)} MB (was ${Math.round(last / 1048576)} MB)`); last = now; }
    else if (now < last) last = now;
  };
  const timer = every ? setInterval(check, every) : null;
  timer?.unref?.(); // in Node (tests) the timer must not keep the process alive
  return { check, timer, restore: () => { c.error = original; } };
}

Hooks.once("init", () => {
  game.settings.register(ID, "recorder", {
    name: "DDTAVERN.Recorder.Name", hint: "DDTAVERN.Recorder.Hint", scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(ID, "log", { scope: "world", config: false, type: Array, default: [] });
});

Hooks.once("ready", () => {
  game.socket.on(SOCKET, receive);

  const { notifications } = ui;
  const notify = notifications.notify;
  notifications.notify = function(message, type = "info", options = {}) {
    if (type === "warning" || type === "error") {
      const text = options?.format ? game.i18n.format(String(message), options.format) : options?.localize ? game.i18n.localize(String(message)) : message;
      record(type, text);
    }
    return notify.call(this, message, type, options);
  };

  window.addEventListener("error", (e) => record("crash", errorText(e.error ?? e.message), errorPlace(e.error)));
  window.addEventListener("unhandledrejection", (e) => record("crash", errorText(e.reason), errorPlace(e.reason)));
  Hooks.on("error", (location, error) => record("crash", errorText(error), `${location} ${errorPlace(error)}`));

  watchLongJobs();

  Hooks.on("dnd5e.preUseActivity", (activity) => { record("click", label(activity), `charges ${charges(activity?.item)}`); });
  Hooks.on("dnd5e.postUseActivity", (activity) => { record("used", label(activity), `charges ${charges(activity?.item)}`); });
  Hooks.on("updateItem", (item, changes, _options, userId) => {
    if (userId !== game.user.id || !foundry.utils.hasProperty(changes, "system.uses")) return;
    record("charges", item.name, `now ${charges(item)}`);
  });
});
