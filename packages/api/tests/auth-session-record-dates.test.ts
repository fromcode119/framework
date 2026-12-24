import { describe, expect, it } from 'vitest';
import { AuthSessionRecordService } from '../src/controllers/auth/auth-session-record-service';

describe('AuthSessionRecordService dates', () => {
  it('writes the database\'s dates as ISO text, to the millisecond', () => {
    const row = { id: 's1', token_id: 't1', created_at: new Date('2026-12-24T12:24:39.335Z'), expires_at: '2026-12-31T12:24:39.335Z' };
    const session = AuthSessionRecordService.normalize(row, 't1');
    expect(session.createdAt).toBe('2026-12-24T12:24:39.335Z');
    expect(session.expiresAt).toBe('2026-12-31T12:24:39.335Z');
    expect(session.updatedAt).toBe('');
    expect(session.isCurrent).toBe(true);
  });
});
