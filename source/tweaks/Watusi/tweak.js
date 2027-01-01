// Watusi (script layer) - WhatsApp stealth, hooked into the app's own code.
//
// Every class and selector below is taken from a working, current WhatsApp tweak (Watusi for macOS, 2026 edition -
// src/WTPrivacyHooks.m, src/WTAntiRevokeHooks.m, src/WTMediaHooks.m) and not guessed: each entry is the class, the
// selector and the shape of the call. The log says which of them this build of WhatsApp actually has, and names the
// rest ("not in this build: ..."), so nothing is claimed to work without that line.
//
//   delivery receipts WAOutgoingAckHandler -sendDeliveryReceiptsForMessageStanzas:   (the "✓✓ arrived" ack; taken from
//                                         Watusi 3's PRIVACY_HOOKS, and the selector is in this build of WhatsApp too)
//   played receipts   XMPPConnectionMain  -sendPlayedReceiptsForMessages:           (the "I listened to your voice note")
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
//   the 🗑️ badge      WAMessageBubbleTableViewCell -layoutSubviews / -prepareForReuse. The state of the message is
//                     what decides it: the id the revoke hook above saw, or the build's own flags
//                     (isRevoked / isDeleted / revokedDate), or the app's own "deleted" placeholder text in the
//                     body or in the cell's labels. The cells on screen are also repainted by the script itself,
//                     because the app never redraws a cell whose revoke was dropped.
//   about in a chat   WAChatViewController / WAChatViewControllerNew -viewDidLayoutSubviews, reading
//                     -chatSession -> -contact -> aboutText (statusText in older builds) and drawing one thin bar.
//   disappearing msgs WAChatStorage       -deleteExpiredEphemeralMessages:forcedUIRefresh:completion:
//                                         -deleteExpiredEphemeralMessageInBackgroundWithMessageID:
//                                         -clearChatPreviewAndDeleteExpiredEphemeralMessageInBackgroundWithMessageID:
//                     WAEphemeralMessagesController -scheduleRemoveExpiredMessagesTask
//                     (the four calls this build has. The three other names older builds used are not hooked any more:
//                      they never answered here, so they were only noise in the log and in the count.)
//   always HD         WAABProperties      -media_default_hd_upload_quality_enabled / -ignore_default_hd_upload_quality_on_low_storage
//                                         -chat_media_quality_m2_jarvis_enabled / -image_max_edge / -image_max_kbytes
//                     WAMediaEditorConfiguration -isHDQualitySelectionAvailable
//                     WAMultiSendMediaItemQuality -imageMaximumEdge
//   view once open    WAMessage           -shouldExpireViewOnceContent / -isViewOnceExpired / -isPastViewOnceWindow /
//                                         -isViewOnceOpened / -canOpenViewOnceMessages
//                                         -markViewOnceMessageExpiredIfPossible / -setViewOnceMessageExpirationDate:postUpdateNotification:
//                     WAChatStorage       -deleteExpiredViewOnceContent:completion:
//   (save in a viewer: not shipped - see the note under the ALWAYS table. The reference tweak does not open a gate,
//    it adds a button of its own, and a script cannot give UIKit a target and an action.)
//   status ads        WAStatusViewerViewController -initWithStatus:...:originIndex:disableAds:shownFromStatusDetailScreen:userContext:
//                                         (and the variant with prebuiltSections:) - the disableAds flag is answered YES
//   incoming calls    WACallManager       -reportIncomingCallFromCallerJID:participantJIDs:lidToPhoneMapping:usernameMapping:
//                                         totalGroupParticipantCount:callID:groupJID:isVideo:isGroupCall:isCallLinkCall:
//                                         isCAPICall:isParticipantCoexUser:forceToReport:isVoiceChat:
//   labels (3.1)      WATextMessageSliceModelSnapshot -isForward / -isFrequentlyForwarded / -isEdited. The "Forwarded"
//                     and "Edited" words are drawn from this snapshot, so answering NO leaves the message itself alone.
//                     (The class and the three selectors were read out of the WhatsApp 26.47 binary, not guessed.)
//   forward limit     WAMessagePresenterHelper -areMessagesWithinForwardLimit: / -forwardLimit (a category). The gate
//     (3.1)           answers YES and the limit answers 1000, so the "five chats" stop is not taken. Nothing else in
//                     the forward path is touched.
//
// Rules it keeps, so it can never leave WhatsApp worse than it found it:
//   * nothing runs unless the entry is switched on and the app is one of TARGET_APPS;
//   * a hook body reads one boolean and either drops the call or lets the original run untouched;
//   * only the calls named above are touched. Nothing else in the app is redirected;
//   * the switch off puts every boolean back: the hooks stay installed and become pass-through, and a constant
//     (always) goes back to the method the app shipped, so WhatsApp's own behaviour returns without a relaunch.
//     Nothing is written to disk.

// 3.2-diag.1 is a DIAGNOSTIC build, not a feature build. Every switch, every class and every hook body is the same
// as 3.1; the difference is the `diag -` lines it writes through the same log() the rest of this script uses, which
// say what actually happens on a delete and on a cell layout: whether the revoke hook is entered at all and with a
// message in hand, which id that message gives up, which class the cells really are, which of the cell's selectors
// this build answers, and every ❌ label added, re-shown, hidden or removed - with the reason when it cannot be done.
// Nothing is written to disk, no manual inject is asked for, the load mode stays Stay without jinsb / Keep loaded,
// and the ALWAYS table (the save entry) is untouched. The DIAG block and its call sites go away in the next normal
// build; nothing else has to change with them.
const VERSION = "3.2-diag.1";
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
  no_delivery_receipts: false,
  no_played_receipts: false,
  no_status_view: false,
  no_presence: false,
  no_typing: false,
  anti_revoke: false,
  trash_mark: false,
  keep_ephemeral: false,
  hd_always: false,
  view_once_reopen: false,
  hide_status_ads: false,
  block_calls: false,
  chatbar_status: false,
  hide_forwarded: false,
  hide_edited: false,
  unlimited_forward: false
};

function loadFlags() {
  live.no_read_receipts = flag("no_read_receipts", true);
  live.no_delivery_receipts = flag("no_delivery_receipts", true);
  live.no_played_receipts = flag("no_played_receipts", true);
  live.no_status_view = flag("no_status_view", true);
  live.no_presence = flag("no_presence", true);
  live.no_typing = flag("no_typing", true);
  live.anti_revoke = flag("anti_revoke", true);
  live.trash_mark = flag("trash_mark", true);
  live.keep_ephemeral = flag("keep_ephemeral", true);
  live.hd_always = flag("hd_always", true);
  live.view_once_reopen = flag("view_once_reopen", true);
  live.hide_status_ads = flag("hide_status_ads", true);
  live.block_calls = flag("block_calls", true);
  live.chatbar_status = flag("chatbar_status", true);
  live.hide_forwarded = flag("hide_forwarded", true);
  live.hide_edited = flag("hide_edited", true);
  live.unlimited_forward = flag("unlimited_forward", true);
}

function allOff() {
  for (const k in live) live[k] = false;
}

// ---------------- the 🗑️ badge ----------------
// The revoke hook sees every message the other side deletes before it reaches the chat, so its id is kept here.
// The cell that shows that message then gets the label - on its next layout, and, because the app never lays that
// cell out again after a dropped revoke, on a repaint this script asks for itself right after the revoke (the same
// thing the reference tweak does: walk the windows and mark the cells, instead of waiting for the app to redraw).
// The list is bounded: it only has to cover messages that can still be on screen.
const REVOKED_ID = [];
const REVOKED_MAX = 400;
const BADGE_TAG = 0x57545452;           // "WTTR" - marks the label this script added, so it is never added twice
// The mark itself. A plain BMP character (U+274C) and not the bin (U+1F5D1 U+FE0F): the bin needs an emoji font and a
// variation selector, and on a build whose font does not carry it the label draws an empty box - the same "no mark"
// the badge was reported for. The cross is in every font WhatsApp ships, so either way the message is marked.
const BADGE_GLYPH = "❌";
const BADGE_W = 22;
const BADGE_H = 18;
const SWEEP_AFTER = 3;                  // repaints owed to a revoke (the cell may not exist yet at revoke time)

let badgeTalk = 60;                     // log lines the badge may spend: a device log has to stay readable
let sweepLeft = 0;                      // repaints still owed
let badgeStateSaid = "";                // which state source the install found, said once

// The time of the line, so a log can be matched with what happened on the phone.
function clock() {
  try {
    const d = new Date();
    const two = function (n) { return (n < 10 ? "0" : "") + n; };
    return two(d.getHours()) + ":" + two(d.getMinutes()) + ":" + two(d.getSeconds());
  } catch (e) { return "--:--:--"; }
}

function say(line) {
  if (badgeTalk <= 0) return;
  badgeTalk--;
  log(LABEL + " " + VERSION + ": badge - " + clock() + " " + line);
}

// ---------------- 3.2-diag.1: the temporary diagnostic lines ----------------
// Why these exist: on WhatsApp 26.49.75 a delete left no line in the log at all and no ❌ on the message, while the
// message itself stayed. A silence like that can come from three places that look identical from a phone, and this
// build is here to tell them apart in one run:
//   1. the revoke hook is not entered (the selector moved to another class) - nothing else would ever run;
//   2. the hook is entered but hands over no message, or a message with no id this build recognises - the id the
//      badge follows is then empty and the repaint is never asked for, which is exactly "no line, no mark";
//   3. the id is fine but the cell class or its selectors moved - the mark is then drawn nowhere.
// So: a line at every revoke (found / not found, the id and how it was read), a line naming the classes and asking
// each of them for layoutSubviews / prepareForReuse, and a line at every label that is added, re-shown, hidden or
// removed, with the reason when it cannot be done. The budget keeps a device log readable; the lines that matter
// (revoke, add, the class probe) are the first to be spent.
const DIAG = true;                      // (this whole block and its call sites are the diagnostic build)
const DIAG_SAY = 400;                   // lines this build may spend on diag
let diagLeft = DIAG_SAY;
let diagRewound = false;                // the "budget is out" line is said once
let layoutSeen = 0;                     // cells laid out while the badge had nothing to mark
let layoutSpoken = 0;                   // how many of those were written (the first few, then every 40th)
let watchLeft = 30;                     // cell probes the sweep may do (0.6 s apart, so about 18 s of them)
let watchLast = "";                     // the last cell picture, so an unchanged screen is not written twice
let watchProbed = false;                // the class table is written once, then only the screen picture changes

function diagLine(tag, text) {
  if (!DIAG) return;
  if (diagLeft <= 0) {
    if (diagRewound) return;
    diagRewound = true;
    log(LABEL + " " + VERSION + ": diag - " + clock() + " [budget] no more diag lines this run (" + DIAG_SAY + ")");
    return;
  }
  diagLeft--;
  log(LABEL + " " + VERSION + ": diag - " + clock() + " [" + tag + "] " + (text === undefined || text === null ? "" : String(text)));
}

function short(v, n) {
  let s = "";
  try { s = (v === null || v === undefined) ? "" : String(v); } catch (e) { s = ""; }
  const max = n || 30;
  return s.length > max ? s.slice(0, max) + "…" : s;
}

// Does this class answer this selector? Three answers, like hasMethod: yes / no / cannot be asked.
function sel(cname, sname) {
  const k = realClass(cname);
  if (!k) return "class absent";
  let yes = null;
  try { yes = k.instancesRespondToSelector_(sname); } catch (e) { yes = null; }
  if (yes === null || yes === undefined) return "cannot be asked";
  return (yes === true || Number(yes) === 1) ? "yes" : "no";
}

// The id of a message and where it came from, so a build that stopped answering one name says which.
function idTrace(msg) {
  if (msg === null || msg === undefined) return "message=nil";
  const bits = [];
  const names = ["stanzaID", "messageID", "stanzaId", "uuid"];
  for (let i = 0; i < names.length; i++) {
    let v = null, threw = false;
    try { v = msg[names[i]](); } catch (e) { threw = true; }
    bits.push(names[i] + "=" + (threw ? "throw" : (v ? short(v, 18) : "nil")));
  }
  const keys = ["uniqueKey", "key"];
  for (let i = 0; i < keys.length; i++) {
    let k = null, threw = false;
    try { k = msg[keys[i]](); } catch (e) { threw = true; }
    let inside = "";
    if (k && !threw) { try { inside = idOf(k, 1) || nameOf(k); } catch (e) { inside = "?"; } }
    bits.push(keys[i] + "=" + (threw ? "throw" : (k ? short(inside, 22) : "nil")));
  }
  return "id=" + (idOf(msg, 0) || "NONE") + " (" + bits.join(" ") + ")";
}

// How this build hands a cell its message(s): which accessor answers and with how many. Every question goes through
// ask(), the same accessor (and the same three-tries cap) the badge itself uses, so a diagnostic build cannot turn
// into a script that hammers a selector this build does not have on every layout.
function messagesTrace(cell) {
  const bits = [];
  const cd = ask(cell, "cellData");
  if (!cd) bits.push("cellData=nil");
  else {
    const list = ask(cd, "messages");
    bits.push("cellData.messages=" + (list ? String(list.length) : "nil"));
  }
  const names = ["focusedMessage", "message", "primaryMessage", "containerView"];
  for (let i = 0; i < names.length; i++) {
    const v = ask(cell, names[i]);
    bits.push(names[i] + "=" + (v ? nameOf(v) : "nil"));
  }
  return bits.join(" ");
}

// The classes a chat cell is called in the builds this project has seen, each asked for the three selectors the
// badge lives on. A build that renamed the cell shows up here as `ABSENT` while its neighbours are present.
const CELL_CANDIDATES = [
  "WAMessageBubbleTableViewCell", "WAMessageBubbleCell", "WAMessageCell", "WAMessageTableViewCell",
  "WAMessageContainerView", "WAMessageContainerHostingView", "WAMessage", "UITableViewCell"
];

function cellProbe() {
  const out = [];
  for (let i = 0; i < CELL_CANDIDATES.length; i++) {
    const n = CELL_CANDIDATES[i];
    let k = null;
    try { k = cls(n); } catch (e) { k = null; }
    if (!k) { out.push(n + " ABSENT"); continue; }
    out.push(n + " present [layoutSubviews=" + sel(n, "layoutSubviews")
      + " prepareForReuse=" + sel(n, "prepareForReuse")
      + " contentView=" + sel(n, "contentView") + "]");
  }
  return out.join(" | ");
}

// What is on screen right now: the bubble views this script can find by name, and the real class of every visible
// table cell. The second half is the part that still answers when the class was renamed.
function onScreenCells() {
  let named = [];
  try { named = views("WAMessageBubbleTableViewCell") || []; } catch (e) { named = []; }
  let tables = [];
  try { tables = views("UITableView") || []; } catch (e) { tables = []; }
  const classes = [];
  let seen = 0;
  for (let i = 0; i < tables.length && i < 6; i++) {
    let cells = [];
    try { cells = tables[i].visibleCells() || []; } catch (e) { cells = []; }
    for (let j = 0; j < cells.length && j < 40; j++) {
      seen++;
      let n = "?";
      try { n = nameOf(cells[j]); } catch (e) { n = "?"; }
      if (classes.indexOf(n) < 0) classes.push(n);
    }
  }
  return "bubble views=" + named.length + ", table cells=" + seen + " [" + (classes.join(", ") || "none") + "]";
}

// Once the screen shows a different set of cells, the classes and their selectors are written again. This is what
// says whether 26.49 still has WAMessageBubbleTableViewCell, without waiting for a delete to happen.
function diagCellWatch() {
  if (!DIAG) return;
  if (watchLeft <= 0) return;
  watchLeft--;
  let now = "";
  try { now = onScreenCells(); } catch (e) { now = "cell probe failed: " + short(e, 60); }
  if (now === watchLast) return;
  watchLast = now;
  if (!watchProbed) {
    watchProbed = true;
    diagLine("cells", now + " -> " + cellProbe());
    return;
  }
  diagLine("cells", now);
}

// The class a view really is, as its own description gives it ("<WAMessageBubbleTableViewCell: 0x...>").
function nameOf(v) {
  try {
    const s = String(v);
    const m = /^<([A-Za-z0-9_.]+)/.exec(s);
    if (m) return m[1];
  } catch (e) { }
  try { return String(v["class"]()); } catch (e) { }
  return "?";
}

// The id of a message. Current builds answer stanzaID, older ones messageID; the key object carries it as well.
function idOf(v, depth) {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (!depth) depth = 0;
  if (depth > 2) return "";
  const plain = ["stanzaID", "messageID", "stanzaId", "uuid"];
  for (let i = 0; i < plain.length; i++) {
    try {
      const x = v[plain[i]]();
      if (typeof x === "string" && x.length > 0) return x;
    } catch (e) { /* this build exposes another name; the next one is tried */ }
  }
  const keys = ["uniqueKey", "key"];
  for (let i = 0; i < keys.length; i++) {
    try {
      const k = v[keys[i]]();
      const s = k ? idOf(k, depth + 1) : "";
      if (s) return s;
    } catch (e) { }
  }
  return "";
}

function rememberRevoked(msg) {
  let id = "";
  try { id = idOf(msg, 0); } catch (e) { id = ""; }
  if (!id || REVOKED_ID.indexOf(id) >= 0) return id;
  REVOKED_ID.push(id);
  if (REVOKED_ID.length > REVOKED_MAX) REVOKED_ID.shift();
  return id;
}

// The message(s) a bubble cell shows. A build may expose them as cell data, as the focused message, or only
// through the bubble container inside the cell - so every way is tried instead of assuming one.
//
// A selector a build does not have answers nil and is noted by the runtime, so an accessor that keeps coming back
// empty is dropped after three tries: this runs on every layout, and a script may not fill the app's log.
const CELL_MESSAGE = ["focusedMessage", "message", "primaryMessage"];
const emptyAnswers = {};
const ASK_LIMIT = 3;

function ask(obj, name) {
  const misses = emptyAnswers[name] || 0;
  if (!obj || misses >= ASK_LIMIT) return null;
  let v = null;
  try { v = obj[name](); } catch (e) { v = null; }
  if (v !== null && v !== undefined) { emptyAnswers[name] = 0; return v; }
  emptyAnswers[name] = misses + 1;
  return null;
}

function messagesOf(cell) {
  const out = [];
  const add = function (m) { if (m && out.indexOf(m) < 0) out.push(m); };
  const addAll = function (o) {
    if (!o) return;
    const l = ask(o, "messages");
    if (l) for (let i = 0; i < l.length; i++) add(l[i]);
  };
  addAll(ask(cell, "cellData"));
  for (let i = 0; i < CELL_MESSAGE.length; i++) add(ask(cell, CELL_MESSAGE[i]));
  const holder = ask(cell, "containerView");
  if (holder) addAll(ask(holder, "cellData"));
  return out;
}

// ---------------- what "deleted" means here ----------------
// Three sources, in this order, because the id is only known when this script saw the revoke itself:
//   1. the build's own state of the message: isRevoked / isDeleted / wasRevoked, or a revokedDate on it;
//   2. the id this script kept from the revoke hook;
//   3. the app's own placeholder text: the body the build puts where the message was, and the labels of the cell.
// A message that came in before this script was loaded (an old chat, a sync, a relaunch) is still caught by 1 and 3.
const DELETED_TEXT = [
  "🚫", "this message was deleted", "you deleted this message", "message was deleted", "deleted message",
  "تم حذف هذه الرسالة", "تم حذف الرسالة", "حذفت هذه الرسالة", "حُذفت هذه الرسالة", "هذه الرسالة تم حذفها",
  "mensaje eliminado", "message supprimé", "mensagem apagada", "messaggio eliminato"
];

function looksDeleted(text) {
  if (!text || typeof text !== "string") return false;
  const t = text.toLowerCase();
  for (let i = 0; i < DELETED_TEXT.length; i++) {
    if (t.indexOf(DELETED_TEXT[i]) >= 0) return true;
  }
  return false;
}

// The body a message carries, whatever this build calls it.
function textOf(msg) {
  if (!msg) return "";
  const names = ["text", "body", "messageText", "displayText"];
  for (let i = 0; i < names.length; i++) {
    let t = null;
    try { t = msg[names[i]](); } catch (e) { t = null; }
    if (typeof t === "string" && t.length) return t;
  }
  return "";
}

// The build's own delete flags, or "" when it does not say the message is deleted.
function stateOf(msg) {
  if (!msg) return "";
  const flags = ["isRevoked", "isDeleted", "wasRevoked", "isRevokedForMe", "isMessageRevoked"];
  for (let i = 0; i < flags.length; i++) {
    let v = null;
    try { v = msg[flags[i]](); } catch (e) { v = null; }
    if (v === true) return flags[i];
  }
  let when = null;
  try { when = msg["revokedDate"](); } catch (e) { when = null; }
  if (when) return "revokedDate";
  return "";
}

// Why this message counts as deleted: "isRevoked" / "id" / "text", or "" when it does not.
function deletedReason(msg) {
  const state = stateOf(msg);
  if (state) return state;
  let id = "";
  try { id = idOf(msg, 0); } catch (e) { id = ""; }
  if (id && REVOKED_ID.indexOf(id) >= 0) return "id";
  if (looksDeleted(textOf(msg))) return "text";
  return "";
}

// The message of this cell that the other side deleted, with the reason, or null.
function deletedOf(cell) {
  const list = messagesOf(cell);
  for (let i = 0; i < list.length; i++) {
    const why = deletedReason(list[i]);
    if (why) return { msg: list[i], why: why };
  }
  return null;
}

// A label of the cell that carries the app's own "deleted" placeholder - what a build shows when it has no
// message object to hand over (or when the cell is being reused while the revoke lands).
let LABEL_CLASS = null;

function labelClass() {
  if (LABEL_CLASS === null) {
    try { LABEL_CLASS = cls("UILabel") || false; } catch (e) { LABEL_CLASS = false; }
  }
  return LABEL_CLASS;
}

function cellSaysDeleted(content) {
  const kind = labelClass();
  if (!kind || !content) return false;
  let level = [];
  try {
    const subs = content.subviews();
    for (let i = 0; i < subs.length; i++) level.push(subs[i]);
  } catch (e) { return false; }
  for (let d = 0; d < 4 && level.length; d++) {
    const next = [];
    for (let i = 0; i < level.length && next.length < 120; i++) {
      const v = level[i];
      let yes = false;
      try { yes = !!v.isKindOfClass_(kind); } catch (e) { yes = false; }
      if (yes) {
        let t = null;
        try { t = v.text(); } catch (e) { t = null; }
        if (looksDeleted(t)) return true;
      }
      try {
        const subs = v.subviews();
        for (let j = 0; j < subs.length; j++) next.push(subs[j]);
      } catch (e) { }
    }
    level = next;
  }
  return false;
}

// Where the bubble itself sits in the cell, so the label goes next to it and not on the text.
let BUBBLE_CLASSES = null;

function bubbleClasses() {
  if (BUBBLE_CLASSES) return BUBBLE_CLASSES;
  BUBBLE_CLASSES = [];
  const names = ["WAMessageContainerView", "WAMessageContainerHostingView"];
  for (let i = 0; i < names.length; i++) {
    try { const k = cls(names[i]); if (k) BUBBLE_CLASSES.push(k); } catch (e) { }
  }
  return BUBBLE_CLASSES;
}

function bubbleIn(content) {
  const kinds = bubbleClasses();
  if (!kinds.length) return null;
  let level = [];
  try {
    const subs = content.subviews();
    for (let i = 0; i < subs.length; i++) level.push(subs[i]);
  } catch (e) { return null; }
  for (let d = 0; d < 5 && level.length; d++) {
    const next = [];
    for (let i = 0; i < level.length && next.length < 200; i++) {
      const v = level[i];
      for (let k = 0; k < kinds.length; k++) {
        let yes = false;
        try { yes = !!v.isKindOfClass_(kinds[k]); } catch (e) { yes = false; }
        if (yes) return v;
      }
      try {
        const subs = v.subviews();
        for (let j = 0; j < subs.length; j++) next.push(subs[j]);
      } catch (e) { }
    }
    level = next;
  }
  return null;
}

function badgeRect(content, msg) {
  let w = 320, h = 44;
  try {
    const b = content.bounds();
    w = Number(b[2]) || w;
    h = Number(b[3]) || h;
  } catch (e) { }
  let outgoing = true;
  if (msg) {
    const mine = ask(msg, "isFromMe");          // false is a real answer; only an empty one is "no such method"
    if (mine !== null && mine !== undefined) outgoing = !!mine;
  }
  let x = outgoing ? w - BADGE_W - 4 : 4;
  let y = Math.max(0, h - BADGE_H - 2);
  const bubble = bubbleIn(content);
  if (bubble) {
    try {
      const r = content.convertRect_fromView_(bubble.bounds(), bubble);
      if (r && Number(r[2]) > 4) {
        outgoing = Number(r[0]) + Number(r[2]) / 2 > w / 2;
        x = outgoing ? Math.round(Number(r[0]) - BADGE_W - 6) : Math.round(Number(r[0]) + Number(r[2]) + 6);
        y = Math.round(Number(r[1]) + Number(r[3]) / 2 - BADGE_H / 2);
      }
    } catch (e) { }
  }
  if (x < 2) x = 2;
  if (x > w - BADGE_W - 2) x = w - BADGE_W - 2;
  if (y < 0) y = 0;
  return [x, y, BADGE_W, BADGE_H];
}

// true when this cell's message is one the other side deleted (the label is then on it and visible).
function paintBadge(cell) {
  let content = null;
  try { content = cell.contentView(); } catch (e) { diagLine("badge", "skip: contentView threw on " + nameOf(cell)); return false; }
  if (!content) { diagLine("badge", "skip: " + nameOf(cell) + " answers no contentView"); return false; }
  let badge = null;
  try { badge = content.viewWithTag_(BADGE_TAG); } catch (e) { badge = null; }
  if (!live.trash_mark) {                 // switched off: a label already on screen goes away, nothing is added
    if (badge) {
      try { badge.setHidden_(true); } catch (e) { }
      diagLine("badge", "removed: hid the label on " + nameOf(cell) + " (trash_mark off)");
    }
    return false;
  }
  // the message state is the first thing asked: it is the only source that also knows about a message that came
  // in before this script was loaded. The id this script kept, and the app's own placeholder, are the backups.
  const hit = deletedOf(cell);
  let why = hit ? hit.why : "";
  if (!why && cellSaysDeleted(content)) why = "cell text";
  if (!badge) {
    if (!why) {
      // the line that settles "the cell is laid out but nothing is marked": which accessor this build answers with
      layoutSeen++;
      if (layoutSpoken < 6 || layoutSeen % 40 === 0) {
        layoutSpoken++;
        diagLine("badge", "layout " + layoutSeen + ": " + nameOf(cell) + " has nothing to mark; " + messagesTrace(cell));
      }
      return false;
    }
    diagLine("badge", "add: " + nameOf(cell) + " reason=" + why + "; " + messagesTrace(cell));
    try { badge = cls("UILabel").alloc().init(); } catch (e) {
      say("this build gives no label");
      diagLine("badge", "add FAILED: this build has no UILabel");
      return false;
    }
    try { badge.setTag_(BADGE_TAG); } catch (e) { }
    try { badge.setText_(BADGE_GLYPH); } catch (e) { }
    try { badge.setNumberOfLines_(1); } catch (e) { }
    try { badge.setFont_(cls("UIFont").systemFontOfSize_(12)); } catch (e) { }
    try { badge.setTextAlignment_(1); } catch (e) { }        // centred, so the cross sits in the middle of the pill
    try {
      badge.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0, 0.55));
      badge.layer().setCornerRadius_(BADGE_H / 2);
      badge.setClipsToBounds_(true);
    } catch (e) { }
    try { content.addSubview_(badge); } catch (e) {
      say("the label cannot be added to the cell");
      diagLine("badge", "add FAILED: addSubview threw on " + nameOf(cell));
      return false;
    }
    if (why && why !== "id") say("marked by " + why + " (no id on the way)");
    diagLine("badge", "added: " + BADGE_GLYPH + " on " + nameOf(cell) + " reason=" + why);
  }
  let wasHidden = null;
  try { wasHidden = badge.isHidden(); } catch (e) { wasHidden = null; }
  try { badge.setFrame_(badgeRect(content, hit ? hit.msg : null)); } catch (e) { diagLine("badge", "frame FAILED on " + nameOf(cell)); }
  try { badge.setHidden_(!why); } catch (e) { diagLine("badge", "hide FAILED on " + nameOf(cell)); }
  if (why) { try { content.bringSubviewToFront_(badge); } catch (e) { } }
  if (why && wasHidden === true) diagLine("badge", "re-shown: label was hidden, now visible on " + nameOf(cell) + " reason=" + why);
  if (!why && wasHidden === false) diagLine("badge", "hidden: this cell is no longer deleted (" + nameOf(cell) + ")");
  return !!why;
}

// The cells on screen, marked or unmarked: what the app itself would not redraw after a dropped revoke.
// Answers [how many, how many marked, which cell classes they really are].
function repaintCells() {
  let cells = [];
  try { cells = views("WAMessageBubbleTableViewCell") || []; } catch (e) { cells = []; }
  let hit = 0;
  const kinds = [];
  for (let i = 0; i < cells.length; i++) {
    let n = "?";
    try { n = nameOf(cells[i]); } catch (e) { n = "?"; }
    if (kinds.indexOf(n) < 0) kinds.push(n);
    let drew = false;
    try { drew = paintBadge(cells[i]); } catch (e) { drew = false; }
    if (drew) hit++;
  }
  return [cells.length, hit, kinds.join(", ") || "none"];
}

// The revoke arrives on the app's own messaging thread, so the cells are not touched from inside that call: one
// short step later, on this script's own queue, is where the repaint happens.
let lastRevoke = "";

function requestRepaint(id) {
  lastRevoke = id || "";
  sweepLeft = SWEEP_AFTER;
  try { after(0.15, repaintSoon); } catch (e) { }
}

function repaintSoon() {
  const r = repaintCells();
  say("revoked " + (lastRevoke || "?") + ": " + r[0] + " cell(s) [" + r[2] + "], " + r[1] + " marked");
  diagLine("repaint", "after the revoke (" + (lastRevoke || "no id") + "): " + onScreenCells());
}

// The few repaints a revoke owes: the cell for that message may only be built after the revoke came in.
function badgeSweep() {
  // the diagnostic looks at the screen first (it is the only thing that says which class the cells really are on a
  // build where the revoke never arrived), and only while it still has probes left
  diagCellWatch();
  if (!live.trash_mark || sweepLeft <= 0) return;
  sweepLeft--;
  const r = repaintCells();
  // the last repaint of a revoke says what it saw: the real cell classes, how many are on screen, how many carry the
  // mark. A revoke that lands on a cell the app built later is what this line is for.
  if (sweepLeft === 0) say("swept: " + r[0] + " cell(s) [" + r[2] + "], " + r[1] + " marked");
  return r;
}

// Which of the classes the badge reads are in this build of WhatsApp - one line, so the next log says it.
function badgeProbe() {
  const names = ["WAMessageBubbleTableViewCell", "WAMessageContainerView", "WAMessageContainerHostingView", "WAMessage"];
  const have = [], miss = [];
  for (let i = 0; i < names.length; i++) {
    let k = null;
    try { k = cls(names[i]); } catch (e) { k = null; }
    (k ? have : miss).push(names[i]);
  }
  return "cells here at " + clock() + ": " + (have.join(", ") || "none")
    + (miss.length ? "; missing: " + miss.join(", ") : "")
    + "; state read from the message itself (isRevoked / isDeleted / revokedDate) then its id, then the deleted text";
}

// ---------------- the about bar in a chat ----------------
// Watusi 3 1.3.34 calls this "About on chats" (its switch is wChatBarStatus). The bar is drawn by this script: the
// chat screen is asked for its session, the session for its contact, the contact for its about text, and a thin
// label is laid under the screen's own top edge. Nothing is asked while the switch is off, and a build that does
// not answer one of the three names says so in the log instead of drawing an empty bar.
const CHATBAR_TAG = 0x57544342;          // "WTCB"
const CHATBAR_H = 18;
let barTalk = 8;
let barSaid = "";                       // which accessor answered, said once

function barSay(line) {
  if (barTalk <= 0) return;
  barTalk--;
  log(LABEL + " " + VERSION + ": about bar - " + clock() + " " + line);
}

// The about text of a contact, whichever name this build gives it.
function aboutOf(contact) {
  if (!contact) return "";
  const names = ["aboutText", "statusText", "aboutTextStatus", "about"];
  for (let i = 0; i < names.length; i++) {
    let t = null;
    try { t = contact[names[i]](); } catch (e) { t = null; }
    if (typeof t === "string" && t.length) {
      if (barSaid !== names[i]) { barSaid = names[i]; barSay("contact " + names[i] + " answers"); }
      return t;
    }
  }
  return "";
}

function aboutOnScreen(vc) {
  let session = null;
  try { session = vc.chatSession(); } catch (e) { session = null; }
  if (!session) return "";
  let contact = null;
  try { contact = session.contact(); } catch (e) { contact = null; }
  return aboutOf(contact);
}

function paintAboutBar(vc) {
  let view = null;
  try { view = vc.view(); } catch (e) { return; }
  if (!view) return;
  let bar = null;
  try { bar = view.viewWithTag_(CHATBAR_TAG); } catch (e) { bar = null; }
  let text = "";
  if (live.chatbar_status) { try { text = aboutOnScreen(vc) || ""; } catch (e) { text = ""; } }
  if (!live.chatbar_status || !text) {
    if (bar) { try { bar.setHidden_(true); } catch (e) { } }
    return;
  }
  if (!bar) {
    try { bar = cls("UILabel").alloc().init(); } catch (e) { barSay("this build gives no label"); return; }
    try { bar.setTag_(CHATBAR_TAG); } catch (e) { }
    try { bar.setNumberOfLines_(1); } catch (e) { }
    try { bar.setFont_(cls("UIFont").systemFontOfSize_(12)); } catch (e) { }
    try { bar.setTextAlignment_(1); } catch (e) { }         // centred
    try {
      bar.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0, 0.05));
      bar.setClipsToBounds_(true);
    } catch (e) { }
    try { view.addSubview_(bar); } catch (e) { barSay("the bar cannot be added to the chat screen"); return; }
    if (barSaid !== "drawn") { barSaid = "drawn"; barSay("drawn on " + nameOf(vc)); }
  }
  let w = 320, top = 0;
  try { const b = view.bounds(); w = Number(b[2]) || w; } catch (e) { }
  try { const s = view.safeAreaInsets(); top = Number(s[0]) || 0; } catch (e) { top = 0; }
  try { bar.setFrame_([0, top, w, CHATBAR_H]); } catch (e) { }
  try { bar.setText_(String(text).slice(0, 90)); } catch (e) { }
  try { bar.setHidden_(false); } catch (e) { }
  try { view.bringSubviewToFront_(bar); } catch (e) { }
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
  if (p.k === "yes") {
    // a method that answers a value and the answer means "allowed" (the forward-limit question)
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature]) return true;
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
  if (p.k === "badgeReuse") {
    // the cell goes back to the pool: the label is hidden before another message can inherit it
    return function () {
      const a = Array.prototype.slice.call(arguments);
      let content = null;
      try { content = a[0].contentView(); } catch (e) { content = null; }
      if (content) {
        let b = null;
        try { b = content.viewWithTag_(BADGE_TAG); } catch (e) { b = null; }
        try { if (b) b.setHidden_(true); } catch (e) { }
        diagLine("reuse", nameOf(a[0]) + " back to the pool: " + (b ? "label hidden" : "no label on it"));
      } else {
        diagLine("reuse", nameOf(a[0]) + " back to the pool: it answers no contentView");
      }
      return restore(a[1], a.slice(2));
    };
  }
  if (p.k === "chatbar") {
    // after the chat screen laid itself out, the about bar is put under its top edge (or hidden when off)
    return function () {
      const a = Array.prototype.slice.call(arguments);
      const result = restore(a[1], a.slice(2));
      try { paintAboutBar(a[0]); } catch (e) { }
      return result;
    };
  }
  if (p.k === "remember") {
    // the same drop as "drop", and the id of the message is kept on the way - the badge is drawn from it.
    // The app never redraws that cell after a dropped revoke, so the cells on screen are repainted from here.
    return function () {
      const a = Array.prototype.slice.call(arguments);
      const msg = a[2];
      const on = !!live[feature];
      // the entry line is written whatever the switch says: "the hook was never entered" and "it was entered but
      // handed nothing" are two different bugs and this is the line that tells them apart
      diagLine("revoke", "entered; " + feature + "=" + (on ? "on" : "off")
        + "; message " + (msg ? "found (" + nameOf(msg) + ")" : "NOT found (arg is " + (msg === null ? "null" : typeof msg) + ")")
        + "; " + idTrace(msg)
        + "; state=" + (stateOf(msg) || "-")
        + "; kept so far=" + REVOKED_ID.length
        + "; trash_mark=" + (live.trash_mark ? "on" : "off"));
      if (on) {
        const id = rememberRevoked(msg);
        const ask = live.trash_mark && REVOKED_ID.length > 0;
        diagLine("revoke", "kept id=" + (id || "NONE (this message gave no id this build answers - the badge cannot follow it)")
          + "; repaint=" + (ask ? "asked, runs in 0.15 s" : "not asked"
            + (live.trash_mark ? " (no id was kept)" : " (trash_mark off)")));
        if (ask) requestRepaint(id);
        return;
      }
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
// The revoke below is written once: the diagnostic probe asks the same string, so the two can never drift apart.
const REVOKE_SEL = "revokeIncomingMessage:triggeredByMessageWithID:onDate:outOfOrder:revokedByAdminUserJID:deferAction:";
const PLAN = [
  // read receipts
  { f: "no_read_receipts", c: "XMPPConnectionMain", s: "sendReadReceiptsForMessagesIfNeeded:", k: "drop" },
  { f: "no_read_receipts", c: "XMPPConnectionMain", s: "sendReadReceiptsForMessagesIfNeeded:peripheralDeviceOrigin:", k: "drop" },
  { f: "no_read_receipts", c: "XMPPConnection", s: "sendReadReceiptsForMessagesIfNeeded:", k: "drop" },
  { f: "no_read_receipts", c: "+XMPPConnectionMain", s: "shouldSendReadReceiptForMessage:userContext:", k: "no" },
  { f: "no_read_receipts", c: "+XMPPConnectionMain", s: "shouldSendNonSelfReadReceiptForMessage:userContext:", k: "no" },
  { f: "no_read_receipts", c: "WAChatManager", s: "sendReadReceiptsForMessagesBeforeAndIncludingMessage:inChatSession:isMarkedByUser:", k: "drop" },
  { f: "no_read_receipts", c: "WAChatManager", s: "markChatSessions:read:sendReadReceipts:error:", k: "markread" },

  // delivery / played receipts (added in 3.0 from the reference tweak; both selectors are in this build)
  { f: "no_delivery_receipts", c: "WAOutgoingAckHandler", s: "sendDeliveryReceiptsForMessageStanzas:", k: "drop" },
  { f: "no_played_receipts", c: "XMPPConnectionMain", s: "sendPlayedReceiptsForMessages:", k: "drop" },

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
  { f: "anti_revoke", c: "WAChatStorage", s: REVOKE_SEL, k: "remember" },
  { f: "anti_revoke", c: "WAStatusRevokeManager", s: "revokeIncomingStatus:senderJID:", k: "drop" },
  { f: "anti_revoke", c: "WADecryptedMessagePayloadMessageProcessorRevoke", s: "revokeIncomingWAStatusMessage:senderJID:isFromMe:userContext:", k: "drop" },
  { f: "anti_revoke", c: "WADecryptedMessagePayloadMessageProcessorRevoke", s: "shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:", k: "keep" },

  // the 🗑️ next to a message the other side deleted
  { f: "trash_mark", c: "WAMessageBubbleTableViewCell", s: "layoutSubviews", k: "badge" },
  { f: "trash_mark", c: "WAMessageBubbleTableViewCell", s: "prepareForReuse", k: "badgeReuse" },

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
  { f: "block_calls", c: "WACallManager", s: "reportIncomingCallFromCallerJID:participantJIDs:lidToPhoneMapping:usernameMapping:totalGroupParticipantCount:callID:groupJID:isVideo:isGroupCall:isCallLinkCall:isCAPICall:isParticipantCoexUser:forceToReport:isVoiceChat:", k: "drop" },

  // the contact's about ("نبذة") in a thin bar on the chat screen
  { f: "chatbar_status", c: "WAChatViewController", s: "viewDidLayoutSubviews", k: "chatbar" },
  { f: "chatbar_status", c: "WAChatViewControllerNew", s: "viewDidLayoutSubviews", k: "chatbar" },

  // 3.1 - labels on the message the other side does not need to see, and the forward limit.
  // The three label flags live on the snapshot the text slice is drawn from (the class was read out of the
  // WhatsApp 26.47 binary itself, not guessed), so switching them answers the drawing code and touches nothing else.
  { f: "hide_forwarded", c: "WATextMessageSliceModelSnapshot", s: "isForward", k: "no" },
  { f: "hide_forwarded", c: "WATextMessageSliceModelSnapshot", s: "isFrequentlyForwarded", k: "no" },
  { f: "hide_edited", c: "WATextMessageSliceModelSnapshot", s: "isEdited", k: "no" },

  // the "you can only forward to 5 chats" gate: the presenter asks whether the selection is inside the limit and
  // reads the limit itself. Both are on WAMessagePresenterHelper (a category), both are in this build.
  { f: "unlimited_forward", c: "WAMessagePresenterHelper", s: "areMessagesWithinForwardLimit:", k: "yes" },
  { f: "unlimited_forward", c: "WAMessagePresenterHelper", s: "forwardLimit", k: "num", v: 1000 }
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

  // Save: not in this table any more. WhatsApp 26.47 does not answer any of the five gates this entry used to answer
  // (canMediaBeSaved: / isMediaActionSaveEnabled / canSaveStatusMedia / canSaveCurrentStatus / shouldShowSaveButton -
  // the device log named every one of them "does not exist"), and the reference tweak does not open a gate either: it
  // adds a save button of its own (viewOnceToolbarItemsControllerForController: + its own tap handler). A script cannot
  // hand UIKit a target and an action, so a drawn button would be a picture that does nothing. A switch with nothing
  // behind it is exactly what this project does not ship - so the entry is gone and the install log says one line.
  // (The status viewer's own save button is a separate question: on the builds that have it, it is the app's, not ours.)
];

// ---------------- what this build really has ----------------
// hook() already answers NO for a method that is not there, but always() does not: the runtime hands a block back
// even when fixed_make() found nothing, so the old count treated a missing constant as installed. The class is asked
// first (instancesRespondToSelector:, or respondsToSelector: for a "+" class method) and that answer is what the count
// uses. Three answers, not two: true / false, and null when the class cannot be asked at all. A null never keeps a
// hook out - hook() asks the same question itself and answers it - but it does keep a constant out, because always()
// cannot report that it missed.
function realClass(cname) {
  try { return cls(cname.replace(/^[+-]/, "")) || null; } catch (e) { return null; }
}

function hasMethod(cname, sname) {
  const meta = cname.charAt(0) === "+";
  const k = realClass(cname);
  if (!k) return false;
  let yes = null;
  try { yes = meta ? k.respondsToSelector_(sname) : k.instancesRespondToSelector_(sname); } catch (e) { yes = null; }
  if (yes === null || yes === undefined) return null;
  return yes === true || Number(yes) === 1;
}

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
    if (hasMethod(a.c, a.s) !== true) { missing.push(a.c + " " + a.s); continue; }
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
    if (hasMethod(p.c, p.s) === false) { missing.push(p.c + " " + p.s); continue; }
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
  try { every(0.6, badgeSweep); } catch (e) { }
  say(badgeProbe());
  // ---- 3.2-diag.1: what this build answers, straight after the install ----
  // The first line is the one that proves the channel: these are ordinary log() calls, the same ones every other
  // line in this file uses, and the app prints them as "[JS org.jinsb.watusi] ..." in jinsb's Log.
  diagLine("wiring", "log() is the app's own line ([JS org.jinsb.watusi] in jinsb's Log); load mode unchanged "
    + "(Stay without jinsb / Keep loaded, no manual inject asked); nothing written to disk; the save entry stays out "
    + "of the catalog, as it has since 3.0, and nothing was touched here");
  const revokeHere = hasMethod("WAChatStorage", REVOKE_SEL);
  diagLine("hooks", "revoke on WAChatStorage = "
    + (revokeHere === true ? "present" : revokeHere === false ? "ABSENT" : "the class cannot be asked")
    + "; anti_revoke=" + (live.anti_revoke ? "on" : "off")
    + "; trash_mark=" + (live.trash_mark ? "on" : "off")
    + "; glyph=" + BADGE_GLYPH
    + "; cells hooked=" + ((perFeature["trash_mark"] || []).length));
  diagLine("cells", "probe at install: " + cellProbe());
  diagLine("cells", "on screen at install: " + onScreenCells());
  applyConstants();
  log(LABEL + " " + VERSION + ": Ready - " + took + " of " + (PLAN.length + ALWAYS.length) + " hooks installed (each one asked the class first); " + summary());
  log(LABEL + " " + VERSION + ": save - not shipped: this build answers none of the five viewer save gates, and the "
    + "reference tweak adds its own button (needs a target and an action a script cannot give). Nothing drawn, nothing faked.");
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
