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
