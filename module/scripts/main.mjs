/**
 * DDB Importer leaves an item alone during a character import when this flag is true.
 * It is written with update() rather than setFlag(), which throws while DDB Importer is disabled.
 */
const FLAG = "flags.ddbimporter.ignoreItemImport";

export const isProtected = (item) => foundry.utils.getProperty(item, FLAG) === true;

export async function setProtected(item, value) {
  await item.update({ [FLAG]: value });
  const key = value ? "DDTAVERN.Protect.Added" : "DDTAVERN.Protect.Removed";
  ui.notifications.info(game.i18n.format(key, { name: item.name }));
}

/** Only GMs, and only items on an actor: imports do not touch the Items sidebar. */
Hooks.on("dnd5e.getItemContextOptions", (item, options) => {
  if (!game.user.isGM || !item.actor || item.pack || item.actor.pack) return;
  const on = isProtected(item);
  options.push({
    label: on ? "DDTAVERN.Protect.Remove" : "DDTAVERN.Protect.Add",
    icon: on ? "fa-solid fa-lock-open" : "fa-solid fa-lock",
    group: "state",
    onClick: () => setProtected(item, !on),
  });
});

/**
 * Items a D&D Beyond import would delete: added by hand in Foundry, so DDB Importer left none of its own flags on them,
 * and not protected yet. On 2026-12-21 a character import deleted seven such items.
 */
export const handAdded = (item) => !Object.keys(item.flags?.ddbimporter ?? {}).some((k) => !/^ignoreItem(Import|Update)$/.test(k)) && !isProtected(item);

export async function protectAll(actor) {
  const items = actor.items.filter(handAdded);
  if (!items.length) return ui.notifications.info(game.i18n.format("DDTAVERN.ProtectAll.None", { name: actor.name }));
  const list = items.map((i) => `<li>${foundry.utils.escapeHTML?.(i.name) ?? i.name}</li>`).join("");
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: game.i18n.localize("DDTAVERN.ProtectAll.Title") },
    content: `<p>${game.i18n.format("DDTAVERN.ProtectAll.Ask", { name: actor.name, count: items.length })}</p><ul style="max-height:240px;overflow:auto">${list}</ul>`,
  });
  if (!ok) return;
  await actor.updateEmbeddedDocuments("Item", items.map((i) => ({ _id: i.id, [FLAG]: true })));
  ui.notifications.info(game.i18n.format("DDTAVERN.ProtectAll.Done", { name: actor.name, count: items.length }));
}

/** Right-click a character in the Actors sidebar. Only for GMs, and only on characters linked to D&D Beyond. */
Hooks.on("getActorContextOptions", (_app, options) => {
  const actorOf = (li) => game.actors.get(li.closest("[data-entry-id]")?.dataset.entryId);
  options.push({
    label: "DDTAVERN.ProtectAll.Menu",
    icon: "fa-solid fa-shield-halved",
    visible: (li) => game.user.isGM && !!actorOf(li)?.flags?.ddbimporter,
    onClick: (_event, li) => protectAll(actorOf(li)),
  });
});
