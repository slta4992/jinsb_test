// Watusi (script layer) - WhatsApp stealth, hooked in the app's own code.
//
// The settings layer was the wrong layer: WhatsApp keeps its privacy switches in its own databases, and the
// keys found in NSUserDefaults were not the ones that decide whether a receipt goes out. So this version hooks
// the methods that actually send those stanzas and drops the call, which is the same seam a native tweak uses:
//
//   read receipts    XMPPConnectionMain -sendReadReceiptsForMessagesIfNeeded:
//   status views     XMPPConnectionMain -sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:
//                    WAStatusViewerViewController -markCurrentStatusAsViewed / -markStatusAsViewingIfNeeded:
//   presence         XMPPConnectionMain -sendPresenceWithNickname: / -presenceController:presenceDidChangeTo:
//                    XMPPPresenceControllerMain -sendPresence / -reallySendPresenceWithNickname:presence:
//   typing           WAChatManager -changeOutgoingChatState:forJID: (and the "forChatJID:" variants)
//   deleted messages WADecryptedMessagePayloadMessageProcessorRevoke -shouldQuietlyIgnore...:  (answered YES)
//   voice note plays XMPPConnectionMain -sendPlayedReceiptsForMessages:
//
// The names are the ones WhatsApp itself uses in current builds (checked against a working open-source tweak),
// and not every build has every one of them: a class or selector that is not there is reported in the log, and
// the rest still install. Nothing is guessed into place and nothing is persisted.
//
// Rules it keeps, so that it can never leave WhatsApp in a worse state than it found it:
//   * nothing runs unless the entry is switched on and the app is one of TARGET_APPS;
//   * a hook body reads one boolean and either drops the call or lets the original run untouched;
//   * the switch off puts every boolean back: the hooks stay installed and become pass-through, so WhatsApp's
//     own behaviour returns without a relaunch.

const LABEL = "Watusi";
const MARKER = "";                      // there is no native class to look for: this script is the code
const TARGET_APPS = [
  "net.whatsapp.WhatsApp",
  "net.whatsapp.WhatsAppSMB",
  "com.whatsapp.WhatsApp",
  "com.whatsapp.WhatsAppSMB"
];

function bundleID() {
  try { return String(cls("NSBundle").mainBundle().bundleIdentifier()); } catch (e) { return ""; }
}

function markerPresent() { return MARKER === "" ? true : !!cls(MARKER); }

// The same rule as TweakGuard.availabilityStatus(): no code, or the wrong app, is "Unavailable" - never a crash.
function availabilityStatus(dylibPresent, hasEntitlement) {
  if (!dylibPresent || !hasEntitlement) return "Unavailable";
  return "";
}

function status() {
  const app = bundleID();
  const inTarget = TARGET_APPS.length === 0 || !app || TARGET_APPS.indexOf(app) >= 0;
  return availabilityStatus(markerPresent(), inTarget) || "Ready";
}

// ---------------- settings ----------------
function flag(key, fallback) {
  let v = null;
  try { v = pref(key); } catch (e) { return fallback; }
  if (v === null || v === undefined) return fallback;
  const s = String(v).toLowerCase();
  return v === true || v === 1 || s === "1" || s === "true" || s === "yes";
}

// What every hook body reads. Kept as one object of booleans: a hook runs inside a call of the app, so it must
// not ask the app for its settings while it is there.
const live = {
  no_read_receipts: false,
  no_status_view: false,
  no_presence: false,
  no_typing: false,
  anti_revoke: false,
  no_voice_played: false
};

function loadFlags() {
  live.no_read_receipts = flag("no_read_receipts", true);
  live.no_status_view = flag("no_status_view", true);
  live.no_presence = flag("no_presence", true);
  live.no_typing = flag("no_typing", true);
  live.anti_revoke = flag("anti_revoke", true);
  live.no_voice_played = flag("no_voice_played", true);
}

function allOff() {
  for (const k in live) live[k] = false;
}

// ---------------- the hook bodies ----------------
// Every hook has the same shape: (self, orig, ...args). One of three things happens:
//   * the switch is on and this call is the stanzas we keep in: return without calling orig - nothing is sent;
//   * the switch is off: orig runs with the arguments as they came;
//   * a method that answers a value (the revoke processor) returns 1, which is its "ignore this" answer.
function pass(orig, args) { return orig.apply(null, args); }

function dropped(feature) {
  return function () {
    const a = Array.prototype.slice.call(arguments);
    const orig = a[1], rest = a.slice(2);
    if (live[feature]) return;
    return pass(orig, rest);
  };
}

// "composing" is 1 and "recording audio" is 2 in the chat-state enum; anything else (paused, gone) is left alone.
function typingState(value) {
  const n = Number(value);
  return n === 1 || n === 2;
}

function droppedTyping(feature) {
  return function () {
    const a = Array.prototype.slice.call(arguments);
    const orig = a[1], rest = a.slice(2);
    if (live[feature] && typingState(a[2])) return;
    return pass(orig, rest);
  };
}

// -sendViewReceiptsForMessagesIfNeeded:isStatusReceipt: - only the status-view half is dropped; a view-once
// message keeps its own receipt, so the sender is not left guessing.
function droppedStatusView() {
  return function () {
    const a = Array.prototype.slice.call(arguments);
    const orig = a[1], rest = a.slice(2);
    const isStatus = Number(a[3]) === 1;
    if (live.no_status_view && isStatus) return;
    return pass(orig, rest);
  };
}

// The revoke processor asks "should this deletion be quietly ignored?" - answering 1 keeps the message.
function keepDeleted() {
  return function () {
    const a = Array.prototype.slice.call(arguments);
    if (live.anti_revoke) return 1;
    return pass(a[1], a.slice(2));
  };
}

// ---------------- the plan ----------------
// c = class, s = selector, f = the switch that owns it, k = the body. A build without the class or the selector
// says so in the log (hook() reports it) and the rest still go in.
const PLAN = [
  { f: "no_read_receipts", c: "XMPPConnectionMain", s: "sendReadReceiptsForMessagesIfNeeded:", k: "drop" },
  { f: "no_read_receipts", c: "XMPPConnectionMain", s: "sendReadReceiptsForMessagesIfNeeded:peripheralDeviceOrigin:", k: "drop" },
  { f: "no_read_receipts", c: "XMPPConnection", s: "sendReadReceiptsForMessagesIfNeeded:", k: "drop" },

  { f: "no_status_view", c: "XMPPConnectionMain", s: "sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:", k: "statusview" },
  { f: "no_status_view", c: "WAStatusViewerViewController", s: "markCurrentStatusAsViewed", k: "drop" },
  { f: "no_status_view", c: "WAStatusViewerViewController", s: "markStatusAsViewingIfNeeded:", k: "drop" },

  { f: "no_presence", c: "XMPPConnectionMain", s: "sendPresenceWithNickname:", k: "drop" },
  { f: "no_presence", c: "XMPPConnectionMain", s: "presenceController:presenceDidChangeTo:", k: "drop" },
  { f: "no_presence", c: "XMPPPresenceControllerMain", s: "sendPresence", k: "drop" },
  { f: "no_presence", c: "XMPPPresenceControllerMain", s: "sendPresenceWithNickname:", k: "drop" },
  { f: "no_presence", c: "XMPPPresenceControllerMain", s: "sendPresenceWithNickname:deviceAvailable:", k: "drop" },
  { f: "no_presence", c: "XMPPPresenceControllerMain", s: "reallySendPresenceWithNickname:presence:", k: "drop" },
  { f: "no_presence", c: "XMPPPresenceController", s: "sendPresenceWithNickname:", k: "drop" },

  { f: "no_typing", c: "WAChatManager", s: "changeOutgoingChatState:forJID:", k: "typing" },
  { f: "no_typing", c: "WAChatManager", s: "changeOutgoingChatState:forChatJID:", k: "typing" },
  { f: "no_typing", c: "WAChatManager", s: "changeOutgoingChatState:forChatJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:", k: "typing" },
  { f: "no_typing", c: "XMPPPresenceControllerMain", s: "reportChatState:forJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:", k: "typing" },

  { f: "anti_revoke", c: "WADecryptedMessagePayloadMessageProcessorRevoke", s: "shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:", k: "revoke" },

  { f: "no_voice_played", c: "XMPPConnectionMain", s: "sendPlayedReceiptsForMessages:", k: "drop" }
];

function bodyFor(kind, feature) {
  if (kind === "typing") return droppedTyping(feature);
  if (kind === "statusview") return droppedStatusView();
  if (kind === "revoke") return keepDeleted();
  return dropped(feature);
}

// ---------------- install ----------------
let installed = 0;                      // hooks the app really took
let hooked = false;                     // installed once; a settings change only flips the booleans
const missing = [];                     // what this build does not have, reported once

function apply() {
  const state = status();
  if (state !== "Ready") { log(LABEL + ": " + state + " - nothing hooked"); return; }
  loadFlags();
  if (hooked) {
    log(LABEL + ": settings applied - " + summary());
    return;
  }
  let took = 0;
  missing.length = 0;
  for (let i = 0; i < PLAN.length; i++) {
    const p = PLAN[i];
    let ok = false;
    try { ok = !!hook(p.c, p.s, bodyFor(p.k, p.f)); } catch (e) { log(LABEL + ": " + p.c + " " + p.s + ": " + e); }
    if (ok) took++; else missing.push(p.c + " " + p.s);
  }
  installed = took;
  hooked = true;
  log(LABEL + ": Ready - " + took + " of " + PLAN.length + " hooks installed; " + summary());
  if (flag("diagnostics", true) && missing.length) {
    log(LABEL + ": not in this build: " + missing.join(" | "));
  }
}

function summary() {
  const on = [];
  for (const k in live) if (live[k]) on.push(k);
  return on.length ? "on: " + on.join(", ") : "every switch off - WhatsApp's own behaviour";
}

function undo() {
  if (!hooked) return;
  allOff();
  log(LABEL + ": off - WhatsApp's own behaviour is back (hooks pass through)");
}

// ---------------- run ----------------
// The Apps tab / the Tweaks tab: one switch owns all of it.
onSwitch(function (on) { if (on) apply(); else undo(); });

// A setting changed under the tweak: flip the booleans the hooks read. No reinstall, nothing to unload.
onPrefs(function () {
  if (!hooked) return;
  loadFlags();
  log(LABEL + ": settings changed - " + summary());
});

log(LABEL + ": " + status() + (flag("enabled", false) ? "" : " (switch off)"));
if (flag("enabled", false)) apply();
