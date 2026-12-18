# Recipes

## Server routes

The browser never talks to the gateway. A route adds the credentials and the signed-in person and
passes the answer through.

```ts
// server/api/help/my.get.ts
export default defineEventHandler((event) => {
  const { surface, lang, acting } = getQuery(event)
  // yourGateway() adds the credentials and the person of this session
  return yourGateway(event)('/help/my', { query: { surface, lang, acting: acting === 'true' ? 1 : undefined } })
})
```

Decide on the server whether a session is one a sales user opened for a buyer. `acting` from the
browser is for display, not for trust.

## Sign-in

```ts
const help = useShopHelp()
async function onSignedIn() {
  await help.reload()   // also starts a tour a link asked for before
}
```

If your sign-in page is reached by a redirect that drops the query, keep the tour first:

```ts
const tour = useRoute().query.tour
if (typeof tour === 'string') useShopHelp().rememberTour(tour)
```

## Language prefixes

```ts
// in the plugin, next to the adapter
const localePath = useLocalePath()
const router = useRouter()

// in the adapter
navigate: path => router.push(localePath(path)),
```

`/de/cart` counts as `/cart`; for other schemes give `isCurrentPath`.

## Sessions opened for a buyer

```ts
acting: () => session.value.acting,
```

Entries then carry `acting: true`. A link with `&tour_counts=1`, or
`startTour(key, { counts: true })`, makes the progress count for the buyer.

## Your own request form

```vue
<ShopHelp>
  <template #request="{ form, page, back }">
    <MyForm :slug="form" :context="page" @sent="back" />
  </template>
</ShopHelp>
```

## Rendering on the server

By default the help is read in the browser after the page is there. To have the checklist in the
first HTML, pass the adapter in a universal plugin and load in the page:

```ts
const help = useShopHelp()
await callOnce(() => help.reload())
```

The answer travels in the payload and is not read twice. Do this only on pages that are not cached
for several people.

## Your own welcome text

```vue
<ShopHelpWelcome :hold="cookieBannerOpen">
  <template #title>Welcome, {{ name }}</template>
  <p>What would you like to do first?</p>
  <template #actions="{ close, startTour }">
    <button @click="startTour('quick-order')">Order quickly</button>
    <button @click="close">Look around</button>
  </template>
</ShopHelpWelcome>
```
