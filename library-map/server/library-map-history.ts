import { constants } from 'node:fs';
import { mkdir, open, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { LibraryMapAnalysisResponse, LibraryMapSavedAnalysis, LibraryMapVerifiedBook } from '@bookorbit/types';
import { cleanMapText } from './library-map-analysis';

const MAX_BYTES = 128 * 1024;
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
function book(value: unknown): LibraryMapVerifiedBook | null {
  const raw = record(value);
  const id = raw.id;
  if (
    !(typeof id === 'number' && Number.isSafeInteger(id) && id > 0) &&
    !(typeof id === 'string' && /^external:(goodreads:\d{1,12}|audible:[A-Z0-9]{10})$/.test(id))
  )
    return null;
  const names = (values: unknown) =>
    Array.isArray(values)
      ? values
          .slice(0, 12)
          .map((name) => cleanMapText(name, 200))
          .filter(Boolean)
      : [];
  const title = cleanMapText(raw.title, 300),
    authors = names(raw.authors);
  if (!title || !authors.length) return null;
  const links: LibraryMapVerifiedBook['links'] = [];
  for (const value of Array.isArray(raw.links) ? raw.links.slice(0, 4) : []) {
    const link = record(value);
    if (link.source === 'goodreads' && typeof link.id === 'string' && /^\d{1,12}$/.test(link.id))
      links.push({ source: 'goodreads', id: link.id, url: `https://www.goodreads.com/book/show/${link.id}` });
    if (link.source === 'audible' && typeof link.id === 'string' && /^[A-Z0-9]{10}$/.test(link.id))
      links.push({ source: 'audible', id: link.id, url: `https://www.audible.com/pd/${link.id}` });
  }
  if (typeof id === 'string' && !links.some((link) => id === `external:${link.source}:${link.id}`)) return null;
  return {
    id: id as number | string,
    title,
    authors,
    genres: names(raw.genres),
    tags: names(raw.tags),
    series: cleanMapText(raw.series, 200),
    description: cleanMapText(raw.description, 1000),
    links,
  };
}

/** Whitelist metadata on disk just as at the model boundary; never store reading state. */
export function parseSavedMap(value: unknown): LibraryMapSavedAnalysis | null {
  const raw = record(value),
    data = record(raw.analysis),
    focus = book(data.focus);
  const savedAt = typeof raw.savedAt === 'string' ? raw.savedAt : '';
  if (!focus || !Number.isFinite(Date.parse(savedAt)) || !Array.isArray(data.connections)) return null;
  const model = cleanMapText(data.model, 200),
    promptVersion = cleanMapText(data.promptVersion, 80);
  if (!model || !promptVersion) return null;
  const connections: LibraryMapAnalysisResponse['connections'] = [];
  for (const value of data.connections.slice(0, 12)) {
    const edge = record(value),
      target = book(edge.book);
    const theme = cleanMapText(edge.theme, 70),
      reason = cleanMapText(edge.reason, 600);
    if (
      !target ||
      !theme ||
      !reason ||
      edge.provenance !== 'ai-interpretation' ||
      !['closest', 'unexpected'].includes(String(edge.mode)) ||
      !['model-knowledge', 'catalog-description', 'catalog-metadata'].includes(String(edge.basis))
    )
      continue;
    connections.push({
      book: target,
      theme,
      reason,
      mode: edge.mode as 'closest' | 'unexpected',
      basis: edge.basis as 'model-knowledge' | 'catalog-description' | 'catalog-metadata',
      provenance: 'ai-interpretation',
    });
  }
  return {
    savedAt: new Date(savedAt).toISOString(),
    analysis: {
      focus,
      connections,
      model,
      promptVersion,
      rejectedCount: Number.isSafeInteger(data.rejectedCount) && Number(data.rejectedCount) >= 0 ? Number(data.rejectedCount) : 0,
      cached: true,
    },
  };
}

/** One private, atomic metadata snapshot per reader/access scope; no database or queue writes. */
export class LibraryMapHistoryStore {
  constructor(private readonly directory: string) {}
  private path(key: string): string {
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Invalid Library Map history key');
    return join(this.directory, `${key}.json`);
  }
  async read(key: string): Promise<LibraryMapSavedAnalysis | null> {
    try {
      const file = await open(this.path(key), constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const stat = await file.stat();
        if (!stat.isFile() || stat.size > MAX_BYTES) return null;
        const text = await file.readFile('utf8');
        return Buffer.byteLength(text) <= MAX_BYTES ? parseSavedMap(JSON.parse(text)) : null;
      } finally {
        await file.close();
      }
    } catch (error) {
      if (error instanceof SyntaxError || ['ENOENT', 'ELOOP'].includes(String((error as NodeJS.ErrnoException).code))) return null;
      throw error;
    }
  }
  async save(key: string, analysis: LibraryMapAnalysisResponse): Promise<void> {
    const saved = parseSavedMap({ savedAt: new Date().toISOString(), analysis });
    if (!saved) throw new Error('Invalid Library Map analysis snapshot');
    const data = JSON.stringify(saved);
    if (Buffer.byteLength(data) > MAX_BYTES) throw new Error('Library Map history limit exceeded');
    const target = this.path(key),
      temporary = `${target}.${randomUUID()}.tmp`;
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    try {
      await writeFile(temporary, data, { mode: 0o600, flag: 'wx' });
      await rename(temporary, target);
    } finally {
      await unlink(temporary).catch(() => undefined);
    }
  }
}
