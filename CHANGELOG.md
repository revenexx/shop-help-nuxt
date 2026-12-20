# @revenexx/shop-help-nuxt

## 0.1.2

### Patch Changes

- 7decc13: Buttons and fields the host puts into a slot, such as its own request form, keep the host's text colour. Until now a filled button in there showed dark text.

## 0.1.1

### Patch Changes

- 7ac971c: The page stays readable around a tour step and behind the welcome: `--shop-help-overlay-opacity` is 0.4 instead of 0.6.

## 0.1.0

### Minor Changes

- 9097d3c: First release: the help panel `<ShopHelp>` with search, articles, tours, contact and request, guided tours across pages, with steps the person does themselves, that start from a link and survive a page load and a sign-in, the start checklist `<ShopHelpChecklist>`, the welcome dialog frame `<ShopHelpWelcome>`, the headless `useShopHelp()` composable and the `shop-help-check` command that reports tour steps without an element.
