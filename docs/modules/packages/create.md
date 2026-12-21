# Package Module: @fromcode119/create

- Path: `packages/create`
- Binary: `create-fromcode`

## Purpose

The `npm create @fromcode119` scaffolder for a new Fromcode Framework project.

```bash
npm create @fromcode119@latest my-site
cd my-site && docker compose up -d
```

By default it writes a project that runs the framework from its published images (linux/amd64 and
linux/arm64) — Docker is the only requirement:

| File | What it is |
|---|---|
| `compose.yaml` | Includes the two files below with `deploy/` as their project directory, so every host path the topology mounts stays inside the project folder |
| `deploy/docker-compose.full-stack.yml`, `deploy/docker-compose.images.yml` | The release's own topology and its prebuilt-image override, copied from `deploy/` at build time |
| `.env` | The release's `deploy/.env.example`, plus `VERSION` (the release the package was published at) and, off Linux, `PLATFORM_LOG_DRIVER=local` |

`--local` (`npm create @fromcode119@latest my-app -- --local`) instead writes an app that runs the
packages of a framework checkout on this machine (`FROMCODE_WORKSPACE_ROOT`, or the checkout the
scaffolder is part of), for working on the framework itself.

## Publishing

The package is published to npm by the `npm` job of `.github/workflows/auto-tag.yml`, at the
framework's own version, so the `VERSION` a new project pins always has images. It uses npm trusted
publishing (no stored token) and runs only while the repository variable `NPM_PUBLISH` is `true`.

## Workspace Commands

- `npm run build -w @fromcode119/create` — compiles `dist/index.js` and `template/proxy.js`, and copies
  the compose files into `server/`.

## Integration Notes

- Keep package responsibilities framework-generic (avoid plugin/theme business logic in package internals).
- Use plugin hooks/collections for domain features; use package APIs for shared runtime concerns.
- Validate with package-local build/test commands before full workspace build.

## Related Docs

- [Module index](../README.md)
- [Architecture](../../architecture.md)
- [Plugin development guide](../../plugin-development-guide.md)
