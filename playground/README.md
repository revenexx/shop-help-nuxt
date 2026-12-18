# Playground

A small shop that runs `@revenexx/shop-help-nuxt` from source. Its data comes from [demo.ts](demo.ts),
progress is kept in the browser. The browser tests use the same app.

```bash
pnpm install
pnpm dev:prepare
pnpm dev
```

Things to try:

- **Sign in**: the welcome dialog opens, the checklist appears on the home page.
- The tour "Order quickly": crosses two pages and skips a step whose anchor is missing.
- **Full page loads**: the same tour with a page load between the steps.
- `/list?tour=rows`: the person opens a row themselves. `localStorage['demo:slow'] = 'true'` makes the
  next page take three seconds.
- `/?tour=quick-order` as a guest, then sign in.
- `/?tour=draft&tour_preview=secret-draft`: a draft. Nothing is written.
- `/?tour=broken`: a tour without a single element.
- **en / de** switches the language, **Reset** starts over.
