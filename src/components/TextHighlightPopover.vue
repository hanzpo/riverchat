<template>
  <div
    v-if="visible"
    class="text-highlight-popover z-[600]"
    :style="{
      left: `${position.x}px`,
      top: `${position.y}px`,
    }"
  >
    <button
      type="button"
      class="popover-button"
      title="Start a new branch with this text as context"
      @click.stop="$emit('branch')"
      @mousedown.stop
    >
      <PhGitBranch :size="14" />
      Branch from selection
    </button>
  </div>
</template>

<script setup lang="ts">
import { PhGitBranch } from '@phosphor-icons/vue';

interface Props {
  visible: boolean;
  position: { x: number; y: number };
}

interface Emits {
  (e: 'branch'): void;
}

defineProps<Props>();
defineEmits<Emits>();
</script>

<style scoped>
.text-highlight-popover {
  position: fixed;
  display: flex;
  background: var(--color-background-elevated);
  border: 1px solid var(--color-border-light);
  border-radius: 8px;
  padding: 3px;
  box-shadow: var(--shadow-lg);
  transform: translateY(-100%) translateY(-8px);
  animation: var(--animate-fadeIn);
}

.popover-button {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-primary);
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.12s var(--ease-in-out);
}

.popover-button:hover {
  background: var(--color-background-hover);
}
</style>
