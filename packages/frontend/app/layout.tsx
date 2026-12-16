import '@/lib/server-api/server-api';
import { FrontendLocaleService, DynamicPageResolver, PluginInjectionRenderer, ResolvedContentMetadata, SiteVisibilityVerdict } from '@fromcode119/document-plan';
import "@/app/globals.css";
import "@/app/auth.css";
// The framework-owned AccountShell stylesheet. Imported HERE rather than inside `account-shell.tsx`:
// a runtime CSS import in that module compiles to a `require()` in `packages/react/dist`, which makes
// the package unimportable by Node and blocks server-rendering a theme.
import "@fromcode119/react/account/account-shell.css";
import "@fromcode119/react/files/file-share.css";
// A plugin widget's frame (PluginWidgetFrame) — same reason as the two above.
import "@fromcode119/react/widgets/plugin-widget-frame.css";
// The one-time storefront notice (StorefrontNoticeBar) — same reason as the ones above.
import "@fromcode119/react/storefront-notice/storefront-notice-bar.css";
import { Metadata } from 'next';
import { InjectionElements } from '@/lib/injection-elements';
import { NextDocumentMetadata } from '@/lib/next-document-metadata';
import { LocalizationUtils } from '@fromcode119/core/client';
import { StorefrontRuntimeGate } from "@/app/components/view/storefront-runtime-gate.client";
import { ThemeAssetsView } from '@/components/theme-assets';
import { ColorSchemeBootScript } from '@/lib/color-scheme-boot-script';
import { SitePreviewBannerView } from '@/lib/document/site-preview-banner-view';
import { SiteEnvironmentBannerView } from '@/lib/document/site-environment-banner-view';
import { SiteBannersView } from '@/lib/document/site-banners-view';
import { SitePreviewBannerStylesheet } from '@/lib/document/site-preview-banner-stylesheet';

export class FrontendRootLayoutRoute {
  static async generateMetadata(): Promise<Metadata> {
    return NextDocumentMetadata.of(await ResolvedContentMetadata.buildSiteMetadata());
  }

  static async render({ children }: Readonly<{ children: React.ReactNode }>) {

    const routingConfig = await DynamicPageResolver.getLocaleRoutingConfig();
    const [headElements, bodyStartElements, documentLocale, preview, nonProduction] = await Promise.all([
      PluginInjectionRenderer.loadHeadDescriptors().then(InjectionElements.elementsOf),
      PluginInjectionRenderer.loadBodyStartDescriptors().then(InjectionElements.elementsOf),
      FrontendLocaleService.resolveDocumentLocale(routingConfig.strategy),
      // The same banner the islands document renders, on the path that does not go through it. Both
      // documents are reachable depending on the rollout flag, and a preview must say so on either.
      SiteVisibilityVerdict.isPreview(),
      SiteVisibilityVerdict.isNonProduction(),
    ]);
    return (
      <html lang={documentLocale} dir={LocalizationUtils.textDirection(documentLocale).value} suppressHydrationWarning>
        <head>
          {/* Pre-paint color-scheme restore (generic, theme-agnostic contract) — see
              `ColorSchemeBootScript`. Serialized from real TypeScript, with the shared
              contract keys supplied from ClientRuntimeConstants; no request/user data
              is interpolated. Must stay synchronous and ahead of any paint. */}
          <script dangerouslySetInnerHTML={{ __html: ColorSchemeBootScript.inlineScript() }} />
          <ThemeAssetsView.render />
          {headElements}
        </head>
        <body>
          <SiteBannersView.render css={SitePreviewBannerStylesheet.css()} bars={[
            SitePreviewBannerView.render({ visible: preview, locale: documentLocale }),
            SiteEnvironmentBannerView.render({ visible: nonProduction, locale: documentLocale }),
          ]} />
          {bodyStartElements}
          {/* The plugin runtime (provider stack + loader) is code-split behind this gate and arrives
              AFTER the paint — see StorefrontRuntimeGate. It renders `children` untouched until then,
              which is exactly what the server renders, so hydration matches. */}
          <StorefrontRuntimeGate>{children}</StorefrontRuntimeGate>
        </body>
      </html>
    );
  }
}
