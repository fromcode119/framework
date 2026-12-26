/** One value of an MMDB file, and where the bytes after it start. */
export interface IDecodedValue {
  value: unknown;
  next: number;
}
