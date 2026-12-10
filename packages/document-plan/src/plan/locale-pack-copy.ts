import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { LocalizationUtils } from '@fromcode119/core/client';
import { IDocumentCopy } from '../interfaces/document-copy.interface';

/**
 * Words looked up by key in language packs (`<locale>.json`, nested objects of text): the locale's pack first,
 * then English, then the key itself. The same lookup the storefront's own copy makes, for a host that reads the
 * storefront's packs from disk.
 */
export class LocalePackCopy implements IDocumentCopy {
  private constructor(private readonly packs: Record<string, Record<string, unknown>>) {}

  /** Every `<locale>.json` in `directory`. */
  static fromDirectory(directory: string): LocalePackCopy {
    const packs: Record<string, Record<string, unknown>> = {};
    for (const file of readdirSync(directory).filter((name) => name.endsWith('.json'))) {
      packs[file.slice(0, -'.json'.length)] = JSON.parse(readFileSync(path.join(directory, file), 'utf8')) as Record<string, unknown>;
    }
    return new LocalePackCopy(packs);
  }

  t(locale: string, key: string): string {
    const short = LocalizationUtils.normalizeLocaleCode(locale || 'en', { short: true }) || 'en';
    return LocalePackCopy.lookup(this.packs[short], key) ?? LocalePackCopy.lookup(this.packs.en, key) ?? key;
  }

  private static lookup(pack: Record<string, unknown> | undefined, key: string): string | undefined {
    const value = key.split('.').reduce<unknown>((node, part) => (node && Object.prototype.toString.call(node) === '[object Object]' ? (node as Record<string, unknown>)[part] : undefined), pack);
    return Object.prototype.toString.call(value) === '[object String]' ? String(value) : undefined;
  }
}
