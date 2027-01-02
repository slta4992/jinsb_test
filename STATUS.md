# STATUS

## 2027-01-02 — Watusi 3.6: the whole set is back, and every switch ships on

`org.jinsb.watusi` is back in the repository at the owner's request, as 3.6-all-on-wa26.49.75. It is
the full engine (not the 10-item cut), the two delete switches are one, and every feature ships ON.

What "on" means, exactly:

- The settings page carries **19 rows**: the master `enabled` switch plus **18 features**, and all 18
  features default to `true` in `package.json` and in the script's own `flag(...)` fallbacks.
- `dynamic_hooks` (the automatic discovery pass) is ON by default for the first time. It is still
  behind the 3.4 return-type gate: a name that answers an object, or whose type the build will not
  report, is refused and counted in the install log, never hooked. The `crumb -` line stays, so the
  last hook entered names itself if the app ever dies again.
- `screenshot_privacy` is shipped as four asked-first rows (WhatsApp's own names:
  `WAScreenshotProtection` / `WAScreenRecordingMonitor` / `-userDidTakeScreenshot:`): the app's own
  screenshot handler is not run (`k=drop`) and the recording monitors answer "not recording"
  (`k=no`). A build without those names gets them listed as `not in this build`, not silently.
- `keep_deleted` replaces `anti_revoke` + `trash_mark`: the message stays and its own text is drawn
  red (#FF3B30) on labels the cell already has. No view is added, no glyph, no badge, no bridge call.
- The master `enabled` row is the one switch that still starts off: `tools/check_catalog.py` requires
  every catalog entry to ship disabled (that rule has its own self tests). One tap turns it on; the
  18 features behind it are already on.

Verified before the push: `node tools/test_watusi_script.js` 194/194 green (the suite was extended
for the merged delete switch, the all-on defaults, the always-on pass and screenshot privacy),
`tools/check_catalog.py` PASS, `tools/test_check_catalog.py` 22/22.

## 2027-01-02 — the WhatsApp tweak is out of this repository

At the owner's request, the tweak entry `org.jinsb.watusi` and everything that was written for it
were removed, and `main` was put back to the tree it had before that work started (`cc9180f`), so
none of those commits are in the history any more.

What is gone:

- `source/tweaks/Watusi/` — `tweak.js` (the hooks: keep a deleted message, red text on a deleted
  message, the mark, view-once handling, read receipts, status views, presence, typing, calls) and
  `package.json`.
- `tools/test_watusi_script.js` and `tools/build_sultan.py` — its test suite and its page builder.
- `packages/` and `build_source/packages/org.jinsb.watusi-*.json` — every built package of it.
- `sultan/`, `build_sultan/` and `site-sultan/` — the single-package sources and pages built for it.

What was edited so no list carries it any more:

- `tweak_catalog.json` — the row is out (`tweaks` 9 → 8: Crane, Choicy, BioProtect, SnowBoard,
  DLEasy, PowerSelector, BarMoji, Shuffle).
- `jinsb/default_source.json` — the built-in source is 15 packages, none of them is it.
- `build_source/repo.json` and the published `repo.json` at the root — 15 packages.
- `index.html` and `build_source/index.html` — the pages now list the 15 and nothing else.

Everything else is untouched: the app sources, the other eight script tweaks and their packages, the
catalog checker and its self tests.
