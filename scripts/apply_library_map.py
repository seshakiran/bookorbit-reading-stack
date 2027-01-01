#!/usr/bin/env python3
"""Prepare the Library Map frontend in a reviewed BookOrbit source checkout.

Default mode checks only. --apply requires a new backup directory. This helper
never installs dependencies, builds, starts services, or accesses reading data.
"""
import argparse
import hashlib
from pathlib import Path
import shutil
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PIN = 'd4463fbcbf0117da7fc669faf0642a3b81da0cde'
REVIEWED = {
    'client/src/router/index.ts': ('afb7f36bb196ca6f042fb686e3916fa0376f9c25c648b60210d0d3729a1e7d6a', 'ff9d7100ef3f8fc81273813559a5a681fdeb71ed21033ba6b3365dfb40d42b1f'),
    'client/src/composables/useSidebarNav.ts': ('197bb2178ff5ea6e4c9773bb0b8da7750620dd6b32efc0405949e733f41bfa43', '29d34ac970ea8a162293b0ceb070ed8e18f278d6a8d96ff994a228bd87470c7c'),
    'client/src/locales/en.json': ('2b59f2e4eac0fd3ac3923b3e012c018283a357e0fdb67b76e6fe2d777b6408ed', '8131ad973ce50555f91a5ea3a97cb5d76d4da26c80a4d0d7caafe3b06d4b022e'),
}
PAYLOAD = ['core.mjs', 'styles.mjs', 'widget.mjs', 'widget.d.mts', 'native-adapter.mjs', 'native-adapter.d.mts']


PREVIOUS_PAYLOAD = {'core.mjs': '9f9d0ced9bb66e2fefd769041a0128295caa64675899dc6202a85ac837346611', 'styles.mjs': '6a9335e8ce78d1c49fd8c47834a807741d5a7a93ae522d4bf62847b8c9f0dd30', 'widget.mjs': 'f96e7d847ca25e4fc6bc56e6c5ff07dcb784a800bf4aa343b22902a37699bc45', 'widget.d.mts': 'fe6f3831e37ebac35bfa32b3ff62f96c17ce7fc78215beeb38f08a62e54eaaec', 'native-adapter.mjs': '97b0768b87a8b2647090893b9b53e6bfcd857617654e3b41bdf107a8077a2352', 'native-adapter.d.mts': '48cb3b80fd460b765b660ca681241fcf0425aa0cbe111eee40bb7930675def74', 'LibraryMapView.vue': '61ecbfe550cde033b7faaf6ee8dc047bd89e864ef89f7aa9209d07f0c13fad80'}

PREVIOUS_PREVIEW = {'core.mjs': '2ebe758928c67490f8f3288df90050cef617e3385ea8c861dfd654224cbae9d5', 'styles.mjs': '73262c17cf7a1a3094a798440b5af13131f8e01328b8ab3f931a12d16b9200d0', 'widget.mjs': '75d8d76a815072648f537cb85968fedb0438208b57ccfe1f1cd0078658ac956d', 'widget.d.mts': 'b06808c1341b809f56e14e3d9c3ec1ca153ae74e6d26c38e6aaf967d1049c249', 'native-adapter.mjs': '1bf65c2da5b82ab44a05fe4f6562050daf9f3960361fdfb7dc17f52acd0c3b61', 'native-adapter.d.mts': '3d35270c0efe21ece9534a5d5bc44f06cb583fb9ff7b1b2e34bf1e7ad83b8402', 'LibraryMapView.vue': '57eb9720c59ad26dd3eb2a334fffc711bd766f3043f80374199ba3f61b9caab7'}

def digest(data):
    return hashlib.sha256(data).hexdigest()


def replace_once(text, anchor, replacement):
    if text.count(anchor) != 1:
        raise SystemExit('Expected one integration anchor; source was not changed.')
    return text.replace(anchor, replacement, 1)


def transform(name, text):
    if name.endswith('router/index.ts'):
        anchor = "      {\n        path: '/book/:bookId',"
        addition = """      {
        path: '/library-map',
        name: 'library-map',
        component: () => import('@/features/library-map/LibraryMapView.vue'),
        meta: { title: () => t('components.sidebar.libraryMap') },
      },
"""
        return replace_once(text, anchor, addition + anchor)
    if name.endswith('useSidebarNav.ts'):
        anchor = "  {\n    id: 'discover',"
        addition = """  {
    id: 'library-map',
    labelKey: 'components.sidebar.libraryMap',
    icon: Compass,
    zone: 'browse',
    to: { name: 'library-map' },
    isActive: (route) => route.name === 'library-map',
  },
"""
        return replace_once(text, anchor, addition + anchor)
    if name.endswith('en.json'):
        anchor = '    "sidebar": {\n      "dashboard": "Dashboard",\n'
        return replace_once(text, anchor, anchor + '      "libraryMap": "Library Map",\n')
    raise SystemExit('Unsupported integration file.')


def safe_path(source, name):
    path = source / name
    if not path.resolve().is_relative_to(source):
        raise SystemExit('Refusing a path outside the source checkout.')
    for parent in [path, *path.parents]:
        if parent == source:
            break
        if parent.is_symlink():
            raise SystemExit('Refusing a symlink in an integration path.')
    return path


def plan(source):
    source = source.resolve()
    outputs = {}
    for name, (original, patched) in REVIEWED.items():
        path = safe_path(source, name)
        if not path.is_file():
            raise SystemExit(f'Reviewed source file missing: {name}')
        data = path.read_bytes()
        checksum = digest(data)
        if checksum == original:
            output = transform(name, data.decode()).encode()
            if digest(output) != patched:
                raise SystemExit(f'Unexpected integration output: {name}')
        elif checksum == patched:
            output = data
        else:
            raise SystemExit(f'Unsupported or modified source: {name}. Keep your existing files.')
        outputs[name] = output
    for name in PAYLOAD + ['LibraryMapView.vue']:
        payload = ROOT / 'library-map' / ('native/LibraryMapView.vue' if name.endswith('.vue') else name)
        target = f'client/src/features/library-map/{name}'
        path = safe_path(source, target)
        data = payload.read_bytes()
        if path.exists() and (not path.is_file() or (path.read_bytes() != data and digest(path.read_bytes()) not in (PREVIOUS_PAYLOAD.get(name), PREVIOUS_PREVIEW.get(name)))):
            raise SystemExit(f'Existing Library Map source differs: {target}')
        outputs[target] = data
    return outputs


def apply(source, outputs, backup):
    source = source.resolve()
    backup = backup.resolve()
    if backup.exists() or backup.is_relative_to(source):
        raise SystemExit('Choose a new backup directory outside the source checkout.')
    before = {name: (source / name).read_bytes() if (source / name).exists() else None for name in outputs}
    backup.mkdir(parents=True)
    for name, data in before.items():
        if data is not None:
            path = backup / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    (backup / 'created-files.txt').write_text('\n'.join(name for name, data in before.items() if data is None) + '\n')
    try:
        for name, data in outputs.items():
            path = safe_path(source, name)
            if before[name] == data:
                continue
            path.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
                stream.write(data)
                staged = Path(stream.name)
            shutil.copymode(path, staged) if path.exists() else staged.chmod(0o644)
            staged.replace(path)
    except BaseException:
        for name, data in before.items():
            path = source / name
            if data is None:
                path.unlink(missing_ok=True)
            else:
                path.write_bytes(data)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--backup', type=Path)
    args = parser.parse_args()
    outputs = plan(args.source)
    if args.apply:
        if args.backup is None:
            parser.error('--apply requires --backup pointing to a new directory outside the source checkout')
        apply(args.source, outputs, args.backup)
        print('Library Map source prepared with backup. No build, deployment or reading-data changes performed.')
    else:
        print(f'PASS: {len(outputs)} frontend files ready for reviewed BookOrbit {PIN[:12]}. Check only; no files changed.')


if __name__ == '__main__':
    main()
