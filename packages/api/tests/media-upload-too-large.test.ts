import express from 'express';
import request from 'supertest';
import { MediaRouter } from '@api/routes/media-router';
import { MediaIngestService } from '@api/services/media-ingest-service';

describe('a file over the most the library takes', () => {
  it('is refused with the size, not as an unexpected error', async () => {
    const passthrough = (_req: any, _res: any, next: () => void) => next();
    const auth: any = { guard: () => passthrough, middleware: () => passthrough, requirePermission: () => passthrough };
    const media: any = { upload: vi.fn() };
    const app = express();
    app.use('/media', new MediaRouter({ db: {} } as any, auth, media).router);
    const answer = await request(app).post('/media/upload').attach('file', Buffer.alloc(MediaIngestService.UPLOAD_MAX_BYTES + 1), 'big.zip');
    expect(answer.status).toBe(413);
    expect(answer.body).toEqual({ error: 'file_too_large', message: 'The file is over 25 MB.', maxBytes: MediaIngestService.UPLOAD_MAX_BYTES });
    expect(media.upload).not.toHaveBeenCalled();
  });
});
