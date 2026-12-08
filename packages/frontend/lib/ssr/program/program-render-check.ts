import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';
import { ProgramNativeReport } from '@/lib/ssr/program/program-native-report';

/**
 * The COMPARE mode of `ssr_renderer`: the visitor gets the Node world's page, and the native renderer's page
 * for the same request is compared with it, part by part, after the response has gone. The log says for each
 * page whether the two are identical, and where they first differ when they are not; the site's counts and
 * its last different page are kept for the console (`ProgramNativeReport`).
 */
export class ProgramRenderCheck {
  static compare(node: ThemeSsrMarkup, native: Promise<ThemeSsrMarkup | null>, requestPath: string, siteId: string): void {
    const started = Date.now();
    void native.then((markup) => {
      if (!markup) {
        console.info(`[frontend] native check ${requestPath}: not rendered (program not ready or render failed)`);
        ProgramNativeReport.checked(siteId, 'notRendered', requestPath);
        return;
      }
      const expected = node.toParts() as unknown as Record<string, unknown>;
      const actual = markup.toParts() as unknown as Record<string, unknown>;
      const difference = ProgramRenderCheck.firstDifference(expected, actual);
      if (!difference) console.info(`[frontend] native check ${requestPath}: identical (${Date.now() - started} ms)`);
      else console.warn(`[frontend] native check ${requestPath}: DIFFERENT in ${difference}`);
      ProgramNativeReport.checked(siteId, difference ? 'different' : 'identical', requestPath, difference ?? '');
    }, (error: unknown) => {
      console.warn(`[frontend] native check ${requestPath}: failed: ${error instanceof Error ? error.message : String(error)}`);
      ProgramNativeReport.checked(siteId, 'failed', requestPath);
    });
  }

  private static firstDifference(expected: Record<string, unknown>, actual: Record<string, unknown>): string | null {
    for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
      const a = JSON.stringify(expected[key] ?? null);
      const b = JSON.stringify(actual[key] ?? null);
      if (a === b) continue;
      let at = 0;
      while (at < a.length && a[at] === b[at]) at += 1;
      // Where, not what: a page can carry a signed-in visitor's own details, and the log keeps none of them.
      return `${key} at character ${at} (node ${a.length}, native ${b.length} characters)`;
    }
    return null;
  }
}
