import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../ai/ai-budget.service', () => ({ AiBudgetService: class {}, toMicros: (value: number) => Math.round(value * 1_000_000) }));
vi.mock('../ai/ai-connection.service', () => ({
  AiConnectionService: class {
    static secretsOf() {
      return [];
    }
  },
}));
vi.mock('../ai/ai-ledger.repository', () => ({ AiLedgerRepository: class {} }));
vi.mock('../ai/ai-network', () => ({
  AI_MAX_RESPONSE_BYTES: 1_000_000,
  AiHttpService: class {},
  AiNetworkError: class extends Error {},
  classifyAiNetworkError: () => 'unreachable',
}));
vi.mock('../ai/ai-quota.service', () => ({ AiQuotaService: class {}, isQuotaWait: () => false }));
vi.mock('../ai/ai-settings.service', () => ({ AiSettingsService: class {} }));
import { AiClient } from '../ai/ai-client.service';
import { AiLimiterService } from '../ai/ai-limiter';
import { MAP_SCHEMA } from './library-map-analysis';
const request = {
  feature: 'library-map',
  slot: 'fast' as const,
  user: 'Catalog metadata only',
  schema: MAP_SCHEMA,
  maxOutputTokens: 3500,
  preserveJobState: true,
};
function setup() {
  const connections = {
    resolve: vi.fn().mockResolvedValue({
      id: 1,
      apiType: 'openai-chat',
      baseUrl: 'https://model.example/v1',
      key: null,
      headers: [],
      networkProfile: null,
      timeoutMs: 10000,
      maxParallel: 1,
      requestsPerMinute: null,
      jsonSupport: 'schema',
    }),
    markFailing: vi.fn(),
  };
  const snapshot = {
    features: { 'library-map': { enabled: true } },
    slots: { fast: { connectionId: 1, model: 'configured-model', prices: null, jsonMode: 'schema', effort: 'auto' } },
    slotHealth: { fast: { model: 'configured-model', code: 'provider-down' } },
  };
  const settings = { snapshot: vi.fn().mockResolvedValue(snapshot), setSlotHealth: vi.fn(), slots: vi.fn().mockResolvedValue(snapshot.slots) };
  const budget = { checkRequest: vi.fn() };
  const ledger = { insert: vi.fn() };
  const http = {
    send: vi.fn().mockResolvedValue({
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      durationMs: 5,
      text: JSON.stringify({
        model: 'configured-model',
        choices: [{ message: { content: JSON.stringify({ connections: [], proposals: [] }) }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 20 },
      }),
    }),
  };
  const bridge = { jobSlotChoice: vi.fn() };
  const events = { emit: vi.fn() };
  const quota = {
    find: vi.fn().mockResolvedValue({ until: new Date(Date.now() + 3600000) }),
    clear: vi.fn().mockResolvedValue(true),
    record: vi.fn(),
  };
  const client = new AiClient(
    connections as never,
    settings as never,
    budget as never,
    ledger as never,
    new AiLimiterService(),
    http as never,
    bridge as never,
    events as never,
    quota as never,
  );
  return { client, connections, settings, budget, ledger, http, bridge, events, quota };
}
describe('Shared AI client isolation for parked work', () => {
  it('runs the real provider adapter and JSON validator without clearing health/quota or resolving a job', async () => {
    const f = setup();
    const answer = await f.client.complete(request);
    expect(answer.json).toEqual({ connections: [], proposals: [] });
    expect(f.connections.resolve).toHaveBeenCalledWith(1, { preserveHealth: true });
    expect(f.budget.checkRequest).toHaveBeenCalledWith(expect.objectContaining({ feature: 'library-map', preserveJobState: true }));
    expect(f.ledger.insert).toHaveBeenCalledTimes(1);
    expect(f.quota.clear).not.toHaveBeenCalled();
    expect(f.settings.setSlotHealth).not.toHaveBeenCalled();
    expect(f.events.emit).not.toHaveBeenCalled();
    expect(f.bridge.jobSlotChoice).not.toHaveBeenCalled();
    // Existing callers retain the original recovery behavior when they do not opt in.
    await f.client.complete({ ...request, preserveJobState: false });
    expect(f.quota.clear).toHaveBeenCalledTimes(1);
    expect(f.settings.setSlotHealth).toHaveBeenCalledWith('fast', null);
    expect(f.events.emit).toHaveBeenCalledWith('slot.healthy', { slot: 'fast' });
  });
  it('does not mark the shared provider failing after an isolated authentication error', async () => {
    const f = setup();
    f.http.send.mockResolvedValue({
      status: 401,
      headers: new Headers(),
      durationMs: 5,
      text: JSON.stringify({ error: { message: 'Invalid credential', type: 'invalid_request_error', code: 'invalid_api_key' } }),
    });
    await expect(f.client.complete(request)).rejects.toThrow();
    expect(f.connections.markFailing).not.toHaveBeenCalled();
    expect(f.events.emit).not.toHaveBeenCalled();
  });
  it('does not record a shared quota pause for an isolated quota refusal', async () => {
    const f = setup();
    const hooks = f.client as unknown as { quotaRefused(run: unknown, reset: number, message: string, details: unknown): Promise<never> };
    await expect(
      hooks.quotaRefused({ request, connection: { id: 1 }, choice: { model: 'configured-model' }, interactive: true }, 3600, 'Provider quota', {}),
    ).rejects.toMatchObject({ code: 'quota' });
    expect(f.quota.record).not.toHaveBeenCalled();
    expect(f.events.emit).not.toHaveBeenCalled();
  });
});
