import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoutingMapClient } from '@cli/services/routing-map-client';
import { EdgeControlClient } from '@cli/services/edge/platform/edge-control-client';

const MAP = { hosts: { 'a.example.com': { app: 'frontend' } }, relays: [], control: null };

describe('RoutingMapClient watching', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    process.env.INTERNAL_SERVICE_SECRET = 'test-secret-for-the-routing-map-client';
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('fetches the map by itself once the api answers, with no request needed', async () => {
    let up = false;
    const fetchImpl = vi.fn(async () => {
      if (!up) throw new Error('fetch failed');
      return new Response(JSON.stringify(MAP), { status: 200 });
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const client = new RoutingMapClient('http://api:3000/api/internal/routing', 30_000, fetchImpl as unknown as typeof fetch);
    client.watch(5_000);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(client.current).toBeNull(); // the api is not up: nothing yet, and nothing thrown

    up = true;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(client.current).not.toBeNull();
    client.unwatch();
  });

  it('does not refetch a fresh map on every tick', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(MAP), { status: 200 }));
    const client = new RoutingMapClient('http://api:3000/api/internal/routing', 30_000, fetchImpl as unknown as typeof fetch);
    client.watch(5_000);
    await vi.advanceTimersByTimeAsync(5_000);
    const afterFirst = fetchImpl.mock.calls.length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(fetchImpl.mock.calls.length).toBe(afterFirst);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchImpl.mock.calls.length).toBe(afterFirst + 1);
    client.unwatch();
  });
});

describe('EdgeControlClient failures', () => {
  it('says why it could not reach the platform', async () => {
    const answer = await new EdgeControlClient('127.0.0.1', 1, 'test').request('GET', '/x', undefined, { insecure: true });
    expect(answer.status).toBe(0);
    expect(answer.error).toBe('ECONNREFUSED');
  });
});
