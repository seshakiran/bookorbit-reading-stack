import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { BadRequestException, ConflictException, ForbiddenException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import type { LibraryMapAnalysisRequest } from '@bookorbit/types';
import type { RequestUser } from '../../common/types/request-user';
import { AiError } from '../ai/ai-client.types';
vi.mock('../ai/ai-client.service', () => ({ AiClient: class {} }));
vi.mock('../ai/ai-settings.service', () => ({ AiSettingsService: class {} }));
vi.mock('../ai/ai-ledger.repository', () => ({ AiLedgerRepository: class {} }));
vi.mock('../book/book.service', () => ({ BookService: class {} }));
vi.mock('../discover/discover.service', () => ({ DiscoverService: class {} }));
vi.mock('../metadata-fetch/metadata-fetch.service', () => ({
  MetadataFetchService: class {},
}));
vi.mock('../metadata-preferences/provider-config.service', () => ({
  ProviderConfigService: class {},
}));
import { LibraryMapService, mapMetadata } from './library-map.service';
const user = {
  id: 7,
  tokenVersion: 1,
  settings: {},
  permissions: [],
  contentFilters: {},
  isSuperuser: false,
} as unknown as RequestUser;
const request: LibraryMapAnalysisRequest = {
  bookId: 1,
  candidateIds: [2],
  consent: true,
};
const relation = {
  candidateId: '2',
  mode: 'closest',
  theme: 'Ethics of discovery',
  reason: 'Compare how each book frames responsibility when new knowledge changes a community.',
};
function setup() {
  const snapshot = {
    features: {
      'library-map': {
        enabled: true,
        readerMonthlyBudget: 1,
        readerRequestsPerMonth: 3,
      },
    },
    slots: { fast: { connectionId: 1, model: 'configured-model' } },
  };
  const choice = {
    slot: 'fast',
    connectionId: 1,
    model: 'configured-model',
    prices: null,
    jsonMode: 'schema',
  };
  const answer = {
    finish: 'stop',
    json: { connections: [relation], proposals: [] },
    model: 'configured-model',
    usage: { input: 10, output: 20 },
  };
  const ai = {
    resolveSlot: vi.fn().mockResolvedValue(choice),
    complete: vi.fn(async (input: { beforeSend: () => Promise<void> }) => {
      await input.beforeSend();
      return answer;
    }),
  };
  const settings = { snapshot: vi.fn().mockResolvedValue(snapshot) };
  const ledger = {
    readerSpend: vi.fn().mockResolvedValue({ requests: 0, costMicros: 0 }),
  };
  const books = {
    getDetail: vi.fn().mockResolvedValue({
      id: 1,
      title: 'Seed',
      authors: ['Writer'],
      annotations: ['private'],
      progress: 0.0662,
      path: '/private/seed.epub',
    }),
    findCardsByIds: vi.fn().mockResolvedValue([
      {
        id: 2,
        title: 'Related',
        authors: ['Other'],
        genres: ['Other subject'],
      },
    ]),
  };
  const discovery = {
    status: vi.fn().mockResolvedValue({ enabled: true, sources: ['goodreads'] }),
    forBook: vi.fn().mockResolvedValue({ suggestions: [] }),
    forSuggestion: vi.fn().mockResolvedValue({ suggestions: [] }),
  };
  const metadata = {
    lookupById: vi.fn().mockResolvedValue({
      candidate: {
        provider: 'goodreads',
        providerId: '123',
        title: 'External seed',
        authors: ['Writer'],
      },
    }),
    searchCandidates: vi.fn(() =>
      of({
        provider: 'goodreads',
        providerId: '456',
        title: 'Outside',
        authors: ['Author'],
      }),
    ),
  };
  const providers = {
    getConfig: vi.fn().mockResolvedValue({ goodreads: { enabled: true } }),
  };
  const saved = new Map();
  const history = {
    read: vi.fn((key: string) => Promise.resolve(saved.get(key) ?? null)),
    save: vi.fn((key: string, analysis: unknown) => {
      saved.set(key, { savedAt: '2027-01-01T00:00:00.000Z', analysis: structuredClone(analysis) });
      return Promise.resolve();
    }),
  };
  const service = new LibraryMapService(
    ai as never,
    settings as never,
    ledger as never,
    books as never,
    discovery as never,
    metadata as never,
    providers as never,
    history as never,
  );
  return { service, ai, snapshot, ledger, books, discovery, metadata, answer, history };
}
const signal = () => new AbortController().signal;
describe('Library Map AI orchestration', () => {
  it('restores saved analysis without model calls and rechecks the current reader access', async () => {
    const f = setup();
    expect(await f.service.latest(user)).toBeNull();
    await f.service.analyze(user, request, signal());
    const saved = await f.service.latest(user);
    expect(saved?.analysis.connections).toHaveLength(1);
    expect(saved?.analysis.cached).toBe(true);
    expect(f.ai.complete).toHaveBeenCalledTimes(1);
    expect(await f.service.latest({ ...user, id: 8 })).toBeNull();
    expect(await f.service.latest({ ...user, tokenVersion: 2 })).toBeNull();
    expect(await f.service.latest({ ...user, permissions: ['different'] } as unknown as RequestUser)).toBeNull();
    f.books.findCardsByIds.mockResolvedValue([]);
    expect((await f.service.latest(user))?.analysis.connections).toHaveLength(0);
    f.books.getDetail.mockRejectedValue(new ForbiddenException());
    expect(await f.service.latest(user)).toBeNull();
    expect(f.ai.complete).toHaveBeenCalledTimes(1);
  });
  it('does not restore analysis when the feature or catalog is disabled', async () => {
    const f = setup();
    await f.service.analyze(user, request, signal());
    f.discovery.status.mockResolvedValue({ enabled: false, sources: [] });
    expect(await f.service.latest(user)).toBeNull();
    f.snapshot.features['library-map'].enabled = false;
    expect(await f.service.latest(user)).toBeNull();
  });
  it('uses the configured feature/model, minimal metadata and a permission-checked deferred seed', async () => {
    const f = setup();
    const out = await f.service.analyze(user, request, signal());
    expect(out.connections[0].book.id).toBe(2);
    expect(f.books.getDetail).toHaveBeenCalledWith(1, user, {
      deferReadAloudSync: true,
    });
    expect(f.books.findCardsByIds).toHaveBeenCalledWith(user, [2]);
    const input = f.ai.complete.mock.calls[0][0] as unknown as Record<string, unknown>;
    expect(input).toMatchObject({
      feature: 'library-map',
      preserveJobState: true,
      slot: 'fast',
      userId: 7,
      maxOutputTokens: 3500,
    });
    expect(String(input.user)).not.toMatch(/private|progress|annotations|path/);
    expect(f.ledger.readerSpend).toHaveBeenCalledTimes(2);
    expect(user.settings).toEqual({});
  });
  it('does not spend when consent, feature switch, permission, seed or reader cap fails', async () => {
    const f = setup();
    await expect(f.service.analyze(user, { ...request, consent: false } as never, signal())).rejects.toBeInstanceOf(BadRequestException);
    f.snapshot.features['library-map'].enabled = false;
    await expect(f.service.analyze(user, request, signal())).rejects.toBeInstanceOf(ServiceUnavailableException);
    f.snapshot.features['library-map'].enabled = true;
    f.books.getDetail.mockRejectedValueOnce(new ForbiddenException());
    await expect(f.service.analyze(user, request, signal())).rejects.toBeInstanceOf(ForbiddenException);
    f.ledger.readerSpend.mockResolvedValue({ requests: 3, costMicros: 0 });
    await expect(f.service.analyze(user, request, signal())).rejects.toBeInstanceOf(HttpException);
    expect(f.ai.complete).not.toHaveBeenCalled();
    await expect(f.service.analyze(user, { ...request, source: 'goodreads', providerId: '123' }, signal())).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
  it('never accepts an inaccessible candidate or a wrong-author proposed record', async () => {
    const f = setup();
    f.books.findCardsByIds.mockResolvedValue([]);
    f.answer.json = {
      connections: [relation],
      proposals: [
        {
          title: 'Outside',
          author: 'Someone else',
          mode: 'unexpected',
          theme: 'Scientific ethics',
          reason: relation.reason,
        },
      ],
    } as never;
    const out = await f.service.analyze(user, request, signal());
    expect(out.connections).toEqual([]);
    expect(out.rejectedCount).toBe(2);
  });
  it('verifies AI proposed titles without trusting AI URLs and keeps seed identity', async () => {
    const f = setup();
    f.answer.json = {
      connections: [],
      proposals: [
        {
          title: 'Outside',
          author: 'Author',
          mode: 'unexpected',
          theme: 'Scientific ethics',
          reason: relation.reason,
          url: 'https://untrusted.invalid',
        },
      ],
    } as never;
    const out = await f.service.analyze(user, { source: 'goodreads', providerId: '123', consent: true }, signal());
    expect(out.focus.id).toBe('external:goodreads:123');
    expect(out.connections[0].book.links[0].url).toBe('https://www.goodreads.com/book/show/456');
    expect(out.connections[0].basis).toBe('model-knowledge');
    expect(f.metadata.searchCandidates.mock.calls[0][0]).toMatchObject({
      title: 'Outside',
      author: 'Author',
      resultsPerProvider: 5,
    });
  });
  it('reuses analysis only for the same authorized principal and current metadata/model', async () => {
    const f = setup();
    await f.service.analyze(user, request, signal());
    expect((await f.service.analyze(user, request, signal())).cached).toBe(true);
    expect(f.ai.complete).toHaveBeenCalledTimes(1);
    await f.service.analyze({ ...user, id: 8 }, request, signal());
    expect(f.ai.complete).toHaveBeenCalledTimes(2);
    f.snapshot.features['library-map'].enabled = false;
    await expect(f.service.analyze(user, request, signal())).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('serializes a reader, honors cancellation and sanitizes provider failures', async () => {
    const f = setup();
    let finish!: (value: typeof f.answer) => void;
    f.ai.complete.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const first = f.service.analyze(user, request, signal());
    await vi.waitFor(() => expect(f.ai.complete).toHaveBeenCalledTimes(1));
    await expect(f.service.analyze(user, request, signal())).rejects.toBeInstanceOf(ConflictException);
    finish(f.answer);
    await first;
    const cancelled = new AbortController();
    cancelled.abort();
    await expect(f.service.analyze(user, request, cancelled.signal)).rejects.toThrow();
    f.ai.complete.mockRejectedValueOnce(new AiError('budget', 'private-provider-details'));
    await expect(f.service.analyze({ ...user, id: 9 }, request, signal())).rejects.toMatchObject({
      response: { errorCode: 'LIBRARY_MAP_AI_BUDGET' },
    });
  });
  it('normalizes only catalog metadata and rebuilds source URLs from safe IDs', () => {
    const book = mapMetadata(
      {
        title: '<b>Seed</b>',
        authors: [{ name: 'Writer' }],
        annotations: ['private'],
        progress: 0.0662,
        pairing: 'secret',
      },
      1,
    );
    expect(book).toMatchObject({ title: 'Seed', authors: ['Writer'] });
    expect(JSON.stringify(book)).not.toMatch(/private|pairing|secret|0.0662/);
  });
});
