import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const lang = JSON.parse(fs.readFileSync(new URL("../module/lang/en.json", import.meta.url), "utf8"));
const getProperty = (o, k) => k.split(".").reduce((v, p) => v?.[p], o);
let hook;
const notes = [];
globalThis.foundry = { utils: { getProperty } };
const hooks = {};
globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; if (name === "dnd5e.getItemContextOptions") hook = fn; } };
globalThis.ui = { notifications: { info: (m) => notes.push(m) } };
globalThis.game = { user: { isGM: true }, i18n: { format: (k, d) => Object.entries(d).reduce((t, [a, b]) => t.replace(`{${a}}`, b), getProperty(lang, k)) } };
await import("../module/scripts/main.mjs");

const makeItem = (flags = {}, extra = {}) => ({
  name: "Moonblade", actor: {}, flags,
  async update(d) { for (const [k, v] of Object.entries(d)) { const [, scope, key] = k.split("."); (this.flags[scope] ??= {})[key] = v; } },
  ...extra,
});
const menu = (item) => { const o = []; hook(item, o); return o; };

test("protects and unprotects, keeping other flags", async () => {
  const item = makeItem({ ddbimporter: { id: 7 } });
  let [entry] = menu(item);
  assert.equal(getProperty(lang, entry.label), "Protect from D&D Beyond import");
  await entry.onClick();
  assert.deepEqual(item.flags.ddbimporter, { id: 7, ignoreItemImport: true });
  [entry] = menu(item);
  assert.equal(getProperty(lang, entry.label), "Allow D&D Beyond import to change");
  await entry.onClick();
  assert.equal(item.flags.ddbimporter.ignoreItemImport, false);
  assert.equal(notes.length, 2);
});
test("works on an item with no flags", async () => {
  const item = makeItem();
  await menu(item)[0].onClick();
  assert.equal(item.flags.ddbimporter.ignoreItemImport, true);
});
test("hidden from players, sidebar items and compendiums", () => {
  assert.equal(menu(makeItem({}, { actor: null })).length, 0);
  assert.equal(menu(makeItem({}, { pack: "x.y" })).length, 0);
  game.user.isGM = false;
  assert.equal(menu(makeItem()).length, 0);
  game.user.isGM = true;
});

test("protect all: only hand-added, unprotected items, after a yes", async () => {
  const { handAdded } = await import("../module/scripts/main.mjs");
  const items = [makeItem({ ddbimporter: { id: 1 } }, { id: "a", name: "From DDB" }), makeItem({}, { id: "b", name: "Ring" }), makeItem({ ddbimporter: { ignoreItemImport: true } }, { id: "c", name: "Bow" }), makeItem({ "diamond-dice-tavern": {} }, { id: "d", name: "Book" })];
  assert.deepEqual(items.filter(handAdded).map((i) => i.name), ["Ring", "Book"]);
  const updates = [];
  const actor = { name: "Lilyana", flags: { ddbimporter: { dndbeyond: {} } }, items, updateEmbeddedDocuments: async (_t, u) => updates.push(...u) };
  globalThis.foundry.applications = { api: { DialogV2: { confirm: async () => answer } } };
  game.i18n.localize = (k) => k; game.actors = { get: () => actor };
  const opts = []; hooks.getActorContextOptions({}, opts);
  const li = { closest: () => ({ dataset: { entryId: "x" } }) };
  assert.equal(opts[0].visible(li), true);
  var answer = false; await opts[0].onClick(null, li); assert.equal(updates.length, 0);
  answer = true; await opts[0].onClick(null, li);
  assert.deepEqual(updates, [{ _id: "b", "flags.ddbimporter.ignoreItemImport": true }, { _id: "d", "flags.ddbimporter.ignoreItemImport": true }]);
  game.user.isGM = false; assert.equal(opts[0].visible(li), false); game.user.isGM = true;
  actor.flags = {}; assert.equal(opts[0].visible(li), false);
});
