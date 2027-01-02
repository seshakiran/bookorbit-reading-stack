#!/usr/bin/env python3
"""Check Library Map preparation and source-only backup behavior."""
import argparse
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

MODULE_PATH = Path(__file__).with_name('apply_library_map.py')
spec = importlib.util.spec_from_file_location('library_map_apply', MODULE_PATH)
integration = importlib.util.module_from_spec(spec)
spec.loader.exec_module(integration)
SOURCE = None


class LibraryMapIntegrationTests(unittest.TestCase):
    def test_ai_payload_upgrade_preserves_unrelated_source(self):
        import subprocess
        ai_spec = importlib.util.spec_from_file_location('ai_payload_apply', MODULE_PATH.with_name('apply_library_map_ai.py'))
        ai = importlib.util.module_from_spec(ai_spec)
        ai_spec.loader.exec_module(ai)
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            source = base / 'source'
            source.mkdir()
            for name, original in ai.DEPLOYED_AI_PAYLOAD.items():
                if original is None:
                    continue
                path = source / name
                path.parent.mkdir(parents=True, exist_ok=True)
                data = subprocess.check_output(['git', 'show', '9c728f7:' + ai.PAYLOAD_SOURCES[name]], cwd=ai.ROOT)
                self.assertEqual(ai.digest(data), original)
                path.write_bytes(data)
            unrelated = source / 'server/src/app.module.ts'
            unrelated.write_text('preserve native customizations')
            outputs = ai.payload_plan(source)
            ai.apply(source, outputs, base / 'backup')
            self.assertEqual(ai.payload_plan(source), outputs)
            self.assertEqual(unrelated.read_text(), 'preserve native customizations')
            self.assertIn('library-map-history.ts', (base / 'backup/created-files.txt').read_text())
            changed = source / 'client/src/features/library-map/widget.mjs'
            changed.write_text(changed.read_text() + '\n// private local edit\n')
            with self.assertRaises(SystemExit):
                ai.payload_plan(source)
            self.assertIn('private local edit', changed.read_text())

    def test_saved_analysis_payload_upgrade_is_reviewed(self):
        import subprocess
        ai_spec = importlib.util.spec_from_file_location('saved_payload_apply', MODULE_PATH.with_name('apply_library_map_ai.py'))
        ai = importlib.util.module_from_spec(ai_spec)
        ai_spec.loader.exec_module(ai)
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / 'source'
            for name, payload in ai.PAYLOAD_SOURCES.items():
                target = source / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(subprocess.check_output(['git', 'show', '810bbb1:' + payload], cwd=ai.ROOT))
            ai.apply(source, ai.payload_plan(source), Path(temporary) / 'backup')
            self.assertEqual((source / 'client/src/features/library-map/widget.mjs').read_bytes(), (ai.ROOT / 'library-map/widget.mjs').read_bytes())

    def test_anchor_changes_are_unambiguous(self):
        route = "      {\n        path: '/book/:bookId',"
        result = integration.transform('client/src/router/index.ts', route)
        self.assertEqual(result.count("name: 'library-map'"), 1)
        self.assertIn("@/features/library-map/LibraryMapView.vue", result)
        with self.assertRaises(SystemExit):
            integration.transform('client/src/router/index.ts', route + route)

    def test_unknown_source_is_rejected_before_writing(self):
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary)
            path = source / 'client/src/router/index.ts'
            path.parent.mkdir(parents=True)
            path.write_text('custom source')
            with self.assertRaises(SystemExit):
                integration.plan(source)
            self.assertEqual(path.read_text(), 'custom source')
            self.assertFalse((source / 'client/src/features/library-map').exists())

    def test_backup_and_rollback_preserve_source(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            source = base / 'source'
            source.mkdir()
            (source / 'existing.ts').write_text('original')
            outputs = {'existing.ts': b'changed', 'new.ts': b'new'}
            integration.apply(source, outputs, base / 'backup')
            self.assertEqual((base / 'backup/existing.ts').read_text(), 'original')
            self.assertEqual((base / 'backup/created-files.txt').read_text(), 'new.ts\n')
            self.assertEqual((source / 'existing.ts').read_text(), 'changed')
            with self.assertRaises(SystemExit):
                integration.apply(source, outputs, base / 'backup')
            # Force a failure before the second write, then check rollback.
            outputs = {'existing.ts': b'again', 'fail.ts': b'new'}
            real_safe_path = integration.safe_path
            def fail_path(root, name):
                if name == 'fail.ts':
                    raise OSError('simulated write failure')
                return real_safe_path(root, name)
            with patch.object(integration, 'safe_path', side_effect=fail_path):
                with self.assertRaises(OSError):
                    integration.apply(source, outputs, base / 'rollback-backup')
            self.assertEqual((source / 'existing.ts').read_text(), 'changed')
            self.assertFalse((source / 'fail.ts').exists())

    def test_source_symlinks_are_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            source, outside = base / 'source', base / 'outside'
            source.mkdir()
            outside.mkdir()
            (source / 'client').symlink_to(outside)
            with self.assertRaises(SystemExit):
                integration.safe_path(source.resolve(), 'client/new.ts')

    def test_reviewed_source_application_and_idempotency(self):
        if SOURCE is None:
            self.skipTest("Pass --source for reviewed real-source integration check")
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            source = base / 'source'
            for name in integration.REVIEWED:
                path = source / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes((SOURCE / name).read_bytes())
            outputs = integration.plan(source)
            integration.apply(source, outputs, base / 'backup')
            self.assertEqual(integration.plan(source), outputs)
            integration.apply(source, outputs, base / 'second-backup')
            # A locally changed integration file is preserved and refused.
            wrapper = source / 'client/src/features/library-map/LibraryMapView.vue'
            wrapper.write_text(wrapper.read_text() + '\n<!-- local change -->\n')
            with self.assertRaises(SystemExit):
                integration.plan(source)
            self.assertIn('local change', wrapper.read_text())


class LibraryMapActivationTests(unittest.TestCase):
    def make_installation(self, base):
        deploy_spec = importlib.util.spec_from_file_location('library_map_deploy', MODULE_PATH.with_name('deploy_library_map.py'))
        deploy = importlib.util.module_from_spec(deploy_spec)
        deploy_spec.loader.exec_module(deploy)
        native = base / 'native'
        source = native / 'sources/bookorbit'
        (source / 'server/dist').mkdir(parents=True)
        (source / 'server/dist/main.js').write_text('backend unchanged')
        (source / 'koreader-plugin').mkdir()
        (source / 'koreader-plugin/main.lua').write_text('reader unchanged')
        (native / 'config').mkdir()
        (native / 'config/bookorbit.json').write_text('{}')
        old = source / 'client/dist'
        old.mkdir(parents=True)
        (old / 'index.html').write_text('old website')
        public = source / 'server/public'
        public.symlink_to(old)
        backup = native / 'backups/test'
        backup.mkdir(parents=True)
        archive = backup / 'database.tar.gz'
        import tarfile
        import io
        with tarfile.open(archive, 'w:gz') as bundle:
            data = b'database backup fixture'
            member = tarfile.TarInfo('snapshots/bookorbit.dump')
            member.size = len(data)
            bundle.addfile(member, io.BytesIO(data))
        deploy.save(backup / 'database-backup.json', {'file': str(archive), 'sha256': deploy.sha(archive)})
        release = native / 'releases/test'
        dist = release / 'source/client/dist'
        dist.mkdir(parents=True)
        (dist / 'index.html').write_text('new website')
        deploy.save(release / 'prepared.json', {'native': str(native), 'backup': str(backup), 'public_link': str(old), 'dist': str(dist), 'files': deploy.tree(dist)})
        deploy.save(release / 'preserve-before.json', deploy.unchanged_parts(native))
        return deploy, native, release, backup, public, old, dist

    def test_static_activation_preserves_backend_and_reading_state(self):
        with tempfile.TemporaryDirectory() as temporary:
            with patch('subprocess.run') as command:
                command.return_value.stdout = '1234'
                deploy, native, release, backup, public, old, dist = self.make_installation(Path(temporary))
            from contextlib import nullcontext
            response = type('Response', (), {'status': 200, 'read': lambda self: b'new website'})()
            with patch.object(deploy, 'listener', return_value=['1234']), patch.object(deploy, 'reading_state', return_value={'progress': {'sha256': 'same'}}), patch.object(deploy, 'urlopen', return_value=nullcontext(response)):
                deploy.activate(native, release, backup)
            self.assertEqual(public.resolve(), dist.resolve())
            self.assertEqual((old / 'index.html').read_text(), 'old website')
            self.assertTrue((release / 'activated.json').is_file())

    def test_reading_difference_rolls_back_website_without_editing_reading_data(self):
        with tempfile.TemporaryDirectory() as temporary:
            with patch('subprocess.run') as command:
                command.return_value.stdout = '1234'
                deploy, native, release, backup, public, old, dist = self.make_installation(Path(temporary))
            from contextlib import nullcontext
            response = type('Response', (), {'status': 200, 'read': lambda self: b'new website'})()
            with patch.object(deploy, 'listener', return_value=['1234']), patch.object(deploy, 'reading_state', side_effect=[{'progress': 'before'}, {'progress': 'after'}]), patch.object(deploy, 'urlopen', return_value=nullcontext(response)):
                with self.assertRaises(RuntimeError):
                    deploy.activate(native, release, backup)
            self.assertEqual(public.resolve(), old.resolve())
            self.assertFalse((release / 'activated.json').exists())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path)
    args = parser.parse_args()
    SOURCE = args.source
    unittest.main(argv=['test_library_map_integration.py'])
