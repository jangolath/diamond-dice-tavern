import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const lang = JSON.parse(fs.readFileSync(new URL("../module/lang/en.json", import.meta.url), "utf8"));
const getProperty = (o, k) => k.split(".").reduce((v, p) => v?.[p], o);
let hook;
const notes = [];
globalThis.foundry = { utils: { getProperty } };
globalThis.Hooks = { on: (name, fn) => { assert.equal(name, "dnd5e.getItemContextOptions"); hook = fn; } };
globalThis.ui = { notifications: { info: (m) => notes.push(m) } };
globalThis.game = { user: { isGM: true }, i18n: { format: (k, d) => getProperty(lang, k).replace("{name}", d.name) } };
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
