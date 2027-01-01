#!/usr/bin/env python3
"""Check the native hook table against the script layer's plan.

The dylib and the sultan source must hook the same calls: the script layer is
what the device log over the last weeks was read from, and this dylib is that
same list moved into Objective-C. A pair that exists in one and not the other
is either a hook that was never verified, or one that was dropped by accident.

    python3 theos/tools/check_hooks.py

Exit code 0 when the two tables agree, 1 otherwise, 2 when a file cannot be
read. Nothing here needs a device or a compiler.
"""
import os
import re
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", ".."))
C_SOURCE = os.path.join(ROOT, "theos", "SultanWatusi", "sultan_tweak.c")
JS_SOURCE = os.path.join(ROOT, "source", "tweaks", "Watusi", "tweak.js")
CATALOG = os.path.join(ROOT, "source", "tweaks", "Watusi", "package.json")

C_ENTRY = re.compile(r'\{\s*"(\+?[A-Za-z0-9_]+)"\s*,\s*"([^"]+)"\s*,\s*\(SIMP\)\w+\s*,\s*(\w+)\s*,\s*(\d)\s*\}')
JS_ENTRY = re.compile(r'\{\s*f:\s*"(\w+)"\s*,\s*c:\s*"(\+?[A-Za-z0-9_]+)"\s*,\s*s:\s*"([^"]+)"')


def read(path):
    with open(path, "r", encoding="utf-8") as fh:
        return fh.read()


def main():
    try:
        c_src = read(C_SOURCE)
        js_src = read(JS_SOURCE)
    except OSError as exc:
        print("cannot read: %s" % exc, file=sys.stderr)
        return 2

    c_hooks = {}
    for cls, sel, slot, meta in C_ENTRY.findall(c_src):
        if meta == "1" and not cls.startswith("+"):
            cls = "+" + cls
        c_hooks[(cls, sel)] = slot

    js_plan = {}
    for feat, cls, sel in JS_ENTRY.findall(js_src):
        js_plan[(cls, sel)] = feat

    only_c = sorted(set(c_hooks) - set(js_plan))
    only_js = sorted(set(js_plan) - set(c_hooks))

    print("native table : %d entries" % len(c_hooks))
    print("script plan  : %d entries" % len(js_plan))
    if only_c:
        print("only in the dylib:")
        for cls, sel in only_c:
            print("   %s %s" % (cls, sel))
    if only_js:
        print("only in the script layer:")
        for cls, sel in only_js:
            print("   %s %s" % (cls, sel))

    # Every feature key in the native table must also be a switch in the catalog,
    # otherwise the pane would show a key nothing reads, or nothing would show.
    try:
        import json
        with open(CATALOG, "r", encoding="utf-8") as fh:
            keys = {entry["key"] for entry in json.load(fh)["prefs"]}
    except (OSError, ValueError, KeyError) as exc:
        print("catalog unreadable: %s" % exc, file=sys.stderr)
        return 2

    features = set(js_plan[key] for key in js_plan if key in c_hooks)
    missing_keys = sorted(features - keys)
    # "enabled" is the master switch: it gates every hook instead of owning one.
    unused_keys = sorted(keys - features - {"enabled"})
    if missing_keys:
        print("features with no switch in the catalog: %s" % ", ".join(missing_keys))
    if unused_keys:
        print("switches the table never reads: %s" % ", ".join(unused_keys))

    ok = not (only_c or only_js or missing_keys or unused_keys)
    print("RESULT       : %s" % ("OK - the two tables agree" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
