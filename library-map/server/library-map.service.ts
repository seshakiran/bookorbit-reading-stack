import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { firstValueFrom, take, timeout, toArray } from 'rxjs';
import type {
  DiscoverySource,
  LibraryMapAnalysisRequest,
  LibraryMapAnalysisResponse,
  LibraryMapAiStatus,
  LibraryMapVerifiedBook,
  LibraryMapSavedAnalysis,
  MetadataCandidate,
} from '@bookorbit/types';
import type { RequestUser } from '../../common/types/request-user';
import { principalCacheKey } from '../../common/types/request-user';
import { AiClient } from '../ai/ai-client.service';
import { isAiError, type AiSlotChoice } from '../ai/ai-client.types';
import { AiSettingsService, type AiSettingsSnapshot } from '../ai/ai-settings.service';
import { AiLedgerRepository } from '../ai/ai-ledger.repository';
import { aiMonthKey } from '../ai/ai-month';
import { BookService } from '../book/book.service';
import { DiscoverService } from '../discover/discover.service';
import { MetadataFetchService } from '../metadata-fetch/metadata-fetch.service';
import { ProviderConfigService } from '../metadata-preferences/provider-config.service';
import {
  cleanMapText,
  MAP_MAX_CANDIDATES,
  MAP_PROMPT_VERSION,
  MAP_SCHEMA,
  MAP_SYSTEM,
  mapPrompt,
  matchesProposedBook,
  verifyMapAnalysis,
} from './library-map-analysis';
import { LibraryMapHistoryStore } from './library-map-history';

const FEATURE = 'library-map';
const CACHE_TTL = 20 * 60_000;
const CACHE_SIZE = 100;
export function verifiedMapLink(source: string, id: string): LibraryMapVerifiedBook['links'][number] | null {
  if (source === 'audible' && /^[A-Z0-9]{10}$/.test(id)) return { source, id, url: `https://www.audible.com/pd/${id}` };
  if (source === 'goodreads' && /^\d{1,12}$/.test(id)) return { source, id, url: `https://www.goodreads.com/book/show/${id}` };
  return null;
}
export function mapMetadata(raw: Record<string, unknown>, id: number | string, links: LibraryMapVerifiedBook['links'] = []): LibraryMapVerifiedBook {
  const names = (input: unknown): string[] =>
    (Array.isArray(input) ? input : [])
      .slice(0, 12)
      .map((value) => cleanMapText(value && typeof value === 'object' ? (value as { name?: unknown }).name : value, 200))
      .filter(Boolean);
  return {
    id,
    title: cleanMapText(raw.title, 300),
    authors: names(raw.authors),
    genres: names(raw.genres),
    tags: names(raw.tags),
    series: cleanMapText(raw.seriesName, 200),
    description: cleanMapText(raw.description, 1000),
    links,
  };
}
@Injectable()
export class LibraryMapService {
  private readonly logger = new Logger(LibraryMapService.name);
  private readonly cache = new Map<string, { expires: number; response: LibraryMapAnalysisResponse }>();
  private readonly active = new Set<number>();
  constructor(
    private readonly ai: AiClient,
    private readonly settings: AiSettingsService,
    private readonly ledger: AiLedgerRepository,
    private readonly books: BookService,
    private readonly discovery: DiscoverService,
    private readonly metadata: MetadataFetchService,
    private readonly providers: ProviderConfigService,
    private readonly history: LibraryMapHistoryStore,
  ) {}

  private historyKey(user: RequestUser): string {
    return createHash('sha256')
      .update(
        principalCacheKey(
          user,
          JSON.stringify({
            userId: user.id,
            tokenVersion: user.tokenVersion,
            superuser: user.isSuperuser,
            permissions: [...(user.permissions ?? [])].sort(),
            filters: user.contentFilters,
          }),
        ),
      )
      .digest('hex');
  }
  async latest(user: RequestUser): Promise<LibraryMapSavedAnalysis | null> {
    if (!(await this.settings.snapshot()).features[FEATURE].enabled) return null;
    const sources = await this.sources(user);
    if (!sources.length) return null;
    const saved = await this.history.read(this.historyKey(user));
    if (!saved) return null;
    const allowedExternal = (book: LibraryMapVerifiedBook): LibraryMapVerifiedBook | null => {
      const links = book.links.filter((link) => sources.includes(link.source));
      return typeof book.id === 'number' || links.some((link) => book.id === `external:${link.source}:${link.id}`) ? { ...book, links } : null;
    };
    const analysis = saved.analysis;
    let focus = allowedExternal(analysis.focus);
    if (!focus) return null;
    if (typeof focus.id === 'number') {
      try {
        const current = mapMetadata(
          (await this.books.getDetail(focus.id, user, { deferReadAloudSync: true })) as unknown as Record<string, unknown>,
          focus.id,
        );
        if (current.title !== focus.title || JSON.stringify(current.authors) !== JSON.stringify(focus.authors)) return null;
        focus = current;
      } catch {
        return null;
      }
    }
    const localIds = analysis.connections.map((edge) => edge.book.id).filter((id): id is number => typeof id === 'number');
    const local = await this.books.findCardsByIds(user, localIds);
    const allowed = new Map(local.map((raw) => [raw.id, mapMetadata(raw as unknown as Record<string, unknown>, raw.id)]));
    const connections = analysis.connections.flatMap((edge) => {
      const current = typeof edge.book.id === 'number' ? allowed.get(edge.book.id) : allowedExternal(edge.book);
      if (!current || current.title !== edge.book.title || JSON.stringify(current.authors) !== JSON.stringify(edge.book.authors)) return [];
      return [{ ...edge, book: current }];
    });
    return { ...saved, analysis: { ...analysis, focus, connections, cached: true } };
  }

  async status(user: RequestUser): Promise<LibraryMapAiStatus> {
    const snapshot = await this.settings.snapshot();
    if (!snapshot.features[FEATURE].enabled) return { ready: false, reason: 'disabled' };
    if (!snapshot.slots.fast.model || !snapshot.slots.fast.connectionId) return { ready: false, reason: 'no-model' };
    const sources = await this.sources(user);
    return sources.length ? { ready: true, reason: 'ready' } : { ready: false, reason: 'catalog-disabled' };
  }
  private async sources(user: RequestUser): Promise<DiscoverySource[]> {
    const [status, config] = await Promise.all([this.discovery.status(user), this.providers.getConfig()]);
    return status.enabled ? (status.sources ?? []).filter((source) => config[source]?.enabled !== false) : [];
  }
  private async checkReaderCap(user: RequestUser, snapshot: AiSettingsSnapshot, choice: AiSlotChoice): Promise<void> {
    const feature = snapshot.features[FEATURE];
    const spend = await this.ledger.readerSpend(aiMonthKey(), FEATURE, user.id);
    const dollars = feature.readerMonthlyBudget;
    const requests = feature.readerRequestsPerMonth;
    if (
      (choice.prices !== null && dollars != null && spend.costMicros >= Math.round(dollars * 1_000_000)) ||
      (choice.prices === null && requests != null && spend.requests >= requests)
    ) {
      throw new HttpException(
        {
          errorCode: 'LIBRARY_MAP_READER_CAP',
          message: 'Your monthly Library Map AI allowance is used up.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
  private fromCandidate(raw: MetadataCandidate): LibraryMapVerifiedBook | null {
    const link = verifiedMapLink(raw.provider, raw.providerId);
    if (!link || !raw.title) return null;
    return mapMetadata(raw as unknown as Record<string, unknown>, `external:${link.source}:${link.id}`, [link]);
  }
  private async seed(user: RequestUser, input: LibraryMapAnalysisRequest, sources: DiscoverySource[]): Promise<LibraryMapVerifiedBook> {
    if (input.bookId !== undefined) {
      const raw = await this.books.getDetail(input.bookId, user, {
        deferReadAloudSync: true,
      });
      return mapMetadata(raw as unknown as Record<string, unknown>, input.bookId);
    }
    const link = verifiedMapLink(input.source ?? '', input.providerId ?? '');
    if (!link || !sources.includes(link.source)) throw new BadRequestException('Choose a book from an enabled catalog.');
    const lookup = await this.metadata.lookupById(link.source, link.id);
    const focus = lookup && this.fromCandidate(lookup.candidate);
    if (!focus || focus.id !== `external:${link.source}:${link.id}`) throw new BadRequestException('The catalog could not verify the starting book.');
    return focus;
  }
  private async candidates(
    user: RequestUser,
    focus: LibraryMapVerifiedBook,
    ids: number[],
    sources: DiscoverySource[],
  ): Promise<LibraryMapVerifiedBook[]> {
    const local = await this.books.findCardsByIds(user, ids.slice(0, 12));
    // Consent is explicit for this request; do not change the reader's persistent settings.
    const reader = {
      ...user,
      settings: { ...user.settings, discoveryAcknowledged: true },
    };
    let suggestions: Awaited<ReturnType<DiscoverService['forBook']>>['suggestions'] = [];
    try {
      const response =
        typeof focus.id === 'number'
          ? await this.discovery.forBook(focus.id, reader)
          : await this.discovery.forSuggestion(reader, focus.links[0].source, focus.links[0].id, focus.title, focus.authors[0]);
      suggestions = response.suggestions;
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      // A catalog shelf failure need not prevent verified AI proposals or local analysis.
    }
    const candidates = local.map((book) => mapMetadata(book as unknown as Record<string, unknown>, book.id));
    for (const raw of suggestions.slice(0, 20)) {
      const links = raw.links
        .map((link) => verifiedMapLink(link.source, link.id))
        .filter((link): link is NonNullable<typeof link> => !!link && sources.includes(link.source));
      if (links.length) candidates.push(mapMetadata(raw as unknown as Record<string, unknown>, `external:${links[0].source}:${links[0].id}`, links));
    }
    return [...new Map(candidates.filter((book) => book.id !== focus.id).map((book) => [book.id, book])).values()].slice(0, MAP_MAX_CANDIDATES);
  }
  async analyze(user: RequestUser, input: LibraryMapAnalysisRequest, signal: AbortSignal): Promise<LibraryMapAnalysisResponse> {
    if (input.consent !== true) throw new BadRequestException('Confirm what metadata is sent before running AI analysis.');
    signal.throwIfAborted();
    if ((input.bookId !== undefined) === (input.source !== undefined || input.providerId !== undefined))
      throw new BadRequestException('Choose exactly one library book or external catalog record.');
    if (this.active.has(user.id)) throw new ConflictException('A Library Map analysis is already running for this reader.');
    this.active.add(user.id);
    const started = Date.now();
    this.logger.log(`[library_map.analyze] [start] userId=${user.id} - analysis requested`);
    try {
      const snapshot = await this.settings.snapshot();
      if (!snapshot.features[FEATURE].enabled)
        throw new ServiceUnavailableException({
          errorCode: 'LIBRARY_MAP_OFF',
          message: 'Enable Library Map under AI settings first.',
        });
      const sources = await this.sources(user);
      if (!sources.length) throw new ForbiddenException('External discovery is unavailable for this reader.');
      const choice = await this.ai.resolveSlot('fast', snapshot);
      const focus = await this.seed(user, input, sources);
      if (!focus.title || !focus.authors.length) throw new BadRequestException('The starting book needs a verified title and author.');
      signal.throwIfAborted();
      const candidates = await this.candidates(user, focus, input.candidateIds ?? [], sources);
      signal.throwIfAborted();
      const prompt = mapPrompt(focus, candidates);
      const key = createHash('sha256')
        .update(
          principalCacheKey(
            user,
            JSON.stringify({
              userId: user.id,
              tokenVersion: user.tokenVersion,
              filters: user.contentFilters,
              sources,
              model: choice,
              version: MAP_PROMPT_VERSION,
              prompt,
            }),
          ),
        )
        .digest('hex');
      const cached = this.cache.get(key);
      if (cached && cached.expires > Date.now()) {
        await this.history.save(this.historyKey(user), cached.response);
        this.logger.log(`[library_map.analyze] [end] userId=${user.id} cached=true durationMs=${Date.now() - started} - analysis returned`);
        return { ...cached.response, cached: true };
      }
      await this.checkReaderCap(user, snapshot, choice);
      const answer = await this.ai.complete({
        feature: FEATURE,
        slot: 'fast',
        use: choice,
        userId: user.id,
        preserveJobState: true,
        system: MAP_SYSTEM,
        user: prompt,
        schema: MAP_SCHEMA,
        maxOutputTokens: 3500,
        effort: 'low',
        signal,
        beforeSend: () => this.checkReaderCap(user, snapshot, choice),
      });
      if (answer.finish !== 'stop' || !answer.json) throw new BadGatewayException('The AI model did not finish a usable analysis.');
      const verified = await verifyMapAnalysis(answer.json, focus, candidates, async (title, author) => {
        signal.throwIfAborted();
        try {
          const verificationSignal = AbortSignal.any([signal, AbortSignal.timeout(20000)]);
          const rows = await firstValueFrom(
            this.metadata
              .searchCandidates(
                {
                  title,
                  author,
                  resultsPerProvider: 5,
                  maxCandidatesPerProvider: 5,
                  validateCoverPlaceholders: false,
                  signal: verificationSignal,
                },
                sources,
              )
              .pipe(take(10), timeout({ each: 20000 }), toArray()),
          );
          return (
            rows
              .map((raw) => this.fromCandidate(raw))
              .find((book): book is LibraryMapVerifiedBook => !!book && matchesProposedBook(book, title, author)) ?? null
          );
        } catch {
          signal.throwIfAborted();
          return null;
        }
      });
      signal.throwIfAborted();
      const response: LibraryMapAnalysisResponse = {
        focus,
        ...verified,
        model: answer.model,
        cached: false,
        promptVersion: MAP_PROMPT_VERSION,
      };
      await this.history.save(this.historyKey(user), response);
      this.cache.delete(key);
      this.cache.set(key, { expires: Date.now() + CACHE_TTL, response });
      if (this.cache.size > CACHE_SIZE) this.cache.delete(this.cache.keys().next().value!);
      this.logger.log(
        `[library_map.analyze] [end] userId=${user.id} cached=false connections=${verified.connections.length} rejected=${verified.rejectedCount} durationMs=${Date.now() - started} - analysis returned`,
      );
      return response;
    } catch (error) {
      this.logger.warn(
        `[library_map.analyze] [fail] userId=${user.id} durationMs=${Date.now() - started} errorClass=${error instanceof Error ? error.constructor.name : 'Unknown'} - analysis failed`,
      );
      if (isAiError(error))
        throw new ServiceUnavailableException({
          errorCode: `LIBRARY_MAP_AI_${error.code.toUpperCase().replace(/-/g, '_')}`,
          message:
            error.code === 'budget'
              ? 'The configured AI spending limit has been reached.'
              : error.code === 'slot-empty'
                ? 'Choose a model for the Fast AI slot.'
                : 'The configured AI provider could not finish this analysis.',
        });
      throw error;
    } finally {
      this.active.delete(user.id);
    }
  }
}
