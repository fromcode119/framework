# Package Module: @fromcode119/media

- Path: `packages/media`

## Purpose

`MediaManager` and the storage drivers (local, S3, Cloudflare R2), image optimisation, SVG sanitising, file-type validation and the media collection.

## Workspace Commands

- `npm run build --workspace=@fromcode119/media`
- `npm run dev --workspace=@fromcode119/media`

## Integration Notes

- Keep package responsibilities framework-generic (avoid plugin/theme business logic in package internals).
- Use plugin hooks/collections for domain features; use package APIs for shared runtime concerns.
- Validate with package-local build/test commands before full workspace build.

## Related Docs

- [Architecture](../../architecture.md)
- [Module index](../README.md)
- [Plugin development guide](../../plugin-development-guide.md)
