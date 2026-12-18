<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, useSlots, watch } from 'vue'
import { SHOP_HELP } from '../help'
import { fill, formatDuration } from '../labels'
import type { HelpArticle, HelpSalesContact, HelpSearchItem, HelpTourLine } from '../types'
import ShopHelpText from './ShopHelpText.vue'

/**
 * The "?" button and its panel. Draws nothing while there is no help for the
 * person, so it can stand in a layout without a condition around it.
 */
const props = withDefaults(defineProps<{
  /** Milliseconds between the last key and the search. */
  debounce?: number
}>(), { debounce: 250 })
const emit = defineEmits<{ open: [], close: [] }>()

const help = inject(SHOP_HELP)!
const { labels, view, isOpen, page } = help
const slots = useSlots()
const id = useId()
const button = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)

const my = computed(() => help.my.value!)
const fits = (line: { pages: string[] }) => page.value !== null && line.pages.includes(page.value)
const pageArticles = computed(() => my.value.articles.filter(fits))
const pageTours = computed(() => my.value.tours.filter(fits))
const otherArticles = computed(() => my.value.articles.filter(line => !fits(line)))
const otherTours = computed(() => my.value.tours.filter(line => !fits(line)))
const sections = computed(() => [
  { name: 'page', title: labels.value.forThisPage, articles: pageArticles.value, tours: pageTours.value },
  { name: 'tours', title: labels.value.tours, articles: [], tours: otherTours.value },
  { name: 'articles', title: labels.value.articles, articles: otherArticles.value, tours: [] },
].filter(section => section.articles.length || section.tours.length))

const stateText = (tour: HelpTourLine) => tour.state === 'completed'
  ? labels.value.stateCompleted
  : tour.state === 'started' ? labels.value.stateStarted : tour.state === 'abandoned' ? labels.value.stateAbandoned : ''

// ---- search

const query = ref('')
const hits = shallowRef<HelpSearchItem[] | null>(null)
const searchState = ref<'idle' | 'busy' | 'failed'>('idle')
let timer: ReturnType<typeof setTimeout> | undefined
let searchTurn = 0

watch([query, help.lang], () => {
  clearTimeout(timer)
  const turn = ++searchTurn // whatever is still on its way is stale now
  const q = query.value.trim()
  if (q.length < 2) {
    hits.value = null
    searchState.value = 'idle'
    return
  }
  searchState.value = 'busy'
  timer = setTimeout(async () => {
    try {
      const answer = await help.search(q)
      if (turn !== searchTurn) return
      hits.value = answer
      searchState.value = 'idle'
    }
    catch {
      if (turn !== searchTurn) return
      hits.value = null
      searchState.value = 'failed'
    }
  }, props.debounce)
})

// ---- article

const article = shallowRef<HelpArticle | null>(null)
const articleState = ref<'busy' | 'ready' | 'missing'>('busy')
let articleTurn = 0

watch([view, help.lang], async () => {
  const turn = ++articleTurn
  if (view.value.name !== 'article') return
  articleState.value = 'busy'
  const answer = await help.article(view.value.key).catch(() => null)
  if (turn !== articleTurn) return
  article.value = answer
  articleState.value = answer ? 'ready' : 'missing'
}, { immediate: true })

// ---- contact

/** undefined: not asked yet. Until the answer is in, nothing is shown rather than the wrong person. */
const person = shallowRef<HelpSalesContact | null | undefined>()
let contactTurn = 0
async function loadContact() {
  const turn = ++contactTurn
  const answer = await help.salesContact()
  if (turn === contactTurn) person.value = answer
}
watch(() => help.my.value?.audience, () => {
  contactTurn++
  person.value = undefined
  if (isOpen.value) void loadContact()
})

const contact = computed(() => {
  if (person.value === undefined) return null
  if (person.value) return { ...person.value, own: true }
  const { name, phone, email } = my.value.contact
  return name || phone || email ? { name, phone, email, photo_url: null, role: null, own: false } : null
})

// ---- request

const canRequest = computed(() => help.canRequest.value && Boolean(slots.request || help.adapter.value?.submitRequest))
const message = ref('')
const email = ref('')
const requestState = ref<'idle' | 'busy' | 'sent' | 'failed'>('idle')
async function send() {
  if (requestState.value === 'busy' || !message.value.trim()) return
  requestState.value = 'busy'
  try {
    await help.submitRequest({ message: message.value.trim(), ...(email.value.trim() ? { email: email.value.trim() } : {}) })
    message.value = ''
    requestState.value = 'sent'
  }
  catch {
    requestState.value = 'failed'
  }
}

// ---- panel

const home = () => {
  view.value = { name: 'home' }
}
const showArticle = (key: string) => {
  view.value = { name: 'article', key }
}
const showRequest = () => {
  requestState.value = 'idle'
  view.value = { name: 'request' }
}

const heading = computed(() => view.value.name === 'request'
  ? labels.value.request
  : view.value.name === 'article' ? article.value?.title ?? labels.value.help : labels.value.help)

const focusPanel = () => panel.value?.querySelector<HTMLElement>('[data-shop-help-focus]')?.focus()

const shown = computed(() => help.visible.value && isOpen.value)
watch(shown, async (now) => {
  if (now) {
    emit('open')
    if (person.value === undefined) void loadContact()
    await nextTick()
    focusPanel()
  }
  else {
    emit('close')
    const inPanel = !document.activeElement || document.activeElement === document.body || panel.value?.contains(document.activeElement)
    await nextTick()
    if (inPanel && !help.running.value) button.value?.focus()
  }
})
watch(view, async () => {
  if (!shown.value) return
  await nextTick()
  focusPanel()
})

// After a tour the focus has to be somewhere; driver.js returns it when it can.
watch(help.running, async (now, before) => {
  if (now || !before) return
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) button.value?.focus()
})

// The button needs the script to work, so it is not in the server's HTML.
const ready = ref(false)
onMounted(() => {
  ready.value = true
  if (shown.value) void loadContact()
})
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div
    v-if="ready && help.visible.value"
    class="shop-help"
    data-shop-help
  >
    <section
      v-if="shown"
      :id="`${id}-panel`"
      ref="panel"
      class="shop-help__panel"
      role="dialog"
      :aria-labelledby="`${id}-title`"
      @keydown.esc.stop.prevent="help.close()"
    >
      <header class="shop-help__head">
        <button
          v-if="view.name !== 'home'"
          type="button"
          class="shop-help__icon"
          data-shop-help-action="back"
          :aria-label="labels.back"
          @click="home"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
          ><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <h2
          :id="`${id}-title`"
          class="shop-help__title"
          tabindex="-1"
          :data-shop-help-focus="view.name === 'home' ? undefined : ''"
        >
          {{ heading }}
        </h2>
        <button
          type="button"
          class="shop-help__icon"
          data-shop-help-action="close"
          :aria-label="labels.close"
          @click="help.close()"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
          ><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>

      <div class="shop-help__body">
        <template v-if="view.name === 'home'">
          <input
            v-model="query"
            type="search"
            class="shop-help__input"
            data-shop-help-focus
            autocomplete="off"
            maxlength="200"
            :aria-label="labels.search"
            :placeholder="labels.searchPlaceholder"
          >
          <p
            class="shop-help__status"
            role="status"
          >
            <template v-if="searchState === 'busy'">
              {{ labels.searching }}
            </template>
            <template v-else-if="searchState === 'failed'">
              {{ labels.searchFailed }}
            </template>
            <template v-else-if="hits && !hits.length">
              {{ fill(labels.noResults, { q: query.trim() }) }}
            </template>
          </p>

          <ul
            v-if="hits?.length"
            class="shop-help__list"
            data-shop-help-results
          >
            <li
              v-for="hit in hits"
              :key="`${hit.type}:${hit.key}`"
            >
              <button
                type="button"
                class="shop-help__row"
                @click="hit.type === 'tour' ? help.startTour(hit.key) : showArticle(hit.key)"
              >
                <span class="shop-help__row-title">{{ hit.title }}</span>
                <span class="shop-help__row-text">{{ hit.excerpt }}</span>
                <span
                  v-if="hit.type === 'tour'"
                  class="shop-help__row-meta"
                >{{ labels.startTour }}</span>
              </button>
            </li>
          </ul>

          <template v-if="query.trim().length < 2">
            <section
              v-for="section in sections"
              :key="section.name"
              :data-shop-help-section="section.name"
            >
              <h3 class="shop-help__subtitle">
                {{ section.title }}
              </h3>
              <ul class="shop-help__list">
                <li
                  v-for="line in section.articles"
                  :key="`article:${line.key}`"
                >
                  <button
                    type="button"
                    class="shop-help__row"
                    :data-article="line.key"
                    @click="showArticle(line.key)"
                  >
                    <span class="shop-help__row-title">{{ line.title }}</span>
                  </button>
                </li>
                <li
                  v-for="line in section.tours"
                  :key="`tour:${line.key}`"
                >
                  <button
                    type="button"
                    class="shop-help__row"
                    :data-start-tour="line.key"
                    @click="help.startTour(line.key)"
                  >
                    <span class="shop-help__row-title">{{ line.title }}</span>
                    <span
                      v-if="line.summary"
                      class="shop-help__row-text"
                    >{{ line.summary }}</span>
                    <span class="shop-help__row-meta">
                      <span>{{ labels.startTour }}</span>
                      <span v-if="line.duration_seconds">{{ formatDuration(line.duration_seconds, labels) }}</span>
                      <span
                        v-if="line.state"
                        class="shop-help__badge"
                        :data-state="line.state"
                      >{{ stateText(line) }}</span>
                    </span>
                  </button>
                </li>
              </ul>
            </section>
          </template>
        </template>

        <template v-else-if="view.name === 'article'">
          <p
            v-if="articleState === 'busy'"
            role="status"
          >
            {{ labels.loading }}
          </p>
          <p
            v-else-if="!article || articleState === 'missing'"
            role="status"
          >
            {{ labels.articleMissing }}
          </p>
          <template v-else>
            <ShopHelpText
              :text="article.body"
              data-shop-help-article
            />
            <button
              v-if="article.tour"
              type="button"
              class="shop-help__button"
              :data-start-tour="article.tour"
              @click="help.startTour(article.tour)"
            >
              {{ labels.showMe }}
            </button>
          </template>
        </template>

        <slot
          v-else-if="canRequest"
          name="request"
          :form="my.request_form!"
          :page="page"
          :back="home"
        >
          <p
            v-if="requestState === 'sent'"
            role="status"
          >
            {{ labels.requestSent }}
          </p>
          <form
            v-else
            class="shop-help__form"
            data-shop-help-request
            @submit.prevent="send"
          >
            <label v-if="my.audience === 'guest'">
              <span>{{ labels.requestEmail }}</span>
              <input
                v-model="email"
                class="shop-help__input"
                type="email"
                name="email"
                autocomplete="email"
                required
              >
            </label>
            <label>
              <span>{{ labels.requestMessage }}</span>
              <textarea
                v-model="message"
                class="shop-help__input"
                name="message"
                rows="5"
                maxlength="5000"
                required
              />
            </label>
            <p
              v-if="requestState === 'failed'"
              role="alert"
            >
              {{ labels.requestFailed }}
            </p>
            <button
              type="submit"
              class="shop-help__button"
              :disabled="requestState === 'busy'"
            >
              {{ requestState === 'busy' ? labels.requestSending : labels.requestSend }}
            </button>
          </form>
        </slot>
      </div>

      <footer
        v-if="view.name !== 'request' && (contact || canRequest || slots.contact)"
        class="shop-help__foot"
      >
        <slot
          name="contact"
          :contact="contact"
        >
          <div
            v-if="contact"
            class="shop-help__contact"
            data-shop-help-contact
          >
            <img
              v-if="contact.photo_url"
              :src="contact.photo_url"
              alt=""
              width="44"
              height="44"
            >
            <div>
              <p class="shop-help__contact-label">
                {{ contact.own ? labels.yourContact : labels.contact }}
              </p>
              <p
                v-if="contact.name"
                class="shop-help__contact-name"
              >
                {{ [contact.name, contact.role].filter(Boolean).join(', ') }}
              </p>
              <p
                v-if="contact.phone || contact.email"
                class="shop-help__contact-links"
              >
                <a
                  v-if="contact.phone"
                  :href="`tel:${contact.phone.replace(/[^+\d]/g, '')}`"
                  :aria-label="`${labels.phone}: ${contact.phone}`"
                >{{ contact.phone }}</a>
                <a
                  v-if="contact.email"
                  :href="`mailto:${contact.email}`"
                  :aria-label="`${labels.email}: ${contact.email}`"
                >{{ contact.email }}</a>
              </p>
            </div>
          </div>
        </slot>
        <button
          v-if="canRequest"
          type="button"
          class="shop-help__button shop-help__button--quiet"
          data-shop-help-action="request"
          @click="showRequest"
        >
          {{ labels.request }}
        </button>
      </footer>
    </section>

    <p
      class="shop-help__notice"
      role="status"
    >
      {{ help.notice.value }}
    </p>

    <button
      ref="button"
      type="button"
      class="shop-help__toggle"
      data-shop-help-toggle
      :aria-label="shown ? labels.close : labels.open"
      :aria-expanded="shown"
      :aria-controls="shown ? `${id}-panel` : undefined"
      @click="shown ? help.close() : help.open()"
    >
      <slot name="icon">
        <span aria-hidden="true">?</span>
      </slot>
    </button>
  </div>
</template>
