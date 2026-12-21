# Documentation Site

Welcome to the Fromcode Framework documentation. This site provides everything you need to build, extend, and deploy your platform.

## 📖 Navigation

### [Installation Guide](./installation.md)
Every supported way to install and run Fromcode Framework — local Docker, local Node dev, a production server with zero checkout, Coolify, or a manual image build.


### [Deploying the framework](../deploy/DEPLOYMENT.md)
Prebuilt images, rolling releases, the edge and relays.
### [Configuration](./configuration.md)
Every environment variable: core settings, the database, cache/queue/storage/email integrations, multi-site/gateway, rate limiting.

### [Architecture](./architecture.md)
The Hooked Kernel Architecture, request flow, and the kernel subsystems — security & identity, infrastructure, database layer, multi-site tenancy, admin appearances, i18n, class-based conventions — plus the repository structure.

### [Comparison — Why Fromcode Framework?](./comparison.md)
How Fromcode Framework compares to WordPress, Strapi, Payload, Ghost/Directus, and NestJS/Express.

### [Benchmarks](./benchmarks.md)
Requests per second against Payload, Directus, Strapi, Medusa, PrestaShop, Magento, Drupal Commerce and WordPress + WooCommerce on the same server and data, with the method and its limits.

### [Build & CLI](./cli.md)
Build commands, architecture-check gates, the `fromcode` CLI command reference, and run modes.

### [MCP Server](./mcp-server.md)
Every Fromcode Framework installation as a Model Context Protocol server: security model, tool surface, connecting Claude, shipping a plugin's own tools, and the kernel's built-in AI hooks.

### [Module Documentation Index](./modules/README.md)
Framework package documentation index.

### [Importing From Other Platforms](./importing-from-other-platforms.md)
The kernel primitives an importer plugin builds on: hook-firing record creation, guarded media ingest, add-only redirects, and the legacy password formats a migrated user can sign in with.

### [Backup And Site Transfer](./backup-and-transfer.md)
Operator guide for the system backup API, constrained restore flow, and site-transfer bundle CLI.

### [Certificates and TLS](./certificates-and-tls.md)
How the platform serves HTTPS: uploading a certificate, where keys are stored, expiry warnings, and the vendor-neutral contract an edge proxy consumes.

### [Site Visibility and Preview](./site-visibility-and-preview.md)
What private/unlisted/public actually do, and how a site's own people see it before it is published — including why that needs a one-time link rather than a permission check.

### [Running Plugins You Don't Fully Trust](./untrusted-plugins.md)
What stops a plugin a site uploads from reaching other sites, the platform or the server — every protection and limit — and the operator's checklist: patching, a sandboxing runtime, and what no platform can do for you.

### [Plugin Development Guide](./plugin-development-guide.md)
The plugin ecosystem, plugin structure, and cross-plugin communication rules — plus how to create your own plugins, register collections, and hook into framework events.

### [API Reference](./api-reference.md)
Comprehensive documentation for the REST and GraphQL APIs.

### [Plugin Capabilities](./capabilities.md)
Every capability a plugin can request in `manifest.json`, and the `PluginContext` API each one grants.

### [Frontend Integration](./frontend-plugin-flow.md)
Detailed look at how plugins interact with the Next.js frontend and the UI slot system.

### [Design System](./design-system.md)
The Brutalist-Soft design language for Fromcode Framework plugin UIs.

## 📚 Reference

### Resources & Support

| Resource | Link |
|----------|------|
| 🔒 Security Policy | [SECURITY.md](../SECURITY.md) |
| 📜 License | [LICENSE](../LICENSE) (MIT) |
| 🤝 Contributing | [CONTRIBUTING.md](../CONTRIBUTING.md) |
| 🛡️ Security Monitor source | [packages/core/src/security/](../packages/core/src/security/) |
| 📦 SDK Contract source | [packages/sdk/](../packages/sdk/) |
| 🐛 Issues | [GitHub Issues](https://github.com/fromcode119/framework/issues) |

---

## 🚀 Concept Overview

Fromcode Framework is a **plugin-first** framework. This means the core kernel is kept minimal, handles security and data orchestration, while all functional features (content, commerce, search optimisation) are implemented as self-contained plugins.

### Key Architecture Pieces
- **Kernel (@fromcode119/core)**: Plugin loader, hook manager, and plugin process isolation.
- **Admin Panel (@fromcode119/admin)**: A dynamic React/Next.js interface that adapts based on enabled plugins.
- **Marketplace**: A distribution hub for sharing and installing plugins and themes.
- **SDK (@fromcode119/sdk)**: The only import surface plugins and themes use.
- **CLI (@fromcode119/cli)**: Builds, packs, installs and deploys.

## 🛠️ Developer Resources
- **Command Line Interface**: `fromcode plugin dev`, `fromcode plugin create`.
- **Hooks & Events**: Extend system behavior without modifying core files.
- **Component Overrides**: Replace any part of the UI from your theme or plugin.
