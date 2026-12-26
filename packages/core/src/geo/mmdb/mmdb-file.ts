import net from 'net';
import { MmdbDecoder } from '@core/geo/mmdb/mmdb-decoder';
import { PagedFile } from '@core/geo/mmdb/paged-file';

/**
 * An IP database in the MaxMind DB format, looked up on disk: a search tree over the bits of an address, and the
 * records it leads to. A lookup reads some thirty nodes and one record; the city database is 120 MB, and a process
 * that held it whole grew by that much at its first lookup, for good.
 */
export class MmdbFile {
  private static readonly METADATA_MARKER = Buffer.from('\xab\xcd\xefMaxMind.com', 'latin1');
  /** The format's own bound on how far from the end the metadata may start. */
  private static readonly METADATA_BYTES = 128 * 1024;
  /** Zero bytes between the tree and the records. */
  private static readonly SEPARATOR = 16;
  private static readonly IPV4_PREFIX_BITS = 96;

  private readonly file: PagedFile;
  private readonly nodeCount: number;
  private readonly nodeBytes: number;
  private readonly addressBits: number;
  private readonly records: MmdbDecoder;
  /** Where IPv4 addresses start in an IPv6 tree: the node after 96 zero bits. */
  private readonly ipv4Root: number;

  constructor(path: string) {
    this.file = new PagedFile(path);
    try {
      const metadata = this.metadata();
      this.nodeCount = Number(metadata.node_count);
      this.nodeBytes = Number(metadata.record_size) / 4;
      this.addressBits = Number(metadata.ip_version) === 6 ? 128 : 32;
      if (!this.nodeCount || ![6, 7, 8].includes(this.nodeBytes)) throw new Error('Unreadable MMDB metadata');
      this.records = new MmdbDecoder(this.file, this.nodeCount * this.nodeBytes + MmdbFile.SEPARATOR);
      this.ipv4Root = this.addressBits === 128 ? this.walk(0, Buffer.alloc(MmdbFile.IPV4_PREFIX_BITS / 8)) : 0;
    } catch (error) {
      this.file.close();
      throw error;
    }
  }

  /** The record of a plain IPv4 or IPv6 address; null when the database has none. */
  get(address: string): any | null {
    const version = net.isIP(address);
    if (!version || (version === 6 && this.addressBits === 32)) return null;
    const node = version === 4
      ? this.walk(this.ipv4Root, Buffer.from(address.split('.').map(Number)))
      : this.walk(0, MmdbFile.ipv6Bytes(address));
    if (node <= this.nodeCount) return null;
    return this.records.decode(node - this.nodeCount + this.nodeCount * this.nodeBytes).value;
  }

  close(): void {
    this.file.close();
  }

  /** Follows the address's bits until they lead past the tree's nodes: to a record, or to nothing (`nodeCount`). */
  private walk(from: number, bits: Buffer): number {
    let node = from;
    for (let bit = 0; bit < bits.length * 8 && node < this.nodeCount; bit++) {
      node = this.child(node, (bits[bit >> 3] >> (7 - (bit & 7))) & 1);
    }
    return node;
  }

  private child(node: number, side: number): number {
    const bytes = this.file.bytes(node * this.nodeBytes, this.nodeBytes);
    if (this.nodeBytes === 6) return bytes.readUIntBE(side * 3, 3);
    if (this.nodeBytes === 8) return bytes.readUInt32BE(side * 4);
    // 28-bit records share the middle byte: its high half tops the left one, its low half the right one.
    return side === 0 ? (bytes[3] >> 4) * 2 ** 24 + bytes.readUIntBE(0, 3) : (bytes[3] & 15) * 2 ** 24 + bytes.readUIntBE(4, 3);
  }

  private metadata(): Record<string, unknown> {
    const length = Math.min(this.file.size, MmdbFile.METADATA_BYTES);
    const from = this.file.size - length;
    const marker = this.file.bytes(from, length).lastIndexOf(MmdbFile.METADATA_MARKER);
    if (marker < 0) throw new Error('Not an MMDB file');
    const start = from + marker + MmdbFile.METADATA_MARKER.length;
    return new MmdbDecoder(this.file, start).decode(start).value as Record<string, unknown>;
  }

  /** An address `net.isIP` accepted, as its 16 bytes; a zone (`%eth0`) names an interface, not an address. */
  private static ipv6Bytes(address: string): Buffer {
    let text = address.split('%')[0];
    const dotted = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
    if (dotted) {
      const [a, b, c, d] = dotted.slice(1).map(Number);
      text = `${text.slice(0, dotted.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
    }
    const [head, tail] = text.split('::').map((part) => (part ? part.split(':') : []));
    const groups = tail ? [...head, ...new Array(8 - head.length - tail.length).fill('0'), ...tail] : head;
    const bytes = Buffer.alloc(16);
    groups.forEach((group, index) => bytes.writeUInt16BE(parseInt(group, 16), index * 2));
    return bytes;
  }
}
