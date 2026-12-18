# Contributing to `@revenexx/shop-help-nuxt`

What the package is and how to use it lives in the [README](README.md). This file covers how work
gets in: setup, the checks, and releases.

## Setup

```bash
pnpm install
pnpm dev:prepare     # stub build + type generation for the module and the playground
pnpm dev             # runs playground/ against the module source
```

The playground brings its own data, see [playground/README.md](playground/README.md).

## Before you push

CI (`.github/workflows/ci.yml`) runs these on every push and pull request against `main`:

| Command | What it checks |
| --- | --- |
| `pnpm lint` | ESLint (`@nuxt/eslint-config`) |
| `pnpm test:types` | `vue-tsc` over the module and its tests |
| `pnpm test` | Vitest: the tours, the components and the anchor check without a browser |
| `pnpm test:browser` | builds the playground and walks through it in an installed Chrome |
| `pnpm build` | `nuxt-module-build`. Run it: a tarball without `dist` is the classic broken release |

`SHOP_HELP_SHOTS=<folder> pnpm test:browser` also writes screenshots.

## Rules of the house

- The package knows no gateway address. Whatever it needs comes through the adapter.
- Texts of the content are data: text nodes only, never `v-html`. driver.js writes HTML, so it only
  gets placeholders (`src/runtime/stage.ts`).
- The types in `src/runtime/types.ts` follow the Help app's contract. A change there is a change on
  both sides.
- Storage may throw, requests may fail, elements may be missing. None of it may disturb the page.

## Commits and pull requests

- English, imperative subject line ("Wait for the element after a page change").
- One logical change per pull request. Reference the issue it belongs to.
- No secrets anywhere, neither in code nor in docs, fixtures or commit messages.

## Releases

[Changesets](https://github.com/changesets/changesets). Every pull request that changes what ships
carries one:

```bash
pnpm changeset       # pick patch / minor / major and describe the change for users
```

On push to `main`, `.github/workflows/release.yml` opens or updates a **Version Packages** pull
request. Merging it bumps the version, writes the changelog and publishes to npm with provenance
through npm OIDC trusted publishing, so there is no `NPM_TOKEN`. The trusted publisher binding is
keyed to this repository **and the workflow filename**, so `release.yml` keeps its name.
