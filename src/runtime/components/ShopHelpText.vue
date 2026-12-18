<script setup lang="ts">
import { computed } from 'vue'
import { parseText } from '../text'

/** A plain text body as paragraphs and lists. Text nodes only, so markup in it shows as written. */
const props = defineProps<{ text: string }>()
const blocks = computed(() => parseText(props.text))
</script>

<template>
  <div class="shop-help-text">
    <template
      v-for="(block, index) in blocks"
      :key="index"
    >
      <ul v-if="block.type === 'list'">
        <li
          v-for="(item, number) in block.items"
          :key="number"
        >
          {{ item }}
        </li>
      </ul>
      <p v-else>
        {{ block.text }}
      </p>
    </template>
  </div>
</template>
