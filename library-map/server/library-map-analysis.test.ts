import { describe, expect, it, vi } from 'vitest';
import type { LibraryMapVerifiedBook } from '@bookorbit/types';
import { mapPrompt, verifyMapAnalysis } from './library-map-analysis';
const book = (id: number | string, title = `Book ${id}`, author = 'Writer'): LibraryMapVerifiedBook => ({
  id,
  title,
  authors: [author],
  genres: [],
  tags: [],
  series: '',
  description: '',
  links: [],
});
const edge = {
  mode: 'unexpected',
  theme: 'Scientific responsibility',
  reason: 'Both invite a comparison of responsibility when scientific choices affect other people.',
};
describe('Grounded AI connections', () => {
  it('keeps only known candidates and exactly verified proposals, with no documented-claim flag', async () => {
    const verify = vi.fn().mockResolvedValue(book('external:goodreads:123', 'Wrong title', 'Writer'));
    const output = await verifyMapAnalysis(
      {
        connections: [
          { ...edge, candidateId: '2' },
          { ...edge, candidateId: 'private:999' },
          { ...edge, candidateId: '1' },
        ],
        proposals: [{ ...edge, title: 'Invented title', author: 'Writer' }],
      },
      book(1),
      [book(2)],
      verify,
    );
    expect(output.connections.map((row) => row.book.id)).toEqual([2]);
    expect(output.rejectedCount).toBe(3);
    expect(output.connections[0].provenance).toBe('ai-interpretation');
    expect(output.connections[0].basis).toBe('catalog-metadata');
  });
  it('bounds verification concurrency, rejects generic themes and deduplicates records', async () => {
    let active = 0,
      max = 0;
    const verify = vi.fn(async (title: string, author: string) => {
      active++;
      max = Math.max(max, active);
      await Promise.resolve();
      active--;
      return book(`external:goodreads:${title.slice(5)}`, title, author);
    });
    const output = await verifyMapAnalysis(
      {
        connections: [{ ...edge, candidateId: '2', theme: 'General' }],
        proposals: Array.from({ length: 30 }, (_, i) => ({
          ...edge,
          title: `Book ${i + 10}`,
          author: 'Writer',
        })),
      },
      book(1),
      [book(2)],
      verify,
    );
    expect(verify).toHaveBeenCalledTimes(4);
    expect(max).toBe(2);
    expect(output.connections).toHaveLength(4);
    expect(output.connections.every((row) => row.basis === 'model-knowledge')).toBe(true);
  });
  it('does not put progress, highlights, accounts or files into the prompt', () => {
    const seed = {
      ...book(1),
      progress: 0.0662,
      annotations: ['private annotation'],
      pairing: 'secret',
      path: '/private/book.epub',
    };
    const prompt = mapPrompt(seed, [book(2)]);
    expect(prompt).not.toMatch(/progress|annotation|pairing|private|secret|path/);
    expect(JSON.parse(prompt).seed.id).toBe('1');
  });
});
