import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GuestOutputCollector } from '@core/process/guest-output-collector';

/** What a guest left is copied as plain files within a bound; nothing it could point elsewhere is followed. */
describe('GuestOutputCollector', () => {
  let from: string;
  let into: string;
  const collect = (limits = { maxBytes: 100, maxFiles: 10 }) => new GuestOutputCollector(limits).collect(from, (name) => name.startsWith('program.'), into);

  beforeEach(() => {
    from = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-out-'));
    into = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-in-'));
    fs.mkdirSync(path.join(from, 'program.data'));
    fs.writeFileSync(path.join(from, 'program.data', '1.js'), 'one');
    fs.writeFileSync(path.join(from, 'program.json'), '{}');
    fs.writeFileSync(path.join(from, 'other'), 'x');
  });

  afterEach(() => { for (const dir of [from, into]) fs.rmSync(dir, { recursive: true, force: true }); });

  it('copies the named files and directories only', () => {
    collect();
    expect(fs.readFileSync(path.join(into, 'program.data', '1.js'), 'utf8')).toBe('one');
    expect(fs.existsSync(path.join(into, 'other'))).toBe(false);
  });

  it('refuses a link, too many bytes and too many files', () => {
    expect(() => collect({ maxBytes: 4, maxFiles: 10 })).toThrow(/bytes/);
    fs.rmSync(into, { recursive: true });
    fs.mkdirSync(into);
    expect(() => collect({ maxBytes: 100, maxFiles: 2 })).toThrow(/files/);
    fs.rmSync(into, { recursive: true });
    fs.mkdirSync(into);
    fs.symlinkSync('/etc/passwd', path.join(from, 'program.link'));
    expect(() => collect({ maxBytes: 1_000_000, maxFiles: 10 })).toThrow();
  });

  it('reads the end of a text file, and nothing through a link', () => {
    fs.symlinkSync('/etc/passwd', path.join(from, 'said'));
    expect(GuestOutputCollector.readText(from, 'program.json', 1)).toBe('}');
    expect(GuestOutputCollector.readText(from, 'said', 100)).toBe('');
    expect(GuestOutputCollector.readText(from, 'absent', 100)).toBe('');
  });
});
