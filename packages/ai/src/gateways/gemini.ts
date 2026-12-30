import { UrlUtils } from '@fromcode119/core/client';
import { IAssistantClient } from '@ai/interfaces/assistant-client.interface';
import { IGeminiConfig } from '@ai/gateways/interfaces/gemini-config.interface';

export class GeminiGateway {
  /** Google closes old models to new keys, so this one has to be a model a key made today may use. */
  static readonly DEFAULT_MODEL = 'gemini-3.5-flash-lite';

  private static readonly BUSY = 503;
  private static readonly WAITS_MS = [1000, 3000];

  /** Google answers 503 for moments at a time when a model is in demand; the same request goes through soon after. */
  private static async send(address: string, request: RequestInit): Promise<Response> {
    for (const wait of GeminiGateway.WAITS_MS) {
      const response = await fetch(address, request);
      if (response.status !== GeminiGateway.BUSY) return response;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    return fetch(address, request);
  }

  static normalizeGeminiConfig(input: Record<string, any>): IGeminiConfig {
      return {
        apiKey: String(input?.apiKey || '').trim(),
        model: String(input?.model || '').trim() || GeminiGateway.DEFAULT_MODEL,
        baseUrl:
          UrlUtils.trimTrailingSlash(String(input?.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').trim() ||
          'https://generativelanguage.googleapis.com/v1beta'),
        temperature: Number.isFinite(Number(input?.temperature)) ? Number(input?.temperature) : 0.2,
        maxTokens: Number.isFinite(Number(input?.maxTokens)) ? Number(input?.maxTokens) : 1200,
      };

  }

  static createGeminiClient(input: Record<string, any>): IAssistantClient {
      const config = GeminiGateway.normalizeGeminiConfig(input);
      if (!config.apiKey) {
        throw new Error('Gemini API key is required for AI Assistant integration.');
      }

      return {
        async chat(params) {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 60000);

          try {
            const temperature = Number.isFinite(Number(params?.temperature))
              ? Number(params.temperature)
              : config.temperature;
            const maxTokens = Number.isFinite(Number(params?.maxTokens))
              ? Number(params.maxTokens)
              : config.maxTokens;

            const allMessages = Array.isArray(params?.messages) ? params.messages : [];
            const systemPrompt = allMessages
              .filter((message: any) => String(message?.role || '').toLowerCase() === 'system')
              .map((message: any) => String(message?.content || '').trim())
              .filter(Boolean)
              .join('\n\n');

            const contents = allMessages
              .filter((message: any) => String(message?.role || '').toLowerCase() !== 'system')
              .map((message: any) => ({
                role: String(message?.role || '').toLowerCase() === 'assistant' ? 'model' : 'user',
                parts: [{ text: String(message?.content || '') }],
              }));

            const response = await GeminiGateway.send(
              `${config.baseUrl}/models/${encodeURIComponent(config.model)}:generateContent`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-goog-api-key': config.apiKey,
                },
                body: JSON.stringify({
                  ...(systemPrompt
                    ? {
                        systemInstruction: {
                          parts: [{ text: systemPrompt }],
                        },
                      }
                    : {}),
                  contents,
                  generationConfig: {
                    temperature,
                    maxOutputTokens: maxTokens,
                    ...(params?.json ? { responseMimeType: 'application/json' } : {}),
                  },
                }),
                signal: controller.signal,
              },
            );

            const payload = await response.json().catch(() => ({} as any));
            if (!response.ok) {
              const message = String(payload?.error?.message || payload?.message || response.statusText || 'Gemini request failed');
              throw new Error(message);
            }

            // One answer may come in several parts, cut anywhere: they are joined as they are. A thought is not the answer.
            const parts = payload?.candidates?.[0]?.content?.parts;
            const content = (Array.isArray(parts) ? parts : [])
              .filter((part: any) => part?.thought !== true)
              .map((part: any) => String(part?.text || ''))
              .join('')
              .trim();

            return {
              content,
              model: config.model,
              usage: payload?.usageMetadata,
              raw: payload,
            };
          } finally {
            clearTimeout(timeout);
          }
        },
      };

  }
}

