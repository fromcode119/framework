import { describe, expect, it, vi } from 'vitest';
import { AssistantRouter } from '@ai/api/routes';

/** Sends one request through the assistant's own routes, as the given caller. */
class Door {
  readonly reached = vi.fn();

  async knock(path: string, user: unknown): Promise<number> {
    const stop = (_req: any, res: any) => { this.reached(); res.status(200).json({}); };
    const db = { findOne: vi.fn(), find: vi.fn(async () => []) };
    const router = AssistantRouter.create({
      manager: { db, integrations: {}, getPlugins: () => [], getCollections: () => [] }, themeManager: {}, restController: {}, settings: {}, pages: {},
      auth: { requirePermission: () => stop }, mcp: undefined,
    } as any);
    return new Promise((resolve, reject) => {
      const res: any = { status(code: number) { this.code = code; return this; }, json() { resolve(this.code); } };
      (router as any)({ method: 'POST', url: path, originalUrl: path, headers: {}, user, body: {} }, res, reject);
    });
  }
}

describe('the assistant\'s routes', () => {
  it.each(['/admin/assistant/chat', '/admin/assistant/sessions/one/changes/two', '/admin/assistant/actions/execute'])('%s refuses a key and lets a person in', async (path) => {
    const door = new Door();
    expect(await door.knock(path, { id: 1, isApiKey: true, mcpScopes: ['content.*'] })).toBe(403);
    expect(door.reached).not.toHaveBeenCalled();
    expect(await door.knock(path, { id: 1 })).toBe(200);
  });
});
