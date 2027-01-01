#!/usr/bin/env python3
"""Exercise AI source integration and the actual Nest controller in a disposable tree."""
import argparse
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PIN = 'd4463fbcbf0117da7fc669faf0642a3b81da0cde'
TREES = ['server/src/common', 'server/src/modules/ai', 'server/src/modules/book', 'server/src/modules/discover',
         'server/src/modules/metadata-fetch', 'server/src/modules/metadata-preferences', 'packages/types/src']


def run(source, deps):
    spec = importlib.util.spec_from_file_location('ai_integration', ROOT / 'scripts/apply_library_map_ai.py')
    integration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(integration)
    with tempfile.TemporaryDirectory(prefix='bookorbit-ai-test-') as tmp:
        stage = Path(tmp) / 'source'
        for name in TREES:
            shutil.copytree(source / name, stage / name)
        for name in [*integration.BASES, 'server/tsconfig.json', 'server/eslint.config.mjs', 'server/.prettierrc']:
            target = stage / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(subprocess.check_output(['git', 'show', PIN + ':' + name], cwd=source))
        before = {name: (stage / name).read_bytes() for name in integration.BASES}
        outputs = integration.plan(stage)
        integration.apply(stage, outputs, Path(tmp) / 'backup')
        assert integration.plan(stage) == outputs, 'Reapplying must be identical'
        for name, data in before.items():
            assert (Path(tmp) / 'backup' / name).read_bytes() == data
        # Unknown local edits must never be overwritten.
        app = stage / 'server/src/app.module.ts'
        good = app.read_bytes()
        app.write_bytes(good + b'\n// local edit\n')
        try:
            integration.plan(stage)
        except SystemExit:
            pass
        else:
            raise AssertionError('Unknown application source was accepted')
        app.write_bytes(good)
        for path in (ROOT / 'library-map/server').glob('*.test.ts'):
            shutil.copy2(path, stage / 'server/src/modules/library-map' / path.name)
        (stage / 'node_modules').symlink_to(deps.resolve(), target_is_directory=True)
        (stage / 'package.json').write_text('{"private":true,"type":"module"}')
        (stage / 'tsconfig.json').write_text(json.dumps({'compilerOptions': {'target': 'ES2023', 'module': 'ESNext', 'moduleResolution': 'bundler', 'experimentalDecorators': True, 'emitDecoratorMetadata': True, 'esModuleInterop': True, 'skipLibCheck': True}}))
        (stage / 'vitest.config.mts').write_text('import {defineConfig} from "vitest/config"; import {resolve} from "node:path"; export default defineConfig({resolve:{alias:{"@bookorbit/types":resolve(import.meta.dirname,"packages/types/src/index.ts")}},test:{include:["server/src/modules/library-map/*.test.ts"],globals:true,maxWorkers:1}});')
        subprocess.run([str(deps / '.bin/vitest'), 'run', '--config', str(stage / 'vitest.config.mts'), '--root', str(stage), '--reporter=dot'], check=True)
        subprocess.run([str(deps / '.bin/prettier'), '--check', 'src/modules/library-map'], cwd=stage / 'server', check=True)
        subprocess.run([str(deps / '.bin/eslint'), 'src/modules/library-map'], cwd=stage / 'server', check=True)
    print('PASS: AI source guards/backups, permissions, DTOs, model orchestration, catalog verification and lint.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True, help='clean pinned upstream checkout with the reviewed sparse source trees')
    parser.add_argument('--deps', type=Path, default=ROOT / 'library-map/test-harness/node_modules')
    args = parser.parse_args()
    run(args.source.resolve(), args.deps.resolve())
