# Package Module: @fromcode119/document-plan

- Path: `packages/document-plan`

## Purpose

The host-neutral part of deciding a storefront document: the visitor's request as a small interface (`IRequestContext`), the `DocumentRedirect` / `DocumentNotFound` signals a host turns into its own answer, the per-request memo (`RequestScope`), and the server api seam — `ServerApi` reads the api through an `IApiTransport` (`HttpApiTransport` over the network, or `InProcessApiTransport`, which hands each call to the api's own request listener over an in-memory stream pair, so it passes the same middleware with no socket) and the visitor through the request context, both supplied by the host via `ServerApiHost.configure`. On top of that seam sit the resolvers that turn a visited path into a document (`DynamicPageResolver`, `HomePageResolver`, `FrameworkSitePage`), the account guard, the locale and public-settings reads, the redirect and miss lookups, and the memos they share (`RequestScope`, `SiteRevisionMemo`). A host supplies what only it has: its request reader and transport, its own memo for renders outside a request scope (`RequestScope.configureOutsideScope`), and its language packs (`IDocumentCopy`). In front of every document run the proxy rules (`StorefrontDocumentProxyRules`): a site that is not published answers the holding page, a circle site may first send the visitor through its shared sign-in, and a document path is rewritten to the document route. They read the request through `IProxyRequest` and return a `ProxyDecision` the host carries out with its own responses; the plugin-declared root files (`PublicRouteProxy`) are answered here too. Where a visited address leads is decided here too (`StorefrontDocumentRouting.decide`): the holding page of an unpublished site (`HoldingPage`), or a `DocumentRoute` naming the document to gather and render, with redirects and misses thrown as the signals above. A resolved document's plan is gathered here as well (`DocumentPlanGatherer`): its head metadata as `IDocumentMetadata`, the theme's head, the plugin injections as descriptors, the translations, the prefetched page data and the site's visibility, plus the inputs a theme render needs (`ThemeRenderInputs`, `ThemeRenderPlan`). The renderer adds only its own build's assets (`IDocumentAssets`), so a plan can be gathered wherever the api is. Nothing here imports a web framework, a UI library or an extension.

## Workspace Commands

- `npm run build --workspace=@fromcode119/document-plan`
- `npm run dev --workspace=@fromcode119/document-plan`

## Integration Notes

- Keep package responsibilities framework-generic (avoid plugin/theme business logic in package internals).
- Use plugin hooks/collections for domain features; use package APIs for shared runtime concerns.
- Validate with package-local build/test commands before full workspace build.

## Related Docs

- [Architecture](../../architecture.md)
- [Module index](../README.md)
- [Plugin development guide](../../plugin-development-guide.md)
