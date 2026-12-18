<div align="center">

# @revenexx/shop-help-nuxt

**In-page help for B2B shops built with Nuxt.**
A "?" button with a help panel, guided tours that cross pages, a start checklist and a welcome dialog. The module draws and guides; where the content comes from is the host's business.

[![npm version](https://img.shields.io/npm/v/@revenexx/shop-help-nuxt?color=2B90B6)](https://www.npmjs.com/package/@revenexx/shop-help-nuxt)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

</div>

---

- **Help for the page on screen.** Articles and tours of the current page come first, then the search, all tours, all articles and the contact.
- **Tours across pages.** A step names an element and, when needed, a page. The tour goes there, waits for the element and highlights it. A step can also ask the person to use the element themselves. A missing element is skipped and reported. A full page load in the middle does not end the tour.
- **Links that start a tour.** `?tour=<key>` works on every page, leaves the address once read and survives a sign-in.
- **No backend, no address.** The host passes an adapter. Credentials stay on its server.
- **Accessible.** Keyboard, focus, names for screen readers, reduced motion, usable from 360 px.
- **Themeable.** CSS custom properties, no Tailwind, no UI library.

## Installation

```bash
npm i @revenexx/shop-help-nuxt     # or pnpm add / yarn add
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['@revenexx/shop-help-nuxt'],
})
```

## Quick start

**1. Pass the adapter** in a plugin. Each function calls a route of your own server.

```ts
// plugins/shop-help.client.ts
export default defineNuxtPlugin((nuxtApp) => {
  provideShopHelp(nuxtApp, {
    load: query => $fetch('/api/help/my', { query }),
    search: (q, context) => $fetch('/api/help/search', { query: { q, ...context } }),
    article: (key, context) => $fetch(`/api/help/articles/${encodeURIComponent(key)}`, { query: context }),
    tour: (key, options) => $fetch(`/api/help/tours/${encodeURIComponent(key)}`, { query: options }),
    progress: body => $fetch('/api/help/progress', { method: 'POST', body }),
  })
})
```

**2. Place the components.** They draw nothing while there is nothing to show.

```vue
<!-- layouts/default.vue -->
<template>
  <slot />
  <ShopHelp />
  <ShopHelpWelcome />
</template>
```

```vue
<!-- pages/account/index.vue -->
<template>
  <ShopHelpChecklist />
</template>
```

**3. Name the pages and the elements.**

```vue
<script setup lang="ts">
setHelpPage('cart')
</script>

<template>
  <ul data-tour="cart.items">…</ul>
</template>
```

**4. After a sign-in without a page load**, read again: `await useShopHelp().reload()`. Call `useShopHelp()` in `setup` and keep what it returns.

## Module options

Config key `shopHelp`.

| Option | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | `false`: nothing is read or drawn, the components stay registered. At runtime: `NUXT_PUBLIC_SHOP_HELP_ENABLED=false` |
| `surface` | `'shop'` | `shop` or `sales-portal`, unless the adapter names one |
| `components` | `true` | register the components |
| `prefix` | `''` | put in front of the component names: `Rx` makes `<RxShopHelp>` |
| `css` | `true` | add the stylesheet. With `false`, import `@revenexx/shop-help-nuxt/styles.css` yourself, for example into a cascade layer. The tours need it |
| `tourParam` | `'tour'` | query parameter that starts a tour |
| `previewParam` | `'tour_preview'` | query parameter with the token of a draft |
| `countsParam` | `'tour_counts'` | query parameter `0` or `1`: does the tour count in a session opened for a buyer |
| `anchorTimeout` | `8000` | how long a step waits for its element after a page change, in milliseconds |
| `pendingMinutes` | `15` | how long a tour from a link waits for the sign-in |
| `labels` | `{}` | single texts per language: `{ de: { help: 'Service' } }` |

## The adapter

`import type { ShopHelpAdapter } from '@revenexx/shop-help-nuxt'`

| Member | Required | Meaning |
| --- | --- | --- |
| `load({ surface, lang, acting })` | yes | everything for this person, or `null` |
| `search(q, { surface, lang })` | yes | the hits, as an array or `{ items }` |
| `article(key, { surface, lang })` | yes | one article, or `null` |
| `tour(key, { surface, lang, preview? })` | yes | one tour with its steps, or `null` |
| `progress(entry)` | yes | stores what happened. `{ stored: false }` keeps the state on screen |
| `surface` | | overrides the module option |
| `lang()` | | the current language, read reactively. Default `$i18n.locale`, else `en` |
| `currentPage()` | | the current page key, read reactively. `setHelpPage()` wins |
| `acting()` | | `true` in a session a sales user opened for a buyer |
| `navigate(path)` | | default: the Nuxt router. Localise the path here |
| `isCurrentPath(path)` | | default: the same path, with or without a language prefix such as `/de` |
| `salesContact()` | | `{ name, photo_url, role, phone, email }` or `null` for the shop's general contact |
| `submitRequest({ form, message, email?, page })` | | sends the panel's own request form |
| `labels()` | | texts of the host, read reactively |
| `onMissingAnchor({ surface, tour, step, anchor, path, preview })` | | a step was skipped |

A read may also throw: `statusCode` or `status` 404 counts as `null`. The shapes are in [docs/contract.md](docs/contract.md).

## Components

### `<ShopHelp>`

The button at the bottom right and its panel.

| | |
| --- | --- |
| Props | `debounce` (`250`): milliseconds between the last key and the search |
| Events | `open`, `close` |
| Slots | `icon`; `contact` with `{ contact }`; `request` with `{ form, page, back }`, replaces the built-in form |

A request is offered when `request_form` is set **and** there is a `request` slot or `submitRequest`.

### `<ShopHelpChecklist>`

| | |
| --- | --- |
| Props | `hideable` (`true`): offer to hide the list on this device |
| Slots | `item` with `{ item, show, tick }` |

"Show me" starts the item's tour, else goes to its page. An open item with `manual: true` also gets a button to tick it off. The list is gone once completed.

### `<ShopHelpWelcome>`

The frame of a dialog that opens once per person. Closing it in any way writes `dismissed`.

| | |
| --- | --- |
| Props | `title`; `tour`: the tour the default action starts; `hold`: do not open yet, for example while a cookie banner asks |
| Events | `open`, `close` |
| Slots | default, `title`, and `actions`. The default and `actions` get `{ close, startTour }` |

## `useShopHelp()`

Call it in `setup`.

| Member | Meaning |
| --- | --- |
| `my`, `visible`, `loading`, `error` | the answer of `load` and its state |
| `lang`, `labels`, `page` | language, texts and page key in use |
| `checklist` | the checklist, `null` once completed, hidden or not offered |
| `isOpen`, `welcomeOpen`, `running`, `notice` | the panel, the welcome dialog, the tour on screen (`{ key, title, step, total, preview, waiting }`), a message |
| `reload()` | reads again |
| `open(articleKey?)`, `close()`, `toggle()` | the panel |
| `startTour(key, { preview?, counts? })` | `true` once it starts; `false` when it cannot or another one runs |
| `stopTour()` | ends it as abandoned |
| `rememberTour(key, { preview?, counts? })` | keeps a tour for after the sign-in |
| `search(q)`, `article(key)` | for your own panel |
| `completeItem(id)`, `hideChecklist(hidden?)`, `dismissWelcome()` | for your own checklist and dialog |
| `setHelpPage(key)` | the page key, without the clean-up of the function below |

Also auto-imported: `setHelpPage(key)`, which forgets the key when the page goes, and `provideShopHelp(nuxtApp, adapter)`.

## Checking the anchors

```bash
npm i -D playwright-core
npx shop-help-check --base https://shop.example.com --expected expected.json
```

Opens the pages of all tours in an installed Chrome and prints which anchors were found. See [docs/anchor-check.md](docs/anchor-check.md).

## More

[How tours behave](docs/tours.md) · [Data contract](docs/contract.md) · [Theming](docs/theming.md) · [Recipes](docs/recipes.md) · [Contributing](CONTRIBUTING.md) · [Third-party code](THIRD-PARTY.md)

## License

[MIT](LICENSE)
