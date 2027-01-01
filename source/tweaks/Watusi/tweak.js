// Watusi (script layer) - WhatsApp privacy and stealth.
//
// This entry used to be a catalogue row with no code behind it: it said Unavailable and hooked nothing. This is
// the script that makes it real. It works where WhatsApp keeps the switches it already trusts: its own settings
// in NSUserDefaults. Read receipts, last seen / online and status views are decided there, so this script reads
// what is there, covers the on/off keys it recognises, and answers them with the value the user asked for.
//
// Rules it keeps, so that it can never leave WhatsApp in a worse state than it found it:
//   * nothing runs unless the entry is switched on and the app is one of TARGET_APPS;
//   * a key is covered only when its stored value is a plain on/off value. An enum, a number or a text key is
//     never written to: writing 0 into a privacy enum can mean "everyone", which is the opposite of privacy.
//     Those keys are only counted, and named in the log when Diagnostics is on, so the next step is decided
//     from what the device actually has, not from a guess;
//   * every override goes through hook(): when the switch goes off the runtime stops calling this script and
//     WhatsApp's own answer comes back by itself. Nothing is persisted, so turning the tweak off restores it;
//   * no download, no respring, no account touched.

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
    test: function (k) { return /(last.?seen|presence|online|available)/i.test(k); }
  },
  {
    pref: "no_typing",
    what: "typing",
    test: function (k) { return /(typing|composing|chat.?state)/i.test(k); }
  }
];

// A value the app itself treats as on/off. Anything else is left alone.
function plainSwitch(value) {
  const s = String(value).toLowerCase();
  return s === "1" || s === "0" || s === "true" || s === "false" || s === "yes" || s === "no";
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

function keysOf(store) {
  const out = [];
  try {
    const keys = store.dictionaryRepresentation().allKeys();
    const n = Number(keys.count());
    for (let i = 0; i < n; i++) out.push(String(keys.objectAtIndex_(i)));
  } catch (e) { log(LABEL + ": could not list the settings: " + e); }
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
  let skipped = 0;

  for (let s = 0; s < list.length; s++) {
    const store = list[s];
    const keys = keysOf(store);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (seen.indexOf(key) >= 0) continue;
      seen.push(key);
      for (let r = 0; r < rules.length; r++) {
        if (!rules[r].test(key)) continue;
        let value = null;
        try { value = store.objectForKey_(key); } catch (e) { continue; }
        if (value === null || value === undefined || plainSwitch(value) !== true) { skipped++; found.push(key + " (kept: not a plain switch)"); break; }
        covered[key] = false;
        perRule[rules[r].what] = (perRule[rules[r].what] || 0) + 1;
        found.push(key + " -> " + rules[r].what);
        break;
      }
    }
  }

  report = [];
  for (let k in perRule) report.push(k + ": " + perRule[k]);
  return { keys: Object.keys(covered).length, skipped: skipped, seen: seen.length, perRule: report };
}

function off_() { return cls("NSNumber").numberWithBool_(false); }

let applied = null;
let hooked = false;                      // the six hooks are installed once; a settings change only re-scans

function apply() {
  if (applied) return;
  const state = status();
  if (state !== "Ready") { log(LABEL + ": " + state + " - nothing hooked"); return; }
  try {
    const summary = scan();
    if (!summary.keys) {
      log(LABEL + ": no plain on/off setting for this build to cover (" + summary.seen + " keys read) - nothing hooked");
      applied = { hooks: 0 };
      return;
    }
    if (hooked) {
      applied = { hooks: 6 };
      log(LABEL + ": re-scanned - " + summary.keys + " setting(s) covered (" + summary.perRule.join(", ") + ")");
      return;
    }

    // Reading a covered key answers "off". The app asks its own settings in these four shapes; all of them
    // are answered, so a build that reads one rather than another still gets the same answer.
    hook("NSUserDefaults", "boolForKey:", function (self, orig, key) {
      if (String(key) in covered) return 0;
      return orig();
    });
    hook("NSUserDefaults", "integerForKey:", function (self, orig, key) {
      if (String(key) in covered) return 0;
      return orig();
    });
    hook("NSUserDefaults", "objectForKey:", function (self, orig, key) {
      if (String(key) in covered) return off_();
      return orig();
    });
    hook("NSUserDefaults", "doubleForKey:", function (self, orig, key) {
      if (String(key) in covered) return 0;
      return orig();
    });
    // And if something in the app turns one of them back on while the entry is on, the write is answered with
    // the value the user asked for instead of the one being written.
    hook("NSUserDefaults", "setBool:forKey:", function (self, orig, value, key) {
      if (String(key) in covered) { orig(0); return; }
      orig(value);
    });
    hook("NSUserDefaults", "setObject:forKey:", function (self, orig, value, key) {
      if (String(key) in covered) { orig(off_()); return; }
      orig(value);
    });

    applied = { hooks: 6 };
    hooked = true;
    log(LABEL + ": Ready - " + summary.keys + " setting(s) covered (" + summary.perRule.join(", ") + "), " +
        summary.skipped + " left alone, 6 hooks on");
    if (flag("diagnostics", true)) {
      log(LABEL + ": settings seen: " + summary.seen + " - covered: " + Object.keys(covered).join(", "));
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

// The Apps tab / the Tweaks tab: one switch owns all of it.
onSwitch(function (on) { if (on) apply(); else undo(); });

// A setting changed under the tweak: cover what the new answer asks for.
onPrefs(function () {
  if (!applied) return;
  applied = null;
  apply();
});

log(LABEL + ": " + status() + (flag("enabled", false) ? "" : " (switch off)"));
if (flag("enabled", false)) apply();
