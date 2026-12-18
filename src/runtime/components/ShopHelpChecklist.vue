<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { SHOP_HELP } from '../help'
import { fill, formatDuration } from '../labels'
import type { HelpChecklistItem } from '../types'

/** The start checklist. Draws nothing once it is completed, hidden or not offered. */
withDefaults(defineProps<{
  /** Offer to hide the list on this device. */
  hideable?: boolean
}>(), { hideable: true })

const help = inject(SHOP_HELP)!
const { labels, checklist } = help
const percent = computed(() => checklist.value?.total ? Math.round(checklist.value.done / checklist.value.total * 100) : 0)
const saving = ref<string | null>(null)

function show(item: HelpChecklistItem) {
  if (item.tour) void help.startTour(item.tour)
  else if (item.path) help.navigate(item.path)
}

/** Only offered for `manual` items: the app refuses it for the others. */
async function tick(item: HelpChecklistItem) {
  if (saving.value) return
  saving.value = item.id
  await help.completeItem(item.id)
  saving.value = null
}
</script>

<template>
  <section
    v-if="checklist"
    class="shop-help-checklist"
    data-shop-help-checklist
    :aria-label="checklist.title"
  >
    <header class="shop-help-checklist__head">
      <h2 class="shop-help-checklist__title">
        {{ checklist.title }}
      </h2>
      <button
        v-if="hideable"
        type="button"
        class="shop-help-checklist__hide"
        data-shop-help-action="hide"
        @click="help.hideChecklist()"
      >
        {{ labels.hide }}
      </button>
    </header>
    <p class="shop-help-checklist__count">
      {{ fill(labels.progressOf, { done: checklist.done, total: checklist.total }) }}
    </p>
    <div
      class="shop-help-checklist__bar"
      role="progressbar"
      aria-valuemin="0"
      :aria-valuemax="checklist.total"
      :aria-valuenow="checklist.done"
      :aria-label="checklist.title"
    >
      <span :style="{ width: `${percent}%` }" />
    </div>
    <ul class="shop-help-checklist__items">
      <li
        v-for="item in checklist.items"
        :key="item.id"
        class="shop-help-checklist__item"
        :data-item="item.id"
        :data-done="item.done"
      >
        <slot
          name="item"
          :item="item"
          :show="() => show(item)"
          :tick="() => tick(item)"
        >
          <span
            class="shop-help-checklist__mark"
            role="img"
            :aria-label="item.done ? labels.itemDone : labels.itemOpen"
          />
          <span class="shop-help-checklist__text">
            {{ item.title }}
            <small v-if="item.duration_seconds && !item.done">{{ formatDuration(item.duration_seconds, labels) }}</small>
          </span>
          <template v-if="!item.done">
            <button
              v-if="item.tour || item.path"
              type="button"
              class="shop-help__button shop-help__button--quiet"
              :aria-label="`${item.tour ? labels.showMe : labels.goThere}: ${item.title}`"
              @click="show(item)"
            >
              {{ item.tour ? labels.showMe : labels.goThere }}
            </button>
            <button
              v-if="item.manual"
              type="button"
              data-shop-help-action="tick"
              class="shop-help__button shop-help__button--quiet"
              :aria-label="`${labels.markDone}: ${item.title}`"
              :disabled="saving === item.id"
              @click="tick(item)"
            >
              {{ labels.markDone }}
            </button>
          </template>
        </slot>
      </li>
    </ul>
  </section>
</template>
