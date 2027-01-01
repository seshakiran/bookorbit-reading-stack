#!/usr/bin/env python3
"""Build and activate only Library Map's static website on a native Mac install.

Requires a prior private native database backup. Never restarts services, changes
backend code, migrates a database, or invokes a sync or job endpoint.
"""
import argparse
from datetime import datetime
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
NODE = Path('/opt/homebrew/opt/node@24/bin/node')
PG_BIN = Path('/opt/homebrew/opt/postgresql@18/bin')


def sha(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(block)
    return value.hexdigest()


def tree(path):
    return {str(p.relative_to(path)): sha(p) for p in sorted(path.rglob('*')) if p.is_file()}


def save(path, value):
    path.write_text(json.dumps(value, indent=2) + '\n')
    path.chmod(0o600)


def run(command, cwd, log, env=None):
    with log.open('w') as output:
        result = subprocess.run([str(x) for x in command], cwd=cwd, env=env,
                                stdout=output, stderr=subprocess.STDOUT)
    if result.returncode:
        raise RuntimeError(f'{log.name} failed ({result.returncode}); inspect the private log. Production website was not switched.')


def binary(client, package, name=None):
    folder = client / 'node_modules' / package
    item = json.loads((folder / 'package.json').read_text())['bin']
    relative = item if isinstance(item, str) else item[name or package]
    return folder / relative


def dependencies(source, destination):
    destination.mkdir()
    for entry in source.iterdir():
        if entry.name.startswith('.') and entry.name not in {'.bin', '.pnpm'}:
            continue
        (destination / entry.name).symlink_to(entry.resolve(), target_is_directory=entry.is_dir())


def listener():
    result = subprocess.run(['/usr/sbin/lsof', '-t', '-nP', '-iTCP:3000', '-sTCP:LISTEN'],
                            capture_output=True, text=True, check=True)
    return sorted(set(result.stdout.split()))


def reading_state(native):
    env = os.environ.copy()
    env['PGPASSWORD'] = json.loads((native / 'config/postgres.json').read_text())['PGPASSWORD']
    env['PGOPTIONS'] = '-c default_transaction_read_only=on'
    command = [str(PG_BIN / 'psql'), '-X', '-q', '-At', '-h', '127.0.0.1', '-p', '54329',
               '-U', 'bookorbit', '-d', 'bookorbit', '-v', 'ON_ERROR_STOP=1', '-c']
    sql = "SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename ~ '(progress|annotation|highlight|bookmark|reading_history|reading_session|user_book|koreader|outbox|lifecycle|jobs)' ORDER BY tablename"
    tables = subprocess.check_output(command + [sql], env=env, text=True).splitlines()
    if not any('progress' in name for name in tables) or not any('annotation' in name for name in tables):
        raise RuntimeError('Expected reading tables were not found; stop before switching the website.')
    result = {}
    for name in tables:
        if not name.replace('_', '').isalnum():
            raise RuntimeError('Unexpected table identifier.')
        sql = f'COPY (SELECT row_to_json(t)::text FROM public."{name}" t ORDER BY 1) TO STDOUT'
        digest = hashlib.sha256()
        rows = 0
        with subprocess.Popen(command + [sql], env=env, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE) as process:
            for block in iter(lambda: process.stdout.read(64 * 1024), b''):
                digest.update(block)
                rows += block.count(b'\n')
            error = process.stderr.read()
            if process.wait():
                raise RuntimeError(f'Read-only snapshot failed for {name}; no reading data changed.')
        result[name] = {'sha256': digest.hexdigest(), 'rows': rows}
    return result


def unchanged_parts(native):
    source = native / 'sources/bookorbit'
    return {'backend': tree(source / 'server/dist'), 'reader_plugin': tree(source / 'koreader-plugin'),
            'config': tree(native / 'config'), 'listener': listener()}


def verify_database_backup(backup):
    record = json.loads((backup / 'database-backup.json').read_text())
    archive = Path(record['file'])
    if not archive.is_file() or sha(archive) != record['sha256']:
        raise RuntimeError('Private database backup is missing or changed.')
    with tarfile.open(archive) as bundle:
        if not any(name.endswith('bookorbit.dump') for name in bundle.getnames()):
            raise RuntimeError('Backup does not contain the BookOrbit database dump.')


def prepare(native, release, backup):
    source = native / 'sources/bookorbit'
    public = source / 'server/public'
    verify_database_backup(backup)
    if release.exists() or not public.is_symlink():
        raise RuntimeError('Use a new release directory and the reviewed static-directory symlink layout.')
    if not NODE.is_file():
        raise RuntimeError('Native Node 24 is unavailable.')
    release.mkdir(parents=True, mode=0o700)
    before = unchanged_parts(native)
    save(release / 'preserve-before.json', before)
    with tarfile.open(backup / 'frontend-before.tar.gz', 'w:gz') as bundle:
        bundle.add(public.resolve(), arcname='public')
    save(backup / 'frontend-before.json', {'link': os.readlink(public), 'sha256': tree(public.resolve())})
    build = release / 'source'
    build.mkdir()
    ignored = shutil.ignore_patterns('node_modules', '.git', 'dist', '.cache', '.vite', 'coverage', '*.tsbuildinfo')
    for name in ['client', 'packages', 'scripts']:
        shutil.copytree(source / name, build / name, ignore=ignored, symlinks=True)
    for path in source.iterdir():
        if path.is_file() and path.suffix in {'.json', '.yaml', '.yml', '.js', '.mjs', '.ts'}:
            shutil.copy2(path, build / path.name)
    for relative in ['node_modules', 'client/node_modules', 'packages/types/node_modules']:
        if (source / relative).is_dir():
            dependencies(source / relative, build / relative)
    spec = importlib.util.spec_from_file_location('apply_library_map', ROOT / 'scripts/apply_library_map.py')
    integration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(integration)
    outputs = integration.plan(build)
    integration.apply(build, outputs, backup / 'integration-source')
    client = build / 'client'
    env = os.environ.copy()
    env['PATH'] = str(NODE.parent) + ':' + env.get('PATH', '')
    run([NODE, binary(client, 'prettier'), '--write', 'src/features/library-map',
         'src/router/index.ts', 'src/composables/useSidebarNav.ts'], client, release / 'format.log', env)
    run([NODE, binary(client, 'eslint'), 'src/features/library-map/LibraryMapView.vue',
         'src/features/library-map/widget.d.mts', 'src/features/library-map/native-adapter.d.mts',
         'src/router/index.ts', 'src/composables/useSidebarNav.ts'], client, release / 'lint.log', env)
    run([NODE, '--max-old-space-size=8192', binary(client, 'vue-tsc'), '--noEmit',
         '--incremental', 'false', '-p', 'tsconfig.app.json'], client, release / 'typecheck.log', env)
    run([NODE, binary(client, 'vite'), 'build'], client, release / 'build.log', env)
    dist = client / 'dist'
    if not (dist / 'index.html').is_file() or not list((dist / 'assets').glob('LibraryMapView-*.js')):
        raise RuntimeError('The build is missing the Library Map route.')
    # Retain old hashed assets for already-open tabs while their new app shell loads.
    old_assets = public.resolve() / 'assets'
    if old_assets.is_dir():
        for path in old_assets.rglob('*'):
            target = dist / 'assets' / path.relative_to(old_assets)
            if path.is_file() and not target.exists():
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(path, target)
    if unchanged_parts(native) != before:
        raise RuntimeError('Backend, reader code, configuration or listener changed during preparation; stop for review.')
    save(release / 'prepared.json', {'native': str(native), 'backup': str(backup),
         'public_link': os.readlink(public), 'dist': str(dist), 'files': tree(dist),
         'reading': reading_state(native), 'prepared_at': datetime.now().isoformat()})
    print('PREPARED: full frontend build, typecheck and targeted lint passed; production website unchanged.', flush=True)


def activate(native, release, backup):
    record = json.loads((release / 'prepared.json').read_text())
    source = native / 'sources/bookorbit'
    public = source / 'server/public'
    dist = Path(record['dist'])
    verify_database_backup(backup)
    if str(native) != record['native'] or str(backup) != record['backup']:
        raise RuntimeError('Release and installation paths do not match.')
    if not public.is_symlink() or os.readlink(public) != record['public_link'] or tree(dist) != record['files']:
        raise RuntimeError('Release or production website changed; stop for review.')
    if unchanged_parts(native) != json.loads((release / 'preserve-before.json').read_text()):
        raise RuntimeError('Preserved backend state changed; stop for review.')
    before = reading_state(native)
    save(release / 'reading-before-activation.json', before)
    next_link = public.with_name('.library-map-public-next')
    if next_link.exists() or next_link.is_symlink():
        raise RuntimeError('A previous activation is pending; preserve it for review.')
    next_link.symlink_to(dist, target_is_directory=True)
    os.replace(next_link, public)
    try:
        with urlopen('http://127.0.0.1:3000/library-map', timeout=20) as response:
            page = response.read()
            if response.status != 200 or page != (dist / 'index.html').read_bytes():
                raise RuntimeError('The production app shell does not match the prepared build.')
        after = reading_state(native)
        preserved = unchanged_parts(native)
        if before != after or preserved != json.loads((release / 'preserve-before.json').read_text()):
            raise RuntimeError('Preservation check differs; website rolled back, reading data left untouched.')
    except BaseException:
        next_link.symlink_to(record['public_link'], target_is_directory=True)
        os.replace(next_link, public)
        raise
    save(release / 'activated.json', {'activated_at': datetime.now().isoformat(), 'reading': after,
         'preserved': preserved, 'public_link': str(dist), 'backend_restarted': False,
         'migrations_run': False, 'sync_or_jobs_invoked': False})
    print(f'ACTIVATED: /library-map; {len(after)} reading/job tables unchanged; backend PID and reader plugin unchanged.', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['prepare', 'activate'])
    parser.add_argument('--native', type=Path, required=True)
    parser.add_argument('--release', type=Path, required=True)
    parser.add_argument('--backup', type=Path, required=True)
    args = parser.parse_args()
    os.umask(0o077)
    native, release, backup = args.native.resolve(), args.release.resolve(), args.backup.resolve()
    if release.is_relative_to(native / 'sources') or not release.is_relative_to(native / 'releases'):
        parser.error('The release must be inside native/releases, outside the production source.')
    if not backup.is_relative_to(native / 'backups') or not backup.is_dir():
        parser.error('Use an existing private backup directory inside native/backups.')
    if args.action == 'prepare':
        prepare(native, release, backup)
    else:
        activate(native, release, backup)


if __name__ == '__main__':
    main()
