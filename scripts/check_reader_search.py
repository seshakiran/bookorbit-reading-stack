#!/usr/bin/env python3
"""Test the optional reader patch against its reviewed upstream source in /tmp."""
import argparse
import hashlib
import subprocess
import tempfile
from pathlib import Path
from urllib.request import urlopen

from apply_reader_search import BASE_SHA256, PATCHED_SHA256, PREVIOUS_SHA256, V2_BASE_SHA256, V2_PATCHED_SHA256, apply

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = 'https://raw.githubusercontent.com/bookorbit/bookorbit/c0759ea1bf6bd591f40ee0f82e7f109e480ef264/koreader-plugin/bookorbit.koplugin/bookorbit_catalog.lua'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--catalog', type=Path, help='use a local unmodified catalog instead of downloading the pinned source')
parser.add_argument('--lua', default='lua5.1')
args = parser.parse_args()
if args.catalog:
    original = args.catalog.read_bytes()
else:
    with urlopen(UPSTREAM, timeout=30) as response:
        original = response.read()
assert hashlib.sha256(original).hexdigest() == BASE_SHA256, 'Upstream fixture differs from the reviewed source'
with tempfile.TemporaryDirectory(prefix='bookorbit-reader-search-') as tmp:
    catalog = Path(tmp) / 'bookorbit_catalog.lua'
    catalog.write_bytes(original)
    apply(Path(tmp))
    patched = catalog.read_bytes()
    assert hashlib.sha256(patched).hexdigest() == PATCHED_SHA256
    apply(Path(tmp))
    assert catalog.read_bytes() == patched, 'Reapplying changed the catalog'
    subprocess.run([args.lua, str(ROOT / 'scripts/test_reader_search.lua'), str(catalog)], check=True)
    subprocess.run(['git','apply','--reverse',str(ROOT/'patches/bookorbit-kindlefetch-import-upgrade.patch')],cwd=tmp,check=True)
    assert hashlib.sha256(catalog.read_bytes()).hexdigest()==PREVIOUS_SHA256
    apply(Path(tmp))
    assert catalog.read_bytes()==patched, 'Upgrading the previous patch produced different bytes'
    catalog.write_bytes(original + b'\n-- another local modification\n')
    try:
        apply(Path(tmp))
    except SystemExit:
        pass
    else:
        raise AssertionError('Modified upstream source was not rejected')
    assert catalog.read_bytes() == original + b'\n-- another local modification\n'
print('PASS: reader patch applies to reviewed upstream, is idempotent, and refuses unknown versions')

# The released 2.0.0 plugin uses a native text-entry panel instead of InputDialog.
V2_UPSTREAM = 'https://raw.githubusercontent.com/bookorbit/bookorbit/c59dd0118fd0d5d0ecbd716d1d7fde2c97f8e2ea/koreader-plugin/bookorbit.koplugin/bookorbit_catalog.lua'
with urlopen(V2_UPSTREAM, timeout=30) as response:
    v2_original = response.read()
assert hashlib.sha256(v2_original).hexdigest() == V2_BASE_SHA256
with tempfile.TemporaryDirectory(prefix='bookorbit-reader-v2-') as tmp:
    catalog = Path(tmp) / 'bookorbit_catalog.lua'
    catalog.write_bytes(v2_original)
    apply(Path(tmp))
    patched = catalog.read_bytes()
    assert hashlib.sha256(patched).hexdigest() == V2_PATCHED_SHA256
    apply(Path(tmp))
    assert catalog.read_bytes() == patched
    subprocess.run([args.lua, str(ROOT / 'scripts/test_reader_search_v2.lua'), str(catalog)], check=True)
    catalog.write_bytes(v2_original + b'\n-- another local modification\n')
    try:
        apply(Path(tmp))
    except SystemExit:
        pass
    else:
        raise AssertionError('Modified 2.0 source was not rejected')
print('PASS: plugin 2.0.0 patch applies, is idempotent, and refuses modified source')

import apply_reader_search as spec

for version, revision, main_in, main_out, catalog_in, catalog_out in [
    ('2.6.1', 'c79c0a58346e229905ce894886e9cfe1333302fc',
     spec.V261_MAIN_SHA256, spec.V261_MAIN_PATCHED_SHA256, spec.V261_BASE_SHA256, spec.V261_PATCHED_SHA256),
    ('2.7.0', 'd4463fbcbf0117da7fc669faf0642a3b81da0cde',
     spec.V270_MAIN_SHA256, spec.V270_MAIN_PATCHED_SHA256, spec.V270_BASE_SHA256, spec.V270_PATCHED_SHA256),
]:
    root = f'https://raw.githubusercontent.com/bookorbit/bookorbit/{revision}/koreader-plugin/bookorbit.koplugin/'
    fixture = {}
    for name, expected in [('main.lua', main_in), ('bookorbit_catalog.lua', catalog_in)]:
        with urlopen(root + name, timeout=30) as response:
            fixture[name] = response.read()
        assert hashlib.sha256(fixture[name]).hexdigest() == expected
    with tempfile.TemporaryDirectory(prefix='bookorbit-reader-fixture-') as tmp:
        plugin = Path(tmp)
        for name, data in fixture.items(): (plugin / name).write_bytes(data)
        main = plugin / 'main.lua'
        main.write_bytes(fixture['main.lua'] + b'\n-- local edit\n')
        try:
            apply(plugin)
        except SystemExit:
            pass
        else:
            raise AssertionError('Modified main.lua was accepted')
        assert (plugin / 'bookorbit_catalog.lua').read_bytes() == fixture['bookorbit_catalog.lua']
        main.write_bytes(fixture['main.lua'])
        apply(plugin)
        for name, expected in [('main.lua', main_out), ('bookorbit_catalog.lua', catalog_out)]:
            assert hashlib.sha256((plugin / name).read_bytes()).hexdigest() == expected
        applied = {p.name: p.read_bytes() for p in plugin.iterdir()}
        apply(plugin)
        assert applied == {p.name: p.read_bytes() for p in plugin.iterdir()}
        subprocess.run([args.lua, str(ROOT / 'scripts/test_reader_search_v2.lua'), str(plugin / 'bookorbit_catalog.lua')], check=True)
        # Recover the already-restored catalog whose version was not bumped yet.
        main.write_bytes(fixture['main.lua'])
        apply(plugin)
        assert hashlib.sha256(main.read_bytes()).hexdigest() == main_out
    print(f'PASS: {version} search restoration, version bump, idempotency, partial upgrade and modified-main refusal')

# Exercise the full reader patch, including its local-only edition lookup.
with tempfile.TemporaryDirectory(prefix='bookorbit-home-') as tmp:
    folder = Path(tmp)/'koreader-plugin/bookorbit.koplugin'
    folder.mkdir(parents=True)
    for name in ('main.lua','bookorbit_catalog.lua','bookorbit_catalog_detail.lua','bookorbit_board_data.lua'):
        with urlopen('https://raw.githubusercontent.com/bookorbit/bookorbit/d4463fbcbf0117da7fc669faf0642a3b81da0cde/koreader-plugin/bookorbit.koplugin/'+name, timeout=30) as response:
            (folder/name).write_bytes(response.read())
    subprocess.run(['git','apply','--include=koreader-plugin/bookorbit.koplugin/*',str(ROOT/'patches/bookorbit-audiobook-studio.patch')],cwd=tmp,check=True)
    subprocess.run([args.lua,str(ROOT/'scripts/test_continuity.lua'),str(folder)],check=True)
