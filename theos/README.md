# Sultan Watusi — the native build (Theos)

The sultan source as a **dylib** instead of a script inside jinsb: the same
switches, the same classes and selectors the device log confirmed, moved into
Objective-C and hooked through the objc runtime.

```
theos/
├── Makefile                     theos build (macOS or Linux+theos)
├── control                      package metadata
├── SultanWatusi/
│   └── sultan_tweak.c           the whole tweak, one file, no SDK headers
├── prefs/SultanWatusi.bundle/   the pane in Settings (generated from the catalog)
├── layout/                      what the package installs
├── dist/                        built dylib, defaults plist, the two .debs
└── tools/
    ├── gen_prefs.py             catalog -> pane + default plist
    ├── build_native.sh          build without a Mac (zig/clang + ld64.lld)
    ├── macho_verify.py          read the dylib back: type, platform, init, symbols
    ├── macho_no_undefs.py       clear the MH_NOUNDEFS flag ld64.lld leaves set
    ├── make_deb.sh              package rootful + rootless .deb
    └── check_hooks.py           the native table vs the script layer's plan
```

## التثبيت بسرعة (للمستخدم)

الجهاز يحتاج محمّل تويكات (jailbreak بـ ElleKit/Substrate). على iOS 15+ الأغلب
روتلس، فاستخدم حزمة `rootless`:

1. `SultanWatusi_1.0.0_iphoneos-arm64-rootless.deb` → افتحه بـ Filza → Install،
   أو ثبّته بـ Sileo/Zebra؛ أو انسخ الملفات يدويًا إلى المسارات تحت `/var/jb`.
2. أعد تشغيل واتساب (اقتله من مبدّل التطبيقات ثم افتحه).
3. الإعدادات ← Sultan Watusi ← كل المفاتيح موجودة، والمفتاح الرئيسي `Enabled` يبدأ شغّال.

## Install (English)

Needs a loader — a jailbroken device with ElleKit/Substrate. Nothing else: the
dylib has no dependencies in its load commands and hooks through
`objc_getClass` + `method_setImplementation`, so it does not link substrate at all.

* **rootless (iOS 15+ jailbreaks: Dopamine, palera1n rootless, …)**
  `dist/SultanWatusi_1.0.0_iphoneos-arm64-rootless.deb` → Filza → Install, or
  `dpkg -i` over SSH. Lands in `/var/jb/Library/MobileSubstrate/DynamicLibraries/`.
* **rootful** — same file set under `/`:
  `dist/SultanWatusi_1.0.0_iphoneos-arm64.deb`.
* **by hand (Filza)** — copy `SultanWatusi.dylib` + `SultanWatusi.plist` into
  `…/Library/MobileSubstrate/DynamicLibraries/`, and
  `com.sultan.watusi.plist` (from `dist/`) into `…/var/mobile/Library/Preferences/`.

Kill WhatsApp from the app switcher and open it again. The pane appears in
Settings as **Sultan Watusi** (PreferenceLoader).

## Switches

`com.sultan.watusi` — every key is a `BOOL`, `enabled` is the master switch:

| key | what it does |
|---|---|
| `enabled` | master; off and every hook passes through |
| `no_read_receipts` | no blue ticks: 6 hooks (XMPP + both gates + `markChatSessions:`) |
| `no_delivery_receipts` | no ✓✓ arrival ack (`WAOutgoingAckHandler`) |
| `no_played_receipts` | no "played" ack for voice notes |
| `no_status_view` | statuses open without the "seen" receipt (view-once keeps its own) |
| `no_presence` | no online / last seen |
| `no_typing` | no "typing…" / "recording…" (chat states 1 and 2 only; paused still goes) |
| `anti_revoke` | a deleted message stays |
| `trash_mark` | …and is marked with ❌ next to the bubble |
| `keep_ephemeral` | disappearing messages stay (4 paths) |
| `hd_always` | always HD: 3 numbers + 4 constants |
| `view_once_reopen` | view-once opens again: 3 drops + 5 constants |
| `hide_status_ads` | status viewer built with `disableAds = YES` |
| `block_calls` | incoming calls never reach the app |
| `chatbar_status` | the contact's about in a thin bar on the chat screen |
| `hide_forwarded` | the "Forwarded" label is not drawn |
| `hide_edited` | the "Edited" label is not drawn |
| `unlimited_forward` | forwarding without the five-chat limit |

The file is re-read every three seconds (six beats of the timer), so flipping a
switch in the pane or editing the plist in Filza takes hold without a respring.
`enabled` is shipped **true** in this package: installing a dylib is the decision
to run it. Set it to false to keep the file installed but silent.

## Build

### With Theos (macOS, or Linux with a theos toolchain)

```sh
export THEOS=$HOME/theos
make -C theos package FINALPACKAGE=1
```

`SULTAN_THEOS` switches the source from its self-declared runtime declarations to
the real `objc/runtime.h` + the Theos prefix header, so the same file is built.

### Without a Mac and without an iOS SDK

```sh
# Linux packages: clang + lld (ld64.lld)
CLANG=clang LLD=ld64.lld sh theos/tools/build_native.sh

# or with zig's clang and the rust-lld Mach-O linker
sh theos/tools/build_native.sh

sh theos/tools/make_deb.sh
```

How that can work: the source includes **no SDK headers**. The few dozen
framework entry points it needs are declared in the file and left undefined, and
the link uses `-undefined dynamic_lookup`, so `objc_msgSend`, `objc_getClass`,
`fopen`, `NSTimer` and the rest bind inside WhatsApp at load time. Nothing extra
is shipped and nothing is shadowed: the dylib exports no symbols of its own.

## Verification

`tools/check_hooks.py` — the native table and the script layer's plan must name
the same calls, and every feature must have a switch in the catalog:

```
native table : 52 entries
script plan  : 52 entries
RESULT       : OK - the two tables agree
```

`tools/macho_verify.py` — reads the built dylib back:

```
cpu            : arm64
filetype       : dylib
platform       : ios, minimum 15.0.0
install name   : /usr/lib/libsultanwatusi.dylib
exports        : 0
chained fixups : no (classic opcodes)
static init    : 1 entry -> 0x4000 inside __text
undefined syms : 25
RESULT         : OK
```

The static-init line is the important one: it is where the table is installed, so
a dylib without it would load and do nothing.

## What this build does not do

* It has not been run on a device from here — there is no iPhone in this
  environment. Everything above is static: the source, the parity check, and the
  Mach-O read-back. The first real evidence is the device log
  (`[sultan] Ready - N of 52 hooks installed; …` and `not in this build: …`).
* `arm64` only. That is fine on an arm64e device: an arm64e process loads arm64
  dylibs. It is not built for arm64e's pointer-authenticated ABI, which is not
  needed for the calls this file makes.
* The save button for view-once media is still not shipped (the same reason as in
  the script layer: the app's five save gates are gone, and a drawn button needs
  a target and an action).
* `keep loaded` / `Inject` are jinsb's business. This dylib is loaded by the
  package manager's loader, so neither exists here.
