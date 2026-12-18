# How tours behave

## Finding the element

A step points at `data-tour="<anchor>"`. Of several matches the first visible one is taken, so a
folded twin for small screens does no harm. After a page change the tour waits up to `anchorTimeout`
for it, on the page that is already there up to 1.5 seconds.

| Situation | What happens |
| --- | --- |
| the element does not show up | the step is skipped and `onMissingAnchor` is called. The count stays: "Step 3 of 5" follows "Step 1 of 5" |
| no step can be shown | nothing is written, the person reads that the tour is not available |
| the element is drawn again | the highlight moves to the new one |
| the element goes and does not come back | the tour goes on with the next step |

## Pages

`path` sends the person to a page. A step without one is on the page of the step before it; the first
step falls back to `start_path`. Only paths of the same site are followed (`/cart`, never
`//elsewhere`). Being on the page is a matter of the path alone: a different query does not
send the person there again.

| Situation | What happens |
| --- | --- |
| the person clicks through to the next step's page | the tour goes on there |
| the person goes somewhere else | the tour ends as abandoned |
| the page loads in full, or is reloaded | the tour goes on where it was, up to 30 minutes later |

The state lies in `sessionStorage` (`shop-help:run`). Without storage a tour still runs, but not
across a full page load.

## Keyboard

Right and left arrow move, unless the focus is in a field or a widget that uses them. Escape ends the
tour. Tab stays within the card and the highlighted element, which can be used. Afterwards the focus
goes back to where it was, or to the help button.

## One at a time

There is never more than one tour. While `<ShopHelpWelcome>` is open, a tour waits for it; while a
tour runs, the dialog waits.

## Links

`?tour=<key>` starts a tour on any page, `&tour_preview=<token>` shows a draft. Both leave the
address at once; other parameters and the hash stay.

When a guest may not read the tour, the module remembers it in `sessionStorage` for `pendingMinutes`
and starts it when `load` next answers for a signed-in person, whether after `reload()` or after a
page load in the same tab. Where a redirect to the sign-in would drop the address, keep the tour
yourself with `rememberTour(key)`.

## What is written

| When | `state` | `step` |
| --- | --- | --- |
| the first step shows | `started` | that step |
| the person finishes the last step that can be shown | `completed` | the highest step shown |
| the person ends it or leaves | `abandoned` | the highest step shown |

A preview writes nothing. When `acting()` is true, entries carry `acting: true`, and `counts` when the
link or `startTour()` named it. A failed write never disturbs the person.
