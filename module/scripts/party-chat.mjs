// Party chat: "/party message" (or "/p message") whispers to every player who has a character, and not to the GM.
// Foundry hides a whisper from anyone it is not addressed to, the GM included, unless it is a dice roll.
// Core's "/players" does the same but also reaches helper logins without a character.

/** The users a party message goes to: players with a character, plus the sender. */
export const partyRecipients = (users, sender) => users.filter((u) => !u.isGM && (u.character || u.id === sender?.id)).map((u) => u.id);
export const PARTY = /^(\/p(?:arty)? )([^]*)/i;
const FLAG = "diamond-dice-tavern";

const ChatLog = globalThis.foundry?.applications?.sidebar?.tabs?.ChatLog;
if (ChatLog?.CHAT_COMMANDS) {
  ChatLog.CHAT_COMMANDS.party = {
    rgx: PARTY,
    fn(_command, match, chatData) {
      const whisper = partyRecipients(game.users.contents, game.user);
      if (!whisper.some((id) => id !== game.user.id)) throw new Error("No other players with characters to send a party message to.");
      chatData.whisper = whisper;
      chatData.content = match[2].replace(/\n/g, "<br>");
      chatData.flags = { [FLAG]: { party: true } };
      chatData.sound = CONFIG.sounds.notification;
    },
  };
}
if (globalThis.Hooks) {
  // Label party messages so nobody mistakes them for a whisper to one person.
  Hooks.on("renderChatMessageHTML", (message, html) => {
    if (!message.getFlag?.(FLAG, "party")) return;
    const tag = document.createElement("span");
    tag.className = "ddt-party";
    tag.textContent = "To the party";
    tag.style.cssText = "display:block;font-size:11px;font-weight:700;color:#2e7d32";
    (html.querySelector(".message-header") ?? html).append(tag);
  });
}
