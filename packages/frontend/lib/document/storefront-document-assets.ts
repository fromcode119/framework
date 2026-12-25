import { IDocumentAssets, IDocumentInlineScripts } from '@fromcode119/document-plan';
import { ColorSchemeBootScript } from '@/lib/color-scheme-boot-script';
import { EarlyInteractionBuffer } from '@/lib/document/early-interaction-buffer';
import { FrontendLayoutStylesheets } from '@/lib/document/frontend-layout-stylesheets';
import { FrontendRuntimeAssetManifest } from '@/lib/document/frontend-runtime-asset-manifest';
import { RuntimeBootTrigger } from '@/lib/document/runtime-boot-trigger';
import { SessionBootScript } from '@/lib/document/session-boot-script';
import { SitePreviewBannerStylesheet } from '@/lib/document/site-preview-banner-stylesheet';

/** The storefront build's own assets, as every document it renders carries them. */
export class StorefrontDocumentAssets implements IDocumentAssets {
  static readonly INSTANCE = new StorefrontDocumentAssets();

  runtimeScriptPath(): string {
    return FrontendRuntimeAssetManifest.runtimeScriptPath();
  }

  layoutInlineCss(): string {
    return FrontendLayoutStylesheets.inlineCss();
  }

  layoutCssPath(): string {
    return FrontendLayoutStylesheets.publishedPath();
  }

  inlineScripts(): IDocumentInlineScripts {
    const runtime = this.runtimeScriptPath();
    return {
      colorScheme: ColorSchemeBootScript.inlineScript(),
      session: SessionBootScript.inlineScript(),
      earlyInteraction: EarlyInteractionBuffer.inlineScript(),
      runtimeBoot: runtime ? RuntimeBootTrigger.inlineScript(runtime) : '',
    };
  }

  bannerCss(): string {
    return SitePreviewBannerStylesheet.css();
  }
}
