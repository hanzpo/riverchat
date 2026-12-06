<template>
  <div
    v-if="visible && !dismissed"
    role="status"
    class="floating-banner fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] max-w-md"
  >
    <PhWarningCircle
      :size="16"
      class="shrink-0"
      :style="{ color: isCritical ? 'var(--color-error)' : 'var(--color-warning)' }"
    />
    <span class="text-[13px] flex-1">{{ message }}</span>
    <button type="button" class="btn-primary shrink-0" @click="$emit('upgrade')">Upgrade</button>
    <button
      type="button"
      class="icon-btn shrink-0"
      style="width: 26px; height: 26px"
      aria-label="Dismiss"
      @click="dismissed = true"
    >
      <PhX :size="14" />
    </button>
  </div>

  <div v-if="isZero" class="modal-backdrop z-[150]">
    <div
      ref="modalEl"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="out-of-credits-title"
      class="modal-content w-[400px] p-6"
    >
      <h2 id="out-of-credits-title" class="text-base font-semibold mb-1">Out of credits</h2>
      <p class="text-[13px] mb-5" style="color: var(--color-text-secondary)">
        Upgrade to keep chatting, or wait for your free credits to reset next month.
      </p>
      <div class="flex gap-2 justify-end">
        <button type="button" class="btn-material" @click="$emit('upgrade-to', 'max')">
          Max · $100/mo
        </button>
        <button type="button" class="btn-primary" @click="$emit('upgrade-to', 'pro')">
          Pro · $20/mo
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { PhWarningCircle, PhX } from '@phosphor-icons/vue';
import { useModalA11y } from '../composables/useModalA11y';

const props = defineProps<{
  isLow: boolean;
  isCritical: boolean;
  isZero: boolean;
}>();

defineEmits<{
  (e: 'upgrade'): void;
  (e: 'upgrade-to', tier: 'pro' | 'max'): void;
}>();

const dismissed = ref(false);
const modalEl = ref<HTMLElement | null>(null);
useModalA11y(() => props.isZero, modalEl);

const visible = computed(() => props.isLow || props.isCritical);

const message = computed(() =>
  props.isCritical ? 'Almost out of credits' : 'Credits running low'
);

watch(
  () => props.isCritical,
  (critical) => {
    if (critical) dismissed.value = false;
  }
);
</script>

<style scoped>
.floating-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 8px 8px 12px;
  border-radius: 10px;
  background: var(--color-background-elevated);
  border: 1px solid var(--color-border-light);
  box-shadow: var(--shadow-lg);
  color: var(--color-text-primary);
}
</style>
