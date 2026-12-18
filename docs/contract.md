# Data contract

The shapes follow the revenexx Help app field by field, so a server route can pass its answers
through. All types are exported: `import type { HelpMy, HelpTour } from '@revenexx/shop-help-nuxt'`.

`surface` is `shop` or `sales-portal`, `lang` is `de` or `en`. A locale such as `de-AT` is cut to its
language, every other language reads English.

## `load` answers `HelpMy`

```jsonc
{
  "surface": "shop",
  "audience": "contact",                     // guest | contact | rep
  "visible": true,                           // false: no help is drawn
  "welcome": { "enabled": true, "seen": false },
  "checklist": {                             // or null
    "key": "start", "title": "Getting started", "done": 2, "total": 5, "completed": false,
    "items": [{ "id": "1", "title": "Order quickly", "done": false, "tour": "quick-order", "path": "/quick-order", "duration_seconds": 45, "manual": false }]
  },
  "articles": [{ "key": "returns", "title": "Return goods", "pages": ["orders"] }],
  "tours": [{
    "key": "quick-order", "title": "Order quickly", "summary": "From the number to the cart",
    "duration_seconds": 45, "step_count": 4, "pages": ["quick-order"], "start_path": "/quick-order",
    "state": null                            // null | started | completed | abandoned
  }],
  "contact": { "name": "Service", "phone": null, "email": "service@example.com" },
  "request_form": "contact"                  // or null: no request
}
```

`manual: true` marks an item the person ticks off themselves. All others are ticked off by what the
person does. `start_path` may be null.

## `search`, `article`, `tour`

```jsonc
// search: an array of these, or { "items": [...] }
{ "type": "article", "key": "returns", "title": "Return goods", "excerpt": "Open the order" }

// article
{ "key": "returns", "title": "Return goods", "body": "Plain text.\n\n- one\n- two", "pages": ["orders"], "tour": null }

// tour
{
  "key": "quick-order", "title": "Order quickly", "summary": "", "start_path": "/quick-order",
  "duration_seconds": 45, "preview": false,
  "steps": [{ "id": "1", "position": 1, "anchor": "quick-order.sku", "path": "/quick-order", "title": "Article number", "body": "Enter it here.", "placement": "auto", "advance": "next" }]
}
```

`body` is plain text: blank lines separate paragraphs, lines that start with `- ` are list items. It
is rendered through text nodes, so markup in it shows as written. `placement` is `auto`, `top`,
`bottom`, `left` or `right`; where there is no room, another side is used. `advance` is `next`, also when
it is missing, or `click`: the person uses the marked place itself, see [tours](tours.md).

## `progress` takes `HelpProgressEntry`

```jsonc
{ "surface": "shop", "kind": "welcome", "ref": "welcome", "state": "dismissed" }
{ "surface": "shop", "kind": "tour", "ref": "quick-order", "state": "completed", "step": 4 }
{ "surface": "shop", "kind": "item", "ref": "3", "state": "completed" }
```

`acting` and `counts` come along in a session opened for a buyer. The answer may be
`{ "stored": true | false }`.
