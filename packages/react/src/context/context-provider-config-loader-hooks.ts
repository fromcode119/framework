import React from 'react';
import { Platform } from '@fromcode119/react-class-components';
import { ApplicationHostUtils, ApiPathUtils, PublicAssetUrlUtils, RuntimeImportMapReadiness } from '@fromcode119/core/client';
import { ICollectionMetadata } from '@react/interfaces/collection-metadata.interface';
import { IMenuCounterpart } from '@react/interfaces/menu-counterpart.interface';
import { ISecondaryPanelState } from '@react/interfaces/secondary-panel-state.interface';
import { ContextProviderStateService } from '@react/context/context-provider-state-service';
import { ThemeCssScoper } from '@react/context/theme-css-scoper';
import { ClientType } from '@fromcode119/core/client';

export class ContextProviderConfigLoaderHooks {
  /** Theme entries and stylesheets this page has mounted — one `@fromcode119/react` instance per page. */
  private static readonly loadedThemeEntries = new Set<string>();
  private static readonly loadedThemeEntryUrls = new Map<string, string>();
  private static readonly loadedThemeCss = new Set<string>();

  static useConfigLoader(args: {
    apiFetch: (path: string, options?: RequestInit & { silent?: boolean; noDedupe?: boolean }) => Promise<any>;
    clientType: ClientType;
    getBaseURL: () => string;
    setServerRuntimeModules: React.Dispatch<React.SetStateAction<Record<string, any>>>;
    setPlugins: React.Dispatch<React.SetStateAction<any[]>>;
    setCollections: React.Dispatch<React.SetStateAction<ICollectionMetadata[]>>;
    setMenuItems: React.Dispatch<React.SetStateAction<any[]>>;
    setSecondaryPanel: React.Dispatch<React.SetStateAction<ISecondaryPanelState>>;
    setCounterpart: React.Dispatch<React.SetStateAction<IMenuCounterpart | null>>;
    setSettings: React.Dispatch<React.SetStateAction<Record<string, any>>>;
    setActiveTheme: React.Dispatch<React.SetStateAction<any>>;
    setThemeVariables: React.Dispatch<React.SetStateAction<Record<string, string>>>;
    setIsReady: React.Dispatch<React.SetStateAction<boolean>>;
    inFlightConfigLoadsRef: React.MutableRefObject<Map<string, Promise<any>>>;
    loadedConfigPathsRef: React.MutableRefObject<Set<string>>;
  }) {
    const {
      apiFetch,
      clientType,
      getBaseURL,
      inFlightConfigLoadsRef,
      loadedConfigPathsRef,
      setActiveTheme,
      setCollections,
      setCounterpart,
      setIsReady,
      setMenuItems,
      setPlugins,
      setSecondaryPanel,
      setServerRuntimeModules,
      setSettings,
      setThemeVariables,
    } = args;

    const loadThemeEntry = React.useCallback(async (baseUrl: string, theme: any) => {
      const themeSlug = String(theme?.slug || '').trim();
      const themeEntry = String(theme?.ui?.entry || '').trim();
      if (!themeSlug || !themeEntry || !Platform.isBrowser) {
        return;
      }

      const entryUrl = themeEntry.startsWith('http')
        ? themeEntry
        : ApiPathUtils.themeUiAssetUrl(baseUrl, themeSlug, themeEntry);
      const versionedEntryUrl = PublicAssetUrlUtils.appendVersion(entryUrl, PublicAssetUrlUtils.themeAssetStamp(theme));
      const registry = ContextProviderConfigLoaderHooks.loadedThemeEntries;
      const slugRegistry = ContextProviderConfigLoaderHooks.loadedThemeEntryUrls;
      const existingEntryUrl = slugRegistry.get(themeSlug) || '';
      if (existingEntryUrl && existingEntryUrl !== versionedEntryUrl) {
        const comparison = ContextProviderConfigLoaderHooks.compareThemeEntryUrls(existingEntryUrl, versionedEntryUrl);
        if (comparison >= 0) {
          return;
        }
      }
      if (registry.has(versionedEntryUrl)) {
        slugRegistry.set(themeSlug, versionedEntryUrl);
        return;
      }

      slugRegistry.set(themeSlug, versionedEntryUrl);

      // The theme bundle imports bare specifiers that only the runtime import map resolves, and a module
      // parsed before the map exists keeps that failure for the document, so nothing
      // fetches it as a module (no `modulepreload` either) before the map is in.
      await RuntimeImportMapReadiness.whenPublished();
      await import(/* webpackIgnore: true */ versionedEntryUrl);
      registry.add(versionedEntryUrl);
    }, []);

    const loadConfig = React.useCallback(async (path?: string) => {
      const resolvedPath = (typeof path === 'string' && path.trim())
        ? path.trim()
        : ContextProviderStateService.getFrontendConfigPath();
      const isFrontendConfigPath = resolvedPath === ContextProviderStateService.getFrontendConfigPath();
      if (isFrontendConfigPath && loadedConfigPathsRef.current.has(resolvedPath)) {
        return;
      }

      const inFlightRequest = inFlightConfigLoadsRef.current.get(resolvedPath);
      if (inFlightRequest) {
        return inFlightRequest;
      }

      const request = (async () => {
        try {
          const base = getBaseURL();
          const data = await apiFetch(resolvedPath, { method: 'GET', silent: true });

          // The storefront config describes the storefront: its plugins carry no `admin` section,
          // its menu is the site's, its settings are the public ones. Once another config (the
          // admin's metadata) has supplied this provider's plugins, collections, menu and settings,
          // a storefront load may only add its theme. Applying the rest replaced the admin's
          // collections with an empty list, so on a site with no active theme — where
          // `getFrontendMetadata()` loads this config — every plugin edit page said its collection
          // did not exist and the admin settings became `{}`.
          const pluginSurfaceOwnedElsewhere = isFrontendConfigPath
            && [...loadedConfigPathsRef.current].some((loadedPath) => loadedPath !== resolvedPath);

          if (data.runtimeModules && !pluginSurfaceOwnedElsewhere) {
            setServerRuntimeModules(data.runtimeModules);
          }

          if (data.plugins && !pluginSurfaceOwnedElsewhere) {
            setPlugins(data.plugins);
            const allCollections: ICollectionMetadata[] = [];
            data.plugins.forEach((plugin: any) => {
              if (plugin.admin?.collections) {
                allCollections.push(...plugin.admin.collections.map((collection: any) => ({
                  ...collection,
                  pluginSlug: plugin.slug,
                })));
              }
            });
            setCollections(allCollections);
          }

          if (data.menu && !pluginSurfaceOwnedElsewhere) {
            setMenuItems(data.menu);
          }

          // Identity-preserving: keeps the previous state object when nothing changed, so a
          // config (re)load without secondary-panel data does not churn the context value.
          if (!pluginSurfaceOwnedElsewhere) {
            const nextSecondaryPanel = data.secondaryPanel;
            setSecondaryPanel((prev) => ContextProviderStateService.resolveNextSecondaryPanelState(prev, nextSecondaryPanel));
          }

          if (!isFrontendConfigPath) {
            setCounterpart(data.counterpart ?? null);
          }

          if (data.settings && !pluginSurfaceOwnedElsewhere) {
            setSettings(data.settings);
          }

          if (data.cssVariables) {
            let style = document.getElementById('fc-theme-variables');
            if (!style) {
              style = document.createElement('style');
              style.id = 'fc-theme-variables';
              document.head.appendChild(style);
            }
            style.textContent = data.cssVariables;
          }

          if (data.activeTheme) {
            setActiveTheme(data.activeTheme);
            setThemeVariables(data.activeTheme.variables || {});

            const theme = data.activeTheme;
            // Skip entirely when the server already put this theme's css in the document, inlined as
            // `<style data-theme="<slug>">` (the frontend's theme-assets.tsx does this to
            // kill the render-blocking external stylesheet) or linked as `<link data-theme="<slug>">`. Re-mounting it as a
            // cross-origin <link> does not just re-download the css: `ui.css` may declare
            // `@font-face` with ROOT-RELATIVE `src` urls, which resolve against the
            // document origin when inlined but against the API origin over this <link> —
            // two urls for one file, so the cache can never dedupe and every face
            // downloads twice. The registry below cannot catch this: it only knows urls
            // IT mounted, and an inlined <style> has no url at all.
            const serverThemeCss = Platform.isBrowser
              && !!document.head.querySelector(`:is(style, link)[data-theme="${CSS.escape(String(theme.slug || ''))}"]`);
            if (theme.ui?.css && !serverThemeCss) {
              const cssRegistry = ContextProviderConfigLoaderHooks.loadedThemeCss;
              theme.ui.css.forEach((cssPath: string) => {
                const fullUrl = cssPath.startsWith('http')
                  ? cssPath
                  : ApiPathUtils.themeUiAssetUrl(base, theme.slug, cssPath);
                const versionedCssUrl = PublicAssetUrlUtils.appendVersion(fullUrl, PublicAssetUrlUtils.themeAssetStamp(theme));
                if (!cssRegistry.has(versionedCssUrl)) {
                  cssRegistry.add(versionedCssUrl);
                  if (clientType === ClientType.ADMIN_UI) {
                    // The admin needs the theme's css only inside block previews; mounted globally,
                    // the theme's element rules restyle the console itself. See ThemeCssScoper.
                    void ContextProviderConfigLoaderHooks.mountScopedThemeCss(versionedCssUrl, theme.slug);
                  } else {
                    const link = document.createElement('link');
                    link.rel = 'stylesheet';
                    link.href = versionedCssUrl;
                    document.head.appendChild(link);
                  }
                }
              });
            }

            try {
              await loadThemeEntry(base, theme);
            } catch (error) {
              console.warn('[Fromcode] Failed to load theme bundle:', error);
            }
          }

          loadedConfigPathsRef.current.add(resolvedPath);
          setIsReady(true);
        } catch (error) {
          console.warn('[Fromcode] Failed to load config:', error);
          setIsReady(true);
        }
      })().finally(() => {
        inFlightConfigLoadsRef.current.delete(resolvedPath);
      });

      inFlightConfigLoadsRef.current.set(resolvedPath, request);
      return request;
    }, [
      apiFetch,
      getBaseURL,
      loadThemeEntry,
      inFlightConfigLoadsRef,
      loadedConfigPathsRef,
      setActiveTheme,
      setCollections,
      setCounterpart,
      setIsReady,
      setMenuItems,
      setPlugins,
      setSecondaryPanel,
      setServerRuntimeModules,
      setSettings,
      setThemeVariables,
    ]);

    return { loadConfig };
  }

  private static compareThemeEntryUrls(leftUrl: string, rightUrl: string): number {
    const leftVersion = ContextProviderConfigLoaderHooks.parseThemeEntryVersion(leftUrl);
    const rightVersion = ContextProviderConfigLoaderHooks.parseThemeEntryVersion(rightUrl);
    const maxLength = Math.max(leftVersion.length, rightVersion.length);

    for (let index = 0; index < maxLength; index += 1) {
      const leftPart = leftVersion[index] ?? 0;
      const rightPart = rightVersion[index] ?? 0;
      if (leftPart !== rightPart) {
        return leftPart > rightPart ? 1 : -1;
      }
    }

    return leftUrl.localeCompare(rightUrl);
  }

  private static parseThemeEntryVersion(url: string): number[] {
    try {
      const parsedUrl = new URL(
        url,
        Platform.isBrowser ? window.location.origin : ApplicationHostUtils.LOCALHOST_ORIGIN,
      );
      return String(parsedUrl.searchParams.get('v') || '')
        .split('.')
        .map((part) => Number(part))
        .filter((part) => Number.isFinite(part));
    } catch {
      return [];
    }
  }

  private static async mountScopedThemeCss(cssUrl: string, themeSlug: string): Promise<void> {
    try {
      const response = await fetch(cssUrl);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const style = document.createElement('style');
      style.setAttribute('data-theme-scoped', themeSlug);
      style.textContent = ThemeCssScoper.scope(await response.text(), new URL(cssUrl, window.location.href).href);
      document.head.appendChild(style);
    } catch (error) {
      console.warn('[Fromcode] Failed to load theme css for previews:', cssUrl, error);
    }
  }
}
