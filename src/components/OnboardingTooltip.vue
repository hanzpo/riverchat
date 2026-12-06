<template>
  <Teleport to="body">
    <transition name="tooltip-fade">
      <div v-if="visible && tip" role="status" class="tip fixed z-[500] max-w-xs">
        <div class="flex items-start gap-2">
          <p class="flex-1 text-[13px] leading-relaxed pt-0.5">{{ tip.message }}</p>
          <button
            type="button"
            class="icon-btn shrink-0 -mt-0.5 -mr-1"
            style="width: 24px; height: 24px"
            aria-label="Dismiss tip"
            @click="$emit('dismiss', tip.id)"
          >
            <PhX :size="14" />
          </button>
        </div>
        <button type="button" class="tip-link" @click="$emit('dismiss-all')">
          Don't show tips
        </button>
      </div>
    </transition>
  </Teleport>
</template>

<script setup lang="ts">
import type { TourTip } from '../composables/useOnboardingTour';
import { PhX } from '@phosphor-icons/vue';

defineProps<{
  visible: boolean;
  tip: TourTip | null;
}>();

defineEmits<{
  (e: 'dismiss', tipId: string): void;
  (e: 'dismiss-all'): void;
}>();
</script>

<style scoped>
.tip {
  top: 120px;
  left: 24px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--color-background-elevated);
  border: 1px solid var(--color-border-light);
  box-shadow: var(--shadow-lg);
  color: var(--color-text-primary);
}

.tip-link {
  align-self: flex-start;
  font-size: 12px;
  color: var(--color-text-tertiary);
  transition: color 0.12s var(--ease-in-out);
}

.tip-link:hover {
  color: var(--color-text-secondary);
}

.tooltip-fade-enter-active,
.tooltip-fade-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}
.tooltip-fade-enter-from,
.tooltip-fade-leave-to {
  opacity: 0;
  transform: translateY(4px);
}
</style>
