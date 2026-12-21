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
const errorText = (error) => `${error?.message ?? error}`;
const errorPlace = (error) => String(error?.stack ?? "").split("\n").slice(1, 4).join(" ");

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

  Hooks.on("dnd5e.preUseActivity", (activity) => { record("click", label(activity), `charges ${charges(activity?.item)}`); });
  Hooks.on("dnd5e.postUseActivity", (activity) => { record("used", label(activity), `charges ${charges(activity?.item)}`); });
  Hooks.on("updateItem", (item, changes, _options, userId) => {
    if (userId !== game.user.id || !foundry.utils.hasProperty(changes, "system.uses")) return;
    record("charges", item.name, `now ${charges(item)}`);
  });
});
