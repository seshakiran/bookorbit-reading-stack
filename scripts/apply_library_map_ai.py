#!/usr/bin/env python3
"""Prepare Library Map AI source only. No dependency installation, service restart or data access."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
BASES = {'server/src/app.module.ts': 'de92a7cd8fb9b87cd60b8c69b6adcb91e2a9b4541be923a65faed16eed14328f', 'server/src/modules/discover/discover.module.ts': '213ee6df284e3e033a02eed1a98f0534f171a2691b801fadc7a0f4a3ffb474b2', 'packages/types/src/ai.ts': '2cb8f8de111ea5e5ae64603a919a2b84fd1d2a13620d0f2beadbfb13d8d1e9bd', 'packages/types/src/index.ts': '0106c95be37327cee0a6f42a33a1041e9dd2f8ab31edf9af44c924b1ccb964ca', 'client/src/features/ai/lib/ai-settings-ui.ts': 'be19fdb38cfbf6ec234a587d0680be465ff53457d9697e3d8d553260c757905c', 'client/src/locales/en.json': '2b59f2e4eac0fd3ac3923b3e012c018283a357e0fdb67b76e6fe2d777b6408ed', 'server/src/modules/ai/ai-client.types.ts': 'eb71ff5f24dfab0dcf7de0e11f1e0dad0e70b9b8fffb4f3b249c26412217f71f', 'server/src/modules/ai/ai-client.service.ts': 'd0473b21c5a996642788b520db790dbb2912fbcb2a27b43c3f6f57096e6e21e2', 'server/src/modules/ai/ai-connection.service.ts': 'deda60187c593d2cf5f0677d9eddcd27f6a75cd9452e959840acf016f57da971', 'server/src/modules/ai/ai-budget.service.ts': '1d2d1bf068afb20e51d7cef6def3e2bdfca3e6f562d228b69d5451cc76fc776a'}
PATCHED = {'server/src/app.module.ts': ['23a7efaa270b7776db0fb7432c65ba3caae839ef50938bb6a41a4f4f32d9631f'], 'server/src/modules/discover/discover.module.ts': ['88602c45704415d2f6f496a0aa1144ce46dd63f701f97ab35275fb507591d393'], 'packages/types/src/ai.ts': ['7eeee8b365e0d6ace6bb9c268b05ec7ed530259deb12398be3d3134690d60d6e'], 'packages/types/src/index.ts': ['e8dc4057043fd55e8d0296a65010a7c4cf52c8a306a9a7944029ef621128eb50'], 'client/src/features/ai/lib/ai-settings-ui.ts': ['bb5eb2a11b94d0128fd7468e7648fc305b831b675b9b728ae963768fb030bdd2'], 'client/src/locales/en.json': ['df8559983ac77286d28c7d58fdf7f7d4187c6f8963e85b3b91609e9601481411', 'b50e24579beac5f18ec3cce6fe28e350391b696298b05b204e42ec9d5ff43839'], 'server/src/modules/ai/ai-client.types.ts': ['bd2f1512690217042e72c997bcf7a12484d0aed770cc2be8f77d3b4b3917de95'], 'server/src/modules/ai/ai-client.service.ts': ['d27a1df0c7d3018c989d940b6e503f768972659341876cecf3865f615072c83c'], 'server/src/modules/ai/ai-connection.service.ts': ['20a4115fdbc9753128e06c4f0a3435eae8b1a298e316106493b055de6cf05ab5'], 'server/src/modules/ai/ai-budget.service.ts': ['4f1f896b4e7803f9a7a4456d88f754fabde578f676a1179443e1e3d9ec114c04']}
MAP_LOCALE = '8131ad973ce50555f91a5ea3a97cb5d76d4da26c80a4d0d7caafe3b06d4b022e'


# Exact payloads from the previously reviewed AI release; unrelated source stays untouched.
DEPLOYED_AI_PAYLOAD = {'client/src/features/library-map/core.mjs': 'dcf3bb700e8d4096d55c0c2173242b0ea886ddcad1fc6a2863be3f2f5b8eadda', 'client/src/features/library-map/styles.mjs': '861ae6de8af3feb7f7c2b73e4c68c0038e844f29bb9391c3238ac488d4a652c5', 'client/src/features/library-map/widget.mjs': 'b5c62261d4092dbc489e8cb84f5f65c0cf9b761c0e0fb0164e306afcc4dae6a3', 'client/src/features/library-map/widget.d.mts': 'db9b079acb561ff00c6cbdeb91ef3032c486d0bd0a827f9e21316a688d9c1168', 'client/src/features/library-map/native-adapter.mjs': '8cb76aa8ca8bb3e40bf3cdd391cbec9719d235027731810687cf549f6d1da0c7', 'client/src/features/library-map/native-adapter.d.mts': '3d35270c0efe21ece9534a5d5bc44f06cb583fb9ff7b1b2e34bf1e7ad83b8402', 'client/src/features/library-map/LibraryMapView.vue': '57eb9720c59ad26dd3eb2a334fffc711bd766f3043f80374199ba3f61b9caab7', 'server/src/modules/library-map/library-map.service.ts': '843f84b513b150a4a879e118ef3ad0fa7a472b0fbfc9972aaa37a5fb8f9463bf', 'server/src/modules/library-map/library-map-history.ts': None, 'server/src/modules/library-map/library-map.controller.ts': '01d7bac9da8989f7720eb7eceede75048afffdc930ae4d304b91e739483c06d7', 'server/src/modules/library-map/library-map-analysis.ts': '254901423fd90b4ff0022651cdf9e17e64b1ceec80cf3f834c167ab03f6c4c7c', 'server/src/modules/library-map/library-map.module.ts': '14956649643275d24ac24eba57b1965b8cc087554c61133055c2fa2221ffbabe', 'packages/types/src/library-map.ts': '350f4698eb3212eeadbc7c7bd0fb19718d1809c59be8eead2261284869690d19'}
PAYLOAD_SOURCES = {'client/src/features/library-map/core.mjs': 'library-map/core.mjs', 'client/src/features/library-map/styles.mjs': 'library-map/styles.mjs', 'client/src/features/library-map/widget.mjs': 'library-map/widget.mjs', 'client/src/features/library-map/widget.d.mts': 'library-map/widget.d.mts', 'client/src/features/library-map/native-adapter.mjs': 'library-map/native-adapter.mjs', 'client/src/features/library-map/native-adapter.d.mts': 'library-map/native-adapter.d.mts', 'client/src/features/library-map/LibraryMapView.vue': 'library-map/native/LibraryMapView.vue', 'server/src/modules/library-map/library-map.service.ts': 'library-map/server/library-map.service.ts', 'server/src/modules/library-map/library-map-history.ts': 'library-map/server/library-map-history.ts', 'server/src/modules/library-map/library-map.controller.ts': 'library-map/server/library-map.controller.ts', 'server/src/modules/library-map/library-map-analysis.ts': 'library-map/server/library-map-analysis.ts', 'server/src/modules/library-map/library-map.module.ts': 'library-map/server/library-map.module.ts', 'packages/types/src/library-map.ts': 'library-map/server/library-map.types.ts'}

# Exact payloads from the reviewed saved-analysis release.
SAVED_AI_PAYLOAD = {'client/src/features/library-map/widget.mjs': '0cbb9ce26a75e11b2ab0ff74bf41a6d7680ec747302b9b67d15ba7cbfc7995c7', 'client/src/features/library-map/widget.d.mts': 'd9f3d1c2d4148be9bb2bbd82963b881491bf4633835ccde6d08d84fea2884261', 'client/src/features/library-map/native-adapter.mjs': '28a4eee11c0e9e63c93673efcfe39806a9e5bbf830d69f7658c128a262f21c19', 'client/src/features/library-map/LibraryMapView.vue': '57eb9720c59ad26dd3eb2a334fffc711bd766f3043f80374199ba3f61b9caab7'}

def payload_plan(source):
    source = source.resolve()
    outputs = {}
    for name, payload in PAYLOAD_SOURCES.items():
        target = source / name
        if not target.resolve().is_relative_to(source) or any(p.is_symlink() for p in [target, *target.parents] if p != source and p.is_relative_to(source)):
            raise SystemExit('Refusing a payload path outside the checkout or through a symlink.')
        data = (ROOT / payload).read_bytes()
        previous = DEPLOYED_AI_PAYLOAD[name]
        if target.exists():
            if not target.is_file() or (target.read_bytes() != data and digest(target.read_bytes()) not in {previous, SAVED_AI_PAYLOAD.get(name)}):
                raise SystemExit(f'Unreviewed Library Map payload: {name}; preserve the installed source.')
        elif previous is not None:
            raise SystemExit(f'Expected installed AI payload: {name}')
        outputs[name] = data
    return outputs


def replace_once(text, before, after):
    if text.count(before) != 1:
        raise SystemExit('Expected exactly one reviewed source anchor; nothing changed.')
    return text.replace(before, after, 1)


def transform(name, text):
    if name.endswith('ai-client.types.ts'):
        return replace_once(text, '  userId?: number;', '  userId?: number;\n  /** Keep interactive analysis from changing shared job health or waking paused work. */\n  preserveJobState?: boolean;')
    if name.endswith('ai-client.service.ts'):
        text = replace_once(text, 'this.prepare(request, options, false)', 'this.prepare(request, options, request.preserveJobState === true)')
        text = replace_once(text, 'this.connections.resolve(choice.connectionId)', '(request.preserveJobState ? this.connections.resolve(choice.connectionId, { preserveHealth: true }) : this.connections.resolve(choice.connectionId))')
        text = text.replace('worstCaseMicros: this.worstCase(run) });', 'worstCaseMicros: this.worstCase(run), preserveJobState: request.preserveJobState });')
        text = replace_once(text, 'if (resetAfterSeconds !== null || !run.interactive) {', 'if (!run.request.preserveJobState && (resetAfterSeconds !== null || !run.interactive)) {')
        text = replace_once(text, 'if (run.quotaWait && ANSWERED.has(outcome)) {', 'if (!run.request.preserveJobState && run.quotaWait && ANSWERED.has(outcome)) {')
        for anchor in [
            '  private async markFailing(run: Run, failure: AiFailureCode, reason: string): Promise<void> {',
            '  private async markSlotFailing(run: Run, code: AiFailureCode, reason: string): Promise<void> {',
            '  private async clearSlotHealth(run: Run): Promise<void> {',
        ]:
            text = replace_once(text, anchor, anchor + '\n    if (run.request.preserveJobState) return;')
        return text
    if name.endswith('ai-connection.service.ts'):
        text = replace_once(text, 'async resolve(id: number): Promise<ResolvedAiConnection> {', 'async resolve(id: number, options: { preserveHealth?: boolean } = {}): Promise<ResolvedAiConnection> {')
        text = replace_once(text, 'return this.resolveRow(row);', 'return this.resolveRow(row, options);')
        text = replace_once(text, 'async resolveRow(row: AiConnectionRow): Promise<ResolvedAiConnection> {', 'async resolveRow(row: AiConnectionRow, options: { preserveHealth?: boolean } = {}): Promise<ResolvedAiConnection> {')
        return replace_once(text, "\n      await this.markFailing(row.id, 'key-unreadable', KEY_UNREADABLE_REASON);", "\n      if (!options.preserveHealth) await this.markFailing(row.id, 'key-unreadable', KEY_UNREADABLE_REASON);")
    if name.endswith('ai-budget.service.ts'):
        text = replace_once(text, 'export interface AiRequestCost {', 'export interface AiRequestCost {\n  preserveJobState?: boolean;')
        return replace_once(text, 'const others = (await this.liveReservations(this.store)).filter((reservation) => reservation.jobId !== request.jobId);', 'const others = (await (request.preserveJobState ? this.store.activeReservations() : this.liveReservations(this.store))).filter((reservation) => reservation.jobId !== request.jobId);')
    if name.endswith('app.module.ts'):
        text = replace_once(text, "import { DiscoverModule } from './modules/discover/discover.module';", "import { DiscoverModule } from './modules/discover/discover.module';\nimport { LibraryMapModule } from './modules/library-map/library-map.module';")
        return replace_once(text, '    DiscoverModule,', '    DiscoverModule,\n    LibraryMapModule,')
    if name.endswith('discover.module.ts'):
        return replace_once(text, '  providers: [DiscoverRepository, DiscoverService],', '  providers: [DiscoverRepository, DiscoverService],\n  exports: [DiscoverService],')
    if name.endswith('types/src/ai.ts'):
        text = replace_once(text, '"vision-scan", "reading-help"] as const', '"vision-scan", "reading-help", "library-map"] as const')
        return replace_once(text, 'export const AI_FEATURE_DEFINITIONS = {', 'export const AI_FEATURE_DEFINITIONS = {\n  "library-map": {\n    id: "library-map",\n    slots: ["fast"],\n    limits: {},\n    runs: "requests",\n    perReader: true,\n  },')
    if name.endswith('types/src/index.ts'):
        return text + '\nexport * from "./library-map";\n'
    if name.endswith('ai-settings-ui.ts'):
        return replace_once(text, "  'reading-help': MessagesSquare,", "  'reading-help': MessagesSquare,\n  'library-map': Network,")
    if name.endswith('en.json'):
        data = json.loads(text)
        ai = data['settings']['admin']['ai']
        ai['featureNames']['library-map'] = 'Library Map analysis'
        ai['features']['shortNames']['library-map'] = 'Library Map'
        ai['features']['sends']['library-map'] = 'sends catalog metadata'
        ai['features']['privacy']['library-map'] = {
            'privacyBody': 'Book titles, authors, subjects and short catalog descriptions are sent to the configured AI provider to suggest connections. Reading positions, annotations, account details and book files are not sent. Proposed books are checked against enabled catalog sources. Connections remain AI interpretations.',
            'privacyConfirmed': 'Sending catalog metadata confirmed by {name}, {time}',
        }
        return json.dumps(data, ensure_ascii=False, indent=2) + '\n'
    raise SystemExit('Unsupported Library Map AI integration path.')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def plan(source):
    source = source.resolve()
    outputs = {}
    for name, base in BASES.items():
        path = source / name
        if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(source):
            raise SystemExit(f'Expected reviewed regular source: {name}')
        raw = path.read_bytes()
        expected = {base}
        if name.endswith('en.json'):
            expected.add(MAP_LOCALE)
        if digest(raw) in PATCHED[name]:
            outputs[name] = raw
            continue
        if digest(raw) not in expected:
            raise SystemExit(f'Unsupported or modified source: {name}; preserve current files.')
        outputs[name] = transform(name, raw.decode()).encode()
    for path in (ROOT / 'library-map/server').glob('*.ts'):
        if path.name.endswith('.test.ts'):
            continue
        name = 'packages/types/src/library-map.ts' if path.name == 'library-map.types.ts' else 'server/src/modules/library-map/' + path.name
        if (source / name).exists() and ((source / name).is_symlink() or (source / name).read_bytes() != path.read_bytes()):
            raise SystemExit(f'Existing Library Map AI source requires review: {name}')
        outputs[name] = path.read_bytes()
    for name in outputs:
        target = source / name
        if not target.resolve().is_relative_to(source) or any(parent.is_symlink() for parent in target.parents if parent != source and parent.is_relative_to(source)):
            raise SystemExit('Refusing a symlink or source path outside checkout.')
    return outputs


def apply(source, outputs, backup):
    source, backup = source.resolve(), backup.resolve()
    if backup.exists() or backup.is_relative_to(source):
        raise SystemExit('Choose a new backup outside the source checkout.')
    before = {name: (source / name).read_bytes() if (source / name).exists() else None for name in outputs}
    backup.mkdir(parents=True)
    for name, data in before.items():
        if data is not None:
            target = backup / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source / name, target)
    (backup / 'created-files.txt').write_text('\n'.join(name for name, data in before.items() if data is None) + '\n')
    try:
        for name, data in outputs.items():
            target = source / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
    except BaseException:
        for name, data in before.items():
            target = source / name
            if data is None:
                target.unlink(missing_ok=True)
            else:
                target.write_bytes(data)
        raise


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--payload-only', action='store_true', help='Upgrade only exact reviewed, previously installed Library Map AI payloads')
    parser.add_argument('--backup', type=Path)
    args = parser.parse_args()
    outputs = payload_plan(args.source) if args.payload_only else plan(args.source)
    if args.apply:
        if not args.backup:
            parser.error('--apply requires a new backup directory')
        apply(args.source, outputs, args.backup)
    print(f"{'PREPARED' if args.apply else 'CHECKED'}: {len(outputs)} AI source files; no service or data changes.")
