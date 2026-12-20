# Theming

Set custom properties on `:root`. The defaults have no specificity, so yours win wherever they stand.

```css
:root {
  --shop-help-accent: var(--brand);
  --shop-help-radius: 4px;
}
```

| Property | Default | Used for |
| --- | --- | --- |
| `--shop-help-bg`, `--shop-help-fg` | `#fff`, `#1a1f26` | surfaces and text |
| `--shop-help-muted` | `#5a6472` | secondary text, field borders |
| `--shop-help-border`, `--shop-help-hover` | `#d9dee5`, `#f2f5f8` | lines; hover and footer background |
| `--shop-help-accent`, `--shop-help-accent-fg` | `#0f2a44`, `#fff` | buttons, links, progress |
| `--shop-help-success` | `#19713a` | done |
| `--shop-help-radius`, `--shop-help-shadow` | `10px`, a soft shadow | corners and depth |
| `--shop-help-focus` | `3px solid #2f7de1` | outline of the focused element |
| `--shop-help-font` | `inherit` | font family |
| `--shop-help-z-index` | `900` | button and panel |
| `--shop-help-tour-z-index` | `10000` | tour and welcome dialog |
| `--shop-help-offset-x`, `--shop-help-offset-y` | `1.25rem`, `0.75rem` on phones | distance to the corner |
| `--shop-help-button-size`, `--shop-help-panel-width` | `3.25rem`, `23.5rem` | sizes |
| `--shop-help-overlay`, `--shop-help-overlay-opacity` | `#0b1420`, `0.4` | what lies over the page |

For a dark theme, set the colours where the theme switches.

Every element has a `shop-help*` class: `.shop-help__*` for the panel, `.shop-help-checklist__*`,
`.shop-help-welcome__*`, `.shop-help-step` for the tour card (a `.driver-popover`) and `.shop-help-wait` for the line while a
tour waits. For tests use
the data attributes: `data-shop-help-toggle`, `data-shop-help-section`, `data-start-tour`,
`data-article`, `data-shop-help-checklist`, `data-item`, `data-shop-help-welcome`,
`data-shop-help-wait`, and
`data-shop-help="next | previous | skip"` in the card.

A sticky header can hide an element that was scrolled to. Give the anchors room:
`[data-tour] { scroll-margin-top: 6rem; }`.

Place `<ShopHelp>` outside of elements with a `transform` or `filter`: they would hold its fixed
position.
