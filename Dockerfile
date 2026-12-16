# FROMCODE FRAMEWORK DOCKERFILE
# Based on framework-plan.md Section 12.1

ARG NODE_BASE_IMAGE=public.ecr.aws/docker/library/node:22-bookworm-slim
FROM ${NODE_BASE_IMAGE} AS base

# System packages. `better-sqlite3` is the ONLY native module in the tree; everything else ships
# prebuilt binaries.
#
# On Debian it needs NO compiler: better-sqlite3's install is `prebuild-install || node-gyp rebuild`,
# and prebuilds are published for this ABI on linux x64 AND arm64, so the first half always wins.
# `build-essential` and `python3` were ~300MB of C++ toolchain in every runtime image for a fallback
# that never fires. If a prebuild is ever missing the install fails loudly at BUILD time, which is
# the right place to find out.
#
# Alpine keeps its compilers: the published prebuilds are glibc, so a musl base really does build
# from source.
#
# postgresql-client and iptables are RUNTIME: the entrypoint provisions roles with psql and applies
# the guest egress rule with iptables.
#
# git is RUNTIME too, and its absence was invisible: the Sources screen ships with the framework and
# is always on, and every remote call it makes — list branches, read a manifest, clone a source —
# died on `spawn git ENOENT`. The screen rendered, the form accepted input, and the answer came back
# empty, which reads as "this repository has no branches". A feature that cannot work without a
# binary must ship the binary.
#
# ca-certificates is why that was not enough on its own: with no system CA store, git's first HTTPS
# call answers `server certificate verification failed. CAfile: none`. Node's fetch had been working
# throughout — it carries its own CA bundle — so the update check reached GitHub while git could not,
# which is a difference no amount of reading the code would have suggested.
RUN if command -v apk >/dev/null 2>&1; then \
            apk add --no-cache \
                postgresql-client \
                git \
                ca-certificates \
                python3 \
                make \
                g++ \
                gcc \
                libc-dev; \
        elif command -v apt-get >/dev/null 2>&1; then \
            apt-get update && apt-get install -y --no-install-recommends \
                postgresql-client \
                git \
                ca-certificates \
                iptables \
            && rm -rf /var/lib/apt/lists/*; \
        else \
            echo "Unsupported base image package manager" >&2; \
            exit 1; \
        fi

WORKDIR /app

# Optimization: Copy package manifests first to leverage Docker cache
COPY package.json package-lock.json ./
COPY packages/admin/package.json ./packages/admin/
COPY packages/ai/package.json ./packages/ai/
COPY packages/api/package.json ./packages/api/
COPY packages/auth/package.json ./packages/auth/
COPY packages/cache/package.json ./packages/cache/
COPY packages/cli/package.json ./packages/cli/
COPY packages/core/package.json ./packages/core/
COPY packages/create/package.json ./packages/create/
COPY packages/database/package.json ./packages/database/
COPY packages/document-plan/package.json ./packages/document-plan/
COPY packages/email/package.json ./packages/email/
COPY packages/frontend/package.json ./packages/frontend/
COPY packages/marketplace-client/package.json ./packages/marketplace-client/
COPY packages/mcp/package.json ./packages/mcp/
COPY packages/mcp-server/package.json ./packages/mcp-server/
COPY packages/media/package.json ./packages/media/
COPY packages/next/package.json ./packages/next/
COPY packages/plugins/package.json ./packages/plugins/
COPY packages/react/package.json ./packages/react/
COPY packages/scheduler/package.json ./packages/scheduler/
COPY packages/sdk/package.json ./packages/sdk/
COPY packages/react-class-components/package.json ./packages/react-class-components/
COPY packages/next-build-codegen/package.json ./packages/next-build-codegen/
COPY packages/typescript-multiple-inheritance/package.json ./packages/typescript-multiple-inheritance/
COPY packages/arch-guard/package.json ./packages/arch-guard/
COPY packages/extension-builder/package.json ./packages/extension-builder/

# Install dependencies
# Install, then drop the platform binaries for the OTHER libc — in the SAME layer, because a
# later `rm` reclaims nothing once the bytes are in the chain.
#
# npm installs optional platform packages for both glibc and musl, so a Debian image was carrying
# @next/swc-linux-*-musl (84MB) and sharp's musl libvips (18MB) that can never be loaded here. Which
# one is dead depends on the base image, and NODE_BASE_IMAGE is overridable, so it is detected
# rather than hardcoded: delete gnu on Alpine, musl everywhere else.
# `set -e` first, and the `|| true` scoped to the `find` ALONE. Chaining it after the whole
# command swallowed a failing `npm install` and let the build continue with no node_modules —
# precisely the failure mode that let a renamed package go unnoticed in build-plugins.sh for a week.
RUN set -e; \
    npm install --no-audit; \
    if [ -f /etc/alpine-release ]; then DEAD='*-gnu'; else DEAD='*musl*'; fi; \
    find node_modules/@next node_modules/@img -maxdepth 1 -name "$DEAD" -type d -prune -exec rm -rf {} + 2>/dev/null || true

# Now copy the rest of the source
COPY . .

# Clean any accidentally copied host artifacts from packages
RUN find packages -name "dist" -type d -exec rm -rf {} + 2>/dev/null || true && \
    find . -name "*.tsbuildinfo" -delete 2>/dev/null || true

# The framework's OWN extensions arrive ready to run.
#
# Their dependencies used to be installed on first boot, which fails on a deployment: the runtime
# user cannot write npm's cache (`EACCES /root/.npm`), so the extension errored on every start of a
# freshly pulled image. A bundled extension is product, not something the operator installs — the
# build has the network and the permissions, so it installs them here, once.
# ===================================
# SHARED BUILDER — compiles all packages sequentially.
# All per-service targets inherit from this stage so that
# docker compose build (which starts all services in parallel)
# never runs more than one tsc/next-build at a time.
# On a memory-constrained host (4 GB) parallel tsc processes
# caused OOM → exit code 2.
# ===================================
# Declares how this installation was deployed. The in-place updater cannot work from an image — the
# code is a read-only layer, and the next `compose up` would restore it anyway — so the admin says so
# instead of offering a button that fails on a permissions error.
ENV FROMCODE_DEPLOYMENT=image
# glibc gives every thread that calls malloc an arena of its own (up to 8 per core) and keeps what it
# freed there. Node's background threads (JIT compiler, GC, the libuv pool doing zlib and scrypt, sharp)
# each grew one: a one-shop api held 15 of them, 424 MB of its 760 MB, none of it live data. Two arenas
# keep that memory reusable and cost nothing measurable for a process whose JavaScript is one thread.
ENV MALLOC_ARENA_MAX=2

# The template renderer: a native program that renders a theme's `ui-templates/` to the same HTML the
# component render writes, with no JavaScript runtime in the process, and runs a site's translated program
# (`ssr_renderer`). Built from a pinned commit, on the same Debian release as the runtime image so it links
# against the same glibc. Its translator (TypeScript, run by Node) ships beside it. A theme without
# templates on a site that renders with Node never starts it.
FROM public.ecr.aws/docker/library/rust:1-bookworm AS template-renderer
ARG TEMPLATE_RENDERER_REPO=https://github.com/fromcode119/lyitejs.git
ARG TEMPLATE_RENDERER_REF=c92328bf72540b1bb679dbbdd2734025c0739097
ARG TEMPLATE_RENDERER_BIN=lyite
WORKDIR /src
RUN git init -q . && git remote add origin "$TEMPLATE_RENDERER_REPO" && \
    git fetch -q --depth 1 origin "$TEMPLATE_RENDERER_REF" && git checkout -q FETCH_HEAD && \
    cargo build --release --locked && \
    install -D -m 0755 "target/release/$TEMPLATE_RENDERER_BIN" /out/template-renderer && \
    install -D -m 0644 data/lyite-icu.dat /out/lyite-icu.dat

# The storefront server (`FRONTEND_SERVER=front`): a native HTTP server that serves the files and draws every
# page itself from the api's plan, with no Node process unless a site needs a Node render host. It is also the
# frontend container's command: with any other setting it replaces itself with the Next launcher.
FROM public.ecr.aws/docker/library/rust:1-bookworm AS storefront-front
WORKDIR /src
COPY config/header-rules.json config/header-rules.json
COPY packages/storefront-server packages/storefront-server
RUN cd packages/storefront-server && cargo build --release --locked && \
    install -D -m 0755 target/release/storefront-server /out/storefront-server

# One function for the plugin processes: give the C allocator's free memory back (`packages/core/native`).
# Built on the runtime image's Debian release, like the two above; it links against that glibc.
FROM public.ecr.aws/docker/library/rust:1-bookworm AS memory-release
WORKDIR /src
COPY packages/core/native/memory-release ./
RUN cargo build --release --locked && install -D -m 0644 target/release/libmemory_release.so /out/memory-release.node

FROM base AS builder
ARG NEXT_PUBLIC_ADMIN_APPEARANCE=
ENV NEXT_PUBLIC_ADMIN_APPEARANCE=$NEXT_PUBLIC_ADMIN_APPEARANCE
# Verify @fromcode119 workspace symlinks were created by npm install
RUN echo "--- @fromcode119 workspace packages ---" && ls node_modules/@fromcode119/ && echo "--- Node version ---" && node --version
# Separate RUN steps so each process fully releases memory before the
# next one starts, and Docker can cache each layer independently.
# Output written to file then replayed so errors appear at the END of the layer
# log (Coolify log viewer only shows the tail of each step's output).

# The ORDER of these steps is defined ONCE, in the root package.json (build:tooling / build:runtime /
# build:libs, composed as build:packages). Every consumer that builds this framework from source — this
# Dockerfile, the marketplace image, CI — calls those scripts. Never inline the sequence again: the
# marketplace carried a hand-copied `tsc -b <hardcoded list>` that silently went stale when reactor/typescript-multiple-inheritance/
# next-build-codegen were added, and its deploys died with 939 "Cannot find module '@fromcode119/react-class-components'" errors.

# Step 1: reactor → typescript-multiple-inheritance → next-build-codegen. reactor FIRST of all — core (LocaleSwitcher etc.), react
# (PluginComponent), the AI extension and admin (AdminComponent) all `extends Reactor`, so its built type
# declarations must exist before ANY project (including the api graph, which compiles core) is compiled.
# typescript-multiple-inheritance owns the package-private @alias build; next-build-codegen's esbuild plugins are consumed by the ai package's
# post-build `next-build-codegen stamp-client` and by admin's `next-build-codegen with-middleware`.
RUN npm run build:tooling > /tmp/build-tooling.log 2>&1; ec=$?; \
    tail -80 /tmp/build-tooling.log; \
    [ $ec -ne 0 ] && echo "" && echo "=== build:tooling FAILED (exit $ec) — ERRORS ABOVE ===" && exit $ec; \
    echo "=== build:tooling OK ==="

# Step 2: API runtime project graph only (avoids compiling UI-only transitive packages via shared SDK
# aliases), then mirror the api's non-TS assets into dist — `tsc -b` does not copy Handlebars templates.
RUN npm run build:runtime > /tmp/build-runtime.log 2>&1; ec=$?; \
    cat /tmp/build-runtime.log; \
    [ $ec -ne 0 ] && echo "" && echo "=== build:runtime FAILED (exit $ec) — ERRORS ABOVE ===" && exit $ec; \
    echo "=== build:runtime OK ==="

# Step 3a: Per-icon data modules. This MUST run before build:libs, not after: it emits
# `packages/react/src/icons/lucide-icon-names.generated.json`, which @fromcode119/react imports at
# COMPILE time. The file is gitignored, so a fresh checkout does not have it and build:libs fails
# with TS2307 — invisible on a developer machine where a previous run left one behind.
# The Next bundles also bake the lucide version into the icon URL, so the files must exist for
# exactly that version (the drift test guards it) or every icon 404s in the image.
RUN npm run build:frontend-icons > /tmp/build-frontend-icons.log 2>&1; ec=$?; \
    tail -n 40 /tmp/build-frontend-icons.log; exit $ec

# Step 3: react → sdk → ai. The SDK (and the AI extension) consume react's built type declarations
# (e.g. PluginContextRegistry), so react must be compiled before sdk.
RUN npm run build:libs > /tmp/build-libs.log 2>&1; ec=$?; \
    tail -120 /tmp/build-libs.log; \
    [ $ec -ne 0 ] && echo "" && echo "=== build:libs FAILED (exit $ec) — ERRORS ABOVE ===" && exit $ec; \
    echo "=== build:libs OK ==="

# Step 3c: the CLI, compiled. The gateway, edge and updater are CLI commands; they used to start through
# `tsx`, which keeps a TypeScript compiler and every transpiled module in memory for the life of the
# process: ~250 MiB each against ~100 MiB for the same command from dist (measured on this image).
RUN npm run build --workspace=@fromcode119/cli > /tmp/build-cli.log 2>&1; ec=$?; \
    cat /tmp/build-cli.log; \
    [ $ec -ne 0 ] && echo "" && echo "=== build:cli FAILED (exit $ec) — ERRORS ABOVE ===" && exit $ec; \
    echo "=== build:cli OK ==="

# Step 4: Build admin UI
RUN npm run build:admin > /tmp/build-admin.log 2>&1; ec=$?; \
    tail -80 /tmp/build-admin.log; \
    [ $ec -ne 0 ] && echo "" && echo "=== build:admin FAILED (exit $ec) — ERRORS ABOVE ===" && exit $ec; \
    echo "=== build:admin OK ==="

# Step 5: Build frontend
RUN npm run build:frontend > /tmp/build-frontend.log 2>&1; ec=$?; \
    tail -80 /tmp/build-frontend.log; \
    [ $ec -ne 0 ] && echo "" && echo "=== build:frontend FAILED (exit $ec) — ERRORS ABOVE ===" && exit $ec; \
    echo "=== build:frontend OK ==="

# Step 6: Build the storefront runtime bundle — ONE classic script under public/fc-runtime/, built by
# Vite from the SAME alias/stub map next.config.js reads (config/next-config-aliases.ts). Runs after
# build:frontend because Next serves public/ from disk at runtime; nothing in .next depends on it.
RUN npm run build:frontend-runtime > /tmp/build-frontend-runtime.log 2>&1; ec=$?; \
    tail -80 /tmp/build-frontend-runtime.log; \
    [ $ec -ne 0 ] && echo "" && echo "=== build:frontend-runtime FAILED (exit $ec) — ERRORS ABOVE ===" && exit $ec; \
    echo "=== build:frontend-runtime OK ==="

# Step 7: The theme render host — the one storefront module that runs OUTSIDE Next, as its own process
# per theme world (T5b). Bundled here so the image ships it; without it the storefront says so and renders
# worlds in-process.
RUN npm run build:frontend-host > /tmp/build-frontend-host.log 2>&1; ec=$?; \
    tail -40 /tmp/build-frontend-host.log; \
    [ $ec -ne 0 ] && echo "" && echo "=== build:frontend-host FAILED (exit $ec) — ERRORS ABOVE ===" && exit $ec; \
    echo "=== build:frontend-host OK ==="

# Step 7a: The storefront's document code bundled without Next. The next step runs it to write this build's
# document assets, which the storefront server lays over every plan.
RUN npm run build:frontend-direct > /tmp/build-frontend-direct.log 2>&1; ec=$?; \
    tail -40 /tmp/build-frontend-direct.log; \
    [ $ec -ne 0 ] && echo "" && echo "=== build:frontend-direct FAILED (exit $ec) — ERRORS ABOVE ===" && exit $ec; \
    echo "=== build:frontend-direct OK ==="

# Step 7a': This build's document assets (runtime script, layout CSS, inline boot scripts, banner CSS) beside the
# direct bundle, for the native front to lay over a plan made where this build is not. Needs Next's build and the
# runtime bundle above; a document with no runtime script would boot nothing, so an empty one fails the build.
RUN npm run build:frontend-assets > /tmp/build-frontend-assets.log 2>&1; ec=$?; \
    tail -5 /tmp/build-frontend-assets.log; \
    [ $ec -ne 0 ] && echo "=== build:frontend-assets FAILED (exit $ec) ===" && exit $ec; \
    grep -q '"runtimeScriptPath":"/' packages/frontend/dist-direct/document-assets.json || { echo "=== build:frontend-assets FAILED: no runtime script ===" && exit 1; }; \
    echo "=== build:frontend-assets OK ==="

# Beside core's built output, where a plugin process looks for it.
COPY --from=memory-release /out/memory-release.node packages/core/dist/native/memory-release.node

COPY --from=storefront-front /out/storefront-server packages/frontend/dist-direct/storefront-server

# Step 7b: The template renderer next to the render host, where the storefront looks for it.
COPY --from=template-renderer /out/template-renderer packages/frontend/dist-host/template-renderer
# Its ICU data (collation, segmentation, units): read from beside the binary, mapped once for every site.
COPY --from=template-renderer /out/lyite-icu.dat packages/frontend/dist-host/lyite-icu.dat

# Step 7c: The prelude: the framework's half of every site's translated program (`ProgramWorld` and the SDK),
# translated once here by the renderer binary itself, so a site's own program translates only its theme and
# plugin bundles when they change. A framework package the prelude cannot resolve to source leaves every page's
# program without it, so every site would quietly render on Node: that fails the build instead.
RUN npm run build:frontend-lyite > /tmp/build-frontend-lyite.log 2>&1; ec=$?; \
    tail -40 /tmp/build-frontend-lyite.log; \
    [ $ec -ne 0 ] && echo "" && echo "=== build:frontend-lyite FAILED (exit $ec) — ERRORS ABOVE ===" && exit $ec; \
    if grep -E 'library @fromcode119/[^ ]* has no runtime export' /tmp/build-frontend-lyite.log; then \
      echo "=== build:frontend-lyite FAILED: a framework package resolved to no source; map it in packages/frontend/lyite/tsconfig.prelude.json ===" && exit 1; \
    fi; \
    echo "=== build:frontend-lyite OK ==="

# Step 7d: What every plugin's process loads as it starts, as one file (`PluginStartupCode`). After every step
# that writes a package's dist: a file older than the code it holds is not used. `NODE_ENV` as at run time.
RUN npm run build:plugin-startup > /tmp/build-plugin-startup.log 2>&1; ec=$?; \
    tail -20 /tmp/build-plugin-startup.log; \
    [ $ec -ne 0 ] && echo "=== build:plugin-startup FAILED (exit $ec) ===" && exit $ec; \
    echo "=== build:plugin-startup OK ==="

# Step 8: Runtime identities (T5c). Every app process gives up root for `node` the moment it starts
# (`PrivilegeDrop`), so what it writes at runtime must be writable by `node`: the Next caches. The build
# caches are dropped first — they are build-time state, and `chown -R` over them would double the layer.
# `deploy/docker-entrypoint.sh` does the same for the MOUNTED directories, which do not exist yet here.
RUN rm -rf packages/frontend/.next/cache packages/admin/.next/cache && \
    mkdir -p packages/frontend/.next/cache packages/admin/.next/cache /home/node && \
    chown -R node:node packages/frontend/.next/cache packages/admin/.next/cache /home/node && \
    chmod +x deploy/docker-entrypoint.sh
ENTRYPOINT ["/app/deploy/docker-entrypoint.sh"]

# ===================================
# MODE 1: API Only
# ===================================
# ===================================
# NO browser in this image — HTML→PDF runs in a SIDECAR
# ===================================
# `npx playwright install --with-deps chromium` used to run here, for one plugin's PDF export.
# With its system libraries that layer was ~977MB on every API-bearing image, and the
# browser sat idle on every install that never exports a PDF.
#
# The plugin now speaks Playwright's wire protocol to a separate browser service and points at it
# from its own settings (its PDF renderer URL); the only thing that ships is the ~13MB
# `playwright-core` client, inside the plugin's own node_modules. `deploy/docker-compose.pdf.yml`
# is that service — one definition, added as a compose overlay. Do not reintroduce a browser here.
FROM builder AS api-only
ENV NODE_ENV=production
EXPOSE 3000
ENV DEPLOYMENT_MODE=api
CMD ["npm", "run", "start", "--workspace=@fromcode119/api"]

# ===================================
# MODE 2: API + Admin
# ===================================
FROM builder AS api-admin
ENV NODE_ENV=production
EXPOSE 3000 3001
ENV DEPLOYMENT_MODE=api-admin
CMD ["npm", "run", "start:api-admin"]

# ===================================
# MODE 3: Full Stack (API + Admin + Frontend)
# ===================================
FROM builder AS full-stack
ENV NODE_ENV=production
EXPOSE 3000 3001 3002
ENV DEPLOYMENT_MODE=full
CMD ["npm", "run", "start:all"]

# ===================================
# MODE 3B: Single-Domain Gateway
# ===================================
FROM builder AS gateway-only
ENV NODE_ENV=production
EXPOSE 3000
ENV DEPLOYMENT_MODE=gateway
CMD ["node", "packages/cli/dist/bin.js", "system", "gateway"]

# ===================================
# MODE 4: Frontend Only (Edge deployment)
# ===================================
FROM builder AS frontend-only
ENV NODE_ENV=production
EXPOSE 3000
ENV DEPLOYMENT_MODE=frontend
# The storefront server itself, not `npm run start`: npm stays resident as the parent of the app and holds
# ~15 MB of a 512 MB container for nothing. `FRONTEND_SERVER=front` makes it the storefront; otherwise it
# execs the Next launcher in its place. The app reads its files relative to its own directory, so it runs
# from there, as `npm --workspace` ran it.
WORKDIR /app/packages/frontend
CMD ["/app/packages/frontend/dist-direct/storefront-server", "--app", "/app/packages/frontend"]

# ===================================
# MODE 5: Admin Only
# ===================================
FROM builder AS admin-only
ENV NODE_ENV=production
EXPOSE 3000
ENV DEPLOYMENT_MODE=admin
CMD ["npm", "run", "start", "--workspace=@fromcode119/admin"]
