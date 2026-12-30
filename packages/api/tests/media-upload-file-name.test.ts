import express from 'express';
import request from 'supertest';
import { MediaRouter } from '@api/routes/media-router';

describe('an uploaded file keeps its name', () => {
  const passthrough = (_req: any, _res: any, next: () => void) => next();

  const upload = async (name: string) => {
    const insert = vi.fn(async (_table: string, row: Record<string, unknown>) => ({ id: 1, ...row }));
    const manager: any = { db: { insert } };
    const auth: any = { guard: () => passthrough, middleware: () => passthrough, requirePermission: () => passthrough };
    const media: any = {
      upload: vi.fn(async () => ({ path: 'stored.pdf', mimeType: 'application/pdf', size: 4 })),
      getUrl: (path: string) => `/uploads/${path}`,
    };
    const app = express();
    app.use('/media', new MediaRouter(manager, auth, media).router);
    await request(app).post('/media/upload').attach('file', Buffer.from('test'), name);
    return insert.mock.calls[0]?.[1]?.original_name;
  };

  it('a name in another script is stored as it was written', async () => {
    expect(await upload('Моят личен договор.pdf')).toBe('Моят личен договор.pdf');
  });

  it('a plain name is stored as it was', async () => {
    expect(await upload('contract.pdf')).toBe('contract.pdf');
  });
});
