# Anchor check

`shop-help-check` opens the pages of all tours and tells which steps find their element. It needs
`playwright-core` and an installed Chrome.

```bash
npx shop-help-check \
  --base https://shop.example.com \
  --expected https://api.example.com/v1/help/anchors/expected?surface=shop \
  > report.json
```

| Option | Meaning |
| --- | --- |
| `--base <url>` | the shop to open |
| `--expected <file or url>` | the JSON of `GET /help/anchors/expected`: `{ "items": [{ "tour", "step", "anchor", "path" }] }` |
| `--surface <name>` | `shop` (default) or `sales-portal` |
| `--header "Name: value"` | sent to the shop, repeatable. Never to another origin |
| `--expected-header "Name: value"` | sent with the request for `--expected`, repeatable |
| `--storage-state <file>` | a Playwright storage state, for pages behind a sign-in |
| `--viewport <w>x<h>` | default `1280x900` |
| `--timeout <ms>` | how long a page may take to show its anchors, default `10000` |
| `--channel <name>` | the installed browser, default `chrome` |

Keep secrets out of the command line: `SHOP_HELP_HEADERS` and `SHOP_HELP_EXPECTED_HEADERS` take the
headers as JSON objects. No header is printed.

Standard output holds only the body for `POST /help/anchors/report`:

```json
{ "surface": "shop", "found": ["cart.items"], "missing": ["cart.checkout"] }
```

What happened page by page goes to standard error. An anchor is found when it is visible on every page
that needs it. A step without a path is looked for on the page of the step before it, and on `/` when
there is none.

| Exit code | Meaning |
| --- | --- |
| 0 | all found |
| 1 | something is missing |
| 2 | the check could not run |

From code: `import { checkAnchors } from '@revenexx/shop-help-nuxt/check'`.
