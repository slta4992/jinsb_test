# STATUS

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
