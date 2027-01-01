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
    "sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:",
    "sendPlayedReceiptsForMessages:"
  ],
  "WAOutgoingAckHandler": ["sendDeliveryReceiptsForMessageStanzas:"],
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
  "WAMessageBubbleTableViewCell": ["layoutSubviews", "prepareForReuse"],
  "WAChatViewController": ["viewDidLayoutSubviews"],
  "WAChatViewControllerNew": ["viewDidLayoutSubviews"],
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
  "WATextMessageSliceModelSnapshot": ["isForward", "isFrequentlyForwarded", "isEdited"],
  "WAMessagePresenterHelper": ["areMessagesWithinForwardLimit:", "forwardLimit"],
  "WACallManager": [
    "reportIncomingCallFromCallerJID:participantJIDs:lidToPhoneMapping:usernameMapping:totalGroupParticipantCount:callID:groupJID:isVideo:isGroupCall:isCallLinkCall:isCAPICall:isParticipantCoexUser:forceToReport:isVoiceChat:"
  ]
};

const BUILD_NAMES = Object.keys(BUILD).reduce((n, c) => n + BUILD[c].length, 0);
const CONSTANTS = 9;                       // the ALWAYS table of the script (4 hd + 5 view once; the 5 save gates are gone)
const HOOK_COUNT = BUILD_NAMES - CONSTANTS;

// A minimal UIView / UILabel, so the badge path can be followed without UIKit.
// opts.width / opts.height   the cell content size
// opts.bubble = [x, y, w, h] a WAMessageContainerView inside the cell, at that rect in the content view
// opts.from                       the message answers isFromMe() with this
function fakeView(opts) {
  const o = opts || {};
  const size = [o.width === undefined ? 320 : o.width, o.height === undefined ? 60 : o.height];
  const v = {
    _subviews: [], _tag: 0, _hidden: false, _text: null, _frame: null, _kind: o.kind || null,
    viewWithTag_: (t) => v._subviews.filter((x) => x._tag === t)[0] || null,
    addSubview_: (s) => { v._subviews.push(s); s._super = v; return s; },
    bringSubviewToFront_: (s) => {
      const i = v._subviews.indexOf(s);
      if (i >= 0) { v._subviews.splice(i, 1); v._subviews.push(s); }
    },
    subviews: () => v._subviews.slice(),
    bounds: () => [0, 0, size[0], size[1]],
    isKindOfClass_: (k) => !!k && !!v._kind && k.__class === v._kind,
    convertRect_fromView_: (rect, from) => {
      const r = from._rect || [0, 0, 0, 0];
      return [r[0] + rect[0], r[1] + rect[1], rect[2], rect[3]];
    },
    setFrame_: (f) => { v._frame = f; },
    setHidden_: (h) => { v._hidden = h; },
    setTag_: (t) => { v._tag = t; },
    setText_: (t) => { v._text = t; },
    text: () => v._text,
    setNumberOfLines_: () => {},
    setFont_: () => {},
    setBackgroundColor_: () => {},
    setClipsToBounds_: () => {},
    layer: () => ({ setCornerRadius_: () => {} })
  };
  return v;
}

// A cell of the chat table. `source` says how this build exposes the message(s) it shows:
//   "cellData" (default) | "focused" | "message" | "container" | "none"
function fakeCell(ids, opts) {
  const o = opts || {};
  const content = fakeView(o);
  if (o.bubble) {
    const b = fakeView({ kind: "WAMessageContainerView" });
    b._rect = o.bubble;
    b.bounds = () => [0, 0, o.bubble[2], o.bubble[3]];
    content._subviews.push(b);
  }
  const messages = ids.map((id) => {
    const m = {
      stanzaID: () => id,
      isFromMe: () => (o.from === undefined ? true : o.from)
    };
    if (o.state) m[o.state] = () => true;      // the build's own "this message was deleted" flag
    if (o.text) m.text = () => o.text;         // the body the build puts where the message was
    return m;
  });
  const cell = {
    contentView: () => content, _messages: messages,
    toString: () => "<WAMessageBubbleTableViewCell: 0x1>"
  };
  const source = o.source || "cellData";
  if (source === "cellData") cell.cellData = () => ({ messages: () => messages });
  if (source === "focused") cell.focusedMessage = () => messages[0] || null;
  if (source === "message") cell.message = () => messages[0] || null;
  if (source === "container") cell.containerView = () => ({ cellData: () => ({ messages: () => messages }) });
  if (source === "none") { /* a build that exposes none of them */ }
  return { content, cell, messages };
}

function run(build) {
  const prefs = {
    enabled: true, no_read_receipts: true, no_delivery_receipts: true, no_played_receipts: true,
    no_status_view: true, no_presence: true, no_typing: true,
    anti_revoke: true, trash_mark: true, keep_ephemeral: true, hd_always: true,
    view_once_reopen: true, hide_status_ads: true, block_calls: true, chatbar_status: true,
    hide_forwarded: true, hide_edited: true, unlimited_forward: true
  };
  const state = { hooks: [], consts: [], logs: [], switchFn: null, prefsFn: null, missing: [], cells: [], timers: [], afters: [] };
  const registry = build || BUILD;

  function cls(name) {
    if (name === "NSBundle") return { mainBundle: () => ({ bundleIdentifier: () => "net.whatsapp.WhatsApp" }) };
    if (name === "UILabel") {
      const label = { alloc: () => ({ init: () => fakeView({ kind: "UILabel" }) }) };
      label.__class = "UILabel";
      return label;
    }
    if (name === "UIFont") return { systemFontOfSize_: () => ({}) };
    if (name === "UIColor") return { clearColor: () => ({}), colorWithWhite_alpha_: () => ({}) };
    // the two bubble classes exist in a build that has them; `views` hands the cells of the chat table over
    if (name === "WAMessageContainerView" || name === "WAMessageContainerHostingView") {
      return state.bubbles === false ? null : { __class: name };
    }
    if (registry.__blind && registry.__blind.indexOf(name) >= 0) return { __class: name };   // a class that cannot be asked
    const inst = registry[name] || [];
    const meta = registry["+" + name] || [];
    if (registry[name] || registry["+" + name]) {
      return {
        __class: name,
        instancesRespondToSelector_: (sel) => inst.indexOf(sel) >= 0,
        respondsToSelector_: (sel) => meta.indexOf(sel) >= 0
      };
    }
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
    after: (seconds, fn) => { state.afters.push({ seconds, fn }); return () => {}; }, filter: () => {},
    every: (seconds, fn) => { state.timers.push({ seconds, fn }); return () => {}; },
    views: (name) => (name === "WAMessageBubbleTableViewCell" ? state.cells.slice() : []),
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
        ["no_read_receipts", "no_delivery_receipts", "no_played_receipts", "no_status_view", "no_presence", "no_typing",
         "anti_revoke", "trash_mark", "keep_ephemeral",
         "hd_always", "view_once_reopen", "hide_status_ads", "block_calls", "chatbar_status",
         "hide_forwarded", "hide_edited", "unlimited_forward"]
          .every((f) => state.logs.some((l) => l.indexOf(f + " <- ") >= 0)),
        state.logs.filter((l) => l.indexOf(" <- ") >= 0).join(" / "));
}

// ---------------------------------------------------------------- 1b. the count is what the build answered
// always() hands a block back even when the selector is not there, so the count has to ask the class first.
{
  const partial = Object.assign({}, BUILD);
  partial.WAABProperties = BUILD.WAABProperties.filter((x) => x !== "image_max_edge");
  const { state } = run(partial);
  check("a selector the build does not have is not installed",
        state.hooks.filter((h) => h.s === "image_max_edge").length === 0);
  check("and it is not counted as installed either",
        state.hooks.length === HOOK_COUNT - 1 &&
        state.logs.some((l) => l.indexOf("Ready - " + (HOOK_COUNT + CONSTANTS - 1) + " of " + (HOOK_COUNT + CONSTANTS)) >= 0),
        state.hooks.length + " hooks / " + state.logs.filter((l) => l.indexOf("Ready - ") >= 0).join(" / "));
  check("it is named once in the log instead",
        state.logs.some((l) => l.indexOf("not in this build") >= 0 && l.indexOf("image_max_edge") >= 0),
        state.logs.join(" / "));
  check("the switches that lost nothing still report their hooks",
        state.logs.some((l) => l.indexOf("no_read_receipts <- ") >= 0));
}

// ---------------------------------------------------------------- 1c. a class that cannot be asked
// The probe is three-valued: when the class does not answer the question at all, a hook is still attempted (hook()
// answers the same question itself), and a constant is left out (always() cannot report that it missed).
{
  const blind = Object.assign({}, BUILD, { __blind: ["WAMessage"] });
  const { state } = run(blind);
  check("a class that cannot be asked keeps its hooks",
        state.hooks.some((h) => h.c === "WAMessage"), JSON.stringify(state.hooks.map((h) => h.c)));
  check("but a constant on that class is not counted as installed",
        state.consts.filter((c) => c.c === "WAMessage").length === 0);
  check("and it is named in the log", state.logs.some((l) => l.indexOf("not in this build") >= 0 && l.indexOf("WAMessage") >= 0));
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

// ---------------------------------------------------------------- 2b. delivery and played receipts (3.0)
// Both names come from the reference tweak (Watusi 3, PRIVACY_HOOKS) and both are in this build of WhatsApp.
{
  const { state, prefs } = run();
  const ack = hookOf(state, "WAOutgoingAckHandler", "sendDeliveryReceiptsForMessageStanzas:");
  check("the «arrived» ack is not sent while its switch is on", callHook(ack, [[{ m: 1 }]]).called === false);
  const played = hookOf(state, "XMPPConnectionMain", "sendPlayedReceiptsForMessages:");
  check("the «listened to your voice note» ack is not sent while its switch is on",
        callHook(played, [[{ m: 1 }]]).called === false);
  prefs.no_delivery_receipts = false;
  state.prefsFn();
  check("with its own switch off the arrived ack goes out again", callHook(ack, [[{ m: 1 }]]).called === true);
  check("the other one keeps working", callHook(played, [[{ m: 1 }]]).called === false);
  prefs.no_played_receipts = false;
  state.prefsFn();
  check("and with its switch off the played ack goes out too", callHook(played, [[{ m: 1 }]]).called === true);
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
// The bug this section pins down: a dropped revoke means the app never lays that cell out again, so a label that
// only grows inside -layoutSubviews never appears for the message on screen. The script repaints by itself.
{
  const { state, prefs } = run();
  check("the install names which badge classes this build has",
        state.logs.some((l) => /badge - \d\d:\d\d:\d\d cells here at \d\d:\d\d:\d\d: WAMessageBubbleTableViewCell/.test(l)), state.logs.join(" / "));

  const revoke = hookOf(state, "WAChatStorage", REVOKE);
  const cellOnScreen = fakeCell(["keep-1"], { from: true, bubble: [200, 10, 100, 40] });
  state.cells = [cellOnScreen.cell];

  // the revoke arrives while that cell is on screen: no layoutSubviews runs after it, as in the app
  callHook(revoke, [{ stanzaID: () => "keep-1" }, "keep-1", null, false, null, null]);
  check("nothing is touched from inside the app's own revoke call",
        cellOnScreen.content._subviews.filter((x) => x._tag !== 0).length === 0,
        JSON.stringify(cellOnScreen.content._subviews.length));
  check("the repaint is queued for just after it", state.afters.length === 1, String(state.afters.length));
  state.afters[0].fn();
  const badge = cellOnScreen.content._subviews.filter((x) => x._tag !== 0)[0];
  check("the ❌ label appears right after the revoke, without waiting for a layout",
        !!badge && badge._text === "❌", JSON.stringify(cellOnScreen.content._subviews.map((x) => x._text)));
  check("the label is visible", !!badge && badge._hidden === false, badge && String(badge._hidden));

  const layout = hookOf(state, "WAMessageBubbleTableViewCell", "layoutSubviews");

  // outgoing bubble at x=200 w=100: the label goes to its left, at the bubble's vertical middle
  check("the label sits beside the bubble (outgoing: on the left, centred)",
        !!badge && badge._frame[0] === 172 && badge._frame[1] === 21, badge && JSON.stringify(badge._frame));

  // a cell reused for another message: the label is there but hidden, and no second label is added
  const reused = fakeCell(["another-message"]);
  layout.fn(reused.cell, () => {});
  check("a cell reused for a message that is not deleted gets no label",
        reused.content._subviews.filter((x) => x._tag !== 0).length === 0,
        JSON.stringify(reused.content._subviews.length));
  layout.fn(cellOnScreen.cell, () => {});
  check("repainting the same cell does not add a second label",
        cellOnScreen.content._subviews.filter((x) => x._tag !== 0).length === 1,
        String(cellOnScreen.content._subviews.filter((x) => x._tag !== 0).length));

  // incoming bubble at x=20 w=120: the label goes to its right
  const incoming = fakeCell(["keep-1"], { from: false, bubble: [20, 10, 120, 40] });
  state.cells = [incoming.cell];
  layout.fn(incoming.cell, () => {});
  const inbadge = incoming.content._subviews.filter((x) => x._tag !== 0)[0];
  check("the label sits beside the bubble (incoming: on the right)",
        !!inbadge && inbadge._frame[0] === 146 && inbadge._frame[1] === 21, inbadge && JSON.stringify(inbadge._frame));

  state.cells = [incoming.cell];
  state.timers[0].fn(); state.timers[0].fn(); state.timers[0].fn();
  check("the last repaint of a revoke names the class, the time and how many are marked",
        state.logs.some((l) => /badge - \d\d:\d\d:\d\d swept: \d+ cell\(s\) \[[^\]]*WAMessageBubbleTableViewCell[^\]]*\], \d+ marked/.test(l)),
        state.logs.filter((l) => l.indexOf("swept:") >= 0).join(" / "));

  prefs.trash_mark = false;
  state.prefsFn();
  layout.fn(incoming.cell, () => {});
  check("switching the badge off hides it", !!inbadge && inbadge._hidden === true, inbadge && String(inbadge._hidden));
  prefs.trash_mark = true;
  state.prefsFn();
  layout.fn(incoming.cell, () => {});
  check("switching it back on shows it again", !!inbadge && inbadge._hidden === false, inbadge && String(inbadge._hidden));
}

// a build that exposes the messages of a cell another way, and an id that only comes from the key object
{
  const cases = [
    ["cellData", { stanzaID: () => "id-a" }],
    ["focused", { stanzaID: () => "id-b" }],
    ["message", { stanzaID: () => "id-c" }],
    ["container", { stanzaID: () => "id-d" }]
  ];
  for (const [source, msg] of cases) {
    const { state } = run();
    const revoke = hookOf(state, "WAChatStorage", REVOKE);
    callHook(revoke, [msg, "x", null, false, null, null]);
    const layout = hookOf(state, "WAMessageBubbleTableViewCell", "layoutSubviews");
    const c = fakeCell([msg.stanzaID()], { source });
    layout.fn(c.cell, () => {});
    check("a cell that exposes its message through " + source + " is marked",
          c.content._subviews.filter((x) => x._tag !== 0).length === 1,
          JSON.stringify(c.content._subviews.map((x) => x._text)));
  }

  const { state } = run();
  const revoke = hookOf(state, "WAChatStorage", REVOKE);
  // current builds carry the id in the message key, not on the message itself
  callHook(revoke, [{ uniqueKey: () => ({ stanzaID: () => "key-9" }) }, "x", null, false, null, null]);
  const layout = hookOf(state, "WAMessageBubbleTableViewCell", "layoutSubviews");
  const c = fakeCell(["key-9"]);
  layout.fn(c.cell, () => {});
  check("an id that only the message key carries is matched", c.content._subviews.filter((x) => x._tag !== 0).length === 1,
        JSON.stringify(c.content._subviews.map((x) => x._text)));

  // a build without cellData: the accessor answers empty, and it must stop being asked (this runs on every layout)
  {
    const { state } = run();
    const revoke = hookOf(state, "WAChatStorage", REVOKE);
    callHook(revoke, [{ stanzaID: () => "ask-1" }, "x", null, false, null, null]);
    const layout = hookOf(state, "WAMessageBubbleTableViewCell", "layoutSubviews");
    let asked = 0;
    let marked = 0;
    for (let i = 0; i < 6; i++) {
      const c = fakeCell(["ask-1"], { source: "focused" });
      c.cell.cellData = () => { asked++; return null; };
      layout.fn(c.cell, () => {});
      marked += c.content._subviews.filter((x) => x._tag !== 0).length;
    }
    check("a cell without cell data is still marked through its focused message", marked === 6, String(marked));
    check("an accessor that keeps answering empty is dropped after three tries", asked <= 3, String(asked));
  }

  const nothing = fakeCell([], { source: "none" });
  layout.fn(nothing.cell, () => {});
  check("a cell with no readable message gets nothing (no crash, no label)",
        nothing.content._subviews.length === 0, String(nothing.content._subviews.length));
}

// the repaints owed to a revoke: the cell for that message is often built a moment after the revoke comes in
{
  const { state } = run();
  check("the script runs a repaint timer", state.timers.length === 1, JSON.stringify(state.timers.map((t) => t.seconds)));
  const revoke = hookOf(state, "WAChatStorage", REVOKE);
  state.cells = [];
  callHook(revoke, [{ stanzaID: () => "late-1" }, "x", null, false, null, null]);
  const late = fakeCell(["late-1"]);
  state.cells = [late.cell];
  state.timers[0].fn();
  check("a cell built after the revoke is marked by the next repaint",
        late.content._subviews.filter((x) => x._tag !== 0).length === 1,
        JSON.stringify(late.content._subviews.map((x) => x._text)));
  // and the repaints stop: no timer work left once they are used up
  const other = fakeCell(["late-1"]);
  state.cells = [other.cell];
  state.timers[0].fn(); state.timers[0].fn(); state.timers[0].fn();
  const after = fakeCell(["late-1"]);
  state.cells = [after.cell];
  state.timers[0].fn();
  check("the repaint timer goes quiet again once a revoke's repaints are done",
        after.content._subviews.length === 0, String(after.content._subviews.length));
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
  check("no alternate-name hook is installed any more",
        state.hooks.filter((h) => h.s === "deleteExpiredEphemeralMessages:completion:"
          || h.s === "removeExpiredMessages" || h.s === "deleteExpiredMessages"
          || h.s === "deleteExpiredViewOnceContent:" || h.s === "clearViewOnceContent").length === 0,
        JSON.stringify(state.hooks.map((h) => h.s)));
  state.switchFn(false);
  check("with the entry off the batch is deleted again", callHook(drop, [[{ m: 1 }], false, null]).called === true);
  check("and the scheduled task runs again too", callHook(task, []).called === true);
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
  check("the alias hooks are gone (only the names this build has are touched)",
        state.hooks.filter((h) => h.s === "clearViewOnceContent" || h.s === "deleteExpiredViewOnceContent:").length === 0);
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

// ---------------------------------------------------------------- 12. save: not shipped
{
  const { state } = run();
  check("no save gate is hooked or replaced any more",
        state.hooks.concat(state.consts).filter((x) => /canMediaBeSaved|isMediaActionSaveEnabled|canSaveStatusMedia|canSaveCurrentStatus|shouldShowSaveButton/.test(x.s)).length === 0,
        JSON.stringify(state.hooks.concat(state.consts).map((x) => x.s)));
  check("the install log says it once, in one line",
        state.logs.filter((l) => l.indexOf("save - not shipped") >= 0).length === 1,
        state.logs.filter((l) => l.indexOf("save") >= 0).join(" / "));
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

// ---------------------------------------------------------------- 14b. the badge follows the message state
// The complaint this section pins down: the label was tied to repaint timers, so a message that was already
// deleted (an old chat, a sync, a relaunch) stayed bare. The state of the message now decides first.
{
  const { state } = run();
  const layout = hookOf(state, "WAMessageBubbleTableViewCell", "layoutSubviews");

  const fresh = fakeCell(["old-1"], { state: "isRevoked" });
  layout.fn(fresh.cell, () => {});
  check("a message the build itself flags as revoked is marked, with no revoke seen",
        fresh.content._subviews.filter((x) => x._tag !== 0).length === 1,
        JSON.stringify(fresh.content._subviews.map((x) => x._text)));
  check("the log names the source that marked it",
        state.logs.some((l) => l.indexOf("marked by isRevoked") >= 0), state.logs.join(" / "));

  const flagged = fakeCell(["old-2"], { state: "isDeleted" });
  layout.fn(flagged.cell, () => {});
  check("isDeleted marks it too", flagged.content._subviews.filter((x) => x._tag !== 0).length === 1);

  const body = fakeCell(["old-3"], { text: "🚫 This message was deleted" });
  layout.fn(body.cell, () => {});
  check("the app's own placeholder body marks it", body.content._subviews.filter((x) => x._tag !== 0).length === 1);

  const arabic = fakeCell([], { source: "none" });
  const label = fakeView({ kind: "UILabel" });
  label.setText_("تم حذف هذه الرسالة");
  arabic.content.addSubview_(label);
  layout.fn(arabic.cell, () => {});
  check("a cell whose own label carries the deleted text is marked",
        arabic.content._subviews.filter((x) => x._tag !== 0).length === 1,
        JSON.stringify(arabic.content._subviews.map((x) => x._text)));

  const kept = fakeCell(["keep-plain"]);
  layout.fn(kept.cell, () => {});
  check("a normal message gets nothing", kept.content._subviews.filter((x) => x._tag !== 0).length === 0);

  // a cell that goes back to the pool must not carry the mark to another message
  const reuse = hookOf(state, "WAMessageBubbleTableViewCell", "prepareForReuse");
  reuse.fn(fresh.cell, () => {});
  const badge = fresh.content._subviews.filter((x) => x._tag !== 0)[0];
  check("prepareForReuse hides the label", !!badge && badge._hidden === true, badge && String(badge._hidden));
  check("prepareForReuse lets the app's own method run", callHook(reuse, [fresh.cell]).called === true);

  // the line a device log gives: the time, the real cell class and how many were marked
  const revoke = hookOf(state, "WAChatStorage", REVOKE);
  state.cells = [fakeCell(["clock-1"]).cell];
  callHook(revoke, [{ stanzaID: () => "clock-1" }, "x", null, false, null, null]);
  state.afters[state.afters.length - 1].fn();
  const line = state.logs.filter((l) => l.indexOf("revoked clock-1") >= 0)[0] || "";
  check("the revoke line carries the time, the cell classes and the marked count",
        /badge - \d\d:\d\d:\d\d revoked clock-1: 1 cell\(s\) \[.+\], 1 marked/.test(line), line);
}

// ---------------------------------------------------------------- 14c. the about bar in a chat
{
  const { state, prefs } = run();
  const h = hookOf(state, "WAChatViewController", "viewDidLayoutSubviews");
  const view = fakeView({ width: 390, height: 800 });
  const vc = {
    view: () => view,
    chatSession: () => ({ contact: () => ({ aboutText: () => "من لا يشكر الناس لا يشكر الله" }) })
  };
  h.fn(vc, () => {});
  const bar = view._subviews.filter((x) => x._text)[0];
  check("the about of the contact is drawn on the chat screen", !!bar, JSON.stringify(view._subviews.map((x) => x._text)));
  check("the bar is under the screen's top edge", !!bar && bar._frame[0] === 0 && bar._frame[2] === 390, bar && JSON.stringify(bar._frame));
  check("the bar is visible", !!bar && bar._hidden === false, bar && String(bar._hidden));
  check("the log names the accessor that answered",
        state.logs.some((l) => l.indexOf("about bar - ") >= 0 && l.indexOf("contact aboutText answers") >= 0), state.logs.join(" / "));

  h.fn(vc, () => {});
  check("a second layout does not add a second bar", view._subviews.filter((x) => x._text).length === 1);

  prefs.chatbar_status = false;
  state.prefsFn();
  h.fn(vc, () => {});
  check("switching it off hides the bar", !!bar && bar._hidden === true, bar && String(bar._hidden));

  prefs.chatbar_status = true;
  state.prefsFn();
  h.fn(vc, () => {});
  check("switching it back on shows it again", !!bar && bar._hidden === false);

  // a contact without an about: nothing is drawn, nothing is thrown
  const empty = fakeView();
  const vc2 = { view: () => empty, chatSession: () => ({ contact: () => ({}) }) };
  h.fn(vc2, () => {});
  check("a contact with no about draws nothing", empty._subviews.length === 0, String(empty._subviews.length));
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

// ---------------------------------------------------------------- 17. the 3.1 labels and the forward gate
// The three label flags are read by the drawing code of a text slice's snapshot; answering NO leaves the message
// alone and only the word is not drawn. The forward gate is a yes/no question plus the number behind it.
{
  const { state, prefs } = run();

  const fwd = hookOf(state, "WATextMessageSliceModelSnapshot", "isForward");
  const many = hookOf(state, "WATextMessageSliceModelSnapshot", "isFrequentlyForwarded");
  const edited = hookOf(state, "WATextMessageSliceModelSnapshot", "isEdited");
  check("forwarded label: on answers NO and never reaches the app", (() => {
    const r = callHook(fwd, []); return r.called === false && r.value === false;
  })(), JSON.stringify(callHook(fwd, [])));

  prefs.hide_forwarded = false;
  state.prefsFn();
  const off = callHook(fwd, []);
  check("forwarded label: off lets the app answer", off.called === true && off.value === 1, JSON.stringify(off));

  prefs.hide_forwarded = true; state.prefsFn();
  check("forwarded-many label: on answers NO", callHook(many, []).value === false);
  check("edited label: on answers NO", callHook(edited, []).value === false);

  const gate = hookOf(state, "WAMessagePresenterHelper", "areMessagesWithinForwardLimit:");
  const limit = hookOf(state, "WAMessagePresenterHelper", "forwardLimit");
  const g = callHook(gate, [[]]);
  check("forward gate: on answers YES without asking the app", g.called === false && g.value === true, JSON.stringify(g));
  const l = callHook(limit, []);
  check("forward limit: on answers a large number", l.called === false && l.value === 1000, JSON.stringify(l));

  prefs.unlimited_forward = false;
  state.prefsFn();
  const g2 = callHook(gate, [[]]);
  const l2 = callHook(limit, []);
  check("forward gate: off is a plain pass-through", g2.called === true && g2.value === 1, JSON.stringify(g2));
  check("forward limit: off is a plain pass-through", l2.called === true && l2.value === 1, JSON.stringify(l2));

  // a build without the snapshot class: the switches must not pretend, they must be named in the log
  const partial = Object.assign({}, BUILD);
  delete partial.WATextMessageSliceModelSnapshot;
  delete partial.WAMessagePresenterHelper;
  const p = run(partial);
  check("a build without the label class names the three names instead of installing nothing quietly",
        p.state.logs.some((l) => l.indexOf("not in this build") >= 0 && l.indexOf("isForward") >= 0),
        p.state.logs.join(" / "));
  check("and the switches that lost their hooks are not reported as installed",
        p.state.logs.every((l) => l.indexOf("hide_forwarded <- ") < 0 && l.indexOf("unlimited_forward <- ") < 0));
}

// ---------------------------------------------------------------- 15. 3.2-diag.1: the diagnostic lines
// A diagnostic build is only worth its log: each of these checks one line that a device log has to carry, and that
// the line goes out through log() (the call the app turns into "[JS org.jinsb.watusi] ..."), not through printf art.
{
  const { state } = run();
  const diag = state.logs.filter((l) => l.indexOf("diag - ") >= 0);
  check("the install writes its diagnostic lines through log()", diag.length >= 3, String(diag.length));
  check("the first line says which channel and which load mode",
        diag.some((l) => l.indexOf("[wiring]") >= 0 && l.indexOf("Keep loaded") >= 0 && l.indexOf("no manual inject") >= 0),
        diag.join(" / "));
  check("the revoke selector is asked for by name at install",
        diag.some((l) => l.indexOf("[hooks]") >= 0 && l.indexOf("WAChatStorage") >= 0 && l.indexOf("present") >= 0),
        diag.join(" / "));
  check("every candidate cell class is asked for layoutSubviews and prepareForReuse",
        diag.some((l) => l.indexOf("[cells]") >= 0 && l.indexOf("WAMessageBubbleTableViewCell present [layoutSubviews=") >= 0
          && l.indexOf("prepareForReuse=") >= 0),
        diag.join(" / "));
  check("and the screen is described too, not just the class table",
        diag.some((l) => l.indexOf("[cells]") >= 0 && l.indexOf("on screen at install") >= 0), diag.join(" / "));
}

{
  // a revoke that arrives with a message this build can name: the line says found, the id and where it came from
  const { state } = run();
  state.cells = [fakeCell(["diag-1"]).cell];
  const revoke = hookOf(state, "WAChatStorage", REVOKE);
  callHook(revoke, [{ stanzaID: () => "diag-1" }, "diag-1", null, false, null, null]);
  const entered = state.logs.filter((l) => l.indexOf("[revoke] entered") >= 0)[0] || "";
  check("the revoke hook says it was entered and that a message was in hand",
        entered.indexOf("message found") >= 0 && entered.indexOf("stanzaID=diag-1") >= 0, entered);
  check("and the next line says the id was kept and the repaint asked for",
        state.logs.some((l) => l.indexOf("[revoke] kept id=diag-1") >= 0 && l.indexOf("repaint=asked") >= 0),
        state.logs.filter((l) => l.indexOf("[revoke]") >= 0).join(" / "));
}

{
  // a message with no id at all: the case that leaves "no line, no mark" on a phone - now it is a line
  const { state } = run();
  state.cells = [fakeCell([], { source: "none" }).cell];
  const revoke = hookOf(state, "WAChatStorage", REVOKE);
  callHook(revoke, [{}, "x", null, false, null, null]);
  check("an id-less message is named, not skipped in silence",
        state.logs.some((l) => l.indexOf("[revoke]") >= 0 && l.indexOf("id=NONE") >= 0 && l.indexOf("repaint=not asked") >= 0),
        state.logs.filter((l) => l.indexOf("[revoke]") >= 0).join(" / "));
}

{
  // no message in the hook's hand at all
  const { state } = run();
  const revoke = hookOf(state, "WAChatStorage", REVOKE);
  callHook(revoke, [null, "x", null, false, null, null]);
  check("a revoke that hands over no message says so",
        state.logs.some((l) => l.indexOf("[revoke] entered") >= 0 && l.indexOf("message NOT found") >= 0),
        state.logs.filter((l) => l.indexOf("[revoke]") >= 0).join(" / "));
}

{
  // a cell laid out with nothing marked: which accessor answered and with how many is the line that explains it
  const { state } = run();
  const layout = hookOf(state, "WAMessageBubbleTableViewCell", "layoutSubviews");
  const plain = fakeCell(["diag-plain"]);
  layout.fn(plain.cell, () => {});
  check("a layout with nothing to mark says so, with the accessors this build answers",
        state.logs.some((l) => l.indexOf("has nothing to mark") >= 0 && l.indexOf("cellData.messages=1") >= 0),
        state.logs.filter((l) => l.indexOf("has nothing to mark") >= 0).join(" / "));

  // the same layout, but the message is one the other side deleted: the add is written with its reason
  const revoke = hookOf(state, "WAChatStorage", REVOKE);
  callHook(revoke, [{ stanzaID: () => "diag-2" }, "x", null, false, null, null]);
  const marked = fakeCell(["diag-2"]);
  const before = state.logs.length;
  layout.fn(marked.cell, () => {});
  const added = state.logs.slice(before).filter((l) => l.indexOf("added:") >= 0)[0] || "";
  check("the label that is added is written with the cell class and the reason",
        added.indexOf("added: ❌ on WAMessageBubbleTableViewCell") >= 0 && added.indexOf("reason=") >= 0, added);

  // reuse: the label is put away, and the line says which cell it was
  const reuse = hookOf(state, "WAMessageBubbleTableViewCell", "prepareForReuse");
  reuse.fn(marked.cell, () => {});
  check("prepareForReuse is written too",
        state.logs.some((l) => l.indexOf("[reuse]") >= 0 && l.indexOf("label hidden") >= 0),
        state.logs.filter((l) => l.indexOf("[reuse]") >= 0).join(" / "));

  // switched off: the label is removed, and the removal is written as a removal
  const { state: s2, prefs: p2 } = run();
  const layout2 = hookOf(s2, "WAMessageBubbleTableViewCell", "layoutSubviews");
  const revoke2 = hookOf(s2, "WAChatStorage", REVOKE);
  callHook(revoke2, [{ stanzaID: () => "diag-3" }, "x", null, false, null, null]);
  const c3 = fakeCell(["diag-3"]);
  layout2.fn(c3.cell, () => {});
  p2.trash_mark = false;
  s2.prefsFn();
  layout2.fn(c3.cell, () => {});
  check("removing the label is written with its reason",
        s2.logs.some((l) => l.indexOf("removed:") >= 0 && l.indexOf("trash_mark off") >= 0),
        s2.logs.filter((l) => l.indexOf("removed:") >= 0).join(" / "));
}

// ---------------------------------------------------------------- 16. the diagnostic lines cost nothing when quiet
// The cell probe runs on the repaint timer; it must stop after its own budget instead of scanning the screen forever.
{
  const { state } = run();
  const sweep = state.timers[0];
  let probes = 0;
  for (let i = 0; i < 40; i++) {
    const before = state.logs.length;
    sweep.fn();
    probes += state.logs.slice(before).filter((l) => l.indexOf("[cells]") >= 0).length;
  }
  check("the cell probe stops: 40 sweeps do not mean 40 scans", probes <= 2, String(probes));
}


if (VERBOSE) {
  const { state } = run();
  console.log(state.logs.join("\n"));
}
console.log((failed ? "FAILED" : "ok") + ": " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
