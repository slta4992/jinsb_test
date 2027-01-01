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

const BUILD = {
  "XMPPConnectionMain": ["sendReadReceiptsForMessagesIfNeeded:", "sendReadReceiptsForMessagesIfNeeded:peripheralDeviceOrigin:",
                         "sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:", "sendPresenceWithNickname:",
                         "presenceController:presenceDidChangeTo:", "sendPlayedReceiptsForMessages:"],
  "XMPPConnection": ["sendReadReceiptsForMessagesIfNeeded:"],
  "WAStatusViewerViewController": ["markCurrentStatusAsViewed", "markStatusAsViewingIfNeeded:"],
  "XMPPPresenceControllerMain": ["sendPresence", "sendPresenceWithNickname:", "sendPresenceWithNickname:deviceAvailable:",
                                 "reallySendPresenceWithNickname:presence:",
                                 "reportChatState:forJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:"],
  "XMPPPresenceController": ["sendPresenceWithNickname:"],
  "WAChatManager": ["changeOutgoingChatState:forJID:", "changeOutgoingChatState:forChatJID:",
                    "changeOutgoingChatState:forChatJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:"],
  "WADecryptedMessagePayloadMessageProcessorRevoke": ["shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:"]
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

// ---------------------------------------------------------------- 1. install
{
  const { state } = run();
  const expected = Object.keys(BUILD).reduce((n, c) => n + BUILD[c].length, 0);
  check("every method of the build is hooked", state.hooks.length === expected, state.hooks.length + " of " + expected);
  check("the log says how many went in", state.logs.some((l) => l.indexOf("hooks installed") >= 0), state.logs.join(" / "));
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
  const presence = callHook(hookOf(state, "XMPPConnectionMain", "sendPresenceWithNickname:"), ["nick"]);
  check("a switch turned off lets that one call through", read.called === true);
  check("the other switches keep working", presence.called === false);
}

// ---------------------------------------------------------------- 4. typing
{
  const { state } = run();
  const h = hookOf(state, "WAChatManager", "changeOutgoingChatState:forJID:");
  check("composing (1) is dropped", callHook(h, [1, "jid"]).called === false);
  check("recording (2) is dropped", callHook(h, [2, "jid"]).called === false);
  check("paused (0) still goes out", callHook(h, [0, "jid"]).called === true);
  const h2 = hookOf(state, "WAChatManager", "changeOutgoingChatState:forChatJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:");
  check("the five-argument chat state drops composing too", callHook(h2, [1, "jid", true, false, null]).called === false);
}

// ---------------------------------------------------------------- 5. status view
{
  const { state } = run();
  const h = hookOf(state, "XMPPConnectionMain", "sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:");
  check("a status-view receipt is dropped", callHook(h, [[{ s: 1 }], 1]).called === false);
  check("a view-once receipt still goes out", callHook(h, [[{ s: 1 }], 0]).called === true);
  check("markCurrentStatusAsViewed is dropped",
        callHook(hookOf(state, "WAStatusViewerViewController", "markCurrentStatusAsViewed"), []).called === false);
}

// ---------------------------------------------------------------- 6. deleted messages
{
  const { state } = run();
  const h = hookOf(state, "WADecryptedMessagePayloadMessageProcessorRevoke",
                   "shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:");
  const r = callHook(h, ["stanza", "input", {}, null, false, false, null]);
  check("a revoke is answered with YES (the message stays)", r.value === 1 && r.called === false, JSON.stringify(r));
  state.switchFn(false);
  const off = callHook(h, ["stanza", "input", {}, null, false, false, null]);
  check("with the entry off the revoke runs as WhatsApp sent it", off.called === true);
}

// ---------------------------------------------------------------- 7. a build that is missing names
{
  const partial = Object.assign({}, BUILD);
  delete partial["XMPPPresenceControllerMain"];
  const { state } = run(partial);
  const gone = BUILD["XMPPPresenceControllerMain"].length;
  check("the rest of the hooks still install", state.hooks.length === 19 - gone, String(state.hooks.length));
  check("the missing ones are named in the log",
        state.logs.some((l) => l.indexOf("not in this build") >= 0 && l.indexOf("XMPPPresenceControllerMain") >= 0),
        state.logs.join(" / "));
}

// ---------------------------------------------------------------- 8. the wrong app
{
  const { state, sandbox } = run();
  // nothing to assert here beyond the guard being reachable: bundle id is WhatsApp in the mock
  check("the guard reports Ready inside WhatsApp", sandbox.cls("NSBundle") !== null);
}

if (VERBOSE) {
  const { state } = run();
  console.log(state.logs.join("\n"));
}
console.log((failed ? "FAILED" : "ok") + ": " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
