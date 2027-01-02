import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Permission } from '@bookorbit/types';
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
import { ApiKeyPolicyGuard } from '../../common/guards/api-key-policy.guard';
import { PermissionGuard } from '../../common/guards/permission.guard';
import { PermissionService } from '../../common/services/permission.service';
import { LibraryMapAnalysisDto, LibraryMapController } from './library-map.controller';
import { LibraryMapService } from './library-map.service';
describe('Library Map HTTP contract', () => {
  let app: NestFastifyApplication;
  const analyze = vi.fn().mockResolvedValue({ connections: [], cached: false });
  beforeAll(async () => {
    // Vite does not emit the legacy decorator metadata that the production tsc build emits.
    Reflect.defineMetadata('design:paramtypes', [LibraryMapService], LibraryMapController);
    Reflect.defineMetadata('design:paramtypes', [LibraryMapAnalysisDto, Object, Object], LibraryMapController.prototype, 'analyze');
    const module = await Test.createTestingModule({
      controllers: [LibraryMapController],
      providers: [
        {
          provide: LibraryMapService,
          useValue: { analyze, status: () => ({ ready: true }), latest: () => null },
        },
      ],
    }).compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalGuards(new PermissionGuard(new Reflector(), new PermissionService()), new ApiKeyPolicyGuard(new Reflector()));
    app
      .getHttpAdapter()
      .getInstance()
      .addHook('preHandler', (req: { headers: Record<string, string>; user?: unknown }, _reply: unknown, done: () => void) => {
        req.user = {
          id: 7,
          permissions: req.headers['x-test-deny'] ? [] : [Permission.DiscoverExternal],
          ...(req.headers['x-test-key']
            ? {
                credential: {
                  kind: 'api_key',
                  audience: 'api',
                  access: 'write',
                },
              }
            : {}),
        };
        done();
      });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app?.close();
  });
  it('validates consent, IDs, bounds and unknown fields before analysis', async () => {
    for (const payload of [
      { bookId: 1 },
      { bookId: '1', consent: true },
      { bookId: 1, consent: true, progress: 0.0662 },
      {
        bookId: 1,
        consent: true,
        candidateIds: Array.from({ length: 13 }, (_, i) => i + 1),
      },
      { source: 'arbitrary-url', providerId: 'x', consent: true },
    ]) {
      const result = await app.inject({
        method: 'POST',
        url: '/api/v1/library-map/analysis',
        payload,
      });
      expect(result.statusCode).toBe(400);
    }
    expect(analyze).not.toHaveBeenCalled();
    const result = await app.inject({
      method: 'POST',
      url: '/api/v1/library-map/analysis',
      payload: { bookId: 1, consent: true, candidateIds: [2] },
    });
    expect(result.statusCode).toBe(200);
    expect(result.headers['cache-control']).toBe('no-store');
    expect(analyze).toHaveBeenCalledTimes(1);
  });
  it('enforces Discover permission and blocks API keys', async () => {
    for (const headers of [{ 'x-test-deny': '1' }, { 'x-test-key': '1' }]) {
      const result = await app.inject({
        method: 'POST',
        url: '/api/v1/library-map/analysis',
        headers,
        payload: { bookId: 1, consent: true },
      });
      expect(result.statusCode).toBe(403);
    }
    expect(analyze).toHaveBeenCalledTimes(1);
  });
  it('restores through a session-only, permission-checked GET with no shared HTTP cache', async () => {
    const saved = await app.inject({ method: 'GET', url: '/api/v1/library-map/latest' });
    expect(saved.statusCode).toBe(200);
    expect(saved.headers['cache-control']).toBe('no-store');
    for (const headers of [{ 'x-test-deny': '1' }, { 'x-test-key': '1' }]) {
      expect((await app.inject({ method: 'GET', url: '/api/v1/library-map/latest', headers })).statusCode).toBe(403);
    }
    expect(analyze).toHaveBeenCalledTimes(1);
  });
});
