import { PagedFile } from '@core/geo/mmdb/paged-file';
import { IDecodedValue } from '@core/geo/mmdb/interfaces/decoded-value.interface';

/**
 * Values of an MMDB file's data section (the MaxMind DB format, version 2.0): each starts with a control byte
 * naming its type and size. A pointer counts from `base`, where the section it is in starts.
 */
export class MmdbDecoder {
  private static readonly POINTER = 1;
  private static readonly POINTER_OFFSETS = [0, 2048, 526336, 0];
  /** Types past 7 are written as 0 and named by the byte after. */
  private static readonly EXTENDED = 7;

  constructor(private readonly file: PagedFile, private readonly base: number) {}

  decode(offset: number): IDecodedValue {
    const control = this.file.bytes(offset, 1)[0];
    let at = offset + 1;
    let type = control >> 5;
    if (type === MmdbDecoder.POINTER) return this.pointer(control, at);
    if (type === 0) type = MmdbDecoder.EXTENDED + this.file.bytes(at++, 1)[0];
    let size = control & 31;
    if (size >= 29) {
      const extra = size - 28;
      size = [29, 285, 65821][extra - 1] + this.file.bytes(at, extra).readUIntBE(0, extra);
      at += extra;
    }
    switch (type) {
      case 7: return this.map(size, at);
      case 11: return this.array(size, at);
      case 14: return { value: size !== 0, next: at };
      default: return { value: MmdbDecoder.scalar(type, this.file.bytes(at, size)), next: at + size };
    }
  }

  private pointer(control: number, at: number): IDecodedValue {
    const kind = (control >> 3) & 3;
    const bytes = this.file.bytes(at, kind + 1);
    // The longest kind ignores the control byte's three bits; the others start with them.
    const high = kind === 3 ? 0 : (control & 7) * 2 ** (8 * (kind + 1));
    const target = this.base + high + bytes.readUIntBE(0, kind + 1) + MmdbDecoder.POINTER_OFFSETS[kind];
    return { value: this.decode(target).value, next: at + kind + 1 };
  }

  private map(size: number, start: number): IDecodedValue {
    const value: Record<string, unknown> = {};
    let next = start;
    for (let i = 0; i < size; i++) {
      const key = this.decode(next);
      const entry = this.decode(key.next);
      value[String(key.value)] = entry.value;
      next = entry.next;
    }
    return { value, next };
  }

  private array(size: number, start: number): IDecodedValue {
    const value: unknown[] = [];
    let next = start;
    for (let i = 0; i < size; i++) {
      const entry = this.decode(next);
      value.push(entry.value);
      next = entry.next;
    }
    return { value, next };
  }

  private static scalar(type: number, bytes: Buffer): unknown {
    switch (type) {
      case 2: return bytes.toString('utf8');
      case 3: return bytes.readDoubleBE(0);
      case 4: return Buffer.from(bytes);
      case 5:
      case 6: return bytes.length ? bytes.readUIntBE(0, bytes.length) : 0;
      case 8: return bytes.length === 4 ? bytes.readInt32BE(0) : bytes.length ? bytes.readUIntBE(0, bytes.length) : 0;
      case 9:
      case 10: return bytes.length ? BigInt(`0x${bytes.toString('hex')}`) : 0n;
      case 15: return bytes.readFloatBE(0);
      default: throw new Error(`Unknown MMDB value type ${type}`);
    }
  }
}
