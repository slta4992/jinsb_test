# STATUS

Catalog work on `slta4992/jinsb_test` (fork of 34306/jinsb, version 2.1.1).

## What the catalog is

Two places, one truth:

| file | what it is |
|---|---|
| `source/tweaks/<Name>/package.json` + `tweak.js` | the tweak entries, the editable side |
| `jinsb/default_source.json` | the same entries built for the app; `build.sh` regenerates it with `tools/make_source.py source --inline jinsb/default_source.json` |
| `tweak_catalog.json` | the catalog summary: `keep_existing` + `tweaks` (id, title, enabled, supports_per_app_sheet, ref_name) |

Never edit `jinsb/default_source.json` by hand: edit `source/tweaks/` and rebuild it.

## Current state

- `keep_existing` (10): MilkyWay, 2nd, Atria, ClipLog, Cylinder, NetHUD, AppData, PullOverX,
  RealActionButton, Themes. All are compiled into the app in `jinsb/Tweaks/` and were not touched.
- `tweaks` (9): Crane, Choicy, BioProtect, SnowBoard, DLEasy, Watusi, PowerSelector, BarMoji, Shuffle.
  Every one: `enabled` off by default, offered per app, `org.jinsb.*` package id, one `tweak.js` with the
  same guard as `TweakGuard.availabilityStatus`, no external link, no respring, no relaunch.
- `jinsb/TweakGuard.swift`: `Unavailable` unless both the tweak's code and its entitlement are there.
  `SWIFT_VERSION = 5.0` was added to both build configurations so the file compiles; the target uses a
  synchronised folder, so a new file in `jinsb/` is picked up without editing the project.
- The name `DLEasy` replaces: zero occurrences in this tree (enforced by `tools/check_catalog.py`).
  `DLEasy` is a normal entry, nothing was renamed from anything.

## Check

    python3 tools/make_source.py source --inline jinsb/default_source.json
    python3 tools/check_catalog.py          # also runs in .github/workflows/catalog-check.yml
    python3 tools/test_check_catalog.py     # also runs in .github/workflows/catalog-check.yml

`check_catalog.py [root]` checks the repository it sits in, or the tree you point it at.

`test_check_catalog.py` is the guard's own test suite: each test builds a small tree, breaks exactly one
rule and expects the guard to fail by name. `python3 tools/test_check_catalog.py` = 16 tests, stdlib
only, no network. A new rule in the guard is not done until it has a tree that breaks it.

## Honest state of the 9 entries

They are real catalog entries with real enable/disable toggles, real bundle filters and a real guard, but
the tweak logic itself is not in this repo: there is no dylib for them and nothing is downloaded. Each
entry reports `Unavailable` and stays a no-op until code that provides its `MARKER` class is injected
(`CraneCore`, `ChoicyCore`, `BioProtectCore`, `SnowBoardCore`, `DLEasyCore`, `WatusiCore`,
`PowerSelectorCore`, `BarMojiCore`, `ShuffleCore`). Change the marker in one line per tweak if the real
dylib uses another name.

Not compiled on the machine that made this commit (no Xcode here): the CI build is the compile, and the
on-device evidence is in "Device log" below.

## CI build (verified, not assumed)

`.github/workflows/ios-build.yml` builds the app unsigned on `macos-latest`
(macOS 26 arm64, Xcode 26.6, iPhoneOS 26.5 SDK) and uploads `jinsb-ipa`.
First green run: `ba52094` — `Default Build` produced `Payload/jinsb.app/jinsb`,
Mach-O **arm64e** (PAC), `CFBundleIdentifier com.mlgm.jinsb`, min iOS 26.5,
with `default_source.json` carrying 16 packages (7 original + 9 added).

Two build blockers were fixed to get there, both real SDK drift, not CI noise:

1. `krw_bulk.m` / `krw_ane_read.m` asserted `HOST_VM_INFO64_COUNT == 0x68` and
   `sizeof(vm_statistics64_data_t) == 0x1a0`. On the iPhoneOS 26.5 SDK that
   layout is 62 words / 0xf8 bytes; 104 words belongs to the 27.x SDK. Both
   asserts now route through `krw_vm_abi.h`, which accepts either verified
   layout and fails the build on anything else. All buffers already size
   themselves from `HOST_VM_INFO64_COUNT`, so nothing else had to change.
2. The linker rejects the tweak objects as plain `arm64` because they carry
   authenticated-pointer relocations, so the CI build pins `ARCHS=arm64e`.

`catalog-check` and this build both run on push. There is still no device in
the loop: the IPA is **unsigned**, and the runtime behaviour of the exploit
paths is untested.

## Device log, 2027-01-01, iOS 27.2.1 (arm64e)

A run of the CI-built IPA on the iPhone the catalog is for. What it settles, in the app's own words:

| log line | what it proves |
|---|---|
| `[K] 5.6 s: kernel read/write ready (slide 0x40064000, socket carrier)` | the macOS-side ABI guard is right for 27.2.1 too: the device reports the 62-word `vm_statistics64` layout, `krw_vm_abi.h` accepts it |
| `[INJ] RESULT: SpringBoard call channel ready` / `0 kernel read errors` | SpringBoard injection works on this build, no panic |
| `[HOOK] dead-man switch armed: SpringBoard opens the gate by itself 4 s after this app stops answering` | the gate re-opens by itself if the app stops answering |
| `[TWEAK] … is switched off (AppData, Atria, ClipLog, Cylinder, PullOverX, RealActionButton, Themes)` | the compiled tweaks are intact and still report themselves; MilkyWay and NetHUD come up running |
| `[TWEAK] Dock5/DuoMirror is not for this device` | the `only` device filter skips them instead of hooking |
| `[HOOK] -[SBApplication isMedusaCapable]: no such method in SpringBoard - hook skipped` (also `+[SBIconView activateShortcut:withBundleIdentifier:forIconView:]`) | missing-method guard: skip, no crash |
| `[BRIDGE] <FBScene: …> (class FBSComponentScene, not an NSObject) has no method identityToken` | `Bridge.m` guarded send returns nil and logs; the ScreenshotServices hosted scene is not an NSObject, so the call is refused instead of crashing |
| `[APPS] entering واتساب (net.whatsapp.WhatsApp, pid 1490, arm64)` + `=== tweaks run in واتساب ===` | per-app injection into a stock App Store app: 73 calls over exception replies, no kernel access afterwards |
| `[JS org.jinsb.crane] started` (also dleasy, choicy) | the 9 entries parse in the app's JS dialect, so the DSL used by `tweak.js` (`cls`, `pref`, `log`, `onSwitch`, arrow functions) is valid |

### The one real bug the log found (fixed here)

    [APPS] com.whatsapp.WhatsApp: This app is not installed.      (five times)

Watusi carried `com.whatsapp.WhatsApp`, a bundle id WhatsApp never reports; the device itself says
`net.whatsapp.WhatsApp`. The chain: `Sources.m ready_made()` auto-installs every package that has an
`app` field → `AppsViewController.reload` adds a row for an `app` bundle id that is not in
`allInstalledApplications`, named after the raw id → tapping that second "WhatsApp" row calls
`app_inject` → `AppInject.m` answers `This app is not installed.` Fixed in the data, not in the app:
`source/tweaks/Watusi/package.json` (`app`) and its `TARGET_APPS`, then the catalog was rebuilt. No other
entry was wrong: `com.facebook.Facebook`, `com.ss.iphone.ugc.Ame`, `com.atebits.Tweetie2`,
`com.google.ios.youtube`, `com.burbn.instagram`, `com.zhiliaoapp.musically` are the ids those apps report.

Also added with this commit: one line logged at load in each of the 9 entries
(`Crane: Unavailable - nothing hooked`, or `Ready`), so the next device log states each guard's verdict
without anyone having to flip switches first.

### Left as it is (reported, not changed)

- `[MilkyWayReborn] task_for_pid(1481) failed: 5` — the kernel refuses even though the RBS assertion was
  acquired, and the code falls back to `SIGCONT`. That is compiled MilkyWay code, the fallback is already
  there, and it is not a catalog concern.
- The `identityToken` line above is a guard doing its job, not an error path that needs a fix.

## Watusi, checked against upstream (2027-01-01)

The entry called Watusi is not the tweak Watusi, and the difference is worth writing down:

| | upstream Watusi (FouadRaheb/Watusi-for-WhatsApp) | this catalog's entry |
|---|---|---|
| what it is | a compiled tweak with a settings bundle, shipped as the jailbreak package `com.fouadraheb.watusi3` (Watusi 3, 1.3.34) and as modified WhatsApp builds | a JS catalog entry with a switch and no code |
| apps it covers | `net.whatsapp.WhatsApp`, `net.whatsapp.WhatsAppSMB`, `com.fouadraheb.watusi`, `com.fouadraheb.watusiSMB` | used to be one id, now the same four |
| what it does when switched on | its own hooks | logs `Unavailable`, hooks nothing (`code_shipped: false`) |

Why it cannot be "imported": jinsb injects **JavaScript** into the app it enters; Watusi ships a
**compiled dylib**. There is no path from that package to this engine without rewriting the
behaviour in JS. So the entry now says exactly that in the app ("Unavailable ... its own code is
not in this build") instead of carrying a switch that looks live. `ref_id` / `ref_version` on the
package keep the upstream identity on the record.

## What the Apps tab does now

- A bundle id a package names is looked up among the installed apps, by exact id and then by the
  last two components of the id (`whatsapp.WhatsApp`). That is how a `com.` name lands on an app
  the phone reports as `net.` (WhatsApp moved that way between two releases), and how WhatsApp
  Business / the duplicated builds are told apart (their tails differ).
- An id no app has adds **no row**: the log says which package named it and that it was skipped.
  That row was the source of the five `This app is not installed.` lines.
- The per-app sheet shows every package that covers the app: `filter_targets` + `app` + whatever
  the user typed into the tweak's own "apps" setting. Each row carries its guard verdict.
- "With tweaks" lists apps a package names itself or an app tweaks are already running in; an app
  covered only by a `"*"` tweak stays under "Other apps" but its page still lists those tweaks.
- Tweaks tab: a source tweak whose own code is not in this build reads `Unavailable`.

## Watusi 2.0 - the entry has code now (2027-01-01)

The entry stopped saying "Unavailable" and became a script that does the part a script can do:

- **What it works on**: the settings WhatsApp keeps in `NSUserDefaults` (standard + the
  `group.net.whatsapp.WhatsApp.shared` suite). Those are the switches the app itself trusts for
  read receipts, last seen / online and status views, so answering them is enough to make the app
  behave differently - no hook into its internals, no build-specific class name.
- **Why not enum keys**: a key is covered only when its stored value is a plain on/off value.
  `LastSeenPrivacy` and friends are enums, and writing `0` into one can mean *everyone*. Those are
  counted and, with Diagnostics on, named in the log - so the next step is decided from what a
  device actually has instead of a guess.
- **How it stays reversible**: the six hooks (`boolForKey:`, `integerForKey:`, `objectForKey:`,
  `doubleForKey:`, `setBool:forKey:`, `setObject:forKey:`) only answer for covered keys and pass
  everything else to the app. Nothing is persisted; with the switch off the runtime stops calling
  the script and WhatsApp's own answers return.
- **What it does not do**: deleting messages can't be resisted and outgoing "typing…" can't be
  suppressed from this layer - both live in the app's core, not in its preferences. The package
  says so in its own note instead of shipping two dead switches.
- `marker` / `code_shipped` are gone: a package with no marker is script-only, so the Apps tab no
  longer reports the entry as Unavailable.

## 2027-01-01 - Watusi 2.1: the scan was silently dead, and the probe

**The bug the device log showed.** Every run logged this, twice, and then covered nothing:

```
Watusi: could not list the settings: TypeError: store.dictionaryRepresentation().allKeys is not a function
Watusi: no plain on/off setting for this build to cover (0 keys read) - nothing hooked
```

The JS runtime hands an `NSDictionary` over as a *plain JavaScript object* (`obj_to_js` in
`jinsb/Script.m`), so `allKeys()` was never a function. `keysOf()` now reads both shapes: a plain
object through `Object.keys`, a dictionary kept as the object itself through `allKeys()` /
`count()` / `objectAtIndex_()`. Values come from the same dictionary instead of a second bridge
call per key. `plainSwitch()` also takes real booleans and numbers now.

**Why the entry still has to say what it can't do.** The settings half can only answer what
WhatsApp keeps in its preferences. Typing and keeping a message the other side deleted are the
app's own code, and hooking them needs that build's class and method names.

**The probe.** A switch ("discover", on by default) reads the app's own binary - the one this
process is running, via `NSFileHandle` in 512 KB chunks, decoded as Latin-1 - collects class names
and method names, then asks the app itself which class answers which method
(`instancesRespondToSelector:`). It reads only: it hooks nothing, writes nothing, downloads
nothing. Its output is what the hooks of the next version are written from, for the build that is
actually on the device, instead of a guessed name that fails silently.

**Also:** `stringForKey:` and a guarded `dictionaryRepresentation` are answered too, for builds
that read the whole domain at launch; the hook count is now reported from what the app accepted
(`8 hooks on`) instead of a fixed number.

Checked: `check_catalog` PASS (16 tweaks, 0 external links, 0 leftovers of the replaced name),
`test_check_catalog` 22/22 OK, and the script exercised against a mock of the runtime (both
dictionary shapes, a plain bool/number/enum mix, and a fake binary for the probe).

## 2027-01-01 - Watusi 2.2: the settings layer was the wrong layer

**What the 2.1 log actually proved.** The NSUserDefaults hooks were installed and were called (`first call of
-[NSUserDefaults boolForKey:]` in the device log), and WhatsApp behaved exactly as before. So the keys that
scan covered are not the ones that decide whether a receipt leaves the device: read receipts, presence and
"typing" are sent by the app's own code, not read from a preference at send time. Answering preferences could
never have changed them.

**What 2.2 does instead.** It hooks the sending methods themselves and drops the call. The class and selector
names are the ones WhatsApp really uses in current builds (checked against a working open-source WhatsApp
tweak before writing a line, not guessed):

| switch | class | selector |
|---|---|---|
| read receipts | `XMPPConnectionMain` (and `XMPPConnection`) | `sendReadReceiptsForMessagesIfNeeded:` (+ the `peripheralDeviceOrigin:` variant) |
| status views | `XMPPConnectionMain` / `WAStatusViewerViewController` | `sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:` (only when the flag is YES), `markCurrentStatusAsViewed`, `markStatusAsViewingIfNeeded:` |
| last seen / online | `XMPPConnectionMain`, `XMPPPresenceControllerMain`, `XMPPPresenceController` | `sendPresence`, `sendPresenceWithNickname:`, `sendPresenceWithNickname:deviceAvailable:`, `reallySendPresenceWithNickname:presence:`, `presenceController:presenceDidChangeTo:` |
| typing | `WAChatManager`, `XMPPPresenceControllerMain` | `changeOutgoingChatState:forJID:` / `:forChatJID:` / the five-argument variant, `reportChatState:forJID:...` (only states 1 and 2 are dropped) |
| deleted messages | `WADecryptedMessagePayloadMessageProcessorRevoke` | `shouldQuietlyIgnoreDisallowedRevokeMessageStanza:...` answered `YES` |
| voice note played | `XMPPConnectionMain` | `sendPlayedReceiptsForMessages:` |

**How it stays reversible and honest.** A hook body reads one boolean and either returns without calling the
original or calls it with the arguments as they came. The switch off puts every boolean back - the hooks stay
installed and become pass-through, so no relaunch and nothing written to disk. A build that renamed a class or
a selector is reported in the log (`not in this build: ...`) and the rest still install; nothing is claimed to
work without that line saying so.

**Checked.** `tools/test_watusi_script.js` (new, node, no deps) runs the script against a mock of the runtime
that copies both suppression rules from `Script.m`: 19 checks - install count, read receipt dropped, switch off
restores it, a per-switch change only affects its own feature, typing drops 1 and 2 but passes 0, a status
receipt is dropped while a view-once receipt still goes out, a revoke is answered `YES`, and a build missing
`XMPPPresenceControllerMain` still installs the other 14 and names the missing ones.
`check_catalog` PASS, `test_check_catalog` 22/22.

**Deployed:** `build_source` rebuilt (16 packages) → `https://jinsbwatusi.web.zaka1.live`, `org.jinsb.watusi`
2.2, sha256 `7bb19b25...d94d`, checked on the live server (repo.json entry, package sha256, and the hook names
present in the served script). Not run on a device from here: the on-device confirmation is the log line
`Watusi: Ready - N of 19 hooks installed`.

## 2027-01-01 - Watusi 2.3: real names, and the log says which of them this build has

**What the device log proved about 2.1.** The settings scan finally ran (`keys read: 565`) and matched exactly
three keys: `ReadReceiptsOff`, `RemotePrototypingEnabled`, `ActivePrototypingEnabled`. Nothing changed in the
app. Two of those three are WhatsApp's internal *prototyping* switches - turning them on is not privacy, it is
handing the app a different mode - and none of them is what the app reads when a receipt is sent. The settings
layer is gone from the script entirely, not patched.

**What 2.3 hooks, and where the names come from.** Every class and selector is copied from a working, current
WhatsApp tweak (`timurabi3/watusi-macos`, 2026: `src/WTPrivacyHooks.m`, `src/WTAntiRevokeHooks.m`) - read
before writing, with the type encodings, and re-checked here with `grep` of that source. 21 entries:

| switch | class | selector |
|---|---|---|
| read receipts | `XMPPConnectionMain` / `XMPPConnection` | `sendReadReceiptsForMessagesIfNeeded:` + `:peripheralDeviceOrigin:` |
| read receipts (gates) | `+XMPPConnectionMain` | `shouldSendReadReceiptForMessage:userContext:`, `shouldSendNonSelfReadReceiptForMessage:userContext:` answered NO |
| read receipts (chat) | `WAChatManager` | `sendReadReceiptsForMessagesBeforeAndIncludingMessage:inChatSession:isMarkedByUser:`; `markChatSessions:read:sendReadReceipts:error:` with the flag forced to NO (the chat is still marked read) |
| status views | `WAStatusXMPPService`, `WAStatusViewerViewController`, `XMPPConnectionMain` | `sendReadReceiptsForStatuses:`, `resendPendingReadReceiptsWithMinDate:limit:`, `markCurrentStatusAsViewed`, `sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:` (status half only) |
| last seen | `XMPPPresenceControllerMain` | `reallySendPresenceWithNickname:presence:` |
| typing | `XMPPPresenceControllerMain`, `WAChatManager` | `reportChatState:forJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:`, `changeOutgoingChatState:forJID:` / `:forChatJID:` (states 1 and 2 only) |
| deleted messages | `WAChatStorage`, `WAStatusRevokeManager` | `revokeIncomingMessage:triggeredByMessageWithID:onDate:outOfOrder:revokedByAdminUserJID:deferAction:`, `revokeIncomingStatus:senderJID:` |
| voice played | `XMPPConnectionMain`, `+WAPTTPlaybackControllerV2` | `sendPlayedReceiptsForMessages:`, `sendPlayedReceiptIfNeededForMessage:userContext:` |

Dropped from the plan on purpose: `sendPresence` / `sendPresenceWithNickname:` (dropping the whole presence
announcement can stop messages arriving - only `reallySendPresenceWithNickname:presence:` is touched), and the
plain `sendViewReceiptsForMessagesIfNeeded:` (a view-once receipt must still go out).

**The log is the evidence.** `Watusi 2.3: Ready - N of 21 hooks installed` and then one line per switch naming
the class+selector that actually took, plus `not in this build: ...` for every name this build does not have.

**Checked.** `tools/test_watusi_script.js` 29 checks (install count, each switch drops its call, off restores,
per-switch isolation, the two receipt gates answer NO, `markChatSessions` keeps `read` and forces the receipt
flag, revoke never reaches the chat, a build missing a class still installs the rest, a build with none of the
names installs nothing and says so). `check_catalog` PASS, `test_check_catalog` 22/22.

**Deployed:** `build_source` rebuilt (16 packages) -> `https://jinsbwatusi.web.zaka1.live`, `org.jinsb.watusi`
2.3, sha256 `eff18a42...bccc`, checked on the live server (repo.json says 2.3, the served package hashes to that
value, and the new names are inside the served script). Not run on a device from here.

## 2027-01-01 - jinsb 2.2: the app enters an app again by itself

**What the user asked for.** He does not want to keep WhatsApp on screen or tap Inject after every relaunch. A tweak
lives in the injected process, so nothing of it runs while that process does not exist; what was wrong was not that
fact but that coming back needed a manual tap, and that a run had only three engines (3 = three relaunches, then
"This run of jinsb has entered as many apps as it can").

**What 2.2 does.**

| change | where |
|---|---|
| `Keep loaded` switch per app (stored as `pref.<bundle>.auto`) | `AppsUI.m` (third section of an app's page) |
| a 2 s timer that enters that app again when a *new* pid appears, in the background | `AppInject.m` (`auto_check` / `app_auto_start`) |
| `enter(bundle, front)`: the watcher never calls `open_app` and never starts a closed app | `AppInject.m` |
| six engines instead of three (`SLOTS`), so one run survives six relaunches | `tools/make_app_engine.py` |
| the entered app is held in the background by a RunningBoard assertion made in SpringBoard | `Bridge.m` (`rl_hold_process`) |
| the watcher is started once, right after `rl_start()` succeeds | `ViewController.m` |

**What it does not do, and the log says so.** A closed app runs nothing: there is no process to hook, so the tweak
cannot "work while WhatsApp is closed" in the literal sense. What now happens is the opposite of missing the window:
the app is entered again one or two seconds after its process appears - a tap on the icon, or iOS waking it for a
push - and nothing is opened on screen. When the six engines of a run are used up the log says so, and reopening
jinsb starts a fresh run.

**Checked here.** `check_catalog` PASS, `test_check_catalog` 22/22, `make_app_engine.py` regenerates six engines
(189 names), brace/token check of the changed files. Not compiled here (no Xcode): the CI build is the compile, and
the on-device confirmation is the log line `[APPS] watching the apps set to come back by themselves` plus
`[APPS] <app> is running (pid N): entering it again without opening it`.

**Built:** CI run `53078548508` (macos-latest, Xcode 26.6) -> `jinsb.ipa`, Mach-O **arm64e**, version 2.2, sha256 `bb0c85589bb2e37b3d8b53fb83e1d0fa6cdfbeccbeaeed869b1819f638587002`; the strings of the binary carry `Keep loaded` and `[APPS] %@ is running (pid %@): entering it again without opening it`.

## 2027-01-01 - "sultan": the source is its own, and its page shows only the switches

**What was asked.** Keep every feature, name the source `sultan`, make it a source of its own, and delete the two
rows circled on the settings screenshot (the diagnostics switch and the "Apps this tweak covers (bundle ids)" field)
together with the notes printed under them.

**The settings page is the `prefs` array.** Rows are `source/tweaks/Watusi/package.json` -> `prefs` -> built into
`jinsb/default_source.json`, `build_source` and `build_sultan`. Now 7 rows: `enabled` + the six features. Removed:

| row | why it was safe to cut |
|---|---|
| `diagnostics` (switch) | a dead pref: nothing in `tweak.js` ever read it, so the hook log is unchanged by its removal |
| `apps` (text) | hand-typed bundle ids; `filter_targets` already names the four ids and the per-app sheet reads those |
| `perapp`, `scope` (notes) | text only, no behaviour |

Version 2.4 (so an install over 2.3 shows Update), `author` is `sultan`.

**A source of its own - without a second copy of the tweak.** `sultan/source.json` + `sultan/index.html` +
`sultan/icon.png` are the source's own page; `tools/build_sultan.py` copies `source/tweaks/Watusi` into a temp
folder and calls `make_source.py -o build_sultan`, so the served page is generated from the canonical tweak and
cannot drift from the catalog.

**Deployed and checked on the live server** (`https://jinsbwatusi.web.zaka1.live`):
`repo.json` name `sultan`, 1 package; the served `packages/org.jinsb.watusi-2.4.json` hashes to
`cdfe8f83634ce94b98a11fbec1f324106914e3c08f2ee7830b759f0a1a9c1551`, which is the value `repo.json` declares;
its `prefs` are the 7 switches (no `diagnostics`, no `apps`, no note), and its script is 2.4.

**Checks.** `check_catalog` PASS, `test_check_catalog` 22/22, `test_watusi_script` 29/29.

## 2027-01-01 — the source link name: sultan (blocked by the host, not by the code)

What was asked: the repo link only — `jinsbwatusi` in `https://jinsbwatusi.web.zaka1.live`
should read `sultan`; nothing else changes.

What is ready: `site-sultan/` = exactly the live tree of `build_sultan/` (same repo.json, same
`packages/org.jinsb.watusi-2.4.json`, same icon, byte-identical) with one line changed — the
`<code>` link in `index.html` now says `https://sultan.web.zaka1.live`.

What blocked it: the hosting side refuses new project names right now —
`DEPLOY_UNAVAILABLE: 新项目上传与分配暂缓` on both `mkdir -p /var/www/sultan` and
`deploy-site.sh sultan`. The channel itself is alive: `deploy-site.sh jinsbwatusi` printed
`DEPLOY_OK https://jinsbwatusi.web.zaka1.live` in the same session. So the old link stays up
and untouched; the new one needs the name to open again.

`web.zaka1.live` itself is the host domain and is not renameable from here — only the label
in front of it is ours (`sultan.web.zaka1.live`).

To finish later: `mkdir /var/www/sultan`, `scp -O site-sultan.tar.gz`, `deploy-site.sh sultan
--owner $DEEPBOT_TASK_UID`, then re-point the `<code>` line in `index.html` if the final name differs.

## 2027-01-01 (later) — Watusi 2.5, live at `sultan.web.zaka1.live`

**Why a version bump and nothing else in the tweak.** The settings rows the user circled in red
(`diagnostics`, and the `apps` bundle-id field under it) were already gone from 2.4: the live
`packages/…-2.4.json` carried exactly the seven switches. What he was looking at was an installed
2.4-or-older package on the device: `prefs_schema()` reads the *installed* package, so it keeps
showing whatever was installed. 2.5 makes an update unambiguous — hit Update and the schema is
re-read from the served package. Prefs, script behaviour and text: unchanged.

**The requested domain is not a hosting domain.** Asked: `https://sultan.web.zaka1.live` ->
`https://sultan.web.slta4992.live`. Checked, not assumed:
`dig NS slta4992.live` is empty on 8.8.8.8, 1.1.1.1 and 8.8.4.4, no `A` record on the apex and no
wildcard, and the RDAP record for the name carries no handle, no status and no nameservers — the
name is not delegated, so nothing can be served from it. Ours is `web.zaka1.live` only
(one `DEPLOY_OK` in this session says so). The page therefore keeps the working link; flipping it
is a one-line change in `sultan/index.html` the day the name resolves.

**Deployed and checked on the live server** (`DEPLOY_OK https://sultan.web.zaka1.live`):
`repo.json` -> `sultan`, one package, `Watusi 2.5`, sha256 `a16e18bdd50d…`; the served package has
7 prefs (`enabled` + the six features), no `diagnostics`, no bundle-id field, `VERSION = "2.5"`.

**Checks.** `check_catalog` PASS, `test_check_catalog` 22/22, `test_watusi_script` 29/29.

## 2027-01-02 — the source is on GitHub Pages (`slta4992/jinsb_test`)

**Asked:** the repository is on GitHub Pages (`slta4992/jinsb_test`) — update the source links in
`repo.json`, `packages/` and `index.html` from `zaka1.live` to `https://slta4992.github.io/jinsb_test/`,
keeping Watusi 2.5 and the removed diagnostics row.

**What the files actually contained.** Only one absolute URL existed in the whole build, and it is
in the page: `sultan/index.html` line 30, the "add this source" `<code>` block. `repo.json` and
`packages/org.jinsb.watusi-2.5.json` carry no absolute URL at all by design — `file` is relative
(`packages/org.jinsb.watusi-2.5.json`) and the tweak script is inlined in the package. So relative
paths resolve under `/jinsb_test/` with nothing else to rewrite. The page link is now
`https://slta4992.github.io/jinsb_test/`; `build_sultan/` regenerated.

**Unchanged on purpose:** `Watusi 2.5`, 7 prefs (`enabled` + the six features), no `diagnostics`,
no bundle-id field, same `script` (12491 bytes), same `repo.json` shape (name `sultan`, one entry).

**Verified on the build (not assumed):** `check_catalog` PASS, `test_check_catalog` 22/22,
`test_watusi_script` 29/29, `grep -r zaka1.live build_sultan/` -> 0 hits, page link printed above.

**Delivery:** `output/jinsb_test-ghpages.zip` — the four files/dirs to drop at the repository root
(`index.html`, `repo.json`, `packages/`, `icon.png`). Source URL after upload:
`https://slta4992.github.io/jinsb_test/` (index = `repo.json`).

## Uploaded to the repository itself (2026-01-01 16:35)

The source no longer waits on a manual upload: `repo.json`, `index.html`, `icon.png` and
`packages/org.jinsb.watusi-2.5.json` now live at the root of `slta4992/jinsb_test` (plus `.nojekyll`),
committed and pushed to `main`.

**Verified against the live Pages build (fetched, not assumed):**
`https://slta4992.github.io/jinsb_test/repo.json` -> 200, name `sultan`, 1 entry, `Watusi 2.5`;
served package sha256 `a16e18bd…7ca66d2` equals the declared hash in `repo.json`; 7 prefs only
(`enabled` + the six features), no `diagnostics`, no bundle-id field; `index.html` and `icon.png` -> 200.

Source URL to add in the app: `https://slta4992.github.io/jinsb_test/`

## 2027-01-02 — Watusi 2.6: the settings list the user drew, and every switch has a real hook

**Asked:** make the source follow the Watusi settings list he sent — same order, same three sections, all of them on by
default, diagnostics gone — and, as a condition, take the hooks from a real Watusi source and report per option whether
it is actually hooked, needs wiring, or is unsupported. WhatsApp stays on `Keep loaded` only; no Inject change.

**Where every name comes from (read, not guessed):** `timurabi3/watusi-macos` (2026, the working macOS port):
`src/WTPrivacyHooks.m`, `src/WTAntiRevokeHooks.m`, `src/WTMediaHooks.m`, plus `FEATURE_PARITY.md`. Each class and
selector below is copied from an install there, with its type encoding.

| row | switch | what it does | class + selector | state |
|---|---|---|---|---|
| 1 | `enabled` | master | — | stays off by default (catalog rule: a tweak is off until the user turns it on) |
| 2 | `no_read_receipts` | no blue ticks | `XMPPConnectionMain`/`XMPPConnection` `-sendReadReceiptsForMessagesIfNeeded:` + `:peripheralDeviceOrigin:`, `+XMPPConnectionMain` `+shouldSendReadReceiptForMessage:userContext:` / `+shouldSendNonSelfReadReceiptForMessage:userContext:`, `WAChatManager` `-sendReadReceiptsForMessagesBeforeAndIncludingMessage:inChatSession:isMarkedByUser:` / `-markChatSessions:read:sendReadReceipts:error:` | hooked (2.5, unchanged) |
| 3 | `no_status_view` | statuses open unseen | `WAStatusXMPPService` `-sendReadReceiptsForStatuses:` / `-resendPendingReadReceiptsWithMinDate:limit:`, `WAStatusViewerViewController` `-markCurrentStatusAsViewed`, `XMPPConnectionMain` `-sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:` | hooked (2.5, unchanged) |
| 4 | `no_presence` | no online / last seen | `XMPPPresenceControllerMain` `-reallySendPresenceWithNickname:presence:` | hooked (2.5, unchanged) |
| 5 | `no_typing` | no «typing…» / recording | `XMPPPresenceControllerMain` `-reportChatState:...`, `WAChatManager` `-changeOutgoingChatState:forJID:` / `:forChatJID:` | hooked (2.5, unchanged) |
| 6 | `anti_revoke` | deleted messages stay | `WAChatStorage` `-revokeIncomingMessage:triggeredByMessageWithID:onDate:outOfOrder:revokedByAdminUserJID:deferAction:`, `WAStatusRevokeManager` `-revokeIncomingStatus:senderJID:`, `WADecryptedMessagePayloadMessageProcessorRevoke` | hooked (2.5, unchanged) |
| 7 | `trash_mark` | 🗑️ next to a deleted message | `WAMessageBubbleTableViewCell` `-layoutSubviews`, fed by the message id the revoke hook above sees (`stanzaID`/`messageID`/`uniqueKey`/`uuid`), label added once and tagged | new; the hook installs, the label is device-side to confirm |
| 8 | `keep_ephemeral` | disappearing messages stay | `WAChatStorage` `-deleteExpiredEphemeralMessages:forcedUIRefresh:completion:`, `-deleteExpiredEphemeralMessageInBackgroundWithMessageID:`, `-clearChatPreviewAndDeleteExpiredEphemeralMessageInBackgroundWithMessageID:`, `WAEphemeralMessagesController` `-scheduleRemoveExpiredMessagesTask` | new |
| 9 | `hd_always` | HD button always on | constants: `WAMediaEditorConfiguration` `-isHDQualitySelectionAvailable` = YES, `WAABProperties` `-media_default_hd_upload_quality_enabled` = YES, `-ignore_default_hd_upload_quality_on_low_storage` = NO, `-chat_media_quality_m2_jarvis_enabled` = NO; numbers: `WAMultiSendMediaItemQuality` `-imageMaximumEdge` = 16384, `WAABProperties` `-image_max_edge` = 16384, `-image_max_kbytes` = 102400 | new |
| 10 | `view_once_reopen` | view-once opens again | constants on `WAMessage`: `-shouldExpireViewOnceContent` NO, `-isViewOnceExpired` NO, `-isPastViewOnceWindow` NO, `-isViewOnceOpened` NO, `-canOpenViewOnceMessages` YES; drops: `-markViewOnceMessageExpiredIfPossible`, `-setViewOnceMessageExpirationDate:postUpdateNotification:`, `WAChatStorage` `-deleteExpiredViewOnceContent:completion:` | new |
| 11 | `view_once_save` | save from the viewer | constant `WAMediaBrowserViewController` `-canMediaBeSaved:` = YES | new; the permission is hooked, the button WhatsApp shows with it is device-side to confirm |
| 12 | `hide_status_ads` | status ads | `WAStatusViewerViewController` `-initWithStatus:...:originIndex:disableAds:shownFromStatusDetailScreen:userContext:` (and the `prebuiltSections:` variant) — the `disableAds` argument is rewritten to YES, the call still runs | new |
| 13 | `block_calls` | incoming calls blocked | `WACallManager` `-reportIncomingCallFromCallerJID:participantJIDs:lidToPhoneMapping:usernameMapping:totalGroupParticipantCount:callID:groupJID:isVideo:isGroupCall:isCallLinkCall:isCAPICall:isParticipantCoexUser:forceToReport:isVoiceChat:` | new |

**Two rows of his list are not here, on purpose:** «الحالة في المحادثة (نبذة فوق الدردشة)» and «عدد رسائل أعضاء
المجموعة». Both are views the tweak has to draw inside WhatsApp's own chat / group screens; the script layer can hook a
method but has no verified class to attach that view to (the macOS port has neither feature, so there is a name to
copy). A switch that only flips a boolean would be exactly the "مفتاح شكلي" he ruled out, so they are reported as
unsupported instead of shipped dead. Same for `no_voice_played`: it is not in his list, so its row is gone (the plan
entries went with it).

**Reversibility.** Hooks read one boolean: on = the call is dropped / the argument is rewritten, off = `orig` runs with
the arguments as they came. The new `always` entries are constants: switched off they put the method the build shipped
back (`fixed_apply` restores `f->orig`), so nothing is guessed about what the build would have answered. The 🗑️ label
is hidden (not removed) when its switch goes off.

**Checked here.** `node tools/test_watusi_script.js` → **69 checks**: install count (33 hooks + 10 constants), every
switch named in the log, each feature drops / rewrites / answers only its own call, the second status-ads variant
rewrites its own slot (index 8, not 7), the badge appears for the id the revoke hook saw and not for another message,
it is not added twice, and switching it off hides it. `check_catalog` PASS, `test_check_catalog` 22/22.
**Not run on a device from here** — the on-device evidence is the log line
`Watusi 2.6: Ready - N of 43 hooks installed` plus one line per switch and `not in this build: ...` for what is absent.
The macOS port is used as the name source, not as a test bench: a name it has and iOS 27.2.1 renamed shows up as
missing in that line and nothing else breaks.

## 2027-01-02 — Watusi 2.7: the 🗑️ badge draws itself (the delete stayed, the icon did not)

**Reported:** with «إظهار علامة 🗑️» on, the revoked message is kept (anti-revoke works) but no 🗑️ appears next to it in the chat.

**Why it could not appear.** The label was only ever created inside `-[WAMessageBubbleTableViewCell layoutSubviews]`. A
dropped revoke means WhatsApp never lays that cell out again: the message stays because nothing updated, and nothing
updated means no layout, so no label. The reference tweak does not wait for the app either — it walks the windows and
marks the cells itself (`WTRefreshVisibleRevokedCellsOnMainQueue`).

**What 2.7 does, and nothing else:**

| change | where |
|---|---|
| the id comes from `stanzaID`, `messageID`, `uuid`, or from inside `uniqueKey` / `key` | `idOf` |
| after a revoke the cells on screen are repainted by the script: one `after(0.15)` plus three sweeps on a 0.6 s timer (`SWEEP_AFTER`), so a cell built *after* the revoke is caught | `requestRepaint` / `repaintSoon` / `badgeSweep` |
| the cells are found with `views("WAMessageBubbleTableViewCell")` and painted one by one | `repaintCells` |
| a cell's message is read through every way a build may expose it: `cellData.messages`, `focusedMessage`, `message`, `primaryMessage`, `containerView.cellData.messages`; an accessor that keeps answering empty is dropped after three tries (this runs per layout, the app log must stay clean) | `messagesOf` / `ask` |
| the label sits beside the bubble — `convertRect:fromView:` of `WAMessageContainerView` / `…HostingView`, left of an outgoing bubble, right of an incoming one, vertically centred — with the cell corner as fallback, and is brought to the front | `badgeRect` / `bubbleIn` |
| one log line at install names the badge classes this build has; one line per revoke says how many cells were found and how many were marked (four lines total, then quiet) | `badgeProbe` / `say` |

**Nothing else changed:** same 13 switches, same `Keep loaded` (no Inject change), same hook table, reversing is
unchanged (switch off hides the label), and no additional injection of any kind.

**Checked here:** `node tools/test_watusi_script.js` → **85 checks** (install count, every switch, plus: the label
appears right after the revoke with no layout at all; nothing is touched from inside the app's revoke call; the label
goes left of an outgoing bubble at 168,20 and right of an incoming one at 146,20; a cell exposing its message only
through cell data / focused message / message / container data is marked; an id that only the message key carries is
matched; a cell built after the revoke is caught by the sweep and the sweep then goes quiet; a missing accessor is
asked at most three times; switching the badge off hides it and on shows it again). `check_catalog` PASS,
`test_check_catalog` 22/22.

**Live and verified (fetched, not assumed):** `https://slta4992.github.io/jinsb_test/repo.json` → 200, name `sultan`,
one package `Watusi 2.7`; served package sha256 `f8a994120cd0b440…` equals the declared hash; the served script says
`const VERSION = "2.7"` and carries `requestRepaint`, `repaintCells`, `badgeProbe`, `views("WAMessageBubbleTableViewCell")`.
**Not run on a device from here** — the on-device evidence is the two new log lines
`Watusi 2.7: badge - classes here: …` and `Watusi 2.7: badge - revoked <id>: N cell(s) on screen, M marked`.

## 2027-01-02 — Watusi 2.8: the list as specified, and the badge reads the message, not a timer

**Asked for:** the three sections exactly as listed (all switched on, no diagnostics row), the 🗑️ bound to the
message's own deleted state and to the deleted placeholder instead of repaint timers, the real cell class names and
the time and the marked count in the log, and a per-option audit against a real Watusi source.

**Where the names come from.** The official build was fetched and read here, not remembered: `Watusi.dylib` and
`libWatusiToolsSL.dylib` inside `net.whatsapp.WhatsApp_26.47.74_watusi3_1.3.34_sl.ipa` (197 MB, sha of the download kept
out of the repo). It carries both features that were listed as missing in 2.6:

| feature | real key in Watusi 3 | real names in the dylibs |
|---|---|---|
| الحالة في المحادثة | `wChatBarStatus` (`ABOUT_ON_CHATS_LABEL` / `…_DESC`) | `WSAboutOnChatManager`, `-addOrUpdateAboutOnChatViewController:withText:`, `-aboutTextForJID:` |
| عدد رسائل أعضاء المجموعة | `wGroupMembersMsgsCount` (`GROUP_MEMBERS_MESSAGES_COUNT_LABEL` / `…_DESC`) | `-getMessagesCountOfGroupMember:completion:`, `-fetchRequestForMessagesCountOfGroupMember(s)`, predicate `memberJID == %@`, `WAGroupInfoViewController` |

`-getMessagesCountOfGroupMember:completion:` is Watusi's own class method, not a WhatsApp one: WhatsApp ships no count
API (checked the app binary — no `messagesCount*`, no `chatStats`, no `numberOfMessagesSent`). A script layer cannot
build that Core Data aggregate, so that row is **not shipped as a switch**: a switch with no hook behind it is exactly
what was ruled out. Everything else in the list is shipped.

**What 2.8 changes, and nothing else:**

| change | where |
|---|---|
| the 🗑️ is decided by the message's own state first: `isRevoked`, `isDeleted`, `wasRevoked`, `isRevokedForMe`, `isMessageRevoked`, or a `revokedDate`; then by the id the revoke hook kept; then by the app's own placeholder (`🚫 …`, "This message was deleted", "تم حذف هذه الرسالة", …) in the message body **and** in the cell's own labels | `stateOf` / `deletedReason` / `textOf` / `looksDeleted` / `cellSaysDeleted` |
| a message that was already deleted before this script loaded (old chat, sync, relaunch) is marked too — the old build only knew the ids it had seen itself | `deletedOf` |
| `-prepareForReuse` hides the label, so a pooled cell cannot hand its 🗑️ to another message | `WAMessageBubbleTableViewCell prepareForReuse` hook |
| the repaint after a revoke stays (the app never lays that cell out again) but is no longer the only path | `requestRepaint` |
| the log: one line at install with the real classes and the state source, and one line per revoke with **the time, the real cell class names, the cell count and the marked count** | `badgeProbe` / `repaintSoon` / `nameOf` / `clock` |
| الحالة في المحادثة: the chat screen asks its session for the contact and the contact for its about (`aboutText`, else `statusText`, else `aboutTextStatus`), and one thin label is laid under the top safe-area edge; nothing is drawn when the text is empty, and the log names the accessor that answered (or says what is missing) | `aboutOnScreen` / `aboutOf` / `paintAboutBar` |
| the settings list: `enabled` + 13 rows in the three sections, in the order given, `default: true` for every feature row, no diagnostics row and no description text under it | `source/tweaks/Watusi/package.json` |

**`enabled` itself** stays `false` by default: `tools/check_catalog.py` requires it for every catalog entry (a tweak
that switches itself on is rejected), so the one row that cannot follow the "on by default" rule is the master switch.
The 13 feature rows are all on.

**Checked here:** `node tools/test_watusi_script.js` → **102 checks**. New ones: a message the build itself flags
(`isRevoked`, `isDeleted`), a placeholder body, and a cell whose own label carries the deleted text are each marked
with no revoke ever seen; a normal message gets nothing; `prepareForReuse` hides the label and lets the app's method
run; the revoke line matches `badge - HH:MM:SS revoked <id>: N cell(s) [<real classes>], M marked`; the about bar is
drawn once (a second layout adds no second bar), sits at x=0 with the screen's width, is hidden when the switch goes
off, shown again when it comes back, and draws nothing for a contact with no about.
`check_catalog` PASS · `test_check_catalog` 22/22.

## 2027-01-02 — Watusi 2.9 and jinsb without a tap: the mark a font always has, the save gate on the status viewer, and injection when the app opens

**Asked for, point by point.**

1. **the ❌ badge is accepted** — the mark no longer has to be the bin. 2.9 draws `❌` (U+274C): a plain BMP character
   with no variation selector and no emoji font behind it. The bin (U+1F5D1 + U+FE0F) needs both, and a build whose
   font does not carry them draws an empty box — which reads exactly like "no mark", the report that started this.
   The pill is the same label, same tag, same place beside the bubble; `BADGE_GLYPH` in `tweak.js` is the one place it
   is written. Nothing else about the badge moved: the message's own state (`isRevoked` / `isDeleted` / `revokedDate`,
   then the id the revoke hook kept, then the app's placeholder) still decides it, and `-prepareForReuse` still hides
   the label before the cell can carry it to another message, so a deleted message stays and a live one never inherits
   the mark.
2. **injection without a tap** — `jinsb/ViewController.m`: the Inject button is now also a menu (long press): *Inject
   now* and *Inject when jinsb opens*, on unless it is turned off. When it is on, the app runs the very same `-inject`
   it runs on a tap, 0.8 s after the screen appears, once per run of the app. `app_auto_start()` is called by that same
   path, so an app with **Keep loaded** is entered again the moment its process appears — the two steps that used to be
   taps (SpringBoard, then per app) are both the app's own now. The launch argument `noauto` (and `local` / `ktest`)
   still leaves it alone for a measured run. The tweak's master switch is **not** touched by any of this: the catalog
   rule "every entry starts off" still holds, `enabled` is still `false` by default, and nothing flips it.
3. **ephemeral and save** — the disappearing-message switch now also drops the removal under the other names this app
   has shipped (`WAChatStorage -deleteExpiredEphemeralMessages:completion:`, `WAEphemeralMessagesController
   -removeExpiredMessages` / `-deleteExpiredMessages`), and the view-once switch drops `-deleteExpiredViewOnceContent:`
   and `-clearViewOnceContent` besides the three calls 2.8 had. A name a build does not have is named once in the log
   and skipped. For saving: the switch now answers the save gates of **both** viewers — `WAMediaBrowserViewController
   -canMediaBeSaved:` (view-once) and `WAStatusViewerViewController -canSaveStatusMedia` / `-canSaveCurrentStatus` /
   `-shouldShowSaveButton` (statuses) — so the app's own Save is there in both. The script does **not** draw a button
   of its own: a `UIControl` needs a target and an action (a method), and a script cannot hand UIKit a method of its
   own, so a drawn button would be a picture that does nothing — the thing that was ruled out.
4. **the ✅ "was this ephemeral message watched" mark: not supported in the script layer.** There is no such switch in
   the reference (Watusi 3 1.3.34's own key list, nor the restore build), and WhatsApp keeps no per-message "I watched
   this disappearing message" flag that a script can read: the disappearing timer is a date the app compares with the
   clock, and the message is deleted rather than marked. Saying it here instead of shipping a switch with no hook
   behind it is the point of the rule.

**Checked here:** `node tools/test_watusi_script.js` → **111 checks** (was 102). New: the label's text is `❌`; the pill
sits at 172,21 left of an outgoing bubble and 146,21 right of an incoming one; every extra removal path (the batch
under the other name, both `WAEphemeralMessagesController` entry points, the one-argument view-once deletion, the
message's own `clearViewOnceContent`) is dropped while the switch is on and passed through when it is off; the status
save gates are answered YES and go back to the build's own answer with the switch off. `check_catalog` PASS ·
`test_check_catalog` 22/22.

**Live and verified (fetched, not assumed):** `https://slta4992.github.io/jinsb_test/repo.json` → 200, name `sultan`,
one package `Watusi 2.9`; served package sha256 `64170a2e129d504f3347202ad9df8b62f219a7034a889233b0fe57283d854573`
equals the declared hash; the script inside it says `const VERSION = "2.9"`, carries `BADGE_GLYPH = "❌"`,
`canSaveStatusMedia`, `shouldShowSaveButton`, `deleteExpiredEphemeralMessages:completion:`, and the settings are the
same 14 rows (master + 13 features, three sections, no diagnostics row). Commit `d40d222`.

**Not run on a device from here** — there is no iPhone in this workspace. The on-device evidence stays the log lines:
`Watusi 2.9: badge - HH:MM:SS cells here: …`, `Watusi 2.9: badge - HH:MM:SS revoked <id>: N cell(s) […], M marked`,
and, for the host, `[INJ] jinsb opened: entering SpringBoard by itself (no tap)` followed by the usual
`[APPS] … is running (pid N): entering it again without opening it`.

## 2027-01-02 - Watusi 3.0: only what the build answered, and two switches that came from the reference

The spec for this round was a keep/remove list, not a new feature list: keep the thirteen entries the device log
confirmed, drop everything that was in the plan but never in this build of WhatsApp, and do not ask for a tap.

1. **The dead weight is gone.** Five save gates (`canMediaBeSaved:`, `isMediaActionSaveEnabled`,
   `canSaveStatusMedia`, `canSaveCurrentStatus`, `shouldShowSaveButton`) and five alternate names (the three
   disappearing-message spellings and the two view-once ones) were in the plan, answered *does not exist* on the
   phone, and stayed in the count because `always()` hands a block back even when `fixed_make()` found nothing.
   The save entry is removed from the settings page, the ten dead hooks are removed from the plan, and the install
   log says it in one line (`save - not shipped: … this build answers none of the five viewer save gates, and the
   reference tweak adds its own button (needs a target and an action a script cannot give)`). Nothing drawn,
   nothing faked. `WAMediaBrowserToolbar -w_didTapSaveViewOnceMediaButton` in the reference is the evidence: Watusi
   does not open a gate, it adds a button of its own.
2. **The count is the class's own answer now.** `hasMethod()` asks
   `-instancesRespondToSelector:` (or `+respondsToSelector:` for a `+Class` entry) before every entry, so a
   constant that is not in the build is neither installed nor counted, and it lands in
   `not in this build: …` like the hooks already did. The answer is three-valued on purpose: `null` (the class
   could not be asked) never keeps a **hook** out — `hook()` asks the same question itself — and only keeps a
   **constant** out, because `always()` has no way to say it missed.
3. **Two switches added, both from the reference and both verified in this build.** The reference dylib
   (`Watusi.dylib` inside `WhatsApp_25.2.82_…ipa`) hooks `WAOutgoingAckHandler -sendDeliveryReceiptsForMessageStanzas:`
   and `XMPPConnectionMain -sendPlayedReceiptsForMessages:`; both selectors are in the user's own
   `WhatsApp 26.47.74` binary (checked with `strings`), so both are wired as plain drop hooks:
   `no_delivery_receipts` (the ✓✓ "arrived") and `no_played_receipts` (the "listened to your voice note" ack).
   WAGold contributed nothing here: its two extra pieces are a session-key mirror (`WGoldKeychainSync`) and a
   visit tracker, neither of which is a switch a script can flip.
4. **The badge says what it saw.** The last repaint of a revoke now prints
   `Watusi 3.0: badge - HH:MM:SS swept: N cell(s) [real cell classes], M marked`, and the install probe prints
   `cells here at HH:MM:SS: …`. `prepareForReuse` still hides the mark before a cell is reused, so the ❌ never
   travels to another message.
5. **The host app is untouched in this round.** `jinsb 4.ipa` stays exactly as it is; with **Keep loaded** and the
   app's own *Inject when jinsb opens*, the tweak is already in the process. No manual Inject step is asked for
   anywhere in this version, and the catalog rule is kept: `enabled` still starts off.

**Checked here:** `node tools/test_watusi_script.js` -> **118 checks** (was 111). New: the two receipt switches
install and pass through on their own key; a constant whose selector is missing is not installed *and* not counted
(`Ready - 46 of 47`) and is named in the log; a class that cannot answer keeps its hooks but not its constants; no save gate is hooked or replaced and the one-line note is printed
once; the last repaint line carries the class, the clock and the marked count. `check_catalog` PASS ·
`test_check_catalog` 22/22. Settings: **15 rows** (master + 14 features, three sections, no diagnostics row,
no save row).

**Live and verified (fetched, not assumed):** `https://slta4992.github.io/jinsb_test/repo.json` -> 200, name
`sultan`, one package `Watusi 3.0`; the served package's sha256 equals the declared hash; the script inside carries
`const VERSION = "3.0"`, `sendDeliveryReceiptsForMessageStanzas:`, `sendPlayedReceiptsForMessages:`,
`hasMethod(`, and none of the five save gates.

## 2027-01-02 - Watusi 3.1: the two label switches and the forward gate, read out of the app's own class lists

3.1 keeps every choice of 3.0 (same thirteen confirmed entries, same persistence: **Keep loaded /
*Stay without jinsb***, no manual Inject anywhere, same ❌ badge bound to the message state and to
`prepareForReuse`) and adds three switches that were not possible to add honestly before, because their class
had to be known rather than guessed.

**How the classes were settled this time.** The earlier rounds took class+selector from the reference tweak and let
the phone's log say which ones were real. For 3.1 the **WhatsApp 26.47.74 binary itself** was read: the ObjC
metadata (`__objc_classlist`, `__objc_catlist`, the relative method lists, the chained fixups) was parsed out of
`Payload/WhatsApp.app/WhatsApp` in the user's own IPA, and every selector below was looked up in that table. So the
owner class is a fact from the build, not a memory:

| switch | owner (from the binary) | selector | answer when on |
|---|---|---|---|
| `hide_forwarded` | `WATextMessageSliceModelSnapshot` | `-isForward` | NO |
| `hide_forwarded` | `WATextMessageSliceModelSnapshot` | `-isFrequentlyForwarded` | NO |
| `hide_edited` | `WATextMessageSliceModelSnapshot` | `-isEdited` | NO |
| `unlimited_forward` | `WAMessagePresenterHelper` (category) | `-areMessagesWithinForwardLimit:` | YES |
| `unlimited_forward` | `WAMessagePresenterHelper` (category) | `-forwardLimit` | 1000 |

The three label flags live on the snapshot the text bubble is drawn from, so answering NO stops the word and
leaves the message, its body and its receipts alone. `isForwarded`/`isEdited` on `WAMessage` were **not** used:
the parse showed `isForwarded` belongs to `WAItemViewEvent`, not to `WAMessage`, so a hook there would have been a
switch with nothing behind it. That is exactly the shape this project refuses to ship.

**Rejected on the same evidence** (asked in the same round, not shipped): `canMediaBeSaved:` and the other four
viewer save gates are absent from 26.47 (3.0 removed them and this round confirms it); `maxForwardContacts` is a
Watusi-internal constant, not a WhatsApp method; the group member message count still has no counting API in this
build; a ✅ "viewed" mark for disappearing messages still has no flag in the app.

**Checked here:** `node tools/test_watusi_script.js` -> **128 checks** (was 118). New: the three label switches
answer NO without reaching the app and pass through when off; the forward gate answers YES and the limit answers
1000, both pass-through when off; a build without those two classes names all five selectors in
`not in this build: …` and does not report the switches as installed. `check_catalog` PASS ·
`test_check_catalog` 22/22. Settings: **18 rows** (master + 17 features, three sections, no diagnostics row,
no save row).

**Live and verified (fetched, not assumed):** `https://slta4992.github.io/jinsb_test/repo.json` -> 200, name
`sultan`, one package `Watusi 3.1`; the served package's sha256
`4e070006a036fb3c7247952a25f1134b644f6355f758e67e8b48e612857019e1` equals the declared hash; the script inside
it says `const VERSION = "3.1"` and carries `isFrequentlyForwarded`, `areMessagesWithinForwardLimit:` and
`-forwardLimit`. Commit `35f1a50`.

`sultan.web.slta4992.live` still has no DNS record (checked again this round: no NS, no A), so the address that
works stays the Pages one. One line changes here the moment the domain answers.

**Not run on a device from here** — no iPhone in this workspace. The lines to read after the update:
`Watusi 3.1: Ready - N of M hooks installed`, `Watusi 3.1: hide_forwarded <- …`,
`Watusi 3.1: unlimited_forward <- …`, and the badge line
`Watusi 3.1: badge - HH:MM:SS revoked <id>: N cell(s) […], M marked`.

---

# Native build — Sultan Watusi 1.0.0 (`theos/`)

The sultan source moved out of the jinsb script layer and into a dylib. Same switches, same class/selector
pairs the device logs confirmed; the difference is the mechanism: `objc_getClass` + `class_getInstanceMethod` +
`method_setImplementation`, no substrate and no Logos, so nothing is linked but the objc runtime the app already
has.

## What is in the tree

| path | what it is |
|---|---|
| `theos/SultanWatusi/sultan_tweak.c` | the whole tweak: 52 hook entries, the ❌ mark, the about bar, the three-second settings poll |
| `theos/prefs/SultanWatusi.bundle/` | the Settings pane, generated from `source/tweaks/Watusi/package.json` — never edited by hand |
| `theos/layout/` | the MobileSubstrate filter and the PreferenceLoader entry |
| `theos/dist/` | `SultanWatusi.dylib`, `com.sultan.watusi.plist`, the rootful and rootless `.deb` |
| `.github/workflows/theos-build.yml` | two jobs: a Linux runner with clang + `ld64.lld` (no SDK), and a macOS runner with Theos |

## The link without a Mac

The source includes no SDK headers at all. The ~25 framework entry points it calls (`objc_msgSend`,
`objc_getClass`, `class_addMethod`, `fopen`, `snprintf`, …) are declared in the file and left **undefined**,
and the link is `-undefined dynamic_lookup`: dyld binds them inside WhatsApp at load time. That is what makes
`zig cc -target aarch64-ios.15.0` plus `rust-lld -flavor darwin` (or plain `clang` + `ld64.lld`) enough on a
Linux box. The dylib exports nothing, so it cannot shadow anything in the app.

Two details that had to be handled, both now scripted:

* `ld64.lld` leaves `MH_NOUNDEFS` set even under `-undefined dynamic_lookup` — `tools/macho_no_undefs.py`
  clears it, otherwise the header claims a promise the bind table does not keep.
* With chained fixups the static initialiser is emitted as `__TEXT,__init_offsets` (newer dyld only). Linking
  with `-no_fixup_chains` puts it back in `__DATA_CONST,__mod_init_func`, which the classic opcodes carry, so
  the constructor that installs the table runs on 15.0 as well.

## Verified here (static only)

    python3 theos/tools/check_hooks.py     -> 52 native entries / 52 script entries / tables agree
    python3 theos/tools/build_native.sh    -> macho_verify: arm64 dylib, ios min 15.0, 0 exports,
                                              1 static init inside __text, 25 undefined symbols, OK
    python3 theos/tools/make_deb.sh        -> both .deb built, checked with dpkg-deb -c

**Not run on a device from here** — there is no iPhone in this workspace. The line to read from the device log
after installing:

    [sultan] 1.0.0 loaded - master switch on
    [sultan] Ready - N of 52 hooks installed; 1 on
    [sultan] not in this build: <Class selector|…>      (only if something is missing)

`enabled` ships **true** in this package (installing a dylib is the decision to run it) — the one place this
build departs from the catalog's "a tweak starts switched off" rule, and it is written down in
`theos/README.md` too.

---

## 2027-01-02 - Watusi 3.2-diag.1: a diagnostic build for "no line in the log and no ❌ on 26.49.75"

The report: on WhatsApp **26.49.75** a message the other side deleted **stayed** (so the anti-revoke hook is
entered and dropping), but the log carried **no line at all** at that moment and the **❌ never appeared**.
Those two facts together leave three causes that look the same from a phone, and a build that only prints when
the badge succeeds cannot tell them apart:

1. the revoke **selector moved** to another class (nothing would run, the message would be deleted - ruled out by
   the message staying, but the log has to say it);
2. the hook is entered but hands over **no message, or a message with no id this build answers** - the id the badge
   follows is then empty, so the repaint is never asked for: that is exactly "no line, no mark";
3. the id is fine but the **cell class or its selectors moved** - the label is then drawn nowhere.

### What this build adds (and only this)

`source/tweaks/Watusi/tweak.js` - `VERSION = "3.2-diag.1"`, a `DIAG` block after `say()`, and diag lines at four
places. Every line goes out through the **same `log()`** the rest of the script uses, which the app prints as
`[JS org.jinsb.watusi] ...` in jinsb's Log (that is the channel the earlier 2.8/2.9 logs came through).

| when | line (tag) | what it settles |
|---|---|---|
| install | `[wiring]` | the line comes from `log()`, the load mode is unchanged (Stay without jinsb / Keep loaded, no manual inject), nothing is written to disk, the save entry is untouched |
| install | `[hooks]` | the revoke selector on `WAChatStorage` is `present` / `ABSENT` / cannot be asked, plus `anti_revoke`, `trash_mark`, the glyph and how many cell hooks went in |
| install, then on every change of the screen | `[cells]` | each candidate cell class and whether it answers `layoutSubviews` / `prepareForReuse` / `contentView`; and the real class of every visible table cell (`bubble views=N, table cells=M [classes]`) - this is what names a renamed cell |
| every revoke | `[revoke] entered` | the hook was entered, which message it was handed (`found` / `NOT found`), the id and **where it came from** (`stanzaID=… messageID=… uniqueKey=…`), the build's own state, and the switches |
| every revoke | `[revoke] kept` | the id that was kept, or `NONE (this message gave no id…)`, and whether the repaint was asked for |
| every repaint | `[repaint]` | what the screen looked like 0.15 s after the revoke |
| every cell layout | `[badge] add / added / add FAILED` | the label was attempted with the cell class, the reason (`id` / `isRevoked` / `cell text`) and the accessors the cell answered with (`cellData.messages=… focusedMessage=…`) |
| layout with nothing to mark | `[badge] layout N` | the first six, then every 40th: the cell class and which accessor answered - the line that shows a build that stopped handing messages to the cell |
| hide / re-show / remove | `[badge] hidden / re-shown / removed` | the label was hidden because the message is no longer deleted, shown again, or removed because `trash_mark` was switched off |
| `prepareForReuse` | `[reuse]` | the cell went back to the pool and whether it was carrying a label |

Budgets, so a device log stays readable: 400 diag lines per run (one "budget" line when they are spent), the
"nothing to mark" layout line 6 times then every 40th, the cell probe 30 times (0.6 s apart, ~18 s) and only when
the screen actually changed. The probe rides the existing repaint timer - no extra timer was added.

**What is deliberately not in it:** anything about loading (no `Inject`, no `Keep loaded`, no file on disk), any
write to the settings, and any change to the `ALWAYS` table - the five viewer save gates stay out exactly as 3.0
left them. Reverting is one revert of this commit: nothing else depends on the DIAG block.

### Checked here (not a device)

* `node tools/test_watusi_script.js` -> **142 checks** (was 128). New: the install writes `[wiring]`, `[hooks]` and
  the class probe through `log()`; a revoke with a message says `message found` and the id it read; an id-less message
  says `id=NONE` and `repaint=not asked`; a revoke with no message says `message NOT found`; a layout with nothing to
  mark names the accessors; the added label says the class and the reason; `prepareForReuse` says the cell went back
  with its label hidden; `trash_mark` off says `removed … (trash_mark off)`; and 40 repaint-timer turns do not mean 40
  screen scans (the probe budget holds).
* `check_catalog` **PASS** · `test_check_catalog` **22/22**.
* Generated and served: `Watusi 3.2-diag.1`, one package, sha256 `52ab84c8de0a…`; the script inside the served
  package carries `const VERSION = "3.2-diag.1"`, `[revoke]`, `[badge]`, `[cells]` and no save gate.

### Not run on a device

There is no iPhone in this workspace. The four lines to bring back after one delete on 26.49.75:

    Watusi 3.2-diag.1: diag - HH:MM:SS [hooks] revoke on WAChatStorage = …
    Watusi 3.2-diag.1: diag - HH:MM:SS [revoke] entered; … message found|NOT found; id=…
    Watusi 3.2-diag.1: diag - HH:MM:SS [cells] bubble views=N, table cells=M [classes…]
    Watusi 3.2-diag.1: diag - HH:MM:SS [badge] add|added|nothing to mark …

With those four the next build is a decision, not a guess: a renamed cell comes from `[cells]`, a missing id from
`[revoke]`, and a cell that answers nothing from `[badge] layout`.
