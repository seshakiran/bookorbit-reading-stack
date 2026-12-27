#!/usr/bin/env python3
"""Apply the optional Kindle Fetch search bridge to BookOrbit's reader plugin.

Accept a bookorbit.koplugin directory or the pinned BookOrbit source checkout.
Reviewed 1.5.5, 2.0.0 and 2.6.1 catalog files are supported; settings are never touched.
"""
import argparse
import hashlib
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
BASE_SHA256 = 'c15250c6481652334b81d780fc49d40346260555cb036df25e92822a8a4661c4'
# Filled from the reviewed patch; verifies idempotency as well as output bytes.
PREVIOUS_SHA256 = '2849b9b3c78ca3f8f3e08aab1eb69f6a5b9962fdb493bca49a4d33d524d05509'
PATCHED_SHA256 = 'dc3e2b0dbbf0c61cd6867c7b261b5f425db1293fbc07c12fff6fbb444dca5193'

V2_BASE_SHA256 = '49852700f7e946c169b202782471624c0ae1946744b5a5b24588e9dbab4bd986'
V2_PATCHED_SHA256 = 'cd63083c55c6823e9afbdf1649915263ee069486a88438583e798f1d2acfa54e'


V261_BASE_SHA256 = '0780a6f179b626f7af402616ec2240d9b93a71453317003bf65db17ba8f885aa'
V261_PATCHED_SHA256 = '71dc220f439b0d577c78ca322f568e99a2d3499e50778da79322ce4656a7ab5c'
V261_MAIN_SHA256 = '904dc753a5da4bee91593f96e2aa23bd255aa41ad2571fd57609371d9992e103'
V261_MAIN_PATCHED_SHA256 = '1d7be50d203146dba8bb4b9dfbcc4d11fd17f189b642bf1502a653d38a5e06b0'
LOCAL_VERSION = '2.6.2-local-kindlefetch'


def apply_v261(plugin: Path):
    catalog, main = plugin / 'bookorbit_catalog.lua', plugin / 'main.lua'
    original = catalog.read_bytes()
    main_bytes = main.read_bytes() if main.is_file() else b''
    if hashlib.sha256(main_bytes).hexdigest() not in (V261_MAIN_SHA256, V261_MAIN_PATCHED_SHA256):
        raise SystemExit('Unsupported or modified main.lua; preserve your current files.')
    # Prepare and verify both outputs before changing the installed source.
    with tempfile.TemporaryDirectory(prefix='reader-search-') as tmp:
        staged = Path(tmp) / catalog.name
        staged.write_bytes(original)
        if hashlib.sha256(original).hexdigest() == V261_BASE_SHA256:
            subprocess.run(['git', 'apply', str(ROOT / 'patches/bookorbit-kindlefetch-search-v2.patch')], cwd=tmp, check=True)
        patched = staged.read_bytes()
    new_main = main_bytes.replace(b'local PLUGIN_VERSION = "2.6.1"',
                                  f'local PLUGIN_VERSION = "{LOCAL_VERSION}"'.encode())
    if (hashlib.sha256(patched).hexdigest() != V261_PATCHED_SHA256 or
            hashlib.sha256(new_main).hexdigest() != V261_MAIN_PATCHED_SHA256):
        raise SystemExit('Unexpected patched output; source was not changed.')
    if patched != original:
        catalog.write_bytes(patched)
    if new_main != main_bytes:
        main.write_bytes(new_main)
    print(f'Reader search bridge ready: {LOCAL_VERSION}. Check for update from KOReader.')


def apply(source: Path):
    source = source.resolve()
    plugin = source if (source / 'bookorbit_catalog.lua').is_file() else source / 'koreader-plugin' / 'bookorbit.koplugin'
    catalog = plugin / 'bookorbit_catalog.lua'
    if not catalog.is_file():
        raise SystemExit('BookOrbit reader plugin not found at this path.')
    digest = hashlib.sha256(catalog.read_bytes()).hexdigest()
    if digest in (V261_BASE_SHA256, V261_PATCHED_SHA256):
        apply_v261(plugin)
        return
    if digest in (PATCHED_SHA256, V2_PATCHED_SHA256):
        print('Reader search bridge already applied.')
        return
    if digest not in (BASE_SHA256, PREVIOUS_SHA256, V2_BASE_SHA256):
        raise SystemExit('Unsupported or modified catalog. This patch requires a reviewed BookOrbit plugin 1.5.5, 2.0.0 or 2.6.1; preserve your current files.')
    patch_name = 'bookorbit-kindlefetch-import-upgrade.patch' if digest == PREVIOUS_SHA256 else 'bookorbit-kindlefetch-search.patch'
    if digest == V2_BASE_SHA256:
        patch_name = 'bookorbit-kindlefetch-search-v2.patch'
    expected = V2_PATCHED_SHA256 if digest == V2_BASE_SHA256 else PATCHED_SHA256
    patch = ROOT / 'patches' / patch_name
    command = ['git', 'apply']
    subprocess.run(command + ['--check', str(patch)], cwd=plugin, check=True)
    subprocess.run(command + [str(patch)], cwd=plugin, check=True)
    if hashlib.sha256(catalog.read_bytes()).hexdigest() != expected:
        raise SystemExit('Unexpected patched file hash; do not deploy it.')
    print('Reader search bridge applied. Install Kindle Fetch 0.10.0+ and restart KOReader.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    apply(parser.parse_args().source)
