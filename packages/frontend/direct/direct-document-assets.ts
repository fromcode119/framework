import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { IDocumentAssets } from '@fromcode119/document-plan';
import { StorefrontDocumentAssets } from '@/lib/document/storefront-document-assets';

/**
 * The storefront build's own document assets (the runtime script, the layout's inline CSS, the inline boot scripts
 * and the preview banner's CSS), written once at build time beside the direct server bundle. They are what a
 * document plan carries from this build, and the native front lays them over a plan made by a process that does not
 * have this build — the api — so the document it draws is the one this build would draw.
 *
 * Written by the bundle itself, so the inline scripts are the same text the direct server's own plans carry.
 */
export class DirectDocumentAssets {
  static readonly FILE = 'document-assets.json';

  /** `frontendDirectory` is the storefront package (`packages/frontend`), the directory the storefront runs in. */
  static write(frontendDirectory: string, assets: IDocumentAssets = StorefrontDocumentAssets.INSTANCE): string {
    const file = path.join(frontendDirectory, 'dist-direct', DirectDocumentAssets.FILE);
    writeFileSync(file, JSON.stringify(DirectDocumentAssets.of(assets)));
    return file;
  }

  static of(assets: IDocumentAssets): Record<string, unknown> {
    return {
      runtimeScriptPath: assets.runtimeScriptPath(),
      layoutInlineCss: assets.layoutInlineCss(),
      layoutCssPath: assets.layoutCssPath(),
      inlineScripts: assets.inlineScripts(),
      bannerCss: assets.bannerCss(),
    };
  }
}
