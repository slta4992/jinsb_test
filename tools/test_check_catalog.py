#!/usr/bin/env python3
# test_check_catalog.py - every rule in check_catalog.py has a tree that breaks it.
#
#   python3 tools/test_check_catalog.py
#
# The guard is only worth something if it still bites. Each test builds a small tree of its own, breaks
# exactly one rule, runs the guard on it and expects a failure that names that rule. Nothing here touches
# the repository tree and nothing needs the network.
#
# The old name that DLEasy replaces must not appear literally anywhere, this file included, so the tests
# assemble that token at run time the same way the guard does.
import json, os, shutil, subprocess, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHECK = os.path.join(ROOT, 'tools', 'check_catalog.py')
MAKE = os.path.join(ROOT, 'tools', 'make_source.py')
LEGACY = 'DL' + 'iPA'

CATALOG = {
    'keep_existing': ['Alpha'],
    'tweaks': [{
        'id': 'org.jinsb.beta',
        'title': 'Beta',
        'enabled': False,
        'supports_per_app_sheet': True,
    }],
}

PACKAGE = {
    'id': 'org.jinsb.beta',
    'name': 'Beta',
    'version': '1.0',
    'author': 'test',
    'description': 'a catalog entry the tests can break',
    'section': 'Apps',
    'prefs': [{'key': 'enabled', 'title': 'Enabled', 'kind': 'switch', 'default': False}],
    'filter_targets': ['com.example.beta'],
    'marker': 'BetaCore',
    'code_shipped': False,
}

SCRIPT = '''// Beta - the shape every catalog entry has: a guard, and nothing installed while it is off.
const LABEL = "Beta";
const MARKER = "BetaCore";

function availabilityStatus(dylibPresent, hasEntitlement) {
  if (!dylibPresent || !hasEntitlement) return "Unavailable";
  return "";
}

function status() {
  return availabilityStatus(!!cls(MARKER), true) || "Ready";
}

onSwitch(on => { log(LABEL + ": " + status()); });
'''


class CatalogRuleTest(unittest.TestCase):
    """One temporary tree per test, built from the project's own tools."""

    def setUp(self):
        self.root = tempfile.mkdtemp(prefix='catalog-rules-')
        self.addCleanup(shutil.rmtree, self.root, True)

    def build(self, catalog=None, package=None, script=None, native=('Alpha',), built=None, extra=None):
        catalog = CATALOG if catalog is None else catalog
        package = PACKAGE if package is None else package
        # the package lives in a folder named after the entry title, so a test can rename the package
        # inside it without also moving the folder
        titles = [t.get('title') for t in catalog.get('tweaks', []) if t.get('title')]
        title = titles[0] if titles else (package.get('name') or 'Beta')

        os.makedirs(os.path.join(self.root, 'jinsb', 'Tweaks'), exist_ok=True)
        for name in native:
            os.makedirs(os.path.join(self.root, 'jinsb', 'Tweaks', name), exist_ok=True)

        source = os.path.join(self.root, 'source')
        tweak = os.path.join(source, 'tweaks', title)
        os.makedirs(tweak, exist_ok=True)
        self.write(os.path.join(source, 'source.json'), json.dumps({'name': 'fixture'}))
        self.write(os.path.join(tweak, 'package.json'), json.dumps(package, indent=1))
        self.write(os.path.join(tweak, 'tweak.js'), SCRIPT if script is None else script)
        self.write(os.path.join(self.root, 'tweak_catalog.json'), json.dumps(catalog, indent=1))

        out = os.path.join(self.root, 'jinsb', 'default_source.json')
        if built is None:
            run = subprocess.run([sys.executable, MAKE, source, '--inline', out],
                                 capture_output=True, text=True)
            self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
        else:
            self.write(out, json.dumps(built, indent=1))

        for path, text in (extra or {}).items():
            self.write(os.path.join(self.root, path), text)

    def write(self, path, text):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as handle:
            handle.write(text)

    def check(self):
        run = subprocess.run([sys.executable, CHECK, self.root], capture_output=True, text=True)
        return run.returncode, run.stdout + run.stderr

    def assertRejected(self, needle):
        code, output = self.check()
        self.assertEqual(code, 1, f'the guard accepted a broken tree\n{output}')
        self.assertIn(needle, output)
        self.assertNotIn('check_catalog: PASS', output)
        return output

    # --- the tree the guard is supposed to accept -------------------------------------------------

    def test_clean_tree_passes(self):
        self.build()
        code, output = self.check()
        self.assertEqual(code, 0, output)
        self.assertIn('check_catalog: PASS', output)
        self.assertIn('keep_existing: 1', output)
        self.assertIn('tweaks: 1 guarded catalog entries', output)

    def test_guard_names_the_root_it_checked(self):
        self.build(native=('Alpha',))
        code, output = self.check()
        self.assertEqual(code, 0, output)
        # a tree with no native folder at all must fail, so this proves the root argument is used
        other = tempfile.mkdtemp(prefix='catalog-empty-')
        self.addCleanup(shutil.rmtree, other, True)
        run = subprocess.run([sys.executable, CHECK, other], capture_output=True, text=True)
        self.assertNotEqual(run.returncode, 0)

    # --- keep_existing ---------------------------------------------------------------------------

    def test_keep_existing_tweak_missing_from_the_app(self):
        self.build(native=('Ghost',))
        self.assertRejected('keep_existing "Alpha": no jinsb/Tweaks/Alpha in the app')

    def test_keep_existing_empty(self):
        self.build(catalog={**CATALOG, 'keep_existing': []})
        self.assertRejected('"keep_existing" is missing')

    # --- catalog entries -------------------------------------------------------------------------

    def test_enabled_must_be_false(self):
        catalog = {**CATALOG, 'tweaks': [{**CATALOG['tweaks'][0], 'enabled': True}]}
        self.build(catalog=catalog)
        self.assertRejected('"enabled" must be false')

    def test_per_app_sheet_must_be_offered(self):
        catalog = {**CATALOG, 'tweaks': [{**CATALOG['tweaks'][0], 'supports_per_app_sheet': False}]}
        self.build(catalog=catalog)
        self.assertRejected('"supports_per_app_sheet" must be true')

    def test_duplicate_id(self):
        entry = CATALOG['tweaks'][0]
        self.build(catalog={**CATALOG, 'tweaks': [entry, dict(entry)]})
        self.assertRejected('is used twice')

    # --- the package behind the entry -------------------------------------------------------------

    def test_package_id_stays_in_our_space(self):
        self.build(package={**PACKAGE, 'id': 'com.example.beta'})
        self.assertRejected('is outside the org.jinsb. space')

    def test_package_name_matches_the_entry_title(self):
        self.build(package={**PACKAGE, 'name': 'Gamma'})
        self.assertRejected('package.json name is "Gamma"')

    def test_enabled_pref_is_a_switch_that_starts_off(self):
        package = {**PACKAGE, 'prefs': [{'key': 'enabled', 'title': 'Enabled', 'kind': 'switch', 'default': True}]}
        self.build(package=package)
        self.assertRejected('needs a switch "enabled" that defaults to false')

        package = {**PACKAGE, 'prefs': [{'key': 'enabled', 'title': 'Enabled', 'kind': 'text', 'default': ''}]}
        self.build(package=package)
        self.assertRejected('needs a switch "enabled" that defaults to false')

    # --- the apps a package covers, and the code it says it has ----------------------------------

    def test_per_app_offer_needs_targets(self):
        package = {k: v for k, v in PACKAGE.items() if k != 'filter_targets'}
        self.build(package=package)
        self.assertRejected('offered per app but package.json has no "filter_targets"')

    def test_targets_are_bundle_ids(self):
        built = {'name': 'fixture', 'packages': [{'name': 'Beta'}]}      # make_source refuses these first
        for bad in ('com/example', 3, '', []):
            with self.subTest(bad=bad):
                self.build(package={**PACKAGE, 'filter_targets': bad}, built=built)
                self.assertRejected('"filter_targets"')

    def test_star_covers_every_app(self):
        self.build(package={**PACKAGE, 'filter_targets': ['*']})
        code, output = self.check()
        self.assertEqual(code, 0, output)

    def test_catalog_and_package_agree_on_targets(self):
        catalog = {**CATALOG, 'tweaks': [{**CATALOG['tweaks'][0], 'filter_targets': ['com.example.other']}]}
        self.build(catalog=catalog)
        self.assertRejected('disagree on "filter_targets"')

    def test_marker_is_a_class_name(self):
        self.build(package={**PACKAGE, 'marker': 'Beta Core'},
                   built={'name': 'fixture', 'packages': [{'name': 'Beta'}]})
        self.assertRejected('"marker" is a class name')

    def test_missing_code_says_what_is_missing(self):
        self.build(package={**PACKAGE, 'code_shipped': False, 'marker': ''},
                   built={'name': 'fixture', 'packages': [{'name': 'Beta'}]})
        self.assertRejected('"code_shipped" is false but no "marker"')

    # --- the guard inside the script ---------------------------------------------------------------

    def test_script_keeps_its_guard(self):
        for part, replacement in (('availabilityStatus', 'avail'),
                                  ('onSwitch', 'onChange'),
                                  ('Unavailable', 'Nope'),
                                  ('MARKER', 'MK')):
            with self.subTest(part=part):
                self.build(script=SCRIPT.replace(part, replacement))
                self.assertRejected(f'tweak.js has no {part}')

    def test_script_never_resprings(self):
        self.build(script=SCRIPT + '\nrespring();\n')
        self.assertRejected('must not respring')

    def test_script_has_no_external_link(self):
        for link in ('https://example.com/x.js', 'ftp://example.com/x', 'www.example.com'):
            with self.subTest(link=link):
                self.build(script=SCRIPT + f'\n// see {link}\n')
                self.assertRejected('external link')

    # --- the built file the app reads -------------------------------------------------------------

    def test_entry_missing_from_the_built_source(self):
        self.build(built={'name': 'fixture', 'packages': []})
        self.assertRejected('not in jinsb/default_source.json')

    # --- the name DLEasy replaces ------------------------------------------------------------------

    def test_old_name_cannot_come_back(self):
        for path in ('source/tweaks/Beta/notes.json', 'jinsb/legacy.json', 'tweak_sources/x.txt'):
            with self.subTest(path=path):
                self.build(extra={path: json.dumps({'title': LEGACY})})
                self.assertRejected('still mentions the replaced name')

    def test_old_name_in_notes_is_allowed(self):
        self.build(extra={'docs/notes.md': f'the name {LEGACY} was the old one'})
        code, output = self.check()
        self.assertEqual(code, 0, output)


if __name__ == '__main__':
    unittest.main(verbosity=2)
