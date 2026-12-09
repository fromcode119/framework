# Package Module: @fromcode119/document-plan

- Path: `packages/document-plan`

## Purpose

The host-neutral part of deciding a storefront document: the visitor's request as a small interface (`IRequestContext`), the `DocumentRedirect` / `DocumentNotFound` signals a host turns into its own answer, the per-request memo (`RequestScope`), and the server api seam — `ServerApi` reads the api through an `IApiTransport` (HTTP today, an in-process dispatch next) and the visitor through the request context, both supplied by the host via `ServerApiHost.configure`. On top of that seam sit the resolvers that turn a visited path into a document (`DynamicPageResolver`, `HomePageResolver`, `FrameworkSitePage`), the account guard, the locale and public-settings reads, the redirect and miss lookups, and the memos they share (`RequestScope`, `SiteRevisionMemo`). A host supplies what only it has: its request reader and transport, its own memo for renders outside a request scope (`RequestScope.configureOutsideScope`), and its language packs (`IDocumentCopy`). Nothing here imports a web framework, a UI library or an extension.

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
