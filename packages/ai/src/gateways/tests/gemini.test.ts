import { afterEach, describe, expect, it, vi } from 'vitest';
import { GeminiGateway } from '@ai/gateways/gemini';

describe('GeminiGateway', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for JSON when the caller needs it, keeps the key out of the address, and joins an answer cut in parts', async () => {
    const parts = [{ text: 'thinking', thought: true }, { text: '{"message":"Добър ' }, { text: 'ден"}' }];
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ candidates: [{ content: { parts } }] }) });
    vi.stubGlobal('fetch', request);
    const client = GeminiGateway.createGeminiClient({ apiKey: 'secret' });

    const answer = await client.chat({ messages: [], json: true });
    const [address, sent] = request.mock.calls[0];
    expect(JSON.parse(answer.content)).toEqual({ message: 'Добър ден' });
    expect(address).not.toContain('secret');
    expect(sent.headers['x-goog-api-key']).toBe('secret');
    expect(JSON.parse(sent.body).generationConfig.responseMimeType).toBe('application/json');

    await client.chat({ messages: [] });
    expect(JSON.parse(request.mock.calls[1][1].body).generationConfig.responseMimeType).toBeUndefined();
  });

  it('tries again when the model is in demand', async () => {
    vi.useFakeTimers();
    const request = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: { message: 'high demand' } }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) });
    vi.stubGlobal('fetch', request);
    const answer = GeminiGateway.createGeminiClient({ apiKey: 'secret' }).chat({ messages: [] });
    await vi.runAllTimersAsync();
    expect((await answer).content).toBe('ok');
    vi.useRealTimers();
  });
});
