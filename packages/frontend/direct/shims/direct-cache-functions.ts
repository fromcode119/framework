/** `next/cache`. Nothing here is cached by the framework, so asking for a fresh read has nothing to do. */
export class DirectCacheFunctions {
  static noStore(): void {}
}
