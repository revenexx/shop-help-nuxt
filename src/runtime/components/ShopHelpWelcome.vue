<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { SHOP_HELP } from '../help'

/**
 * The frame of the welcome dialog: opens once per person, the host fills it.
 * While it is open no tour runs; while a tour runs it stays closed.
 */
const props = defineProps<{
  title?: string
  /** The tour the default action starts. Without it there is only the button to close. */
  tour?: string
  /** Do not open yet, for example while a cookie banner asks. */
  hold?: boolean
}>()
const emit = defineEmits<{ open: [], close: [] }>()

const help = inject(SHOP_HELP)!
const { labels } = help
const id = useId()
const dialog = ref<HTMLElement | null>(null)
const mounted = ref(false)
const open = computed(() => mounted.value && !props.hold && help.welcomeOpen.value)
let counted = false
let returnTo: HTMLElement | null = null
let overflow = ''

/** Counted while it may open, so that a tour knows to wait for it. */
function count(on: boolean) {
  if (on === counted) return
  counted = on
  help.welcomeFrames.value += on ? 1 : -1
}

const focusable = () => [...dialog.value?.querySelectorAll<HTMLElement>(
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
) ?? []]

function close() {
  void help.dismissWelcome()
}

function startTour(key = props.tour) {
  close()
  if (key) void help.startTour(key)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (event.key !== 'Tab') return
  const all = focusable()
  const first = all[0]
  const last = all[all.length - 1]
  const at = document.activeElement
  if (!first || !last) event.preventDefault()
  else if (event.shiftKey && (at === first || at === dialog.value)) {
    event.preventDefault()
    last.focus()
  }
  else if (!event.shiftKey && at === last) {
    event.preventDefault()
    first.focus()
  }
}

function release() {
  document.documentElement.style.overflow = overflow
}

watch(open, async (now) => {
  if (now) {
    returnTo = document.activeElement as HTMLElement | null
    overflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    emit('open')
    await nextTick()
    dialog.value?.focus()
  }
  else {
    release()
    emit('close')
    await nextTick()
    if (!help.running.value && returnTo?.isConnected) returnTo.focus()
  }
})
watch(() => props.hold, hold => mounted.value && count(!hold))

onMounted(() => {
  mounted.value = true
  count(!props.hold)
})
onBeforeUnmount(() => {
  if (open.value) release()
  count(false)
})
</script>

<template>
  <div
    v-if="open"
    class="shop-help-welcome"
  >
    <div
      ref="dialog"
      class="shop-help-welcome__dialog"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      data-shop-help-welcome
      :aria-labelledby="`${id}-title`"
      @keydown="onKeydown"
    >
      <button
        type="button"
        class="shop-help__icon shop-help-welcome__close"
        :aria-label="labels.close"
        @click="close"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
        ><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      <h2
        :id="`${id}-title`"
        class="shop-help-welcome__title"
      >
        <slot name="title">
          {{ title ?? labels.welcomeTitle }}
        </slot>
      </h2>
      <div class="shop-help-welcome__body">
        <slot
          :close="close"
          :start-tour="startTour"
        >
          <p>{{ labels.welcomeText }}</p>
        </slot>
      </div>
      <footer class="shop-help-welcome__actions">
        <slot
          name="actions"
          :close="close"
          :start-tour="startTour"
        >
          <button
            type="button"
            class="shop-help__button shop-help__button--quiet"
            @click="close"
          >
            {{ labels.welcomeClose }}
          </button>
          <button
            v-if="tour"
            type="button"
            class="shop-help__button"
            @click="startTour()"
          >
            {{ labels.showMe }}
          </button>
        </slot>
      </footer>
    </div>
  </div>
</template>
