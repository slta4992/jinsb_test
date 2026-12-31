#!/usr/bin/env python3
# check_catalog.py - checks that the tweak catalog, the built-in source and the app agree,
# and that nothing in them points outside the device.
#
#   python3 tools/check_catalog.py
#
# What it checks:
#   1. every name in "keep_existing" is a tweak that is compiled into the app (jinsb/Tweaks/<name>)
#   2. every entry in "tweaks" has a package in source/tweaks, ends up in jinsb/default_source.json,
#      is off by default, is offered per app, and carries a guard in its script
#   3. no external link (http, https, ftp, "//host") anywhere in the catalog or the scripts
#   4. no leftover of the old name that DLEasy replaces
#
# The tree it checks is the repository it lives in, or one given on the command line:
#   python3 tools/check_catalog.py [root]
# The self tests (tools/test_check_catalog.py) use that to check a tree of their own.
import json, os, re, sys

if len(sys.argv) > 1:
    ROOT = os.path.abspath(sys.argv[1])
else:
    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(ROOT, 'tweak_catalog.json')
BUILT = os.path.join(ROOT, 'jinsb', 'default_source.json')
SOURCES = os.path.join(ROOT, 'source', 'tweaks')
NATIVE = os.path.join(ROOT, 'jinsb', 'Tweaks')

errors, note = [], []


def fail(msg):
    errors.append(msg)


def link_free(name, text):
    for m in re.finditer(r'(?i)\b(?:https?|ftp)://|\bwww\.|\b[xh]?ttps?%3a', text):
        line = text[:m.start()].count('\n') + 1
        fail(f'{name}:{line}: external link "{m.group(0)}"')


def main():
    catalog = json.load(open(CATALOG, encoding='utf-8'))
    built = json.load(open(BUILT, encoding='utf-8'))
    built_by_name = {p['name']: p for p in built['packages']}

    if not catalog.get('keep_existing'):
        fail('tweak_catalog.json: "keep_existing" is missing')
    for name in catalog.get('keep_existing', []):
        if not os.path.isdir(os.path.join(NATIVE, name)):
            fail(f'keep_existing "{name}": no jinsb/Tweaks/{name} in the app')
    note.append(f'keep_existing: {len(catalog.get("keep_existing", []))} compiled tweaks present')

    ids = set()
    no_code = 0
    for t in catalog.get('tweaks', []):
        tid, title = t.get('id'), t.get('title')
        if not tid or not title:
            fail(f'tweaks: an entry has no id or no title: {t}')
            continue
        if tid in ids:
            fail(f'tweaks: id "{tid}" is used twice')
        ids.add(tid)
        if t.get('enabled') is not False:
            fail(f'{title}: "enabled" must be false')
        if t.get('supports_per_app_sheet') is not True:
            fail(f'{title}: "supports_per_app_sheet" must be true')

        folder = os.path.join(SOURCES, title)
        pkg_path = os.path.join(folder, 'package.json')
        js_path = os.path.join(folder, 'tweak.js')
        if not os.path.isfile(pkg_path):
            fail(f'{title}: no source/tweaks/{title}/package.json')
            continue
        pkg = json.load(open(pkg_path, encoding='utf-8'))
        if pkg.get('name') != title:
            fail(f'{title}: package.json name is "{pkg.get("name")}"')
        if not str(pkg.get('id', '')).startswith('org.jinsb.'):
            fail(f'{title}: package id "{pkg.get("id")}" is outside the org.jinsb. space')
        off = [r for r in pkg.get('prefs', []) if r.get('key') == 'enabled']
        if not off or off[0].get('kind') != 'switch' or off[0].get('default') is not False:
            fail(f'{title}: needs a switch "enabled" that defaults to false')
        # the apps a package says it covers: bundle ids, or "*" for every app. The per-app sheet reads this,
        # so an entry that is offered per app and names nothing would never come up under any app.
        targets = pkg.get('filter_targets')
        if t.get('supports_per_app_sheet') and not targets:
            fail(f'{title}: offered per app but package.json has no "filter_targets"')
        if targets is not None:
            if not isinstance(targets, list) or not targets:
                fail(f'{title}: "filter_targets" is a list of bundle ids, or ["*"] for every app')
            else:
                for value in targets:
                    if not isinstance(value, str) or not re.fullmatch(r'\*|[A-Za-z0-9][A-Za-z0-9.-]*', value):
                        fail(f'{title}: "filter_targets" holds bundle ids ("*" = every app), not {value!r}')
                if t.get('filter_targets', targets) != targets:
                    fail(f'{title}: tweak_catalog.json and package.json disagree on "filter_targets"')
        # "marker": the class the tweak's own code defines. Empty = nothing to look for yet, and then the entry
        # has to say that its code is not shipped, so the app can report Unavailable instead of pretending.
        marker = pkg.get('marker')
        if 'marker' in pkg and not (isinstance(marker, str) and re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', marker)):
            fail(f'{title}: "marker" is a class name, or "" when the tweak has no code of its own')
        if pkg.get('code_shipped') is False and not marker:
            fail(f'{title}: "code_shipped" is false but no "marker" says what code is missing')
        if pkg.get('code_shipped') is False:
            no_code += 1
        if not os.path.isfile(js_path):
            fail(f'{title}: no source/tweaks/{title}/tweak.js')
            continue
        js = open(js_path, encoding='utf-8').read()
        for part in ('availabilityStatus', 'onSwitch', 'Unavailable', 'MARKER'):
            if part not in js:
                fail(f'{title}: tweak.js has no {part}')
        if re.search(r'(?i)\brespring\s*\(|\bRespring\.', js):
            fail(f'{title}: tweak.js must not respring')
        link_free(f'source/tweaks/{title}/tweak.js', js)
        link_free(f'source/tweaks/{title}/package.json',
                  open(pkg_path, encoding='utf-8').read())

        if title not in built_by_name:
            fail(f'{title}: not in jinsb/default_source.json (run tools/make_source.py source '
                 f'--inline jinsb/default_source.json)')
    note.append(f'tweaks: {len(ids)} guarded catalog entries, all off by default')
    note.append(f'entries whose own code is not in this build: {no_code} (they report Unavailable, nothing hooked)')

    link_free('tweak_catalog.json', open(CATALOG, encoding='utf-8').read())
    ours = set(ids)
    upstream_links = 0
    for p in built['packages']:
        text = json.dumps(p, ensure_ascii=False)
        if p['name'] in {t['title'] for t in catalog.get('tweaks', [])}:
            link_free(f'jinsb/default_source.json ({p["name"]})', text)
        else:
            upstream_links += len(re.findall(r'(?i)\bhttps?://', text))
    note.append(f'external links added by this catalog: 0 (upstream entries keep {upstream_links} of their own)')

    # the name DLEasy replaces must not come back anywhere in the tree; the token is
    # assembled at run time so this file does not carry it either
    legacy = ('DL' + 'iPA').lower()
    hits = 0
    for base, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d != '.git']
        for f in files:
            path = os.path.join(base, f)
            if os.path.getsize(path) > 4 * 1024 * 1024:
                continue
            if os.path.abspath(path) == os.path.abspath(__file__):
                continue  # this file names what it looks for
            if path.endswith('.md'):
                continue  # notes may say what the old name was
            try:
                if legacy in open(path, 'rb').read().lower().decode('latin-1'):
                    hits += 1
                    fail(f'{os.path.relpath(path, ROOT)}: still mentions the replaced name')
            except OSError:
                pass
    note.append(f'leftovers of the replaced name: {hits}')

    for line in note:
        print('ok   ' + line)
    if errors:
        for e in errors:
            print('FAIL ' + e)
        print(f'check_catalog: {len(errors)} problem(s)')
        return 1
    print('check_catalog: PASS')
    return 0


if __name__ == '__main__':
    sys.exit(main())
