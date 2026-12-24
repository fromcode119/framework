import zlib from 'zlib';
import { Request, Response } from 'express';
import { ClientRuntimeConstants, LocalizationUtils, I18nManager } from '@fromcode119/core';

/**
 * The serialized `/system/i18n` body, built once per locale and set of plugins.
 *
 * The bundle is ~250 KB, and the storefront asks for it on every page render: serializing it again
 * each time cost ~40 ms of the api's one thread per page, which every other request then waited
 * behind. The body only changes when a translation is registered (`I18nManager.revision`), so it is
 * kept until then and rebuilt on the next request after.
 *
 * A site's visitor gets it without the plugins' `admin` sections: those name the console's own fields and
 * settings, no page of a site shows them, and they were more than half of what a phone downloaded.
 */
export class I18nResponseBody {
  private static readonly MAX_ENTRIES = 64;
  private static revision = -1;
  private static readonly bodies = new Map<string, string>();
  private static readonly gzipped = new Map<string, Buffer>();
  private static readonly ADMIN = 'admin';

  /** Only a site's own pages say they are the storefront; the console and the server render read it whole. */
  static send(req: Request, res: Response, i18n: I18nManager, locale: string, activeSlugs: Set<string>): void {
    const forVisitor = req.get(ClientRuntimeConstants.CLIENT_HEADER) === ClientRuntimeConstants.CLIENT_TYPES.FRONTEND_UI;
    res.vary(ClientRuntimeConstants.CLIENT_HEADER);
    res.vary('Accept-Encoding');
    res.type('application/json');
    if (!req.acceptsEncodings('gzip')) {
      res.send(I18nResponseBody.for(i18n, locale, activeSlugs, forVisitor));
      return;
    }
    res.setHeader('Content-Encoding', 'gzip');
    res.send(I18nResponseBody.gzip(i18n, locale, activeSlugs, forVisitor));
  }

  /**
   * The same body as {@link for}, gzipped once and kept with it. Safe for a signed-in reader too, unlike
   * the answers `ResponseCompressionPolicy` leaves plain: it holds published wording only, never anything
   * of the reader's and never anything the request sent, so its size tells an attacker nothing.
   */
  static gzip(i18n: I18nManager, locale: string, activeSlugs: Set<string>, forVisitor = false): Buffer {
    const body = I18nResponseBody.for(i18n, locale, activeSlugs, forVisitor);
    const key = I18nResponseBody.key(locale, activeSlugs, forVisitor);
    const cached = I18nResponseBody.gzipped.get(key);
    if (cached) return cached;
    const compressed = zlib.gzipSync(Buffer.from(body, 'utf8'));
    I18nResponseBody.gzipped.set(key, compressed);
    return compressed;
  }

  static for(i18n: I18nManager, locale: string, activeSlugs: Set<string>, forVisitor = false): string {
    const revision = i18n.revision();
    if (revision !== I18nResponseBody.revision) {
      I18nResponseBody.clear();
      I18nResponseBody.revision = revision;
    }
    const key = I18nResponseBody.key(locale, activeSlugs, forVisitor);
    const cached = I18nResponseBody.bodies.get(key);
    if (cached !== undefined) return cached;

    const translations = I18nResponseBody.dictionary(i18n, locale);
    const filtered: Record<string, unknown> = {};
    for (const [slug, data] of Object.entries(translations)) {
      if (activeSlugs.has(slug)) filtered[slug] = forVisitor ? I18nResponseBody.withoutAdmin(data) : data;
    }
    const body = JSON.stringify(filtered);
    if (I18nResponseBody.bodies.size >= I18nResponseBody.MAX_ENTRIES) I18nResponseBody.clear();
    I18nResponseBody.bodies.set(key, body);
    return body;
  }

  private static key(locale: string, activeSlugs: Set<string>, forVisitor: boolean): string {
    return `${forVisitor ? 'visitor' : 'all'}|${locale}|${[...activeSlugs].sort().join(',')}`;
  }

  private static clear(): void {
    I18nResponseBody.bodies.clear();
    I18nResponseBody.gzipped.clear();
  }

  /** One plugin's wording without its console section, whether filed as a branch or as dotted keys. */
  private static withoutAdmin(data: unknown): unknown {
    if (!data || typeof data !== 'object') return data;
    return Object.fromEntries(Object.entries(data)
      .filter(([key]) => key !== I18nResponseBody.ADMIN && !key.startsWith(`${I18nResponseBody.ADMIN}.`)));
  }

  /**
   * The dictionary a tag reads: its own, else the one its language is filed under. Files are named by
   * language (`de.json`, `zh-hant.json`) while a browser or a console asks for `de-AT` or `zh-TW`, and
   * an exact match alone handed those readers English.
   */
  private static dictionary(i18n: I18nManager, locale: string): Record<string, unknown> {
    const exact = i18n.translations.get(locale);
    if (exact) return exact;
    const key = LocalizationUtils.normalizeLocaleCode(locale, { short: true });
    if (!key) return {};
    return i18n.translations.get(key) || i18n.translations.get(key.split('-')[0]) || {};
  }
}
