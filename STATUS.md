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

Not compiled or run: there is no Xcode on the machine that made this commit. The app build and the
behaviour on a device still have to be checked with `./build.sh`.
