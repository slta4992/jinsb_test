// test_watusi_script.js - runs source/tweaks/Watusi/tweak.js against a mock of the script runtime.
//
// The mock copies the rules of jinsb/Script.m that decide whether a hook can suppress anything:
//   * a method that returns a value runs the original when the script returns undefined;
//   * a void method does NOT run the original when the script returns without calling orig;
//   * always() puts a constant in place of a BOOL method and, switched off, puts the method the build ships back.
// Each test below calls a hook the way the app would and checks what came out.
//
//   node tools/test_watusi_script.js            all tests
//   node tools/test_watusi_script.js --verbose   and the script's own log lines

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SCRIPT = path.join(__dirname, "..", "source", "tweaks", "Watusi", "tweak.js");
const VERBOSE = process.argv.indexOf("--verbose") >= 0;

const REVOKE = "revokeIncomingMessage:triggeredByMessageWithID:onDate:outOfOrder:revokedByAdminUserJID:deferAction:";

// A build of WhatsApp that has every name the plan uses (watusi-macos 2026 names).
const BUILD = {
  "XMPPConnectionMain": [
    "sendReadReceiptsForMessagesIfNeeded:",
    "sendReadReceiptsForMessagesIfNeeded:peripheralDeviceOrigin:",
    "sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:"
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
  "WAStatusViewerViewController": [
    "markCurrentStatusAsViewed",
    "initWithStatus:initialStatusInfo:statusInfoItems:chainedStatusInfoItems:autoAdvanceChatSession:fromOrigin:originIndex:disableAds:shownFromStatusDetailScreen:userContext:",
    "initWithStatus:initialStatusInfo:statusInfoItems:chainedStatusInfoItems:prebuiltSections:autoAdvanceChatSession:fromOrigin:originIndex:disableAds:shownFromStatusDetailScreen:behaviorConfig:userContext:"
  ],
  "XMPPPresenceControllerMain": [
    "reallySendPresenceWithNickname:presence:",
    "reportChatState:forJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:"
  ],
  "WAChatStorage": [
    REVOKE,
    "deleteExpiredEphemeralMessages:forcedUIRefresh:completion:",
    "deleteExpiredEphemeralMessageInBackgroundWithMessageID:",
    "clearChatPreviewAndDeleteExpiredEphemeralMessageInBackgroundWithMessageID:",
    "deleteExpiredViewOnceContent:completion:"
  ],
  "WAEphemeralMessagesController": ["scheduleRemoveExpiredMessagesTask"],
  "WAStatusRevokeManager": ["revokeIncomingStatus:senderJID:"],
  "WADecryptedMessagePayloadMessageProcessorRevoke": [
    "revokeIncomingWAStatusMessage:senderJID:isFromMe:userContext:",
    "shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:"
  ],
  "WAMessageBubbleTableViewCell": ["layoutSubviews"],
  "WAMultiSendMediaItemQuality": ["imageMaximumEdge"],
  "WAABProperties": [
    "image_max_edge",
    "image_max_kbytes",
    "media_default_hd_upload_quality_enabled",
    "ignore_default_hd_upload_quality_on_low_storage",
    "chat_media_quality_m2_jarvis_enabled"
  ],
  "WAMediaEditorConfiguration": ["isHDQualitySelectionAvailable"],
  "WAMessage": [
    "markViewOnceMessageExpiredIfPossible",
    "setViewOnceMessageExpirationDate:postUpdateNotification:",
    "shouldExpireViewOnceContent",
    "isViewOnceExpired",
    "isPastViewOnceWindow",
    "isViewOnceOpened",
    "canOpenViewOnceMessages"
  ],
  "WAMediaBrowserViewController": ["canMediaBeSaved:"],
  "WACallManager": [
    "reportIncomingCallFromCallerJID:participantJIDs:lidToPhoneMapping:usernameMapping:totalGroupParticipantCount:callID:groupJID:isVideo:isGroupCall:isCallLinkCall:isCAPICall:isParticipantCoexUser:forceToReport:isVoiceChat:"
  ]
};

const BUILD_NAMES = Object.keys(BUILD).reduce((n, c) => n + BUILD[c].length, 0);
const CONSTANTS = 10;                      // the ALWAYS table of the script (4 hd + 5 view once + 1 save)
const HOOK_COUNT = BUILD_NAMES - CONSTANTS;

// A minimal UIView / UILabel, so the badge path can be followed without UIKit.
function fakeView() {
  const v = {
    _subviews: [], _tag: 0, _hidden: false, _text: null, _frame: null,
    viewWithTag_: (t) => v._subviews.filter((x) => x._tag === t)[0] || null,
    addSubview_: (s) => { v._subviews.push(s); },
    bounds: () => [0, 0, 320, 60],
    setFrame_: (f) => { v._frame = f; },
    setHidden_: (h) => { v._hidden = h; },
    setTag_: (t) => { v._tag = t; },
    setText_: (t) => { v._text = t; },
    setNumberOfLines_: () => {},
    setFont_: () => {},
    setBackgroundColor_: () => {}
  };
  return v;
}

function fakeCell(ids) {
  const content = fakeView();
  const messages = ids.map((id) => ({ stanzaID: () => id }));
  return { content, cell: { contentView: () => content, cellData: () => ({ messages: () => messages }) } };
}

function run(build) {
  const prefs = {
    enabled: true, no_read_receipts: true, no_status_view: true, no_presence: true, no_typing: true,
    anti_revoke: true, trash_mark: true, keep_ephemeral: true, hd_always: true,
    view_once_reopen: true, view_once_save: true, hide_status_ads: true, block_calls: true
  };
  const state = { hooks: [], consts: [], logs: [], switchFn: null, prefsFn: null, missing: [] };
  const registry = build || BUILD;

  function cls(name) {
    if (name === "NSBundle") return { mainBundle: () => ({ bundleIdentifier: () => "net.whatsapp.WhatsApp" }) };
    if (name === "UILabel") return { alloc: () => ({ init: () => fakeView() }) };
    if (name === "UIFont") return { systemFontOfSize_: () => ({}) };
    if (name === "UIColor") return { clearColor: () => ({}) };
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
    always: (c, s, v) => {
      if (!registry[c] || registry[c].indexOf(s) < 0) { state.missing.push(c + " " + s); return undefined; }
      const entry = { c, s, value: v, on: true };
      state.consts.push(entry);
      return (on) => { entry.on = on; };
    },
    pref: (k) => (k in prefs ? prefs[k] : undefined),
    log: (...a) => { state.logs.push(a.join(" ")); },
    onSwitch: (fn) => { state.switchFn = fn; },
    onPrefs: (fn) => { state.prefsFn = fn; },
    after: () => {}, every: () => {}, filter: () => {},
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

function constOf(state, c, s) {
  return state.consts.filter((x) => x.c === c && x.s === s)[0];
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
  check("every hook of the build is installed", state.hooks.length === HOOK_COUNT, state.hooks.length + " of " + HOOK_COUNT);
  check("every constant of the build is installed", state.consts.length === CONSTANTS, state.consts.length + " of " + CONSTANTS);
  check("the log says how many went in", state.logs.some((l) => l.indexOf("hooks installed") >= 0), state.logs.join(" / "));
  check("the log says which class+selector serves each switch",
        state.logs.some((l) => l.indexOf("no_read_receipts <- ") >= 0), state.logs.join(" / "));
  check("nothing is reported missing on a full build", state.logs.every((l) => l.indexOf("not in this build") < 0), state.logs.join(" / "));
  check("the constants went in too", state.consts.length > 0, String(state.consts.length));
  check("every switch of the settings page is wired to at least one hook or constant",
        ["no_read_receipts", "no_status_view", "no_presence", "no_typing", "anti_revoke", "trash_mark", "keep_ephemeral",
         "hd_always", "view_once_reopen", "view_once_save", "hide_status_ads", "block_calls"]
          .every((f) => state.logs.some((l) => l.indexOf(f + " <- ") >= 0)),
        state.logs.filter((l) => l.indexOf(" <- ") >= 0).join(" / "));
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
  const status = callHook(hookOf(state, "WAStatusXMPPService", "sendReadReceiptsForStatuses:"), [[]]);
  check("a switch turned off lets that one call through", read.called === true);
  check("the other switches keep working", status.called === false);
}

// ---------------------------------------------------------------- 4. the receipt gates
{
  const { state } = run();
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
  const t = hookOf(state, "WAChatManager", "changeOutgoingChatState:forJID:");
  check("composing (1) is dropped", callHook(t, [1, "jid"]).called === false);
  check("recording (2) is dropped", callHook(t, [2, "jid"]).called === false);
  check("paused (0) still goes out", callHook(t, [0, "jid"]).called === true);

  const r = hookOf(state, "XMPPPresenceControllerMain",
                   "reportChatState:forJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:");
  check("the five-argument chat state drops composing too", callHook(r, [1, "jid", true, false, null]).called === false);
  check("its paused state still goes out", callHook(r, [0, "jid", true, false, null]).called === true);

  const t2 = hookOf(state, "WAChatManager", "changeOutgoingChatState:forJID:");
  state.switchFn(false);
  check("with the entry off composing goes out again", callHook(t2, [1, "jid"]).called === true);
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

// ---------------------------------------------------------------- 7. deleted messages + the badge
{
  const { state } = run();
  const h = hookOf(state, "WAChatStorage", REVOKE);
  const msg = { stanzaID: () => "mid-1" };
  const r = callHook(h, [msg, "mid-1", null, false, null, null]);
  check("an incoming revoke never reaches the chat (the message stays)", r.called === false, JSON.stringify(r));
  state.switchFn(false);
  check("with the entry off the revoke runs as WhatsApp sent it",
        callHook(h, [{ stanzaID: () => "mid-2" }, "mid-2", null, false, null, null]).called === true);

  const { state: s4 } = run();
  const old = hookOf(s4, "WADecryptedMessagePayloadMessageProcessorRevoke",
                     "shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:");
  const o = callHook(old, ["stanza", "input", {}, null, false, false, null]);
  check("the older builds' revoke gate is answered with YES", o.value === 1 && o.called === false, JSON.stringify(o));
}

// ---------------------------------------------------------------- 8. the 🗑️ badge
{
  const { state, prefs } = run();
  const revoke = hookOf(state, "WAChatStorage", REVOKE);
  callHook(revoke, [{ stanzaID: () => "keep-1" }, "keep-1", null, false, null, null]);

  const layout = hookOf(state, "WAMessageBubbleTableViewCell", "layoutSubviews");
  const layoutCell = (cell) => { layout.fn(cell, () => {}); };

  const hit = fakeCell(["keep-1"]);
  layoutCell(hit.cell);
  const badge = hit.content._subviews[0];
  check("a message the other side deleted gets the 🗑️ label", !!badge && badge._text === "🗑️", JSON.stringify(hit.content._subviews.length));
  check("the label is placed inside the bubble, not on top of the text",
        !!badge && badge._frame[0] > 0 && badge._hidden === false, badge && JSON.stringify(badge._frame));

  const miss = fakeCell(["other-message"]);
  layoutCell(miss.cell);
  check("a normal message gets no label", miss.content._subviews.length === 0, String(miss.content._subviews.length));

  layoutCell(hit.cell);
  check("the same cell is not given a second label", hit.content._subviews.length === 1, String(hit.content._subviews.length));

  prefs.trash_mark = false;
  state.prefsFn();
  layoutCell(hit.cell);
  check("switching the badge off hides it", badge && badge._hidden === true, badge && String(badge._hidden));
  prefs.trash_mark = true;
  state.prefsFn();
  layoutCell(hit.cell);
  check("switching it back on shows it again", badge && badge._hidden === false, badge && String(badge._hidden));
}

// ---------------------------------------------------------------- 9. disappearing messages
{
  const { state } = run();
  const drop = hookOf(state, "WAChatStorage", "deleteExpiredEphemeralMessages:forcedUIRefresh:completion:");
  check("the expired batch is not deleted", callHook(drop, [[{ m: 1 }], false, null]).called === false);
  const byID = hookOf(state, "WAChatStorage", "deleteExpiredEphemeralMessageInBackgroundWithMessageID:");
  check("the single expired message is not deleted", callHook(byID, ["mid"]).called === false);
  const clear = hookOf(state, "WAChatStorage", "clearChatPreviewAndDeleteExpiredEphemeralMessageInBackgroundWithMessageID:");
  check("the preview-clearing variant is not deleted either", callHook(clear, ["mid"]).called === false);
  const task = hookOf(state, "WAEphemeralMessagesController", "scheduleRemoveExpiredMessagesTask");
  check("the scheduled removal task does not run", callHook(task, []).called === false);
  state.switchFn(false);
  check("with the entry off the batch is deleted again", callHook(drop, [[{ m: 1 }], false, null]).called === true);
}

// ---------------------------------------------------------------- 10. always HD
{
  const { state } = run();
  const hd = (s) => constOf(state, "WAABProperties", s);
  const editor = constOf(state, "WAMediaEditorConfiguration", "isHDQualitySelectionAvailable");
  check("the HD button is always offered", editor && editor.value === true && editor.on === true, JSON.stringify(editor));
  check("the default HD upload is on", hd("media_default_hd_upload_quality_enabled").value === true);
  check("low storage does not take HD away", hd("ignore_default_hd_upload_quality_on_low_storage").value === false);
  check("the jarvis compressor is not chosen over HD", hd("chat_media_quality_m2_jarvis_enabled").value === false);

  const edge = hookOf(state, "WAMultiSendMediaItemQuality", "imageMaximumEdge");
  check("the picker is allowed a large enough edge", callHook(edge, []).value === 16384);
  check("the max edge of the upload is raised",
        callHook(hookOf(state, "WAABProperties", "image_max_edge"), []).value === 16384);
  check("the max kbytes of the upload is raised",
        callHook(hookOf(state, "WAABProperties", "image_max_kbytes"), []).value === 102400);

  state.switchFn(false);
  check("with the entry off the picker answers as the build did", callHook(edge, []).called === true);
  check("and the constants go back to the app's own methods",
        state.consts.filter((c) => c.c === "WAABProperties" || c.c === "WAMediaEditorConfiguration").every((c) => c.on === false));
}

// ---------------------------------------------------------------- 11. view once
{
  const { state } = run();
  const vo = (s) => constOf(state, "WAMessage", s);
  check("a view-once message does not expire", vo("shouldExpireViewOnceContent").value === false);
  check("it is not reported as expired", vo("isViewOnceExpired").value === false);
  check("its window is not over", vo("isPastViewOnceWindow").value === false);
  check("it does not count as opened", vo("isViewOnceOpened").value === false);
  check("it can be opened again", vo("canOpenViewOnceMessages").value === true);
  check("its content is not marked expired",
        callHook(hookOf(state, "WAMessage", "markViewOnceMessageExpiredIfPossible"), []).called === false);
  check("its expiration date is not written",
        callHook(hookOf(state, "WAMessage", "setViewOnceMessageExpirationDate:postUpdateNotification:"), [null, true]).called === false);
  check("the expired content is not deleted",
        callHook(hookOf(state, "WAChatStorage", "deleteExpiredViewOnceContent:completion:"), [[], null]).called === false);
  state.switchFn(false);
  check("with the entry off the build's own expiry is back", vo("isViewOnceExpired").on === false);
}

// ---------------------------------------------------------------- 12. save in the viewer
{
  const { state } = run();
  const save = constOf(state, "WAMediaBrowserViewController", "canMediaBeSaved:");
  check("the viewer is told the media may be saved", save && save.value === true && save.on === true, JSON.stringify(save));
  state.switchFn(false);
  check("with the entry off the build's own answer is back", save.on === false);
}

// ---------------------------------------------------------------- 13. status ads
{
  const { state } = run();
  const init = hookOf(state, "WAStatusViewerViewController",
                      "initWithStatus:initialStatusInfo:statusInfoItems:chainedStatusInfoItems:autoAdvanceChatSession:fromOrigin:originIndex:disableAds:shownFromStatusDetailScreen:userContext:");
  let seen = null;
  const orig = (...args) => { seen = args; return 1; };
  init.fn({}, orig, "status", "info", [], [], false, 1, 0, false, false, null);
  check("the viewer is built with ads disabled", seen && seen[7] === true, JSON.stringify(seen));
  check("every other argument is passed as it came", seen && seen[1] === "info" && seen[5] === 1 && seen[6] === 0, JSON.stringify(seen));
  state.switchFn(false);
  seen = null;
  init.fn({}, orig, "status", "info", [], [], false, 1, 0, false, false, null);
  check("with the entry off the flag is passed as it came", seen && seen[7] === false, JSON.stringify(seen));

  const { state: s2 } = run();
  const init2 = hookOf(s2, "WAStatusViewerViewController",
                       "initWithStatus:initialStatusInfo:statusInfoItems:chainedStatusInfoItems:prebuiltSections:autoAdvanceChatSession:fromOrigin:originIndex:disableAds:shownFromStatusDetailScreen:behaviorConfig:userContext:");
  let seen2 = null;
  init2.fn({}, (...args) => { seen2 = args; return 1; }, "status", "info", [], [], [], false, 1, 0, false, false, null, null);
  check("the prebuiltSections variant rewrites its own slot", seen2 && seen2[8] === true && seen2[7] === 0, JSON.stringify(seen2));
}

// ---------------------------------------------------------------- 14. incoming calls
{
  const { state } = run();
  const call = hookOf(state, "WACallManager",
                      "reportIncomingCallFromCallerJID:participantJIDs:lidToPhoneMapping:usernameMapping:totalGroupParticipantCount:callID:groupJID:isVideo:isGroupCall:isCallLinkCall:isCAPICall:isParticipantCoexUser:forceToReport:isVoiceChat:");
  check("an incoming call never reaches the app", callHook(call, ["jid", [], null, null, 0, "call", null, false, false, false, false, false, false, false]).called === false);
  state.switchFn(false);
  check("with the entry off the call is reported again",
        callHook(call, ["jid", [], null, null, 0, "call", null, false, false, false, false, false, false, false]).called === true);
}

// ---------------------------------------------------------------- 15. a build that is missing names
{
  const partial = Object.assign({}, BUILD);
  const goneClass = "WACallManager";
  delete partial[goneClass];
  const gone = BUILD[goneClass].length;
  const { state } = run(partial);
  check("the rest of the hooks still install", state.hooks.length === HOOK_COUNT - gone, state.hooks.length + " of " + (HOOK_COUNT - gone));
  check("the missing ones are named in the log",
        state.logs.some((l) => l.indexOf("not in this build") >= 0 && l.indexOf(goneClass) >= 0),
        state.logs.join(" / "));
  check("the entry that lost its hook says so instead of pretending",
        state.logs.every((l) => l.indexOf("block_calls <- ") < 0), state.logs.join(" / "));
}

// ---------------------------------------------------------------- 16. a build with none of the names
{
  const { state } = run({});
  check("an unknown build installs nothing and says so",
        state.hooks.length === 0 && state.consts.length === 0 &&
        state.logs.some((l) => l.indexOf("0 of " + BUILD_NAMES) >= 0),
        state.logs.join(" / "));
}

if (VERBOSE) {
  const { state } = run();
  console.log(state.logs.join("\n"));
}
console.log((failed ? "FAILED" : "ok") + ": " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
