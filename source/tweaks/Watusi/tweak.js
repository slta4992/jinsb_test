// Watusi (script layer) - WhatsApp stealth, hooked into the app's own code.
//
// Every name below is taken from a working, current WhatsApp tweak (Watusi-for-macOS, 2026 edition) and not
// guessed: each entry is the class, the selector and the shape of the call, and the log says which ones this
// build of WhatsApp actually has. Nothing is claimed to work without that line.
//
//   read receipts    XMPPConnectionMain  -sendReadReceiptsForMessagesIfNeeded: (+ the peripheralDeviceOrigin:
//                                        variant) and the class gates +shouldSendReadReceiptForMessage:userContext:
//                                        / +shouldSendNonSelfReadReceiptForMessage:userContext:
//                    WAChatManager       -sendReadReceiptsForMessagesBeforeAndIncludingMessage:inChatSession:isMarkedByUser:
//                                        -markChatSessions:read:sendReadReceipts:error:  (the flag is forced to NO,
//                                        the chat is still marked read locally)
//   status views     WAStatusXMPPService -sendReadReceiptsForStatuses: / -resendPendingReadReceiptsWithMinDate:limit:
//                    WAStatusViewerViewController -markCurrentStatusAsViewed
//                    XMPPConnectionMain  -sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:  (only the status half;
//                                        a view-once message keeps its receipt)
//   last seen        XMPPPresenceControllerMain -reallySendPresenceWithNickname:presence:
//   typing           XMPPPresenceControllerMain -reportChatState:forJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:
//                    WAChatManager -changeOutgoingChatState:forJID: / :forChatJID:
//   deleted messages WAChatStorage -revokeIncomingMessage:triggeredByMessageWithID:onDate:outOfOrder:revokedByAdminUserJID:deferAction:
//                    WAStatusRevokeManager -revokeIncomingStatus:senderJID:
//                    WADecryptedMessagePayloadMessageProcessorRevoke (the older builds' gate, answered "ignore")
//   voice note played XMPPConnectionMain -sendPlayedReceiptsForMessages:
//                    WAPTTPlaybackControllerV2 +sendPlayedReceiptIfNeededForMessage:userContext:
//
// Rules it keeps, so it can never leave WhatsApp worse than it found it:
//   * nothing runs unless the entry is switched on and the app is one of TARGET_APPS;
//   * a hook body reads one boolean and either drops the call or lets the original run untouched;
//   * only the calls named above are touched. Nothing else in the app is redirected;
//   * the switch off puts every boolean back: the hooks stay installed and become pass-through, so WhatsApp's
//     own behaviour returns without a relaunch. Nothing is written to disk.

const VERSION = "2.3";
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

// What every hook body reads. One object of booleans, filled once: a hook runs inside a call of the app, so it
// must not ask the app for its settings while it is there.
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
// Every body gets (self, orig, ...args). Two outcomes:
//   * the switch is on: return without calling orig - the app never sends that stanza;
//   * the switch is off: orig runs with the arguments as they came.
//
// A void method is dropped by returning at all (the runtime does not run the original when the script returns
// something that is not the original's result). A method that answers a value is dropped by returning the
// answer that means "no": false for the two receipt gates, 1 for the revoke processor.
function restore(orig, args) { return orig.apply(null, args); }

function body(kind, feature) {
  if (kind === "no") {
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature]) return false;
      return restore(a[1], a.slice(2));
    };
  }
  if (kind === "keep") {
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature]) return 1;
      return restore(a[1], a.slice(2));
    };
  }
  if (kind === "typing") {
    // the chat-state enum: 1 = composing, 2 = recording audio; every other state (paused, gone) still goes out
    return function () {
      const a = Array.prototype.slice.call(arguments);
      const n = Number(a[2]);
      if (live[feature] && (n === 1 || n === 2)) return;
      return restore(a[1], a.slice(2));
    };
  }
  if (kind === "statusview") {
    // -sendViewReceiptsForMessagesIfNeeded:isStatusReceipt: - only the status half is dropped, a view-once
    // message keeps its receipt so the sender is not left guessing
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature] && Number(a[3]) === 1) return;
      return restore(a[1], a.slice(2));
    };
  }
  if (kind === "markread") {
    // -markChatSessions:read:sendReadReceipts:error: - the chats are still marked read here, only the
    // "tell the other side" flag is turned off
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature]) return a[1].call(null, a[2], a[3], false, a[5]);
      return restore(a[1], a.slice(2));
    };
  }
  return function () {
    const a = Array.prototype.slice.call(arguments);
    if (live[feature]) return;
    return restore(a[1], a.slice(2));
  };
}

// ---------------- the plan ----------------
// c = class ("+C" for a class method), s = selector, f = the switch that owns it, k = the shape of the call.
const PLAN = [
  // read receipts
  { f: "no_read_receipts", c: "XMPPConnectionMain", s: "sendReadReceiptsForMessagesIfNeeded:", k: "drop" },
  { f: "no_read_receipts", c: "XMPPConnectionMain", s: "sendReadReceiptsForMessagesIfNeeded:peripheralDeviceOrigin:", k: "drop" },
  { f: "no_read_receipts", c: "XMPPConnection", s: "sendReadReceiptsForMessagesIfNeeded:", k: "drop" },
  { f: "no_read_receipts", c: "+XMPPConnectionMain", s: "shouldSendReadReceiptForMessage:userContext:", k: "no" },
  { f: "no_read_receipts", c: "+XMPPConnectionMain", s: "shouldSendNonSelfReadReceiptForMessage:userContext:", k: "no" },
  { f: "no_read_receipts", c: "WAChatManager", s: "sendReadReceiptsForMessagesBeforeAndIncludingMessage:inChatSession:isMarkedByUser:", k: "drop" },
  { f: "no_read_receipts", c: "WAChatManager", s: "markChatSessions:read:sendReadReceipts:error:", k: "markread" },

  // status views
  { f: "no_status_view", c: "WAStatusXMPPService", s: "sendReadReceiptsForStatuses:", k: "drop" },
  { f: "no_status_view", c: "WAStatusXMPPService", s: "resendPendingReadReceiptsWithMinDate:limit:", k: "drop" },
  { f: "no_status_view", c: "WAStatusViewerViewController", s: "markCurrentStatusAsViewed", k: "drop" },
  { f: "no_status_view", c: "XMPPConnectionMain", s: "sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:", k: "statusview" },

  // last seen / online
  { f: "no_presence", c: "XMPPPresenceControllerMain", s: "reallySendPresenceWithNickname:presence:", k: "drop" },

  // typing / recording
  { f: "no_typing", c: "XMPPPresenceControllerMain", s: "reportChatState:forJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:", k: "typing" },
  { f: "no_typing", c: "WAChatManager", s: "changeOutgoingChatState:forJID:", k: "typing" },
  { f: "no_typing", c: "WAChatManager", s: "changeOutgoingChatState:forChatJID:", k: "typing" },

  // deleted messages
  { f: "anti_revoke", c: "WAChatStorage", s: "revokeIncomingMessage:triggeredByMessageWithID:onDate:outOfOrder:revokedByAdminUserJID:deferAction:", k: "drop" },
  { f: "anti_revoke", c: "WAStatusRevokeManager", s: "revokeIncomingStatus:senderJID:", k: "drop" },
  { f: "anti_revoke", c: "WADecryptedMessagePayloadMessageProcessorRevoke", s: "revokeIncomingWAStatusMessage:senderJID:isFromMe:userContext:", k: "drop" },
  { f: "anti_revoke", c: "WADecryptedMessagePayloadMessageProcessorRevoke", s: "shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:", k: "keep" },

  // voice note played
  { f: "no_voice_played", c: "XMPPConnectionMain", s: "sendPlayedReceiptsForMessages:", k: "drop" },
  { f: "no_voice_played", c: "+WAPTTPlaybackControllerV2", s: "sendPlayedReceiptIfNeededForMessage:userContext:", k: "drop" }
];

// ---------------- install ----------------
let installed = 0;                      // hooks the app really took
let hooked = false;                     // installed once; a setting change only flips the booleans
const missing = [];                     // what this build does not have, reported once
const perFeature = {};                  // feature -> "Class -selector" of the hooks that went in

function apply() {
  const state = status();
  if (state !== "Ready") { log(LABEL + " " + VERSION + ": " + state + " - nothing hooked"); return; }
  loadFlags();
  if (hooked) {
    log(LABEL + " " + VERSION + ": settings applied - " + summary());
    return;
  }
  let took = 0;
  missing.length = 0;
  for (const k in perFeature) delete perFeature[k];
  for (let i = 0; i < PLAN.length; i++) {
    const p = PLAN[i];
    let ok = false;
    try { ok = !!hook(p.c, p.s, body(p.k, p.f)); } catch (e) { log(LABEL + ": " + p.c + " " + p.s + ": " + e); }
    if (ok) {
      took++;
      const cname = p.c.charAt(0) === "+" ? "+" + p.c.slice(1) : "-" + p.c;
      if (!perFeature[p.f]) perFeature[p.f] = [];
      perFeature[p.f].push(cname + " " + p.s);
    } else {
      missing.push(p.c + " " + p.s);
    }
  }
  installed = took;
  hooked = true;
  log(LABEL + " " + VERSION + ": Ready - " + took + " of " + PLAN.length + " hooks installed; " + summary());
  for (const f in perFeature) log(LABEL + " " + VERSION + ": " + f + " <- " + perFeature[f].join(" | "));
  if (missing.length) log(LABEL + " " + VERSION + ": not in this build: " + missing.join(" | "));
}

function summary() {
  const on = [];
  for (const k in live) if (live[k]) on.push(k);
  return on.length ? "on: " + on.join(", ") : "every switch off - WhatsApp's own behaviour";
}

function undo() {
  if (!hooked) return;
  allOff();
  log(LABEL + " " + VERSION + ": off - WhatsApp's own behaviour is back (hooks pass through)");
}

// ---------------- run ----------------
// The Apps tab / the Tweaks tab: one switch owns all of it.
onSwitch(function (on) { if (on) apply(); else undo(); });

// A setting changed under the tweak: flip the booleans the hooks read. No reinstall, nothing to unload.
onPrefs(function () {
  if (!hooked) return;
  loadFlags();
  log(LABEL + " " + VERSION + ": settings changed - " + summary());
});

log(LABEL + " " + VERSION + ": " + status() + (flag("enabled", false) ? "" : " (switch off)"));
if (flag("enabled", false)) apply();
