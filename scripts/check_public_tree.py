#!/usr/bin/env python3
"""Check public source paths and common credential shapes without printing values."""
from pathlib import Path
import re
import hashlib
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
allowed = {
    '.gitattributes', 'README.md', 'RELEASE_NOTES.md', 'LICENSE', 'THIRD_PARTY.md', 'CONTRIBUTING.md', '.gitignore',
    'CHANGELOG.md', '.github/plugin_notes.py', '.github/workflows/plugin-notes.yml', '.github/workflows/validate.yml',
    'assets/audio/marvin-reading-handoff-sample.mp3',
    'library-map/server/library-map-history.ts', 'library-map/server/library-map-history.test.ts', 'library-map/tests/restore.test.mjs',
    'patches/bookorbit-ai-interactive-isolation.patch', 'library-map/server/library-map-isolation.test.ts',
    'patches/bookorbit-related-books-ai.patch', 'scripts/apply_library_map_ai.py', 'scripts/test_library_map_ai.py',
    *('library-map/server/' + n for n in ['library-map.types.ts', 'library-map-analysis.ts', 'library-map-analysis.test.ts', 'library-map.service.ts', 'library-map.service.test.ts', 'library-map.controller.ts', 'library-map.controller.test.ts', 'library-map.module.ts']),
    'library-map/test-harness/package.json', 'library-map/test-harness/package-lock.json',
    'patches/bookorbit-related-books.patch', 'scripts/apply_related_books.py',
    'docs/LIBRARY_MAP.md', 'scripts/apply_library_map.py', 'scripts/deploy_library_map.py', 'scripts/test_library_map_integration.py',
    *('library-map/' + n for n in ['app.mjs', 'core.mjs', 'demo-catalog.mjs', 'native-adapter.mjs', 'native-adapter.d.mts', 'preview-server.mjs', 'styles.mjs', 'widget.mjs', 'widget.d.mts', 'native/LibraryMapView.vue', 'tests/core.test.mjs', 'tests/adapter.test.mjs', 'tests/server.test.mjs']),
    'docs/AUDIOBOOK_STUDIO.md', 'scripts/apply_studio.py',
    'patches/bookorbit-audiobook-studio.patch', 'patches/bookorbit-numeric-buckets.patch', 'patches/bookorbit-kindlefetch-search.patch', 'patches/bookorbit-kindlefetch-search-v2.patch', 'patches/bookorbit-kindlefetch-import-upgrade.patch', 'patches/LICENSE',
    'scripts/apply_reader_search.py', 'scripts/check_reader_search.py', 'scripts/test_reader_search.lua', 'scripts/test_reader_search_v2.lua', 'scripts/test_continuity.lua',
    *('studio/' + n for n in ['worker.py', 'produce_book.py', 'quality_check.py', 'setup.py', 'voice.py', 'test_worker.py', 'requirements.txt']),
    *('docs/' + n for n in ['SPEC.md', 'PLUGINS.md', 'VALIDATION.md']),
    *('scripts/' + n for n in ['check_public_tree.py', 'validate.py']),
    *('native/' + n for n in ['README.md', 'install.sh', 'configure.py', 'run.py',
        'manage.py', 'migrate.py', 'onboard.py', 'connect.py', 'backup.py',
        'maintenance.py', 'versions.json', 'requirements.lock.txt', '.gitignore']),
    *('cloud/' + n for n in ['README.md', 'compose.yaml', 'Caddyfile',
        'prepare.py', 'deploy.sh', 'backup.sh', '.gitignore']),
}
reviewed_audio = {'assets/audio/marvin-reading-handoff-sample.mp3': 'b7c70e14111097f5b3e791582c7e7eac46569655c9cb09bf7bf52af35fcd8664'}
patterns = [
    r'gh[pousr]_[A-Za-z0-9]{30,}', r'github_pat_[A-Za-z0-9_]{30,}',
    r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',
    r'eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}',
    r'postgres(?:ql)?://[^\s:]+:[A-Za-z0-9_!@#$%^&*+-]{16,}@',
    r'/Users/' + r'[A-Za-z0-9_.-]+/',
]
if (ROOT / '.git').exists():
    result = subprocess.run(['git', '-C', str(ROOT), 'ls-files', '-z'], capture_output=True, check=True)
    names = [n for n in result.stdout.decode().split('\0') if n]
    if not names:
        sys.exit('No tracked files; stage the reviewed release files first.')
else:
    names = [str(p.relative_to(ROOT)) for p in ROOT.rglob('*') if p.is_file()]
errors = []
for name in names:
    path = ROOT / name
    if name not in allowed:
        errors.append(f'{name}: not in public release allowlist')
        continue
    if path.is_symlink():
        errors.append(f'{name}: symlinks are not allowed')
        continue
    if name in reviewed_audio:
        data = path.read_bytes()
        if len(data) > 5_000_000 or hashlib.sha256(data).hexdigest() != reviewed_audio[name]:
            errors.append(f'{name}: public audio differs from the reviewed asset')
        continue
    content = path.read_text()
    if any(re.search(pattern, content) for pattern in patterns):
        errors.append(f'{name}: possible private value; review locally')
if errors:
    sys.exit('\n'.join(errors))
print(f'PASS: {len(names)} public files checked; no flagged paths or credential patterns.')
