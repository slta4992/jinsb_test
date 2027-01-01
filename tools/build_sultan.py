#!/usr/bin/env python3
# build_sultan.py - builds the standalone "sultan" source: one entry (Watusi) under its own source name.
#
#   python3 tools/build_sultan.py            -> build_sultan/  (repo.json, packages/, icon, index.html)
#
# The tweak itself is not copied into the repository twice: this script takes the canonical
# source/tweaks/Watusi/{package.json,tweak.js} and sultan/{source.json,index.html} and calls
# make_source.py on a temporary folder, so the deployed page can never drift from the catalog.
import json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SELF_DIR = os.path.join(ROOT, 'sultan')
TWEAK = os.path.join(ROOT, 'source', 'tweaks', 'Watusi')
OUT = os.path.join(ROOT, 'build_sultan')

for p in (os.path.join(SELF_DIR, 'source.json'), os.path.join(TWEAK, 'package.json'),
          os.path.join(TWEAK, 'tweak.js')):
    if not os.path.isfile(p):
        sys.exit('build_sultan: missing ' + p)

tmp = tempfile.mkdtemp(prefix='sultan-src-')
try:
    shutil.copy(os.path.join(SELF_DIR, 'source.json'), os.path.join(tmp, 'source.json'))
    icon = os.path.join(SELF_DIR, 'icon.png')
    if os.path.isfile(icon):
        shutil.copy(icon, os.path.join(tmp, 'icon.png'))
    os.makedirs(os.path.join(tmp, 'tweaks', 'Watusi'))
    for f in ('package.json', 'tweak.js'):
        shutil.copy(os.path.join(TWEAK, f), os.path.join(tmp, 'tweaks', 'Watusi', f))
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    subprocess.check_call([sys.executable, os.path.join(ROOT, 'tools', 'make_source.py'), tmp, '-o', OUT])
finally:
    shutil.rmtree(tmp, ignore_errors=True)

page = os.path.join(SELF_DIR, 'index.html')
if os.path.isfile(page):
    shutil.copy(page, os.path.join(OUT, 'index.html'))

repo = json.load(open(os.path.join(OUT, 'repo.json'), encoding='utf-8'))
print(f'build_sultan: source "{repo["name"]}", {len(repo["packages"])} entry — '
      + ', '.join(f'{p["name"]} {p["version"]}' for p in repo['packages']))
