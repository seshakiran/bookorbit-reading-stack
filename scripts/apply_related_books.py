#!/usr/bin/env python3
"""Prepare the Related books menu in the reviewed BookOrbit 2.7.2 plugin.

Requires an external backup directory. Only the detail menu code is changed;
settings, sidecars, progress, pairing and queues are never accessed.
"""
import argparse
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
BASE = 'b42f31ece04a58dd6416c1e7c922f8f34c6d5d885133ccad689a31c48d59c9ae'
PREVIOUS = '71a0fe7cf557755762610efac0cf1b5e2803d112fb26972927b1188b47cf4aeb'
PATCHED = '97df0db875d136946bf14865fe5ba7e2f8575bebb75df40f2d63ab2724fcc623'


def prepare(plugin, backup):
    plugin, backup = plugin.resolve(), backup.resolve()
    target = plugin / 'bookorbit_catalog_detail.lua'
    if target.is_symlink() or not target.is_file():
        raise SystemExit('Expected a regular BookOrbit detail module.')
    original = target.read_bytes()
    checksum = hashlib.sha256(original).hexdigest()
    if checksum == PATCHED:
        print('Related books menu already prepared.')
        return
    if checksum not in (BASE, PREVIOUS):
        raise SystemExit('Unsupported detail module. Preserve your current plugin.')
    if backup.exists() or backup.is_relative_to(plugin):
        raise SystemExit('Choose a new backup directory outside the plugin.')
    with tempfile.TemporaryDirectory(prefix='bookorbit-related-') as stage:
        staged = Path(stage) / target.name
        staged.write_bytes(original)
        subprocess.run(['git', 'apply', str(ROOT / 'patches' / ('bookorbit-related-books-ai.patch' if checksum == PREVIOUS else 'bookorbit-related-books.patch'))], cwd=stage, check=True)
        output = staged.read_bytes()
    if hashlib.sha256(output).hexdigest() != PATCHED:
        raise SystemExit('Unexpected patch output. No source was changed.')
    backup.mkdir(parents=True)
    shutil.copy2(target, backup / target.name)
    target.write_bytes(output)
    print('Related books menu prepared. Requires the matching Kindle Fetch bridge; not installed on a device.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plugin', type=Path)
    parser.add_argument('--backup', type=Path, required=True)
    args = parser.parse_args()
    prepare(args.plugin, args.backup)
