import test from "node:test";
import assert from "node:assert/strict";
import { partyRecipients, PARTY } from "../module/scripts/party-chat.mjs";
const u = (id, isGM = false, character = null) => ({ id, isGM, character });
test("party messages skip the GM and logins without a character", () => {
  const users = [u("gm", true), u("a", false, {}), u("b", false, {}), u("claude")];
  assert.deepEqual(partyRecipients(users, users[1]), ["a", "b"]);
  assert.deepEqual(partyRecipients(users, users[3]), ["a", "b", "claude"]);
});
test("/party and /p match, /pr rolls do not", () => {
  assert.equal("/party hello all".match(PARTY)[2], "hello all");
  assert.equal("/p meet at the gate".match(PARTY)[2], "meet at the gate");
  assert.equal(PARTY.test("/pr 1d20"), false);
  assert.equal(PARTY.test("/players hi"), false);
});
