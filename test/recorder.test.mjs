import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const lang = JSON.parse(fs.readFileSync(new URL("../module/lang/en.json", import.meta.url), "utf8"));
const get = (o, k) => k.split(".").reduce((v, p) => v?.[p], o);
const hooks = {}, settings = { recorder: true, log: [] }, registered = {}, sent = [], shown = [], listeners = {}, sockets = {};
globalThis.window = { addEventListener: (n, f) => { listeners[n] = f; } };
globalThis.foundry = { utils: { hasProperty: (o, k) => get(o, k) !== undefined || k in o } };
globalThis.Hooks = { once: (n, f) => { hooks[n] = f; }, on: (n, f) => { hooks[n] = f; } };
globalThis.ui = { notifications: { notify(...a) { shown.push(a); return "shown"; } } };
const me = { id: "me", name: "Gamemaster" };
globalThis.game = {
  ready: true, user: me, users: { activeGM: { isSelf: true } }, i18n: { localize: (k) => get(lang, k) ?? k, format: (k, d) => `${k} ${d.name}` },
  settings: { register: (_i, k, d) => { registered[k] = d; }, get: (_i, k) => settings[k], set: async (_i, k, v) => { settings[k] = v; } },
  socket: { emit: (...a) => sent.push(a), on: (n, f) => { sockets[n] = f; } },
};
const { clean, append, record } = await import("../module/scripts/recorder.mjs");
hooks.init(); hooks.ready();
const saved = async () => { await new Promise((r) => setTimeout(r, 3200)); return settings.log; };

test("cleans addresses, keys and markup", () => {
  assert.equal(clean("<b>Failed</b> https://x.com/a/b.json?token=abc123#z"), "Failed https://x.com/a/b.json");
  assert.equal(clean(`key ${"a1B2".repeat(12)}`), "key [removed]");
  assert.equal(clean("x".repeat(30).concat(" y").repeat(50)).length, 400);
});
test("repeats are counted and the list stays short", () => {
  const e = (text) => ({ time: "t", user: "u", kind: "k", text, where: "" });
  let list = append(append([], e("a")), e("a"));
  assert.equal(list.length, 1); assert.equal(list[0].count, 2);
  for (let i = 0; i < 20; i++) list = append(list, e(`${i}`), 5);
  assert.deepEqual(list.map((x) => x.text), ["15", "16", "17", "18", "19"]);
});
test("records warnings, crashes, clicks and charges, and still shows the message", async () => {
  assert.equal(ui.notifications.notify("Already spinning", "warning"), "shown");
  assert.equal(shown.length, 1);
  ui.notifications.notify("hello", "info");
  listeners.error({ error: new Error("boom") });
  const item = { name: "Scroll Cannon", system: { uses: { value: 0, max: 4 } } };
  assert.equal(hooks["dnd5e.preUseActivity"]({ item, name: "Prime" }), undefined);
  hooks.updateItem(item, { "system.uses": 1 }, {}, "me");
  hooks.updateItem(item, { "system.uses": 1 }, {}, "someone else");
  sockets["module.diamond-dice-tavern"]({ time: "t", user: "Alice", kind: "warning", text: "<i>from a player</i>", where: "", junk: "x".repeat(9999) });
  const log = await saved();
  assert.deepEqual(log.map((e) => `${e.kind}: ${e.text}`), ["warning: Already spinning", "crash: boom", "click: Scroll Cannon > Prime", "charges: Scroll Cannon", "warning: from a player"]);
  assert.equal(log[2].where, "charges 0/4");
  assert.equal(log[4].junk, undefined);
});
test("a player sends entries to the GM and saves nothing", async () => {
  game.users.activeGM = { isSelf: false }; settings.log = [];
  record("warning", "mine");
  assert.equal(sent.length, 1); assert.equal(sent[0][1].text, "mine");
  assert.equal((await saved()).length, 0);
  game.users.activeGM = { isSelf: true };
});
test("switched off means nothing is recorded", async () => {
  settings.recorder = false; record("warning", "no");
  assert.equal((await saved()).length, 0);
});
test("settings have text, and the log is hidden", () => {
  assert.ok(get(lang, registered.recorder.name)); assert.ok(get(lang, registered.recorder.hint));
  assert.equal(registered.log.config, false);
});
