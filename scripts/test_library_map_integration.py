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


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path)
    args = parser.parse_args()
    SOURCE = args.source
    unittest.main(argv=['test_library_map_integration.py'])
