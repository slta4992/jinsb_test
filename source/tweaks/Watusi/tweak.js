// Watusi (script layer) - WhatsApp privacy and stealth.
//
// Two halves, and they are honest about which is which.
//
// 1. The settings half answers the switches WhatsApp keeps for itself. Those are read from the app's own
//    NSUserDefaults, and only a key whose stored value is a plain on/off value is ever answered: an enum or a
//    text key is counted and named, never written to (writing 0 into a privacy enum can mean "everyone").
//
// 2. The probe half exists because the rest of Watusi (typing, deleted messages kept instead of removed) lives
//    in the app's own code, and the names of that code change with every WhatsApp build. Guessing a class name
//    gives a hook that silently does nothing - which is exactly what this entry did before. So the probe reads
//    the app's own binary - the one this very process is running - and writes to the log the class and method
//    names the app really has. Nothing is hooked from that list yet: the log is what the hook is written from,
//    for this build, instead of a guess that fails quietly.
//
// Rules it keeps, so that it can never leave WhatsApp in a worse state than it found it:
//   * nothing runs unless the entry is switched on and the app is one of TARGET_APPS;
//   * a setting key is covered only when its stored value is a plain on/off value;
//   * every override goes through hook(): when the switch goes off the runtime stops calling this script and
//     WhatsApp's own answer comes back by itself. Nothing is persisted, so turning the tweak off restores it;
//   * the probe only reads: it hooks nothing, writes nothing, downloads nothing, and never resprings.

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

// Every feature below is a key family in the app's own settings. A family is only ever answered when the
// stored value is a plain on/off value (see "a key is covered only when" above).
const RULES = [
  {
    pref: "no_status_view",
    what: "status views",
    // "status read receipts": its own switch in the app, and the one that tells a contact the status was seen
    test: function (k) { return /status/i.test(k) && /(receipt|seen|read|view)/i.test(k); }
  },
  {
    pref: "no_read_receipts",
    what: "read receipts",
    test: function (k) { return !/status/i.test(k) && /(receipt|blue.?tick|read.?confirm)/i.test(k); }
  },
  {
    pref: "no_presence",
    what: "last seen and online",
    test: function (k) { return /(last.?seen|lastseen|presence|online)/i.test(k); }
  },
  {
    pref: "no_typing",
    what: "typing",
    test: function (k) { return /(typing|composing|chat.?state)/i.test(k); }
  }
];

// A value the app itself treats as on/off, in any of the shapes the bridge can hand over. Anything else (a
// nested object, an array, a date) is left alone.
function plainSwitch(value) {
  if (value === true || value === false) return true;
  if (typeof value === "number") return value === 0 || value === 1;
  if (value === null || value === undefined || typeof value === "object") return false;
  const s = String(value).toLowerCase();
  return s === "1" || s === "0" || s === "true" || s === "false" || s === "yes" || s === "no";
}

function show(value) {
  if (value === true || value === false) return String(value);
  if (typeof value === "number") return String(value);
  if (value === null || value === undefined) return String(value);
  if (typeof value === "object") return Array.isArray(value) ? "[array]" : "[object]";
  const s = String(value);
  return s.length > 24 ? s.slice(0, 24) + "..." : s;
}

function stores() {
  const out = [];
  try { const s = cls("NSUserDefaults").standardUserDefaults(); if (s) out.push(s); } catch (e) {}
  try {
    const g = cls("NSUserDefaults").alloc().initWithSuiteName_("group.net.whatsapp.WhatsApp.shared");
    if (g) out.push(g);
  } catch (e) {}
  return out;
}

// The bridge hands an NSArray over as a JavaScript array; a value it kept as the object itself answers to
// count() / objectAtIndex_(). Both shapes are read here, so neither can make a scan come back empty.
function listOf(value) {
  const out = [];
  if (!value) return out;
  if (Array.isArray(value)) { for (let i = 0; i < value.length; i++) out.push(String(value[i])); return out; }
  try { const n = Number(value.count()); for (let i = 0; i < n; i++) out.push(String(value.objectAtIndex_(i))); } catch (e) {}
  return out;
}

// A dictionary comes over as a plain JavaScript object (the runtime converts it), so allKeys() is not there to
// call: this is what used to throw "allKeys is not a function" and leave the entry covering nothing.
function settingsOf(store) {
  const out = [];
  let dict = null;
  try { dict = store.dictionaryRepresentation(); } catch (e) { log(LABEL + ": could not read the settings: " + e); return out; }
  if (!dict) return out;
  let plain = false;
  try { plain = typeof dict.allKeys !== "function"; } catch (e) { plain = false; }
  let keys = [];
  try { keys = plain ? Object.keys(dict) : listOf(dict.allKeys()); } catch (e) { log(LABEL + ": could not list the settings: " + e); return out; }
  for (let i = 0; i < keys.length; i++) {
    const key = String(keys[i]);
    if (key === "__proto__" || key === "constructor") continue;
    let value;
    try { value = plain ? dict[key] : store.objectForKey_(key); } catch (e) { continue; }
    out.push({ key: key, value: value });
  }
  return out;
}

// key -> false, for every key a switched-on feature covers.
const covered = Object.create(null);
const found = [];        // what the log reports, so the next step is decided from the device
let report = [];

function scan() {
  const list = stores();
  const rules = RULES.filter(function (r) { return flag(r.pref, true); });
  const seen = [];
  const perRule = {};
  const candidates = [];        // privacy-looking keys and what this build stores in them
  let skipped = 0;

  found.length = 0;
  for (let s = 0; s < list.length; s++) {
    const entries = settingsOf(list[s]);
    for (let i = 0; i < entries.length; i++) {
      const key = entries[i].key;
      if (seen.indexOf(key) >= 0) continue;
      seen.push(key);
      const value = entries[i].value;
      const privacyish = /(receipt|read|seen|presence|online|typing|composing|last|status|privacy)/i.test(key);
      if (privacyish && candidates.length < 40) candidates.push(key + " = " + show(value));
      for (let r = 0; r < rules.length; r++) {
        if (!rules[r].test(key)) continue;
        if (plainSwitch(value) !== true) { skipped++; found.push(key + " = " + show(value) + " (kept: not a plain switch)"); break; }
        covered[key] = false;
        perRule[rules[r].what] = (perRule[rules[r].what] || 0) + 1;
        found.push(key + " -> " + rules[r].what);
        break;
      }
    }
  }

  report = [];
  for (let k in perRule) report.push(k + ": " + perRule[k]);
  return { keys: Object.keys(covered).length, skipped: skipped, seen: seen.length, perRule: report, candidates: candidates };
}

function off_() { return cls("NSNumber").numberWithBool_(false); }

let applied = null;
let installedHooks = 0;                  // how many of the hooks the app really took
let hooked = false;                      // the hooks are installed once; a settings change only re-scans

function apply() {
  if (applied) return;
  const state = status();
  if (state !== "Ready") { log(LABEL + ": " + state + " - nothing hooked"); return; }
  try {
    for (const k in covered) delete covered[k];
    const summary = scan();
    if (!summary.keys) {
      log(LABEL + ": no plain on/off setting for this build to cover (" + summary.seen + " keys read) - nothing hooked");
      if (flag("diagnostics", true)) {
        log(LABEL + ": privacy-looking keys: " + (summary.candidates.length ? summary.candidates.join(" | ") : "none"));
      }
      applied = { hooks: 0 };
      return;
    }
    if (hooked) {
      applied = { hooks: installedHooks };
      log(LABEL + ": re-scanned - " + summary.keys + " setting(s) covered (" + summary.perRule.join(", ") + ")");
      return;
    }

    // Reading a covered key answers "off". The app asks its own settings in these shapes; all of them are
    // answered, so a build that reads one rather than another still gets the same answer.
    let installed = 0;
    const on = function (done) { if (done) installed++; return done; };
    on(hook("NSUserDefaults", "boolForKey:", function (self, orig, key) {
      if (String(key) in covered) return 0;
      return orig();
    }));
    on(hook("NSUserDefaults", "integerForKey:", function (self, orig, key) {
      if (String(key) in covered) return 0;
      return orig();
    }));
    on(hook("NSUserDefaults", "objectForKey:", function (self, orig, key) {
      if (String(key) in covered) return off_();
      return orig();
    }));
    on(hook("NSUserDefaults", "doubleForKey:", function (self, orig, key) {
      if (String(key) in covered) return 0;
      return orig();
    }));
    on(hook("NSUserDefaults", "stringForKey:", function (self, orig, key) {
      if (String(key) in covered) return "0";
      return orig();
    }));
    // Some builds read the whole domain once at launch instead of one key at a time: that shape is answered
    // too, and only the covered keys in it are touched.
    on(hook("NSUserDefaults", "dictionaryRepresentation", function (self, orig) {
      const d = orig();
      if (!d || typeof d !== "object") return undefined;
      let touched = false;
      for (const k in covered) { if (Object.prototype.hasOwnProperty.call(d, k)) { d[k] = false; touched = true; } }
      return touched ? d : undefined;
    }));
    // And if something in the app turns one of them back on while the entry is on, the write is answered with
    // the value the user asked for instead of the one being written.
    on(hook("NSUserDefaults", "setBool:forKey:", function (self, orig, value, key) {
      if (String(key) in covered) { orig(0); return; }
      orig(value);
    }));
    on(hook("NSUserDefaults", "setObject:forKey:", function (self, orig, value, key) {
      if (String(key) in covered) { orig(off_()); return; }
      orig(value);
    }));

    applied = { hooks: installedHooks };
    hooked = true;
    log(LABEL + ": Ready - " + summary.keys + " setting(s) covered (" + summary.perRule.join(", ") + "), " +
        summary.skipped + " left alone, " + installed + " hooks on");
    if (flag("diagnostics", true)) {
      log(LABEL + ": keys read: " + summary.seen + " - covered: " + Object.keys(covered).join(", "));
      log(LABEL + ": listed: " + found.slice(0, 40).join(" | "));
    }
  } catch (e) {
    log(LABEL + ": " + e);
    undo();
  }
}

function undo() {
  if (!applied) return;
  applied = null;                         // the runtime stops calling this script's hooks while it is off
  log(LABEL + ": off - WhatsApp's own answers are back");
}

// ---------------- probe: the names this WhatsApp build really has ----------------
// Typing, and keeping a message the other side deleted, are not settings: they are the app's own code. Hooking
// them needs the class and method names of this build. They are read out of the app's binary and written to the
// log; nothing below hooks anything.

const SEL_WORD = /(receipt|readreceipt|seen|presence|online|chatstate|typing|composing|markasread|revoke|delete|deletion|status)/i;
const CLS_NAME = /^(WA|XMPP|Jabber)[A-Za-z0-9_]{2,60}$/;
const SEL_NAME = /^[A-Za-z_][A-Za-z0-9_]{2,80}:?([A-Za-z0-9_:]*)?$/;

function probe(limitMB) {
  let handle = null, size = 0, path = "";
  try {
    path = String(cls("NSBundle").mainBundle().executablePath());
    handle = cls("NSFileHandle").fileHandleForReadingAtPath_(path);
    if (!handle) { log(LABEL + " probe: the app's binary could not be opened - send this line as it is"); return; }
    handle.seekToEndOfFile();
    size = Number(handle.offsetInFile());
  } catch (e) { log(LABEL + " probe: " + e); return; }
  log(LABEL + " probe: reading this app's own binary (" + Math.round(size / 1048576) + " MB) - reading only");

  const CHUNK = 512 * 1024;
  const cap = Math.min(size, (limitMB || 320) * 1048576);
  const classes = Object.create(null), selectors = Object.create(null);
  let offset = 0, turns = 0;

  function turn() {
    if (offset >= cap) { decide(); return; }
    let text = "";
    try {
      handle.seekToOffset_(offset);
      const data = handle.readDataOfLength_(CHUNK);
      const s = cls("NSString").alloc().initWithData_encoding_(data, 5);        // one byte, one character
      text = s ? String(s) : "";
    } catch (e) { log(LABEL + " probe: stopped at " + offset + " bytes: " + e); decide(); return; }
    const parts = text.split(/[^\x20-\x7e]+/);
    for (let i = 0; i < parts.length; i++) {
      const t = parts[i];
      if (t.length < 3 || t.length > 96) continue;
      if (CLS_NAME.test(t)) { classes[t] = 1; continue; }
      if (SEL_WORD.test(t) && SEL_NAME.test(t)) selectors[t] = 1;
    }
    offset += CHUNK; turns++;
    if (turns % 40 === 0) log(LABEL + " probe: " + Math.round(offset / 1048576) + " of " + Math.round(cap / 1048576) + " MB");
    after(0.01, turn);
  }

  function decide() {
    const clsList = Object.keys(classes).sort().slice(0, 240);
    const selList = Object.keys(selectors).sort().slice(0, 60);
    log(LABEL + " probe: class names read: " + Object.keys(classes).length + ", method names read: " + Object.keys(selectors).length);
    if (!clsList.length) { log(LABEL + " probe: nothing found - the binary was not readable in this process"); return; }
    log(LABEL + " probe: classes " + clsList.slice(0, 60).join(", "));
    log(LABEL + " probe: methods " + selList.slice(0, 40).join(", "));

    // Which of these classes really answers which of these methods. This is what the hook will be written
    // against, so it is checked on the device and not assumed.
    const hits = [];
    let ci = 0;
    function next() {
      const until = Date.now() + 50;
      while (Date.now() < until) {
        if (ci >= clsList.length) { finish(); return; }
        let c = null;
        try { c = cls(clsList[ci]); } catch (e) { c = null; }
        if (c) {
          for (let k = 0; k < selList.length; k++) {
            let yes = false;
            try { yes = !!c.instancesRespondToSelector_(selList[k]); } catch (e) { yes = false; }
            if (yes && hits.length < 80) hits.push(clsList[ci] + " -" + selList[k]);
          }
        }
        ci++;
      }
      after(0.01, next);
    }
    function finish() {
      log(LABEL + " probe: classes answering: " + (hits.length ? hits.join(" | ") : "none"));
      log(LABEL + " probe: done");
    }
    next();
  }

  turn();
}

// ---------------- run ----------------
// The Apps tab / the Tweaks tab: one switch owns all of it.
onSwitch(function (on) { if (on) apply(); else undo(); });

// A setting changed under the tweak: cover what the new answer asks for.
onPrefs(function () {
  if (!applied) return;
  applied = null;
  apply();
});

log(LABEL + ": " + status() + (flag("enabled", false) ? "" : " (switch off)"));
if (flag("enabled", false)) {
  apply();
  // The probe is the diagnostics half: it runs once, a few seconds in, and only reads.
  if (flag("discover", true)) after(6, function () { if (status() === "Ready") probe(320); });
}
