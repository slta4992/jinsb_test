// Watusi (script layer) - WhatsApp stealth, hooked into the app's own code.
//
// Every class and selector below is taken from a working, current WhatsApp tweak (Watusi for macOS, 2026 edition -
// src/WTPrivacyHooks.m, src/WTAntiRevokeHooks.m, src/WTMediaHooks.m) and not guessed: each entry is the class, the
// selector and the shape of the call. The log says which of them this build of WhatsApp actually has, and names the
// rest ("not in this build: ..."), so nothing is claimed to work without that line.
//
//   read receipts     XMPPConnectionMain  -sendReadReceiptsForMessagesIfNeeded: (+ the peripheralDeviceOrigin: variant)
//                                         and the class gates +shouldSendReadReceiptForMessage:userContext: /
//                                         +shouldSendNonSelfReadReceiptForMessage:userContext:
//                     WAChatManager       -sendReadReceiptsForMessagesBeforeAndIncludingMessage:inChatSession:isMarkedByUser:
//                                         -markChatSessions:read:sendReadReceipts:error:  (the flag is forced to NO,
//                                         the chat is still marked read locally)
//   status views      WAStatusXMPPService -sendReadReceiptsForStatuses: / -resendPendingReadReceiptsWithMinDate:limit:
//                     WAStatusViewerViewController -markCurrentStatusAsViewed
//                     XMPPConnectionMain  -sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:  (only the status half;
//                                         a view-once message keeps its receipt)
//   last seen         XMPPPresenceControllerMain -reallySendPresenceWithNickname:presence:
//   typing            XMPPPresenceControllerMain -reportChatState:forJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:
//                     WAChatManager       -changeOutgoingChatState:forJID: / :forChatJID:
//   deleted messages  WAChatStorage       -revokeIncomingMessage:triggeredByMessageWithID:onDate:outOfOrder:revokedByAdminUserJID:deferAction:
//                     WAStatusRevokeManager -revokeIncomingStatus:senderJID:
//                     WADecryptedMessagePayloadMessageProcessorRevoke (the older builds' gate, answered "ignore")
//   the 🗑️ badge      WAMessageBubbleTableViewCell -layoutSubviews, plus the message id the revoke hook above saw
//   disappearing msgs WAChatStorage       -deleteExpiredEphemeralMessages:forcedUIRefresh:completion:
//                                         -deleteExpiredEphemeralMessageInBackgroundWithMessageID:
//                                         -clearChatPreviewAndDeleteExpiredEphemeralMessageInBackgroundWithMessageID:
//                     WAEphemeralMessagesController -scheduleRemoveExpiredMessagesTask
//   always HD         WAABProperties      -media_default_hd_upload_quality_enabled / -ignore_default_hd_upload_quality_on_low_storage
//                                         -chat_media_quality_m2_jarvis_enabled / -image_max_edge / -image_max_kbytes
//                     WAMediaEditorConfiguration -isHDQualitySelectionAvailable
//                     WAMultiSendMediaItemQuality -imageMaximumEdge
//   view once open    WAMessage           -shouldExpireViewOnceContent / -isViewOnceExpired / -isPastViewOnceWindow /
//                                         -isViewOnceOpened / -canOpenViewOnceMessages
//                                         -markViewOnceMessageExpiredIfPossible / -setViewOnceMessageExpirationDate:postUpdateNotification:
//                     WAChatStorage       -deleteExpiredViewOnceContent:completion:
//   save in viewer    WAMediaBrowserViewController -canMediaBeSaved:
//   status ads        WAStatusViewerViewController -initWithStatus:...:originIndex:disableAds:shownFromStatusDetailScreen:userContext:
//                                         (and the variant with prebuiltSections:) - the disableAds flag is answered YES
//   incoming calls    WACallManager       -reportIncomingCallFromCallerJID:participantJIDs:lidToPhoneMapping:usernameMapping:
//                                         totalGroupParticipantCount:callID:groupJID:isVideo:isGroupCall:isCallLinkCall:
//                                         isCAPICall:isParticipantCoexUser:forceToReport:isVoiceChat:
//
// Rules it keeps, so it can never leave WhatsApp worse than it found it:
//   * nothing runs unless the entry is switched on and the app is one of TARGET_APPS;
//   * a hook body reads one boolean and either drops the call or lets the original run untouched;
//   * only the calls named above are touched. Nothing else in the app is redirected;
//   * the switch off puts every boolean back: the hooks stay installed and become pass-through, and a constant
//     (always) goes back to the method the app shipped, so WhatsApp's own behaviour returns without a relaunch.
//     Nothing is written to disk.

const VERSION = "2.6";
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
  trash_mark: false,
  keep_ephemeral: false,
  hd_always: false,
  view_once_reopen: false,
  view_once_save: false,
  hide_status_ads: false,
  block_calls: false
};

function loadFlags() {
  live.no_read_receipts = flag("no_read_receipts", true);
  live.no_status_view = flag("no_status_view", true);
  live.no_presence = flag("no_presence", true);
  live.no_typing = flag("no_typing", true);
  live.anti_revoke = flag("anti_revoke", true);
  live.trash_mark = flag("trash_mark", true);
  live.keep_ephemeral = flag("keep_ephemeral", true);
  live.hd_always = flag("hd_always", true);
  live.view_once_reopen = flag("view_once_reopen", true);
  live.view_once_save = flag("view_once_save", true);
  live.hide_status_ads = flag("hide_status_ads", true);
  live.block_calls = flag("block_calls", true);
}

function allOff() {
  for (const k in live) live[k] = false;
}

// ---------------- the 🗑️ badge ----------------
// The revoke hook sees every message the other side deletes before it reaches the chat, so its id is kept here.
// The bubble cell is then asked, on every layout, whether the message it shows is one of them; if it is, the badge
// is drawn on top of the bubble. The list is bounded: it only has to cover messages that can still be on screen.
const REVOKED_ID = [];
const REVOKED_MAX = 400;
const BADGE_TAG = 0x57545452;           // "WTTR" - marks the label this script added, so it is never added twice

function messageID(msg) {
  const names = ["stanzaID", "messageID", "uniqueKey", "uuid"];
  for (let i = 0; i < names.length; i++) {
    try {
      const v = msg[names[i]]();
      if (v && typeof v === "string" && v.length > 0) return v;
    } catch (e) { /* this build exposes another name; the next one is tried */ }
  }
  return "";
}

function rememberRevoked(msg) {
  try {
    const id = messageID(msg);
    if (!id || REVOKED_ID.indexOf(id) >= 0) return;
    REVOKED_ID.push(id);
    if (REVOKED_ID.length > REVOKED_MAX) REVOKED_ID.shift();
  } catch (e) { /* a message without a readable id simply gets no badge */ }
}

// The message(s) a bubble cell shows: the cell data's list, or - for a merged cell - the focused message.
function cellIsRevoked(cell) {
  try {
    const data = cell.cellData();
    const list = data ? data.messages() : null;
    if (list && list.length) {
      for (let i = 0; i < list.length; i++) {
        const id = messageID(list[i]);
        if (id && REVOKED_ID.indexOf(id) >= 0) return true;
      }
      return false;
    }
  } catch (e) { /* no cell data on this build: the focused message is tried below */ }
  try {
    const one = cell.focusedMessage();
    const id = one ? messageID(one) : "";
    return id.length > 0 && REVOKED_ID.indexOf(id) >= 0;
  } catch (e) { return false; }
}

function paintBadge(cell) {
  const view = cell.contentView();
  let badge = null;
  try { badge = view.viewWithTag_(BADGE_TAG); } catch (e) { return; }
  if (!live.trash_mark) {                 // switched off: a label already on screen goes away, nothing is added
    if (badge) badge.setHidden_(true);
    return;
  }
  if (!badge && REVOKED_ID.length === 0) return;
  const revoked = cellIsRevoked(cell);
  if (!badge) {
    if (!revoked) return;
    badge = cls("UILabel").alloc().init();
    badge.setTag_(BADGE_TAG);
    badge.setText_("🗑️");
    badge.setNumberOfLines_(1);
    try { badge.setFont_(cls("UIFont").systemFontOfSize_(12)); } catch (e) { }
    try { badge.setBackgroundColor_(cls("UIColor").clearColor()); } catch (e) { }
    view.addSubview_(badge);
  }
  const frame = view.bounds();
  badge.setFrame_([frame[2] - 26, frame[1] + 2, 22, 18]);
  badge.setHidden_(!revoked);
}

// ---------------- the hook bodies ----------------
// Every body gets (self, orig, ...args). Two outcomes:
//   * the switch is on: return without calling orig - the app never makes that call;
//   * the switch is off: orig runs with the arguments as they came.
//
// A void method is dropped by returning at all (the runtime does not run the original when the script returns
// something that is not the original's result). A method that answers a value is dropped by returning the
// answer that means "no": false for the two receipt gates, 1 for the old revoke processor.
function restore(orig, args) { return orig.apply(null, args); }

function body(p) {
  const feature = p.f;
  if (p.k === "no") {
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature]) return false;
      return restore(a[1], a.slice(2));
    };
  }
  if (p.k === "keep") {
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature]) return 1;
      return restore(a[1], a.slice(2));
    };
  }
  if (p.k === "typing") {
    // the chat-state enum: 1 = composing, 2 = recording audio; every other state (paused, gone) still goes out
    return function () {
      const a = Array.prototype.slice.call(arguments);
      const n = Number(a[2]);
      if (live[feature] && (n === 1 || n === 2)) return;
      return restore(a[1], a.slice(2));
    };
  }
  if (p.k === "statusview") {
    // -sendViewReceiptsForMessagesIfNeeded:isStatusReceipt: - only the status half is dropped, a view-once
    // message keeps its receipt so the sender is not left guessing
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature] && Number(a[3]) === 1) return;
      return restore(a[1], a.slice(2));
    };
  }
  if (p.k === "markread") {
    // -markChatSessions:read:sendReadReceipts:error: - the chats are still marked read here, only the
    // "tell the other side" flag is turned off
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature]) return a[1].call(null, a[2], a[3], false, a[5]);
      return restore(a[1], a.slice(2));
    };
  }
  if (p.k === "argyes") {
    // one BOOL argument of the call is answered YES and the call goes on: the app's own reader then builds
    // itself without the ad slots instead of being blocked from opening at all
    return function () {
      const a = Array.prototype.slice.call(arguments);
      const args = a.slice(2);
      if (live[feature] && p.i < args.length) args[p.i] = true;
      return restore(a[1], args);
    };
  }
  if (p.k === "num") {
    // a size / quality property answered with a larger number than the build ships with
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature]) return p.v;
      return restore(a[1], a.slice(2));
    };
  }
  if (p.k === "badge") {
    // the cell keeps its own layout first, then the 🗑️ label is placed on it (or hidden again on reuse)
    return function () {
      const a = Array.prototype.slice.call(arguments);
      const result = restore(a[1], a.slice(2));
      try { paintBadge(a[0]); } catch (e) { }
      return result;
    };
  }
  if (p.k === "remember") {
    // the same drop as "drop", and the id of the message is kept on the way - the badge is drawn from it
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature]) { rememberRevoked(a[2]); return; }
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
// c = class ("+C" for a class method), s = selector, f = the switch that owns it, k = the shape of the call,
// v = the number a "num" answers, i = the argument an "argyes" rewrites.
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

  // deleted messages stay - and the id of each one is kept for the badge
  { f: "anti_revoke", c: "WAChatStorage", s: "revokeIncomingMessage:triggeredByMessageWithID:onDate:outOfOrder:revokedByAdminUserJID:deferAction:", k: "remember" },
  { f: "anti_revoke", c: "WAStatusRevokeManager", s: "revokeIncomingStatus:senderJID:", k: "drop" },
  { f: "anti_revoke", c: "WADecryptedMessagePayloadMessageProcessorRevoke", s: "revokeIncomingWAStatusMessage:senderJID:isFromMe:userContext:", k: "drop" },
  { f: "anti_revoke", c: "WADecryptedMessagePayloadMessageProcessorRevoke", s: "shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:", k: "keep" },

  // the 🗑️ next to a message the other side deleted
  { f: "trash_mark", c: "WAMessageBubbleTableViewCell", s: "layoutSubviews", k: "badge" },

  // disappearing messages that stay
  { f: "keep_ephemeral", c: "WAChatStorage", s: "deleteExpiredEphemeralMessages:forcedUIRefresh:completion:", k: "drop" },
  { f: "keep_ephemeral", c: "WAChatStorage", s: "deleteExpiredEphemeralMessageInBackgroundWithMessageID:", k: "drop" },
  { f: "keep_ephemeral", c: "WAChatStorage", s: "clearChatPreviewAndDeleteExpiredEphemeralMessageInBackgroundWithMessageID:", k: "drop" },
  { f: "keep_ephemeral", c: "WAEphemeralMessagesController", s: "scheduleRemoveExpiredMessagesTask", k: "drop" },

  // always HD: the sizes the picker and the transcoder ask for
  { f: "hd_always", c: "WAMultiSendMediaItemQuality", s: "imageMaximumEdge", k: "num", v: 16384 },
  { f: "hd_always", c: "WAABProperties", s: "image_max_edge", k: "num", v: 16384 },
  { f: "hd_always", c: "WAABProperties", s: "image_max_kbytes", k: "num", v: 102400 },

  // view once opens again
  { f: "view_once_reopen", c: "WAMessage", s: "markViewOnceMessageExpiredIfPossible", k: "drop" },
  { f: "view_once_reopen", c: "WAMessage", s: "setViewOnceMessageExpirationDate:postUpdateNotification:", k: "drop" },
  { f: "view_once_reopen", c: "WAChatStorage", s: "deleteExpiredViewOnceContent:completion:", k: "drop" },

  // status ads: the viewer is built with disableAds = YES
  { f: "hide_status_ads", c: "WAStatusViewerViewController", s: "initWithStatus:initialStatusInfo:statusInfoItems:chainedStatusInfoItems:autoAdvanceChatSession:fromOrigin:originIndex:disableAds:shownFromStatusDetailScreen:userContext:", k: "argyes", i: 7 },
  { f: "hide_status_ads", c: "WAStatusViewerViewController", s: "initWithStatus:initialStatusInfo:statusInfoItems:chainedStatusInfoItems:prebuiltSections:autoAdvanceChatSession:fromOrigin:originIndex:disableAds:shownFromStatusDetailScreen:behaviorConfig:userContext:", k: "argyes", i: 8 },

  // incoming calls
  { f: "block_calls", c: "WACallManager", s: "reportIncomingCallFromCallerJID:participantJIDs:lidToPhoneMapping:usernameMapping:totalGroupParticipantCount:callID:groupJID:isVideo:isGroupCall:isCallLinkCall:isCAPICall:isParticipantCoexUser:forceToReport:isVoiceChat:", k: "drop" }
];

// ---------------- the constants ----------------
// Properties that answer YES/NO. The app is told the one value; switching the entry off puts the method the build
// shipped back (nothing is guessed about what that build would have answered).
const ALWAYS = [
  { f: "hd_always", c: "WAMediaEditorConfiguration", s: "isHDQualitySelectionAvailable", v: true },
  { f: "hd_always", c: "WAABProperties", s: "media_default_hd_upload_quality_enabled", v: true },
  { f: "hd_always", c: "WAABProperties", s: "ignore_default_hd_upload_quality_on_low_storage", v: false },
  { f: "hd_always", c: "WAABProperties", s: "chat_media_quality_m2_jarvis_enabled", v: false },

  { f: "view_once_reopen", c: "WAMessage", s: "shouldExpireViewOnceContent", v: false },
  { f: "view_once_reopen", c: "WAMessage", s: "isViewOnceExpired", v: false },
  { f: "view_once_reopen", c: "WAMessage", s: "isPastViewOnceWindow", v: false },
  { f: "view_once_reopen", c: "WAMessage", s: "isViewOnceOpened", v: false },
  { f: "view_once_reopen", c: "WAMessage", s: "canOpenViewOnceMessages", v: true },

  { f: "view_once_save", c: "WAMediaBrowserViewController", s: "canMediaBeSaved:", v: true }
];

// ---------------- install ----------------
let installed = 0;                      // hooks + constants the app really took
let hooked = false;                     // installed once; a setting change only flips the booleans
const missing = [];                     // what this build does not have, reported once
const perFeature = {};                  // feature -> "Class -selector" of the hooks that went in
const constants = {};                   // feature -> [setter] of the constants that went in

function apply() {
  const state = status();
  if (state !== "Ready") { log(LABEL + " " + VERSION + ": " + state + " - nothing hooked"); return; }
  loadFlags();
  if (hooked) {
    applyConstants();
    log(LABEL + " " + VERSION + ": settings applied - " + summary());
    return;
  }
  let took = 0;
  missing.length = 0;
  for (const k in perFeature) delete perFeature[k];
  for (const k in constants) delete constants[k];

  const note = function (feature, line) {
    if (!perFeature[feature]) perFeature[feature] = [];
    perFeature[feature].push(line);
  };

  for (let i = 0; i < ALWAYS.length; i++) {
    const a = ALWAYS[i];
    let set = null;
    try { set = always(a.c, a.s, a.v); } catch (e) { set = null; }
    if (typeof set === "function") {
      took++;
      (constants[a.f] = constants[a.f] || []).push(set);
      note(a.f, (a.v ? "+" : "-") + a.c + " " + a.s + " = " + (a.v ? "YES" : "NO"));
    } else {
      missing.push(a.c + " " + a.s);
    }
  }

  for (let i = 0; i < PLAN.length; i++) {
    const p = PLAN[i];
    let ok = false;
    try { ok = !!hook(p.c, p.s, body(p)); } catch (e) { log(LABEL + ": " + p.c + " " + p.s + ": " + e); }
    if (ok) {
      took++;
      note(p.f, (p.c.charAt(0) === "+" ? "+" : "-") + p.c.replace(/^\+/, "") + " " + p.s);
    } else {
      missing.push(p.c + " " + p.s);
    }
  }

  installed = took;
  hooked = true;
  applyConstants();
  log(LABEL + " " + VERSION + ": Ready - " + took + " of " + (PLAN.length + ALWAYS.length) + " hooks installed; " + summary());
  for (const f in perFeature) log(LABEL + " " + VERSION + ": " + f + " <- " + perFeature[f].join(" | "));
  if (missing.length) log(LABEL + " " + VERSION + ": not in this build: " + missing.join(" | "));
}

// Each constant follows its switch: on = the value above, off = the method the build shipped.
function applyConstants() {
  for (const f in constants) {
    const on = !!live[f];
    for (let i = 0; i < constants[f].length; i++) {
      try { constants[f][i](on); } catch (e) { log(LABEL + ": " + f + ": " + e); }
    }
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
  applyConstants();
  log(LABEL + " " + VERSION + ": off - WhatsApp's own behaviour is back (hooks pass through)");
}

// ---------------- run ----------------
// The Apps tab / the Tweaks tab: one switch owns all of it.
onSwitch(function (on) { if (on) apply(); else undo(); });

// A setting changed under the tweak: flip the booleans the hooks read, and the constants with them.
onPrefs(function () {
  if (!hooked) return;
  loadFlags();
  applyConstants();
  log(LABEL + " " + VERSION + ": settings changed - " + summary());
});

log(LABEL + " " + VERSION + ": " + status() + (flag("enabled", false) ? "" : " (switch off)"));
if (flag("enabled", false)) apply();
