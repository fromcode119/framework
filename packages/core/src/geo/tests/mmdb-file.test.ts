import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MmdbFile } from '@core/geo/mmdb/mmdb-file';
import { PagedFile } from '@core/geo/mmdb/paged-file';

/** Writes small databases byte by byte, as the MaxMind DB format describes them. */
class MmdbBytes {
  static text(value: string): Buffer {
    const bytes = Buffer.from(value, 'utf8');
    return Buffer.concat([MmdbBytes.control(2, bytes.length), bytes]);
  }

  static uint(type: 5 | 6, value: number): Buffer {
    const bytes = Buffer.from(value.toString(16).padStart(8, '0'), 'hex').subarray(type === 5 ? 2 : 0);
    return Buffer.concat([MmdbBytes.control(type, bytes.length), bytes]);
  }

  static map(entries: Array<[Buffer, Buffer]>): Buffer {
    return Buffer.concat([MmdbBytes.control(7, entries.length), ...entries.flat()]);
  }

  static array(values: Buffer[]): Buffer {
    return Buffer.concat([Buffer.from([values.length, 4]), ...values]);
  }

  static pointer(target: number): Buffer {
    return target < 2048
      ? Buffer.from([0x20 | (target >> 8), target & 255])
      : Buffer.from([0x28 | ((target - 2048) >> 16), ((target - 2048) >> 8) & 255, (target - 2048) & 255]);
  }

  private static control(type: number, size: number): Buffer {
    if (size < 29) return Buffer.from([(type << 5) | size]);
    if (size < 285) return Buffer.from([(type << 5) | 29, size - 29]);
    return Buffer.from([(type << 5) | 30, (size - 285) >> 8, (size - 285) & 255]);
  }

  /** A tree in which only `prefix` (a string of bits) leads to the record at `record` in `data`. */
  static file(prefix: string, data: Buffer, record: number, recordSize: 24 | 28 | 32, ipVersion: 4 | 6): Buffer {
    const count = prefix.length;
    const nodes = [...prefix].map((bit, index) => {
      const next = index + 1 < count ? index + 1 : count + 16 + record;
      const [left, right] = bit === '0' ? [next, count] : [count, next];
      const node = Buffer.alloc(recordSize / 4);
      if (recordSize === 32) { node.writeUInt32BE(left, 0); node.writeUInt32BE(right, 4); return node; }
      node.writeUIntBE(left % 2 ** 24, 0, 3);
      node.writeUIntBE(right % 2 ** 24, recordSize === 28 ? 4 : 3, 3);
      return node;
    });
    const metadata = MmdbBytes.map([
      [MmdbBytes.text('node_count'), MmdbBytes.uint(6, count)],
      [MmdbBytes.text('record_size'), MmdbBytes.uint(5, recordSize)],
      [MmdbBytes.text('ip_version'), MmdbBytes.uint(5, ipVersion)],
    ]);
    return Buffer.concat([...nodes, Buffer.alloc(16), data, Buffer.from('\xab\xcd\xefMaxMind.com', 'latin1'), metadata]);
  }
}

describe('MmdbFile', () => {
  let directory: string;
  let file: string;
  beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mmdb-')); file = path.join(directory, 'x.mmdb'); });
  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

  const bits = (bytes: number[]) => bytes.map((byte) => byte.toString(2).padStart(8, '0')).join('');
  const long = 'Ж'.repeat(400);
  // The name is written once, far into the section, and pointed at.
  const filler = MmdbBytes.text('x'.repeat(3000));
  const name = MmdbBytes.text(long);
  const record = MmdbBytes.map([
    [MmdbBytes.text('country'), MmdbBytes.map([[MmdbBytes.text('iso_code'), MmdbBytes.text('BG')]])],
    [MmdbBytes.text('subdivisions'), MmdbBytes.array([MmdbBytes.pointer(filler.length), MmdbBytes.text('')])],
    [MmdbBytes.text('number'), MmdbBytes.uint(6, 4_000_000_000)],
  ]);
  const data = Buffer.concat([filler, name, record]);
  const expected = { country: { iso_code: 'BG' }, subdivisions: [long, ''], number: 4_000_000_000 };

  it.each([24, 28, 32] as const)('finds an address and its record with %i-bit tree entries', (size) => {
    fs.writeFileSync(file, MmdbBytes.file(bits([5, 6, 7]), data, filler.length + name.length, size, 4));
    const database = new MmdbFile(file);
    expect(database.get('5.6.7.200')).toEqual(expected);
    expect(database.get('5.6.8.1')).toBeNull();
    expect(database.get('2001:db8::1')).toBeNull();
    expect(database.get('nonsense')).toBeNull();
    database.close();
  });

  it('finds IPv4 and IPv6 addresses in an IPv6 database', () => {
    fs.writeFileSync(file, MmdbBytes.file(bits([...new Array(12).fill(0), 5, 6]), data, filler.length + name.length, 28, 6));
    const mapped = new MmdbFile(file);
    expect(mapped.get('5.6.7.8')).toEqual(expected);
    expect(mapped.get('::5.6.7.8')).toEqual(expected);
    mapped.close();
    fs.writeFileSync(file, MmdbBytes.file(bits([0x20, 1, 0xd, 0xb8, 0, 0, 0, 1]), data, filler.length + name.length, 24, 6));
    const wide = new MmdbFile(file);
    expect(wide.get('2001:db8:0:1::42')).toEqual(expected);
    expect(wide.get('2001:db8:0:2::42')).toBeNull();
    expect(wide.get('5.6.7.8')).toBeNull();
    wide.close();
  });

  it('refuses a file that is no database', () => {
    fs.writeFileSync(file, 'nothing of the kind');
    expect(() => new MmdbFile(file)).toThrow('Not an MMDB file');
  });

  it('reads across pages, and keeps no more of the file than its share', () => {
    const bytes = Buffer.alloc(PagedFile.PAGE_BYTES * 3 + 7, 0).map((_, index) => index % 251);
    fs.writeFileSync(file, bytes);
    const paged = new PagedFile(file);
    expect(paged.bytes(4090, 5000).equals(bytes.subarray(4090, 9090))).toBe(true);
    expect(paged.bytes(bytes.length - 3, 3).equals(bytes.subarray(-3))).toBe(true);
    expect(() => paged.bytes(bytes.length - 3, 4)).toThrow(RangeError);
    paged.close();
  });
});
