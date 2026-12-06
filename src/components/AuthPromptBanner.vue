<template>
  <transition name="banner-fade">
    <div
      v-if="visible && !dismissed"
      role="status"
      class="floating-banner fixed bottom-4 left-1/2 -translate-x-1/2 z-[80] max-w-md"
    >
      <span class="text-[13px] flex-1">{{ message }}</span>
      <button type="button" class="btn-primary shrink-0" @click="$emit('sign-up')">Sign in</button>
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
  </transition>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { PhX } from '@phosphor-icons/vue';

defineProps<{
  visible: boolean;
  message: string;
}>();

defineEmits<{
  (e: 'sign-up'): void;
}>();

const dismissed = ref(false);
</script>

<style scoped>
.floating-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 8px 8px 14px;
  border-radius: 10px;
  background: var(--color-background-elevated);
  border: 1px solid var(--color-border-light);
  box-shadow: var(--shadow-lg);
  color: var(--color-text-primary);
}

.banner-fade-enter-active,
.banner-fade-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}
.banner-fade-enter-from,
.banner-fade-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>
