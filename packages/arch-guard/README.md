# @fromcode119/arch-guard

Architecture boundary enforcement. Internal to this project — unlike `react-class-components`, `next-build-codegen` and `typescript-multiple-inheritance`, its rules are this platform's own.

Where the others own a technology — React, Next, TypeScript — arch-guard owns the **rules between the parts**:

- a plugin may import only `@fromcode119/sdk`, never `core`/`database`/`api` directly
- a plugin never reads or writes a framework system table
- `db.find` / `db.count` filters live under `where:{}` — a top-level filter is silently ignored
- layer order: route → controller → service → repository, with file-size limits
- a theme override may not reach outside the theme; an appearance may not reach into plugin internals

These are policy, not types — which is why they are not typescript-multiple-inheritance's. Each rule is a class; `src/cli/` holds
one command per guard behind the single `arch-guard` binary, and `arch-guard ci --scope <area>` runs them all.

## Note on `noImplicitAny`

The guards were ported verbatim from JavaScript so their output could be proven identical to the scripts
they replace. That leaves untyped parameters, so `noImplicitAny` is off for this package only. Typing them
is a follow-up — it must not change any count, so it is done after parity is established, not during.
