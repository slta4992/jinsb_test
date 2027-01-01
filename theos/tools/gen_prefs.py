#!/usr/bin/env python3
"""Generate the settings pane and the default plist from the catalog.

The catalog (source/tweaks/Watusi/package.json) is the one list of switches the
script layer, the catalog checker and this native build all read, so the pane
cannot drift from the keys the dylib reads. Run it after any change to the
catalog:

    python3 theos/tools/gen_prefs.py
"""
import json
import os
import plistlib
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", ".."))
CATALOG = os.path.join(ROOT, "source", "tweaks", "Watusi", "package.json")
THEOS = os.path.join(ROOT, "theos")
DOMAIN = "com.sultan.watusi"

# The one key the file cannot take from the catalog as-is: a native dylib that
# was installed on purpose starts switched on. Set it to false here (or in the
# pane) and the dylib stays loaded but every hook passes through.
MASTER_ON_INSTALL = True


def main() -> int:
    with open(CATALOG, "r", encoding="utf-8") as fh:
        catalog = json.load(fh)
    prefs = catalog["prefs"]

    # --- the settings pane -------------------------------------------------
    items = []
    group = None
    for entry in prefs:
        if entry.get("group") != group:
            group = entry.get("group")
            if group:
                items.append({"cell": "PSGroupCell", "label": group})
        default = entry.get("default", True)
        if entry["key"] == "enabled" and MASTER_ON_INSTALL:
            default = True
        items.append({
            "cell": "PSSwitchCell",
            "label": entry["title"],
            "key": entry["key"],
            "default": default,
            "defaults": DOMAIN,
        })

    root = {"title": catalog["name"], "items": items}
    bundle = os.path.join(THEOS, "prefs", "SultanWatusi.bundle")
    os.makedirs(bundle, exist_ok=True)
    with open(os.path.join(bundle, "Root.plist"), "wb") as fh:
        plistlib.dump(root, fh, sort_keys=False)
    with open(os.path.join(bundle, "Info.plist"), "wb") as fh:
        plistlib.dump({
            "CFBundleIdentifier": "com.sultan.sultanwatusi.prefs",
            "CFBundleName": "Sultan Watusi",
            "CFBundlePackageType": "BNDL",
            "CFBundleShortVersionString": catalog["version"],
            "CFBundleVersion": catalog["version"],
        }, fh, sort_keys=False)

    # --- the pane's entry in Settings --------------------------------------
    loader = os.path.join(THEOS, "layout", "Library", "PreferenceLoader", "Preferences")
    os.makedirs(loader, exist_ok=True)
    with open(os.path.join(loader, "SultanWatusi.plist"), "wb") as fh:
        plistlib.dump({
            "entry": {
                "bundle": "SultanWatusi.bundle",
                "cell": "PSLinkCell",
                "label": "Sultan Watusi",
                "icon": "icon.png",
            }
        }, fh, sort_keys=False)
    png = os.path.join(THEOS, "prefs", "icon.png")
    if os.path.exists(png):
        with open(png, "rb") as src, open(os.path.join(bundle, "icon.png"), "wb") as dst:
            dst.write(src.read())

    # --- the plist the dylib reads ----------------------------------------
    values = {}
    for entry in prefs:
        default = entry.get("default", True)
        if entry["key"] == "enabled" and MASTER_ON_INSTALL:
            default = True
        values[entry["key"]] = bool(default)
    with open(os.path.join(THEOS, "dist", DOMAIN + ".plist"), "wb") as fh:
        plistlib.dump(values, fh, sort_keys=False)

    print("wrote %d switches in %d groups; master on install: %s"
          % (len(prefs), len({e.get('group') for e in prefs}), MASTER_ON_INSTALL))
    return 0


if __name__ == "__main__":
    sys.exit(main())
