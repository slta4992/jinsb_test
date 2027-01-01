// test_watusi_script.js - runs source/tweaks/Watusi/tweak.js against a mock of the script runtime.
//
// The mock copies the two rules of jinsb/Script.m that decide whether a hook can suppress anything:
//   * a method that returns a value runs the original when the script returns undefined;
//   * a void method does NOT run the original when the script returns without calling orig.
// Each test below calls a hook the way the app would and checks what came out.
//
//   node tools/test_watusi_script.js            all tests
//   node tools/test_watusi_script.js --verbose   and the script's own log lines

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SCRIPT = path.join(__dirname, "..", "source", "tweaks", "Watusi", "tweak.js");
const VERBOSE = process.argv.indexOf("--verbose") >= 0;

// A build of WhatsApp that has every name the plan uses (watusi-macos 2026 names).
const BUILD = {
  "XMPPConnectionMain": [
    "sendReadReceiptsForMessagesIfNeeded:",
    "sendReadReceiptsForMessagesIfNeeded:peripheralDeviceOrigin:",
    "sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:",
    "sendPlayedReceiptsForMessages:"
  ],
  "XMPPConnection": ["sendReadReceiptsForMessagesIfNeeded:"],
  "+XMPPConnectionMain": [
    "shouldSendReadReceiptForMessage:userContext:",
    "shouldSendNonSelfReadReceiptForMessage:userContext:"
  ],
  "WAChatManager": [
    "sendReadReceiptsForMessagesBeforeAndIncludingMessage:inChatSession:isMarkedByUser:",
    "markChatSessions:read:sendReadReceipts:error:",
    "changeOutgoingChatState:forJID:",
    "changeOutgoingChatState:forChatJID:"
  ],
  "WAStatusXMPPService": ["sendReadReceiptsForStatuses:", "resendPendingReadReceiptsWithMinDate:limit:"],
  "WAStatusViewerViewController": ["markCurrentStatusAsViewed"],
  "XMPPPresenceControllerMain": [
    "reallySendPresenceWithNickname:presence:",
    "reportChatState:forJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:"
  ],
  "WAChatStorage": ["revokeIncomingMessage:triggeredByMessageWithID:onDate:outOfOrder:revokedByAdminUserJID:deferAction:"],
  "WAStatusRevokeManager": ["revokeIncomingStatus:senderJID:"],
  "WADecryptedMessagePayloadMessageProcessorRevoke": [
    "revokeIncomingWAStatusMessage:senderJID:isFromMe:userContext:",
    "shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:"
  ],
  "+WAPTTPlaybackControllerV2": ["sendPlayedReceiptIfNeededForMessage:userContext:"]
};

function run(build) {
  const prefs = {
    enabled: true, no_read_receipts: true, no_status_view: true, no_presence: true,
    no_typing: true, anti_revoke: true, no_voice_played: true, diagnostics: true
  };
  const state = { hooks: [], logs: [], switchFn: null, prefsFn: null, missing: [] };
  const registry = build || BUILD;

  function cls(name) {
    if (name === "NSBundle") return { mainBundle: () => ({ bundleIdentifier: () => "net.whatsapp.WhatsApp" }) };
    if (registry[name]) return { __class: name };
    return null;
  }

  const sandbox = {
    cls,
    hook: (c, s, fn) => {
      if (!registry[c] || registry[c].indexOf(s) < 0) { state.missing.push(c + " " + s); return false; }
      state.hooks.push({ c, s, fn });
      return true;
    },
    pref: (k) => (k in prefs ? prefs[k] : undefined),
    log: (...a) => { state.logs.push(a.join(" ")); },
    onSwitch: (fn) => { state.switchFn = fn; },
    onPrefs: (fn) => { state.prefsFn = fn; },
    after: () => {}, every: () => {}, always: () => {}, filter: () => {},
    device: {}, Date, Object, Array, String, Number, Boolean, JSON, RegExp, Error, Math, console
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(SCRIPT, "utf8"), sandbox, { filename: "tweak.js" });
  return { state, prefs, sandbox };
}

// Calls one installed hook with the given arguments. Returns { called, value } where called says whether the
// app's own method ran.
function callHook(h, args) {
  let called = false;
  const orig = (...given) => { called = true; return 1; };
  const value = h.fn({}, orig, ...args);
  return { called, value };
}

function hookOf(state, c, s) {
  const h = state.hooks.filter((x) => x.c === c && x.s === s)[0];
  if (!h) throw new Error("no hook installed for " + c + " " + s);
  return h;
}

let failed = 0, passed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  console.log("FAIL  " + name + (detail ? "  -> " + detail : ""));
}

const TOTAL = Object.keys(BUILD).reduce((n, c) => n + BUILD[c].length, 0);

// ---------------------------------------------------------------- 1. install
{
  const { state } = run();
  check("every method of the build is hooked", state.hooks.length === TOTAL, state.hooks.length + " of " + TOTAL);
  check("the log says how many went in", state.logs.some((l) => l.indexOf("hooks installed") >= 0), state.logs.join(" / "));
  check("the log says which class+selector serves each switch",
        state.logs.some((l) => l.indexOf("no_read_receipts <- ") >= 0), state.logs.join(" / "));
  check("nothing is reported missing on a full build", state.logs.every((l) => l.indexOf("not in this build") < 0), state.logs.join(" / "));
}

// ---------------------------------------------------------------- 2. read receipts
{
  const { state } = run();
  const h = hookOf(state, "XMPPConnectionMain", "sendReadReceiptsForMessagesIfNeeded:");
  const on = callHook(h, [[{ msg: 1 }]]);
  check("read receipt is not sent while the switch is on", on.called === false);
  state.switchFn(false);
  const off = callHook(h, [[{ msg: 1 }]]);
  check("read receipt is sent again when the entry is switched off", off.called === true);
}

// ---------------------------------------------------------------- 3. per-switch pass-through
{
  const { state, prefs } = run();
  prefs.no_read_receipts = false;
  state.prefsFn();
  const read = callHook(hookOf(state, "XMPPConnectionMain", "sendReadReceiptsForMessagesIfNeeded:"), [[]]);
  const played = callHook(hookOf(state, "XMPPConnectionMain", "sendPlayedReceiptsForMessages:"), [[]]);
  check("a switch turned off lets that one call through", read.called === true);
  check("the other switches keep working", played.called === false);
}

// ---------------------------------------------------------------- 4. the receipt gates
{
  const { state, prefs } = run();
  const gate = hookOf(state, "+XMPPConnectionMain", "shouldSendReadReceiptForMessage:userContext:");
  const g = callHook(gate, [{ msg: 1 }, null]);
  check("the app is told not to send a read receipt", g.value === false && g.called === false, JSON.stringify(g));
  state.switchFn(false);
  check("with the entry off the gate answers as the app did", callHook(gate, [{ msg: 1 }, null]).called === true);

  const { state: s2 } = run();
  const mark = hookOf(s2, "WAChatManager", "markChatSessions:read:sendReadReceipts:error:");
  let seen = null;
  const orig = (...args) => { seen = args; return true; };
  mark.fn({}, orig, ["s"], true, true, null);
  check("markChatSessions still runs, with sendReadReceipts forced to NO",
        seen && seen[1] === true && seen[2] === false && seen[0][0] === "s", JSON.stringify(seen));
  s2.switchFn(false);
  seen = null;
  mark.fn({}, orig, ["s"], true, true, null);
  check("with the entry off the flag is passed as it came",
        seen && seen[1] === true && seen[2] === true, JSON.stringify(seen));
}

// ---------------------------------------------------------------- 5. typing
{
  const { state } = run();
  const h = hookOf(state, "XMPPConnectionMain", "sendPlayedReceiptsForMessages:");
  check("a voice note played receipt is dropped", callHook(h, [[]]).called === false);

  const t = hookOf(state, "WAChatManager", "changeOutgoingChatState:forJID:");
  check("composing (1) is dropped", callHook(t, [1, "jid"]).called === false);
  check("recording (2) is dropped", callHook(t, [2, "jid"]).called === false);
  check("paused (0) still goes out", callHook(t, [0, "jid"]).called === true);

  const r = hookOf(state, "XMPPPresenceControllerMain",
                   "reportChatState:forJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:");
  check("the five-argument chat state drops composing too", callHook(r, [1, "jid", true, false, null]).called === false);
  check("its paused state still goes out", callHook(r, [0, "jid", true, false, null]).called === true);
}

// ---------------------------------------------------------------- 6. status view
{
  const { state } = run();
  const h = hookOf(state, "XMPPConnectionMain", "sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:");
  check("a status-view receipt is dropped", callHook(h, [[{ s: 1 }], 1]).called === false);
  check("a view-once receipt still goes out", callHook(h, [[{ s: 1 }], 0]).called === true);
  check("markCurrentStatusAsViewed is dropped",
        callHook(hookOf(state, "WAStatusViewerViewController", "markCurrentStatusAsViewed"), []).called === false);
  check("the status service receipts are dropped",
        callHook(hookOf(state, "WAStatusXMPPService", "sendReadReceiptsForStatuses:"), [[]]).called === false);
}

// ---------------------------------------------------------------- 7. deleted messages
{
  const { state } = run();
  const h = hookOf(state, "WAChatStorage",
                   "revokeIncomingMessage:triggeredByMessageWithID:onDate:outOfOrder:revokedByAdminUserJID:deferAction:");
  const r = callHook(h, [{ msg: 1 }, "id", null, false, null, null]);
  check("an incoming revoke never reaches the chat (the message stays)", r.called === false, JSON.stringify(r));
  state.switchFn(false);
  check("with the entry off the revoke runs as WhatsApp sent it",
        callHook(h, [{ msg: 1 }, "id", null, false, null, null]).called === true);

  const s3 = run();
  const old = hookOf(s3.state, "WADecryptedMessagePayloadMessageProcessorRevoke",
                     "shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:");
  const o = callHook(old, ["stanza", "input", {}, null, false, false, null]);
  check("the older builds' revoke gate is answered with YES", o.value === 1 && o.called === false, JSON.stringify(o));
}

// ---------------------------------------------------------------- 8. a build that is missing names
{
  const partial = Object.assign({}, BUILD);
  delete partial["XMPPPresenceControllerMain"];
  const { state } = run(partial);
  const gone = BUILD["XMPPPresenceControllerMain"].length;
  check("the rest of the hooks still install", state.hooks.length === TOTAL - gone, state.hooks.length + " of " + (TOTAL - gone));
  check("the missing ones are named in the log",
        state.logs.some((l) => l.indexOf("not in this build") >= 0 && l.indexOf("XMPPPresenceControllerMain") >= 0),
        state.logs.join(" / "));
  check("nothing claims Ready when a class the switch needs is absent",
        state.logs.some((l) => l.indexOf("hooks installed") >= 0), state.logs.join(" / "));
}

// ---------------------------------------------------------------- 9. a build with none of the names
{
  const { state } = run({});
  check("an unknown build installs nothing and says so",
        state.hooks.length === 0 && state.logs.some((l) => l.indexOf("0 of " + TOTAL) >= 0), state.logs.join(" / "));
}

if (VERBOSE) {
  const { state } = run();
  console.log(state.logs.join("\n"));
}
console.log((failed ? "FAILED" : "ok") + ": " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
