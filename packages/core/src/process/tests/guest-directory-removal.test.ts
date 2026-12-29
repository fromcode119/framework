import fs from 'fs';
import os from 'os';
import path from 'path';
import { expect, it, vi } from 'vitest';
import { GuestDirectoryRemoval } from '@core/process/guest-directory-removal';

it('frees the name of a stopped guest at once and empties the disk after it, leaving other guests alone', async () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'guest-removal-'));
  for (const dir of ['one/guest/tmp', 'two', '.gone-earlier/guest']) fs.mkdirSync(path.join(runtime, dir), { recursive: true });
  GuestDirectoryRemoval.remove(runtime, 'one');
  expect(fs.existsSync(path.join(runtime, 'one'))).toBe(false);
  GuestDirectoryRemoval.remove(runtime, 'never-was');
  GuestDirectoryRemoval.sweep(runtime);
  await vi.waitFor(() => expect(fs.readdirSync(runtime)).toEqual(['two']), 5000);
  fs.rmSync(runtime, { recursive: true });
});
