// DLEasy - catalog entry with a fail-safe guard.
//
// Nothing is downloaded and nothing restarts SpringBoard: this entry only runs code that is already
// in the app. While the tweak is off no hook is installed at all. When it is on, the entry first checks that
// DLEasy's own code is present for the app it is running in; if it is not, the entry reports "Unavailable"
// and stays a no-op instead of crashing or retrying in a loop.

const LABEL = "DLEasy";
const MARKER = "DLEasyCore";
const TARGET_APPS = ["com.burbn.instagram", "com.atebits.Tweetie2", "com.facebook.Facebook", "com.zhiliaoapp.musically", "com.google.ios.youtube", "com.ss.iphone.ugc.Ame"];

function bundleID() {
  try { return String(cls("NSBundle").mainBundle().bundleIdentifier()); } catch (e) { return ""; }
}

// The same rule as TweakGuard.availabilityStatus(): no code or no entitlement is "Unavailable", never a crash.
function availabilityStatus(dylibPresent, hasEntitlement) {
  if (!dylibPresent || !hasEntitlement) return "Unavailable";
  return "";
}

function status() {
  const app = bundleID();
  const inTarget = TARGET_APPS.length === 0 || !app || TARGET_APPS.indexOf(app) >= 0;
  return availabilityStatus(!!cls(MARKER), inTarget) || "Ready";
}

let applied = null;

function apply() {
  const state = status();
  if (state !== "Ready") { log(LABEL + ": " + state + " - nothing hooked"); return; }
  try {
    applied = { turns: [] };   // DLEasy's own hooks go here once its code is present
    log(LABEL + ": Ready");
  } catch (e) {
    log(LABEL + ": " + e);
    undo();                      // a failed apply never leaves half a hook behind
  }
}

function undo() {
  if (!applied) return;
  try {
    for (let i = 0; i < applied.turns.length; i++) applied.turns[i](false);
  } catch (e) { log(LABEL + ": " + e); }
  applied = null;
}

onSwitch(on => { if (on) apply(); else undo(); });
// One line at load, so the Log says what this entry decided: Ready, or Unavailable with nothing hooked.
log(LABEL + ": " + status() + (pref("enabled") ? "" : " (switch off)"));
if (pref("enabled")) apply();
