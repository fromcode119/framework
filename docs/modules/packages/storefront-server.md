# Package Module: storefront-server

- Path: `packages/storefront-server`
- Language: Rust (a Cargo crate, not published to npm)

## Purpose

The native storefront server, chosen with `FRONTEND_SERVER=front`. It serves the files and the header
rules (`config/header-rules.json`), asks the api for each page's plan and draws the page itself, with no
Node process unless a site needs a Node render host. With any other setting (the default is `next`) the
frontend container runs the Next.js storefront in `packages/frontend`.

It is built into the images by the Dockerfile's `storefront-front` stage. Themes that ship
`ui-templates/` are rendered by [lyite.js](https://lyitejs.com/), built by the Dockerfile's
`template-renderer` stage.

## Commands

- `cargo build --release` in `packages/storefront-server`

## Related Docs

- [Module index](../README.md)
- [Architecture](../../architecture.md)
- [Configuration](../../configuration.md) — `FRONTEND_SERVER`
