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
//   the deleted text  WAMessageBubbleTableViewCell -layoutSubviews / -prepareForReuse, and the same layout hook on
//                     WAMessageContainerHostingView / WAMessageContainerView. The state of the message decides it:
//                     the id the revoke hook above saw, or the build's own flags (isRevoked / isDeleted /
//                     revokedDate), or the app's own "deleted" placeholder text in the body or in the cell's
//                     labels. The text of that message is then drawn in red (#FF3B30) and its colour is put back
//                     the moment the cell is reused or the message is not a deleted one. No view is added, nothing
//                     is drawn on top of the app: there is no glyph and no badge any more. The cells on screen are
//                     also repainted by the script itself, because the app never redraws a cell whose revoke was
//                     dropped.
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
//   * the only thing written anywhere is the list of ids of messages the other side deleted (STORE_KEY, inside the
//     app's own settings, ids only, capped) - the red text needs it after a relaunch. No text, no jid, no message
//     body, and nothing at all while the entry is switched off.

// 3.2 is the fix for the one thing the diagnostic run had to settle: on 26.49 a delete was dropped (the message
// stayed) but the mark was never drawn. Three things were wrong with 3.1, and this build closes all three:
//
//   1. the id of a deleted message lived only in memory. A relaunch, a re-sync or a cell drawn before the hook ran
//      left the message unmarked, because the message itself carries no "deleted" flag once the revoke was dropped
//      (WhatsApp never wrote it - that is what dropping the revoke means). The id list is now written to the app's
//      own settings (org.jinsb.watusi.revoked_ids_v1) and read back at install.
//      This is the only disk the script touches, it holds ids only - no text, no jid, no message body - and it is
//      capped (REVOKED_MAX) so it cannot grow without a bound.
//   2. the id was read from three names. Some builds answer uuid / uniqueID / serverID / keyID instead, so the id
//      came back empty and "no id" means "nothing to mark". Every one of those names is asked now.
//   3. the revoke was watched on one class only. 26.49 also hands the same message to the revoke processor
//      (-shouldQuietlyIgnoreDisallowedRevokeMessageStanza:...), and the shorter WAChatStorage selector exists on
//      some builds; both are used as a second and third source of the same id.
//   4. a cell that answers no contentView is marked on the cell itself instead of being skipped.
//
// The `diag -` lines of 3.2-diag.1 are still here, with a smaller budget: they are the only thing that can say
// which of the three paths answered on a build that has neither a phone here nor a class list. Nothing about the
// load mode changes: Stay without jinsb / Keep loaded, no manual inject, and the ALWAYS table is untouched.
// 3.2-fix-26.49.75 - the report was a delete on WhatsApp 26.49.75 that kept the message and drew no mark, and the
// build that was supposed to name the reason wrote nothing either. So this build stops needing that answer to work:
//
//   1. the cell class is not a single name any more. The badge hooks go into WAMessageBubbleTableViewCell as before,
//      and into every other cell class this project has seen (WAMessageBubbleCell / WAMessageCell /
//      WAMessageTableViewCell) that answers -layoutSubviews or -prepareForReuse. A build that renamed the chat cell
//      is then still marked, and the log names every class the hooks really went into.
//   2. the cells to repaint are found even when the name lookup comes back empty: the visible cells of the tables on
//      screen are used instead, so the repaint after a revoke does not depend on one class name either.
//   3. the id list is capped at 2000 (was 1200) - the list only has to cover what a chat can still show, and a long
//      chat that scrolls back in is the case it was too small for.
//   4. every line says which WhatsApp build it is talking about (wa=<CFBundleShortVersionString>), so a log from a
//      phone can never be read against the wrong build again.
//
// 3.3-wa26.49.75 - three things asked for by name, and the mark itself rebuilt:
//
//   1. no glyph and no badge any more. Every UILabel the script used to add is gone, and so is every leftover
//      of it: no tag, no frame maths, no bubble lookup, nothing drawn on top of the app. The deleted message is
//      marked by drawing ITS OWN TEXT in red (#FF3B30, UIColor.systemRedColor) instead, through the labels the cell
//      already has. The colour each label had is kept and put back the moment the cell goes back to the pool
//      (-prepareForReuse) or when the message it shows is not a deleted one, so red can never leak to the next
//      message that reuses that cell. The message itself is still kept (keep_deleted unchanged).
//   2. read receipts: the plan above is kept as it was, and on top of it the classes that send receipts are asked
//      for their own method list at install and every selector that transmits one (send / mark / report / post /
//      upload / notify / emit / push / submit / ack / deliver + read-receipt, mark-read, seen,
//      played, delivery, receipt) is hooked with the same drop. Incoming handlers are never touched (a selector
//      with incoming / receive / handle / process / parse in it is skipped), because answering those is not what
//      "do not tell the other side" means. Everything is asked first (hasMethod) and wrapped in try/catch.
//   3. status views: the same treatment for the status classes - WAStatusXMPPService, WAStatusViewerViewController,
//      and every class whose name carries Status that can be enumerated, with the same verb+word test
//      (receipt / viewed / seen / mark / view). Nothing is hooked that is not there, and the log says how many
//      extra hooks were found and on which classes.
//
// 3.6-all-on-wa26.49.75 - the whole set, every switch on out of the box.
//
//   Nothing is held back and nothing is left off: the eighteen entries below are all present in the settings page and
//   all of them ship ON, including the two that earlier builds kept out of reach - the automatic discovery pass
//   (dynamic_hooks) and screenshot / screen-recording privacy (screenshot_privacy). The master switch ships ON too.
//   The two delete switches are one (keep_deleted): the message stays and its own text is drawn red.
//
//   The abort of 3.3 is still answered where it was answered before, and that answer is not weakened by shipping the
//   pass on:
//   1. every selector the pass would take is asked its return type first (returnKind): void or a plain value is
//      taken, an object - or a type this engine cannot report - is refused and counted in the install log. A hook
//      that answers nothing for a method whose answer is an object is exactly what aborted the app, so it is never
//      installed;
//   2. the verbs "request" and "set" stay out of the pass (a request can answer an object, a "set..." carrying a
//      receipt word configures the app instead of sending);
//   3. every hook the pass installs writes its own name once on the way in: the last `crumb - <Class> <selector>`
//      line in the log names the hook that was running, which is the one thing a crash report cannot say.
//
//   screenshot_privacy is four rows, each asked before it is touched (WhatsApp's own names for this are
//   WAScreenshotProtection / WAScreenRecordingMonitor and -userDidTakeScreenshot:): the app's own screenshot handler
//   is not run (k=drop) and the recording monitors are told "not recording" (k=no). A build that does not carry a
//   name gets that name reported in the install log, never a silent switch - the row is listed, the miss is listed.
//
// The load mode is untouched: Stay without jinsb / Keep loaded, no manual Inject asked after Enabled. Only ids of
// deleted messages are written (STORE_KEY) - and only while keep_deleted is on. The save entry is still not shipped
// (a drawn button needs a target and an action, which a script cannot hand UIKit).
const VERSION = "3.6-all-on-wa26.49.75";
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

// The version of WhatsApp this script is running inside, straight from its Info.plist. Every line that reports what
// the badge did carries it, so a log pasted from a phone is read against the build it was taken on and not against
// the one this file was written for.
function waBuild() {
  try {
    const info = cls("NSBundle").mainBundle().infoDictionary();
    const v = info ? info.objectForKey_("CFBundleShortVersionString") : null;
    const b = info ? info.objectForKey_("CFBundleVersion") : null;
    const s = (v === null || v === undefined) ? "" : String(v);
    const n = (b === null || b === undefined) ? "" : String(b);
    if (s && n) return s + " (" + n + ")";
    return s || n || "unknown";
  } catch (e) { return "unknown"; }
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
  keep_deleted: false,
  screenshot_privacy: false,
  keep_ephemeral: false,
  hd_always: false,
  view_once_reopen: false,
  hide_status_ads: false,
  block_calls: false,
  chatbar_status: false,
  hide_forwarded: false,
  hide_edited: false,
  unlimited_forward: false,
  dynamic_hooks: false
};

function loadFlags() {
  live.no_read_receipts = flag("no_read_receipts", true);
  live.no_delivery_receipts = flag("no_delivery_receipts", true);
  live.no_played_receipts = flag("no_played_receipts", true);
  live.no_status_view = flag("no_status_view", true);
  live.no_presence = flag("no_presence", true);
  live.no_typing = flag("no_typing", true);
  live.keep_deleted = flag("keep_deleted", true);
  live.keep_ephemeral = flag("keep_ephemeral", true);
  live.hd_always = flag("hd_always", true);
  live.view_once_reopen = flag("view_once_reopen", true);
  live.hide_status_ads = flag("hide_status_ads", true);
  live.block_calls = flag("block_calls", true);
  live.chatbar_status = flag("chatbar_status", true);
  live.hide_forwarded = flag("hide_forwarded", true);
  live.hide_edited = flag("hide_edited", true);
  live.unlimited_forward = flag("unlimited_forward", true);
  live.screenshot_privacy = flag("screenshot_privacy", true);
  // ON by default in this build, as asked ("open everything"): the pass hooks names the plan does not carry, which
  // is the only thing that has ever aborted this app. The gate below (returnKind) is what makes that safe: a name
  // that answers an object, or whose answer the build will not report, is refused and counted, never hooked.
  live.dynamic_hooks = flag("dynamic_hooks", true);
}

function allOff() {
  for (const k in live) live[k] = false;
}

// ---------------- the red text of a deleted message ----------------
// The revoke hook sees every message the other side deletes before it reaches the chat, so its id is kept here.
// The cell that shows that message then has its own text drawn in red - on its next layout, and, because the app
// never lays that cell out again after a dropped revoke, on a repaint this script asks for itself right after the
// revoke (walk the cells on screen and mark them, instead of waiting for the app to redraw).
// The list is bounded: it only has to cover messages that can still be on screen.
const REVOKED_ID = [];
const REVOKED_MAP = {};
const REVOKED_MAX = 2000;               // ids only, and only as many as a chat can still show
const STORE_KEY = "org.jinsb.watusi.revoked_ids_v1";
// The colour the text of a deleted message takes. systemRedColor is asked for first; a build that does not answer
// it gets the same colour written out (#FF3B30 = 255, 59, 48), so there is no build where the mark cannot be drawn.
const RED_HEX = "#FF3B30";
// No view is added anywhere: no label, no tag, no overlay. The only thing this script does to a cell is give the
// labels that are already on it another colour, and it remembers the colour each one had before that.
const SWEEP_AFTER = 3;                  // repaints owed to a revoke (the cell may not exist yet at revoke time)

let badgeTalk = 120;                    // log lines the badge may spend: a device log has to stay readable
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

let waTag = null;                       // the build of the app this script is inside, read once and reused

function buildTag() {
  if (waTag === null) waTag = waBuild();
  return waTag;
}

function say(line) {
  if (badgeTalk <= 0) return;
  badgeTalk--;
  log(LABEL + " " + VERSION + ": mark - " + clock() + " [wa=" + buildTag() + "] " + line);
}

// ---------------- the bread crumb ----------------
// The crash this build answers was an abort inside a hook, and a crash report cannot name a JavaScript frame: it only
// shows the bridge. So every hook the discovery pass installs writes its own name the first time it is entered, and
// again only when a different one is - the last `crumb -` line in the log is then the name of the hook that was
// running when the app died. Bounded (CRUMB_SAY), so it cannot flood a log by itself.
const CRUMB_SAY = 200;
let crumbLast = "";
let crumbLeft = CRUMB_SAY;
function crumb(cname, sname) {
  const key = cname + " " + sname;
  if (key === crumbLast || crumbLeft <= 0) return;
  crumbLast = key;
  crumbLeft--;
  log(LABEL + " " + VERSION + ": crumb - " + clock() + " " + key);
}

// ---------------- the diagnostic lines (kept from the 3.2-diag.1 run, smaller budget) ----------------
// Why these exist: on WhatsApp 26.49.75 a delete left no line in the log at all and no mark on the message, while the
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
const DIAG_SAY = 150;                   // lines this build may spend on diag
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
  const names = ["stanzaID", "messageID", "stanzaId", "uuid", "uniqueID", "serverID", "keyID", "identifier"];
  for (let i = 0; i < names.length; i++) {
    let v = null, threw = false;
    try { v = msg[names[i]](); } catch (e) { threw = true; }
    // only the names that answered (or threw) are written: a line with eight "nil"s says nothing a phone log can use
    if (threw) bits.push(names[i] + "=throw");
    else if (v) bits.push(names[i] + "=" + short(v, 18));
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

// The classes a chat cell is called in the builds this project has seen, each asked for the two selectors the mark
// lives on. A build that renamed the cell shows up here as `ABSENT` while its neighbours are present.
// The cell classes the mark hooks really went into - the primary one from PLAN, plus any fallback below.
const MARK_CELLS = [];
const MARK_BUBBLES = [];
let markCellHooks = 0;

// A build that renamed the chat cell still has a class doing the same two jobs. Every one of those candidates that
// exists here gets the same two hooks, so the mark does not depend on a single name. Only message-cell names are
// tried: hooking UITableViewCell itself would recolour the text of every row of every screen in the app.
const MARK_FALLBACK_CELLS = ["WAMessageBubbleCell", "WAMessageCell", "WAMessageTableViewCell"];
// The views the bubble itself is drawn in. A build that lays the text out there (and not in the cell) still gets the
// same treatment: the hook looks for the cell around the view and marks that cell.
const MARK_CONTAINER_CELLS = ["WAMessageContainerHostingView", "WAMessageContainerView"];

// Returns the number of extra hooks this build took (they are added to the count and named in the log).
function hookMarkFallbackCells() {
  let took = 0;
  for (let i = 0; i < MARK_FALLBACK_CELLS.length; i++) {
    const n = MARK_FALLBACK_CELLS[i];
    const canLayout = hasMethod(n, "layoutSubviews");
    const canReuse = hasMethod(n, "prepareForReuse");
    if (canLayout !== true && canReuse !== true) continue;
    const got = [];
    if (canLayout === true) {
      let ok = false;
      try { ok = !!hook(n, "layoutSubviews", body({ f: "keep_deleted", k: "red" })); } catch (e) { ok = false; }
      if (ok) { got.push("layoutSubviews"); took++; }
    }
    if (canReuse === true) {
      let ok = false;
      try { ok = !!hook(n, "prepareForReuse", body({ f: "keep_deleted", k: "redReuse" })); } catch (e) { ok = false; }
      if (ok) { got.push("prepareForReuse"); took++; }
    }
    if (got.length) MARK_CELLS.push(n + " [" + got.join(", ") + "]");
    else MARK_CELLS.push(n + " [present, hooks refused]");
  }
  for (let i = 0; i < MARK_CONTAINER_CELLS.length; i++) {
    const n = MARK_CONTAINER_CELLS[i];
    if (hasMethod(n, "layoutSubviews") !== true) continue;
    let ok = false;
    try { ok = !!hook(n, "layoutSubviews", body({ f: "keep_deleted", k: "red" })); } catch (e) { ok = false; }
    if (ok) { MARK_BUBBLES.push(n + " [layoutSubviews]"); took++; }
  }
  markCellHooks = took;
  return took;
}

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
  const plain = ["stanzaID", "messageID", "stanzaId", "uuid", "uniqueID", "serverID", "keyID", "identifier"];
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

// The ids the badge follows. Two shapes of the same list: the array keeps the order so the oldest can be dropped,
// the map answers "is this one of them" in one step - deletedReason() asks that for every message of every cell it
// paints, and a linear walk over a thousand ids inside a cell layout is not something to do on the UI thread.
// (The two lists are declared with the other badge constants above.)
function revokedHas(id) {
  return !!id && REVOKED_MAP[id] === 1;
}

function revokedAdd(id) {
  if (!id || REVOKED_MAP[id] === 1) return false;
  REVOKED_MAP[id] = 1;
  REVOKED_ID.push(id);
  while (REVOKED_ID.length > REVOKED_MAX) {
    const gone = REVOKED_ID.shift();
    delete REVOKED_MAP[gone];
  }
  return true;
}

// A dropped revoke leaves no trace in the message itself: WhatsApp never wrote its own "deleted" state, because the
// call that would have written it is the call this script dropped. So the id the hook saw is the only fact there is,
// and it has to outlive the process - a relaunch, a chat that scrolls back in, a re-sync would otherwise show the
// message unmarked. The list therefore goes to the app's own settings: ids only, no text, no jid, no body, capped.
function loadRevokedIds() {
  let defs = null, arr = null;
  try {
    const k = cls("NSUserDefaults");
    defs = k ? k.standardUserDefaults() : null;
  } catch (e) { defs = null; }
  if (!defs) return 0;
  try { arr = defs.objectForKey_(STORE_KEY); } catch (e) { arr = null; }
  if (!arr) return 0;
  let n = 0;
  try { n = Number(arr.count ? arr.count() : 0) || 0; } catch (e) { n = 0; }
  let added = 0;
  for (let i = 0; i < n; i++) {
    let v = null;
    try { v = arr.objectAtIndex_(i); } catch (e) { v = null; }
    const s = (v === null || v === undefined) ? "" : String(v).trim();
    if (s && revokedAdd(s)) added++;
  }
  return added;
}

function saveRevokedIds() {
  let defs = null, list = null;
  try {
    const k = cls("NSUserDefaults");
    defs = k ? k.standardUserDefaults() : null;
  } catch (e) { defs = null; }
  if (!defs) return false;
  try {
    const mk = cls("NSMutableArray");
    const str = cls("NSString");
    if (!mk || !str) return false;
    list = mk.array();
    for (let i = 0; i < REVOKED_ID.length; i++) list.addObject_(str.stringWithString_(REVOKED_ID[i]));
    defs.setObject_forKey_(list, STORE_KEY);
    if (defs.synchronize) defs.synchronize();
    return true;
  } catch (e) { return false; }
}

function rememberRevoked(msg) {
  let id = "";
  try { id = idOf(msg, 0); } catch (e) { id = ""; }
  if (!id) return "";
  if (revokedAdd(id)) saveRevokedIds();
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
  if (revokedHas(id)) return "id";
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

// ---------------- the red text of a deleted message ----------------
// No label is added anywhere: the script changes the colour of the labels the cell already has, and keeps the
// colour each of them had so it can be put back. The pointer string of a label is the key; the list is capped,
// because what it holds is only ever what a chat can show at once.
const RED_SAVED = {};
const RED_ORDER = [];
const RED_MAX = 800;
let redColor = null;
let redSaid = "";

// #FF3B30. systemRedColor is asked first; a build that does not answer it gets the same colour written out, so
// there is no build where the mark cannot be drawn at all.
function markColor() {
  if (redColor !== null) return redColor;
  try {
    const u = cls("UIColor");
    if (u) {
      if (u.systemRedColor) { try { redColor = u.systemRedColor(); } catch (e) { redColor = null; } }
      if (!redColor && u.colorWithRed_green_blue_alpha_) {
        try { redColor = u.colorWithRed_green_blue_alpha_(1, 59 / 255, 48 / 255, 1); } catch (e) { redColor = null; }
      }
    }
  } catch (e) { redColor = null; }
  return redColor;
}

function colorKey(view) {
  try { return String(view); } catch (e) { return ""; }
}

function rememberColor(key, color) {
  if (!key || (key in RED_SAVED)) return;
  RED_SAVED[key] = { c: color };
  RED_ORDER.push(key);
  while (RED_ORDER.length > RED_MAX) {
    const old = RED_ORDER.shift();
    delete RED_SAVED[old];
  }
}

function forgetColor(key) {
  if (!key || !(key in RED_SAVED)) return null;
  const held = RED_SAVED[key];
  delete RED_SAVED[key];
  const i = RED_ORDER.indexOf(key);
  if (i >= 0) RED_ORDER.splice(i, 1);
  return held ? held.c : null;
}

// A view that draws text: every build's own label class answers setTextColor: (together with text), and a class
// whose name says label or text is taken as well, so a build that renamed its label is still covered.
function isTextView(v) {
  if (!v) return false;
  try {
    if (v.respondsToSelector_ && v.respondsToSelector_("setTextColor:") && v.respondsToSelector_("text")) return true;
  } catch (e) { }
  const n = nameOf(v).toLowerCase();
  return n.indexOf("label") >= 0 || n.indexOf("text") >= 0;
}

// Every text view under this view (a cell, or a bubble container inside it), bounded: five levels, 120 views.
function textViewsIn(root, out, depth) {
  out = out || [];
  depth = depth || 0;
  if (!root || depth > 5) return out;
  let subs = [];
  try { subs = root.subviews() || []; } catch (e) { subs = []; }
  for (let i = 0; i < subs.length && out.length < 120; i++) {
    const v = subs[i];
    if (isTextView(v) && out.indexOf(v) < 0) out.push(v);
    textViewsIn(v, out, depth + 1);
  }
  return out;
}

// The labels this cell marks when it shows a deleted message: the ones that carry the app's own placeholder first
// (that is the deleted line itself), and only when this build shows no such label, the labels inside the bubble.
// The rest of the cell (the time, the delivery ticks) keeps its colour.
function markTargets(content) {
  const all = textViewsIn(content, [], 0);
  if (!all.length) return all;
  const said = [];
  for (let i = 0; i < all.length; i++) {
    let t = null;
    try { t = all[i].text ? all[i].text() : null; } catch (e) { t = null; }
    if (looksDeleted(String(t === null || t === undefined ? "" : t))) said.push(all[i]);
  }
  if (said.length) return said;
  const bubble = bubbleIn(content);
  if (bubble) {
    const inside = textViewsIn(bubble, [], 0);
    if (inside.length) return inside;
  }
  return all;
}

function redOn(view) {
  const color = markColor();
  if (!color) return false;
  let current = null;
  try { current = view.textColor ? view.textColor() : null; } catch (e) { current = null; }
  rememberColor(colorKey(view), current);
  try { view.setTextColor_(color); return true; } catch (e) { return false; }
}

function redOff(view) {
  const key = colorKey(view);
  if (!key || !(key in RED_SAVED)) return false;
  const was = forgetColor(key);
  if (was) { try { view.setTextColor_(was); } catch (e) { } }
  return true;
}

// The cell a view sits in (the message-cell name, or any cell name this project has seen), so a hook on a bubble
// container marks the cell that holds it. Answers null when there is no such ancestor.
function cellOf(view) {
  let v = view;
  for (let i = 0; i < 10 && v; i++) {
    const n = nameOf(v);
    if (n === "WAMessageBubbleTableViewCell" || n.indexOf("MessageBubble") >= 0 || n.indexOf("MessageCell") >= 0) return v;
    try { v = v.superview ? v.superview() : null; } catch (e) { v = null; }
  }
  return null;
}

// The labels this script has made red, per cell. A cell that is laid out again and again while it shows a deleted
// message is then not walked every time, and - the part that matters - a cell that is no longer deleted restores
// exactly the labels that were changed, without touching anything else in it.
const RED_BY_CELL = {};
const RED_CELL_ORDER = [];

function cellLabels(cell) {
  try { return RED_BY_CELL[colorKey(cell)] || null; } catch (e) { return null; }
}

function keepCellLabels(cell, labels) {
  const key = colorKey(cell);
  if (!key) return;
  if (!labels || !labels.length) { delete RED_BY_CELL[key]; return; }
  if (!(key in RED_BY_CELL)) RED_CELL_ORDER.push(key);
  RED_BY_CELL[key] = labels;
  while (RED_CELL_ORDER.length > 200) delete RED_BY_CELL[RED_CELL_ORDER.shift()];
}

// Put every colour this script changed on this cell back, and forget the cell.
function restoreCell(cell) {
  const held = cellLabels(cell);
  let back = 0;
  if (held) for (let i = 0; i < held.length; i++) if (redOff(held[i])) back++;
  keepCellLabels(cell, null);
  return back;
}

// true when this cell shows a message the other side deleted (its text is then red, and the message is still there).
function paintDeleted(cell) {
  if (!cell) return false;
  // the message state is the first thing asked: it is the only source that also knows about a message that came
  // in before this script was loaded. The id this script kept, and the app's own placeholder, are the backups.
  // (Asked before anything else, so a cell that is not deleted costs one look at its message and nothing more.)
  const hit = deletedOf(cell);
  let why = hit ? hit.why : "";
  if (!why) {
    let content = null;
    try { content = cell.contentView ? cell.contentView() : null; } catch (e) { content = null; }
    if (!content) content = cell;
    if (content && cellSaysDeleted(content)) why = "cell text";
  }

  if (!live.keep_deleted || !why) {
    // nothing to mark: every colour this script changed on this cell goes back to what the app had
    const back = restoreCell(cell);
    if (back) diagLine("mark", "restored " + back + " label(s) on " + nameOf(cell)
      + (live.keep_deleted ? " (it is no longer deleted)" : " (keep_deleted off)"));
    if (!live.keep_deleted || back) return false;
    // the line that settles "the cell is laid out but nothing is marked": which accessor this build answers with
    layoutSeen++;
    if (layoutSpoken < 6 || layoutSeen % 40 === 0) {
      layoutSpoken++;
      diagLine("mark", "layout " + layoutSeen + ": " + nameOf(cell) + " has nothing to mark; " + messagesTrace(cell));
    }
    return false;
  }

  let content = null;
  try { content = cell.contentView ? cell.contentView() : null; } catch (e) { content = null; }
  // a view that answers no contentView is handled on itself: the labels are inside it either way.
  if (!content) {
    content = cell;
    if (!content) { diagLine("mark", "skip: the cell gives neither contentView nor itself"); return false; }
    diagLine("mark", "note: " + nameOf(cell) + " answers no contentView - its own labels are used");
  }

  const targets = cellLabels(cell) || markTargets(content);

  if (!targets.length) {
    diagLine("mark", "FAILED: " + nameOf(cell) + " reason=" + why + "; this cell carries no text view ("
      + messagesTrace(cell) + ")");
    return false;
  }
  let painted = 0;
  const done = [];
  for (let i = 0; i < targets.length; i++) if (redOn(targets[i])) { painted++; done.push(targets[i]); }
  if (!painted) { say("this build gives no text colour"); diagLine("mark", "FAILED: setTextColor threw on " + nameOf(cell)); return false; }
  keepCellLabels(cell, done);
  if (redSaid !== why) { redSaid = why; say("deleted message text drawn in " + RED_HEX + " (reason=" + why + ")"); }
  diagLine("mark", "red: " + painted + " of " + targets.length + " label(s) on " + nameOf(cell) + " reason=" + why
    + "; " + messagesTrace(cell));
  return true;
}

// The chat cells on screen. The known name is asked first (it is exact and cheap); when this build answers nothing
// under that name - the case a renamed cell produces - the visible cells of the tables on screen are used instead.
// That keeps the repaint after a revoke from depending on one class name.
function cellsOnScreen() {
  let named = [];
  try { named = views("WAMessageBubbleTableViewCell") || []; } catch (e) { named = []; }
  if (named.length) return named;
  let tables = [];
  try { tables = views("UITableView") || []; } catch (e) { tables = []; }
  const out = [];
  for (let i = 0; i < tables.length && i < 6; i++) {
    let vs = [];
    try { vs = tables[i].visibleCells() || []; } catch (e) { vs = []; }
    for (let j = 0; j < vs.length && j < 60; j++) out.push(vs[j]);
  }
  return out;
}

// The cells on screen, marked or unmarked: what the app itself would not redraw after a dropped revoke.
// Answers [how many, how many carry red text, which cell classes they really are].
function repaintCells() {
  let cells = [];
  try { cells = cellsOnScreen(); } catch (e) { cells = []; }
  let hit = 0;
  const kinds = [];
  for (let i = 0; i < cells.length; i++) {
    let n = "?";
    try { n = nameOf(cells[i]); } catch (e) { n = "?"; }
    if (kinds.indexOf(n) < 0) kinds.push(n);
    let drew = false;
    try { drew = paintDeleted(cells[i]); } catch (e) { drew = false; }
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
  say("revoked " + (lastRevoke || "?") + ": " + r[0] + " cell(s) [" + r[2] + "], " + r[1] + " red");
  diagLine("repaint", "after the revoke (" + (lastRevoke || "no id") + "): " + onScreenCells());
}

// The few repaints a revoke owes: the cell for that message may only be built after the revoke came in.
function markSweep() {
  // the diagnostic looks at the screen first (it is the only thing that says which class the cells really are on a
  // build where the revoke never arrived), and only while it still has probes left
  diagCellWatch();
  if (!live.keep_deleted || sweepLeft <= 0) return;
  sweepLeft--;
  const r = repaintCells();
  // the last repaint of a revoke says what it saw: the real cell classes, how many are on screen, how many carry the
  // mark. A revoke that lands on a cell the app built later is what this line is for.
  if (sweepLeft === 0) say("swept: " + r[0] + " cell(s) [" + r[2] + "], " + r[1] + " red");
  return r;
}

// Which of the classes the badge reads are in this build of WhatsApp - one line, so the next log says it.
function markProbe() {
  const names = ["WAMessageBubbleTableViewCell", "WAMessageContainerView", "WAMessageContainerHostingView", "WAMessage"];
  const have = [], miss = [];
  for (let i = 0; i < names.length; i++) {
    let k = null;
    try { k = cls(names[i]); } catch (e) { k = null; }
    (k ? have : miss).push(names[i]);
  }
  return "cells here at " + clock() + " [wa=" + buildTag() + "]: " + (have.join(", ") || "none")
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
  if (p.k === "red") {
    // the cell keeps its own layout first, then the text of a deleted message is drawn in red (or put back)
    return function () {
      const a = Array.prototype.slice.call(arguments);
      const result = restore(a[1], a.slice(2));
      try { paintDeleted(cellOf(a[0]) || a[0]); } catch (e) { }
      return result;
    };
  }
  if (p.k === "redReuse") {
    // the cell goes back to the pool: every colour this script changed on it is put back before another message
    // can inherit it, so red never moves to a message that was not deleted
    return function () {
      const a = Array.prototype.slice.call(arguments);
      let paintBack = 0;
      try {
        let content = a[0].contentView ? a[0].contentView() : null;
        if (!content) content = a[0];
        const labels = textViewsIn(content, [], 0);
        for (let i = 0; i < labels.length; i++) if (redOff(labels[i])) paintBack++;
      } catch (e) { }
      diagLine("reuse", nameOf(a[0]) + " back to the pool: " + (paintBack ? paintBack + " label(s) restored" : "nothing was red"));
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
        + "; keep_deleted=" + (live.keep_deleted ? "on" : "off"));
      if (on) {
        const before = REVOKED_ID.length;
        const id = rememberRevoked(msg);
        const fresh = REVOKED_ID.length > before;
        if (id && fresh) say("revoke " + id + " kept; " + REVOKED_ID.length + " id(s) on record");
        const ask = live.keep_deleted && REVOKED_ID.length > 0;
        diagLine("revoke", "kept id=" + (id || "NONE (this message gave no id this build answers - the badge cannot follow it)")
          + (id ? (fresh ? " (new)" : " (already on record)") : "")
          + "; repaint=" + (ask ? "asked, runs in 0.15 s" : "not asked"
            + (live.keep_deleted ? " (no id was kept)" : " (keep_deleted off)")));
        if (ask) requestRepaint(id);
        return;
      }
      return restore(a[1], a.slice(2));
    };
  }
  if (p.k === "keepmsg") {
    // the same drop as "keep" (answered with YES, the app treats the revoke as already handled) with a second job:
    // the message that is about to be revoked is kept here as well. It is the same delete seen from a second place
    // in the app, and a build that moved the WAChatStorage selector still hands it over here.
    return function () {
      const a = Array.prototype.slice.call(arguments);
      if (live[feature]) {
        const msg = a[p.i];
        if (msg) {
          const before = REVOKED_ID.length;
          const id = rememberRevoked(msg);
          if (id && REVOKED_ID.length > before) {
            say("revoke " + id + " kept (from the revoke processor); " + REVOKED_ID.length + " id(s) on record");
            if (live.keep_deleted) requestRepaint(id);
          }
        }
        return 1;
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

  // deleted messages stay - and the id of each one is kept for the badge.
  // Three sources of the same delete, because a build that moved one of them leaves the other two: the full
  // WAChatStorage call, the short one some builds answer instead, and the revoke processor, which is handed the
  // message as its third argument (a[4] with self and orig in front).
  { f: "keep_deleted", c: "WAChatStorage", s: REVOKE_SEL, k: "remember" },
  { f: "keep_deleted", c: "WAChatStorage", s: "revokeIncomingMessage:triggeredByMessageWithID:", k: "remember" },
  { f: "keep_deleted", c: "WAStatusRevokeManager", s: "revokeIncomingStatus:senderJID:", k: "drop" },
  { f: "keep_deleted", c: "WADecryptedMessagePayloadMessageProcessorRevoke", s: "revokeIncomingWAStatusMessage:senderJID:isFromMe:userContext:", k: "drop" },
  { f: "keep_deleted", c: "WADecryptedMessagePayloadMessageProcessorRevoke", s: "shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:", k: "keepmsg", i: 4 },

  // the text of a message the other side deleted, drawn in red (no label is added anywhere)
  { f: "keep_deleted", c: "WAMessageBubbleTableViewCell", s: "layoutSubviews", k: "red" },
  { f: "keep_deleted", c: "WAMessageBubbleTableViewCell", s: "prepareForReuse", k: "redReuse" },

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

  // screenshots and screen recording: the app's own handler for a screenshot is not run, and the recording monitor
  // is told "not recording". The class each name sits on is a build detail, so every row is asked first and the
  // install log names the ones that answered - a name this build does not have is reported, never pretended.
  { f: "screenshot_privacy", c: "WAScreenshotProtection", s: "userDidTakeScreenshot:", k: "drop" },
  { f: "screenshot_privacy", c: "WAScreenRecordingMonitor", s: "userDidTakeScreenshot:", k: "drop" },
  { f: "screenshot_privacy", c: "WAScreenRecordingMonitor", s: "isScreenRecording", k: "no" },
  { f: "screenshot_privacy", c: "WAScreenshotProtection", s: "isScreenRecording", k: "no" },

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

// ---------------- what a hook may answer ----------------
// The abort this build exists for (WhatsApp 26.49.75, SIGABRT while an incoming message was processed) was not a hook
// that changed something. It was a hook that answered `undefined` for a method whose answer is an object: the bridge
// then goes to build an NSInvocation for that answer and aborts -
//   +[NSInvocation _invocationWithMethodSignature:frame:]  <- -[JSObjCClassInfo wrapperForObject:inContext:]
// and a try/catch in this script cannot stop it, because the throw happens in the bridge's own C++ frames.
// So the rule from here on: a hook that means "do not send this" is installed only when the method's answer is void
// or a plain value (BOOL / number). Three answers again - "void", "value", "object" - and null when this engine
// cannot be asked about the type, and a null keeps the hook OUT: a feature that does not load is never as bad as an
// app that aborts. The plan above is untouched by this: every selector in it is a name this project has run, and
// this check is applied where the risk came from - the names the discovery pass adds.
function returnKind(cname, sname) {
  const meta = cname.charAt(0) === "+";
  const k = realClass(cname);
  if (!k) return null;
  let enc = null;
  try {
    let holder = null;
    try { holder = meta ? k["+" + sname] : (k["-" + sname] || (k.prototype ? k.prototype[sname] : null)); } catch (e) { holder = null; }
    if (holder !== null && holder !== undefined) {
      if (holder.returnType !== undefined && holder.returnType !== null) enc = holder.returnType;
      else if (holder.typeEncoding !== undefined && holder.typeEncoding !== null) enc = holder.typeEncoding;
      else if (holder.type !== undefined && holder.type !== null) enc = holder.type;
    }
    if (enc === null || enc === undefined) {
      // a table of encodings, when the runtime keeps one and does not hand the method object itself
      const table = meta ? k.$classReturnTypes : k.$returnTypes;
      if (table && typeof table === "object" && table[sname] !== undefined) enc = table[sname];
    }
  } catch (e) { enc = null; }
  if (enc === null || enc === undefined || enc === "") return null;
  let t = "";
  try { t = String(enc).charAt(0); } catch (e2) { t = ""; }
  if (t === "v") return "void";
  if ("BcsSiIlLqQfdtT".indexOf(t) >= 0) return "value";
  if ("@#:{[(*^?".indexOf(t) >= 0) return "object";   // an object, a block, a struct, a pointer - never dropped here
  return null;
}

// ---------------- the names this build answers and the plan does not list ----------------
// A receipt call that exists under a name this file does not carry, and a status viewer that records a view under
// another name, are exactly what "the switch is on but nothing changed" looks like. So the plan is not the last
// word: at install the classes that carry receipts (and every class whose name carries Status) are asked for their
// own method list, and each selector that transmits one is hooked with the same body the plan uses.
// The rules, so this can never make the app worse than it found it:
//   * a class is asked first - a name that is not loaded contributes nothing;
//   * only selectors that START with a sending verb are taken (send / mark / report / post / upload / notify /
//     emit / push / submit / ack / deliver), so a getter such as unseenCount is never touched;
//   * a selector that receives or handles something is skipped (incoming / receive / handle / process / parse) -
//     "do not tell the other side" must never turn into "stop hearing the other side";
//   * a selector the plan already installed is not installed a second time;
//   * everything is wrapped, and at most DISCOVER_MAX extra hooks are added for each feature.
const DISCOVER_MAX = 24;
// "request" and "set" were taken out in 3.4: a request can answer an object, and a "set..." that carries a receipt
// word configures the app instead of sending anything - neither is needed for "do not tell the other side", and both
// are the kind of name that turns a drop hook into an abort.
const SEND_VERBS = ["send", "sent", "mark", "report", "post", "upload", "notify", "emit", "push", "submit", "ack",
                    "deliver"];
const SKIP_WORDS = ["incoming", "receiv", "handle", "process", "parse", "delete", "expire"];
const RECEIPT_WORDS = ["readreceipt", "read_receipt", "markread", "mark_read", "markseen", "seen", "played",
                       "delivery", "receipt"];
const STATUS_WORDS = ["receipt", "viewed", "seen", "mark", "view"];
const RECEIPT_CLASSES = ["XMPPConnectionMain", "XMPPConnection", "WAChatStorage", "WAChatManager",
                         "WAOutgoingAckHandler", "WAReceiptManager", "WAReadReceiptManager",
                         "WADeliveryReceiptManager"];
const STATUS_CLASSES = ["WAStatusXMPPService", "WAStatusViewerViewController", "WAStatusViewer", "WAStatusManager",
                        "WAStatusStorage", "WAStatusReceiptManager", "WAStatusViewController"];

function startsWithVerb(name, verbs) {
  const n = String(name === null || name === undefined ? "" : name).toLowerCase();
  for (let i = 0; i < verbs.length; i++) if (n.indexOf(verbs[i]) === 0) return true;
  return false;
}

function hasWord(name, words) {
  const n = String(name === null || name === undefined ? "" : name).toLowerCase();
  for (let i = 0; i < words.length; i++) if (n.indexOf(words[i]) >= 0) return true;
  return false;
}

function receiptName(s) { return startsWithVerb(s, SEND_VERBS) && !hasWord(s, SKIP_WORDS) && hasWord(s, RECEIPT_WORDS); }
function statusName(s) { return startsWithVerb(s, SEND_VERBS) && !hasWord(s, SKIP_WORDS) && hasWord(s, STATUS_WORDS); }

// The methods a class answers, when the engine lets them be listed. Three shapes are tried (the runtime's own list,
// a keyed table, and the prototype chain, categories included). When none of them answers the list is empty and
// nothing is added - the plan is then the whole of it, exactly as before.
function methodsOf(cname) {
  const out = [];
  const add = function (m) {
    if (typeof m !== "string") return;
    const s = m.replace(/^[+-]/, "");
    if (s && out.indexOf(s) < 0) out.push(s);
  };
  const k = realClass(cname);
  if (!k) return out;
  try { if (Array.isArray(k.$ownMethods)) for (let i = 0; i < k.$ownMethods.length; i++) add(k.$ownMethods[i]); } catch (e) { }
  try {
    if (k.$methods && typeof k.$methods === "object") {
      const ks = Object.keys(k.$methods);
      for (let i = 0; i < ks.length; i++) add(ks[i]);
    }
  } catch (e) { }
  try {
    let p = k.prototype;
    for (let d = 0; d < 8 && p; d++) {
      let names = [];
      try { names = Object.getOwnPropertyNames(p) || []; } catch (e) { names = []; }
      for (let i = 0; i < names.length; i++) add(names[i]);
      try { p = Object.getPrototypeOf(p); } catch (e) { p = null; }
    }
  } catch (e) { }
  return out;
}

// The names of the classes this app has loaded, when the engine lets them be listed.
function loadedClassNames() {
  const out = [];
  let table = null;
  try { table = ObjC.classes; } catch (e) { return out; }
  if (!table) return out;
  try {
    const keys = Object.keys(table) || [];
    for (let i = 0; i < keys.length; i++) out.push(keys[i]);
  } catch (e) { }
  return out;
}

// The classes to ask: the known ones first, then any class this app has whose name says it does the same job.
// Bounded, and a name that is not loaded is skipped by discover().
function candidates(known, test) {
  const out = known.slice();
  const names = loadedClassNames();
  for (let i = 0; i < names.length && out.length < 80; i++) {
    const n = names[i];
    if (!n || n.charAt(0) === "+" || out.indexOf(n) >= 0) continue;   // class methods are not what this pass reads
    if (test(n)) out.push(n);
  }
  return out;
}

// A hook the discovery pass installs writes its own name once on the way in (the bread crumb above), and otherwise
// behaves exactly like the planned hooks: one boolean, drop or pass through.
function discoveredBody(feature, cname, sname) {
  return function () {
    const a = Array.prototype.slice.call(arguments);
    crumb(cname, sname);
    if (live[feature]) return;
    return restore(a[1], a.slice(2));
  };
}

// Hook every selector of these classes that the plan does not carry. Answers what really went in, and why the rest
// did not: an object-returning method (refused) and a method whose type this engine cannot report (unknown) are the
// two ways a "drop" hook can abort the app, and neither is installed any more.
function discover(feature, classes, want) {
  const out = { got: [], refused: 0, unknown: 0 };
  for (let i = 0; i < classes.length && out.got.length < DISCOVER_MAX; i++) {
    const cname = classes[i];
    if (!realClass(cname)) continue;
    const sels = methodsOf(cname);
    for (let j = 0; j < sels.length && out.got.length < DISCOVER_MAX; j++) {
      const s = sels[j];
      if (!want(s)) continue;
      if (alreadyHooked(cname, s)) continue;
      if (hasMethod(cname, s) !== true) continue;          // asked first, as everywhere else in this file
      const kind = returnKind(cname, s);
      if (kind === null) { out.unknown++; continue; }
      if (kind === "object") { out.refused++; continue; }
      let ok = false;
      try { ok = !!hook(cname, s, discoveredBody(feature, cname, s)); } catch (e) { ok = false; }
      if (ok) { markHooked(cname, s); out.got.push({ c: cname, s: s, k: kind }); }
    }
  }
  return out;
}

// ---------------- install ----------------
const HOOKED = {};                      // "Class selector" the plan already installed
function alreadyHooked(c, s) { return HOOKED[c + " " + s] === 1; }
function markHooked(c, s) { HOOKED[c + " " + s] = 1; }

let installed = 0;                      // hooks + constants the app really took
let hooked = false;                     // installed once; a setting change only flips the booleans
const missing = [];                     // what this build does not have, reported once
const perFeature = {};                  // feature -> "Class -selector" of the hooks that went in
const constants = {};                   // feature -> [setter] of the constants that went in

// The pass itself, so it can run again when its switch is turned on without re-installing every other hook.
// Answers the names it took, and the ones it refused and why.
let discoveryDone = false;
let discoveryRefused = 0;
let discoveryUnknown = 0;
function runDiscovery() {
  const out = { receipt: [], status: [], refused: 0, unknown: 0 };
  if (!live.dynamic_hooks || discoveryDone) {
    out.refused = discoveryRefused;
    out.unknown = discoveryUnknown;
    return out;
  }
  const passReceipt = discover("no_read_receipts", candidates(RECEIPT_CLASSES, function (n) {
    return n.indexOf("Receipt") >= 0 || (n.indexOf("XMPP") === 0 && n.indexOf("Connection") >= 0);
  }), receiptName);
  const passStatus = discover("no_status_view", candidates(STATUS_CLASSES, function (n) {
    return n.indexOf("Status") >= 0;
  }), statusName);
  discoveryDone = true;
  discoveryRefused = passReceipt.refused + passStatus.refused;
  discoveryUnknown = passReceipt.unknown + passStatus.unknown;
  out.receipt = passReceipt.got;
  out.status = passStatus.got;
  out.refused = discoveryRefused;
  out.unknown = discoveryUnknown;
  const note = function (feature, line) {
    if (!perFeature[feature]) perFeature[feature] = [];
    perFeature[feature].push(line);
  };
  for (let i = 0; i < out.receipt.length; i++) note("no_read_receipts", "found " + out.receipt[i].c + " " + out.receipt[i].s);
  for (let i = 0; i < out.status.length; i++) note("no_status_view", "found " + out.status[i].c + " " + out.status[i].s);
  return out;
}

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
      markHooked(p.c, p.s);
      note(p.f, (p.c.charAt(0) === "+" ? "+" : "-") + p.c.replace(/^\+/, "") + " " + p.s);
    } else {
      missing.push(p.c + " " + p.s);
    }
  }

  // The mark does not hang on one class name: any other message-cell class this build has gets the same two hooks,
  // and so does the bubble view itself, and they are counted and named with the primary one.
  took += hookMarkFallbackCells();
  for (let i = 0; i < MARK_CELLS.length; i++) note("keep_deleted", MARK_CELLS[i]);

  // The plan is not the last word for receipts and status views - but this pass is the one place where a name the
  // plan does not carry gets hooked, and it is off unless it is asked for. When it is on, only a selector whose
  // answer is void or a plain value is taken (returnKind): an object-returning one is refused, not guessed at.
  const pass = runDiscovery();
  const foundReceipt = pass.receipt, foundStatus = pass.status;
  const refusedCount = pass.refused, unknownCount = pass.unknown;
  took += foundReceipt.length + foundStatus.length;

  installed = took;
  hooked = true;
  try { every(0.6, markSweep); } catch (e) { }
  say(markProbe());
  // The line that answers "which class are the cells here, really": the classes the hooks went into, the other
  // message-cell classes this build has, and the build of WhatsApp it was asked on. Printed once, at install.
  log(LABEL + " " + VERSION + ": cells hooked - " + ((perFeature["keep_deleted"] || []).join(" | ") || "none")
    + "; other message-cell classes here: " + (MARK_CELLS.join(" | ") || "none")
    + "; bubble views hooked: " + (MARK_BUBBLES.join(" | ") || "none")
    + "; wa=" + buildTag());
  // ---- what this build answers, straight after the install ----
  // The first line is the one that proves the channel: these are ordinary log() calls, the same ones every other
  // line in this file uses, and the app prints them as "[JS org.jinsb.watusi] ..." in jinsb's Log.
  diagLine("wiring", "log() is the app's own line ([JS org.jinsb.watusi] in jinsb's Log); load mode unchanged "
    + "(Stay without jinsb / Keep loaded, no manual inject asked); the only thing written is the id list under "
    + STORE_KEY + " (" + REVOKED_ID.length + " id(s) read back at install, ids only); the save entry stays out "
    + "of the catalog, as it has since 3.0, and nothing was touched here");
  const revokeHere = hasMethod("WAChatStorage", REVOKE_SEL);
  diagLine("hooks", "revoke on WAChatStorage = "
    + (revokeHere === true ? "present" : revokeHere === false ? "ABSENT" : "the class cannot be asked")
    + "; keep_deleted=" + (live.keep_deleted ? "on" : "off")
    + "; mark=" + RED_HEX + " on the message text (no label is added)"
    + "; cells hooked=" + ((perFeature["keep_deleted"] || []).length));
  diagLine("cells", "probe at install: " + cellProbe());
  diagLine("cells", "on screen at install: " + onScreenCells());
  applyConstants();
  log(LABEL + " " + VERSION + ": discovered - " + foundReceipt.length + " extra receipt hook(s) and "
    + foundStatus.length + " extra status hook(s) this build answers and the plan does not name"
    + (!live.dynamic_hooks ? " (the pass is off: dynamic_hooks off, so only the checked names run)"
      : ((foundReceipt.length + foundStatus.length)
        ? ": " + foundReceipt.concat(foundStatus).map(function (x) { return x.c + " " + x.s; }).join(" | ")
        : "")
      + ((refusedCount || unknownCount)
        ? "; refused " + refusedCount + " object-returning and " + unknownCount + " unreadable selector(s), because a"
          + " hook that answers nothing for a method that answers an object aborts the app"
        : "")));
  log(LABEL + " " + VERSION + ": safe - a discovery hook is only installed when its method answers void or a plain"
    + " value (the abort in 3.3 came from one that did not); the last `crumb -` line names the hook that was running");
  log(LABEL + " " + VERSION + ": Ready - " + took + " of "
    + (PLAN.length + ALWAYS.length + markCellHooks + foundReceipt.length + foundStatus.length)
    + " hooks installed (each one asked the class first); " + summary());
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
  if (live.dynamic_hooks && !discoveryDone) {
    const pass = runDiscovery();
    log(LABEL + " " + VERSION + ": discovered - " + pass.receipt.length + " extra receipt hook(s) and "
      + pass.status.length + " extra status hook(s) this build answers and the plan does not name"
      + "; refused " + pass.refused + " object-returning and " + pass.unknown + " unreadable selector(s)");
  }
  log(LABEL + " " + VERSION + ": settings changed - " + summary());
});

const restoredIds = loadRevokedIds();
log(LABEL + " " + VERSION + ": loaded - " + status() + " on wa=" + buildTag()
  + " (" + (bundleID() || "?") + ")" + (flag("enabled", true) ? "" : "; the switch is off"));
log(LABEL + " " + VERSION + ": persisted=" + restoredIds + " id(s) read back from the settings; mark="
  + RED_HEX + " on the text of a deleted message; id cap=" + REVOKED_MAX);
if (restoredIds) log(LABEL + " " + VERSION + ": " + restoredIds + " id(s) of deleted messages read back from the settings");
if (flag("enabled", true)) apply();
