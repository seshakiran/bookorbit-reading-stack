import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { LibraryMapHistoryStore } from './library-map-history';
import type { LibraryMapAnalysisResponse } from '@bookorbit/types';

const analysis = {
  focus: {
    id: 1,
    title: 'Seed',
    authors: ['Writer'],
    genres: [],
    tags: [],
    series: '',
    description: '',
    links: [],
    progress: 0.0662,
    annotations: ['private'],
  },
  connections: [
    {
      book: {
        id: 'external:goodreads:123',
        title: 'Outside',
        authors: ['Author'],
        genres: [],
        tags: [],
        series: '',
        description: '',
        links: [{ source: 'goodreads', id: '123', url: 'https://untrusted.example/ignored' }],
      },
      mode: 'closest',
      theme: 'Specific connection',
      reason: 'A clear comparison of two perspectives.',
      basis: 'model-knowledge',
      provenance: 'ai-interpretation',
    },
  ],
  model: 'local-model',
  cached: false,
  rejectedCount: 0,
  promptVersion: 'test',
} as unknown as LibraryMapAnalysisResponse;
describe('Private Library Map snapshots', () => {
  it('survives process/store recreation, isolates scopes and stores metadata only with canonical links', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'map-history-'));
    try {
      const key = 'a'.repeat(64),
        other = 'b'.repeat(64);
      await new LibraryMapHistoryStore(directory).save(key, analysis);
      const store = new LibraryMapHistoryStore(directory);
      const saved = await store.read(key);
      expect(saved?.analysis.connections[0].book.links[0].url).toBe('https://www.goodreads.com/book/show/123');
      expect(saved?.analysis.cached).toBe(true);
      expect(await store.read(other)).toBeNull();
      const path = join(directory, key + '.json'),
        raw = await readFile(path, 'utf8');
      expect(raw).not.toMatch(/annotations|progress|private/);
      expect((await stat(path)).mode & 0o777).toBe(0o600);
      await expect(store.read('../outside')).rejects.toThrow('Invalid');
      await writeFile(path, '{broken');
      expect(await store.read(key)).toBeNull();
      await rm(path);
      await symlink('/etc/hosts', path);
      expect(await store.read(key)).toBeNull();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
