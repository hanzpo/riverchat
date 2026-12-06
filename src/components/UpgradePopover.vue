<template>
  <Teleport to="body">
    <div v-if="visible" class="fixed inset-0 z-[450]" @click="$emit('close')" />
    <div
      v-if="visible"
      ref="popoverRef"
      role="dialog"
      :aria-label="title"
      class="upgrade-popover fixed z-[450] w-[240px] p-3"
      :style="{ top: `${adjusted.top}px`, left: `${adjusted.left}px` }"
    >
      <p class="text-[13px] font-medium mb-1">{{ title }}</p>
      <p class="text-xs mb-3" style="color: var(--color-text-secondary)">{{ description }}</p>
      <button type="button" class="btn-primary w-full" @click="$emit('upgrade', targetTier)">
        Upgrade to {{ targetTier === 'max' ? 'Max' : 'Pro' }} ·
        {{ targetTier === 'max' ? '$100' : '$20' }}/mo
      </button>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';

interface Props {
  visible: boolean;
  position: { top: number; left: number };
  title: string;
  description: string;
  targetTier?: 'pro' | 'max';
}

const props = withDefaults(defineProps<Props>(), {
  targetTier: 'pro',
});

defineEmits<{
  (e: 'close'): void;
  (e: 'upgrade', tier: 'pro' | 'max'): void;
}>();

const VIEWPORT_MARGIN = 8;

const popoverRef = ref<HTMLElement | null>(null);
const adjusted = ref({ top: props.position.top, left: props.position.left });

watch(
  () => [props.visible, props.position.top, props.position.left] as const,
  async ([visible]) => {
    adjusted.value = { top: props.position.top, left: props.position.left };
    if (!visible) return;
    await nextTick();
    const el = popoverRef.value;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    adjusted.value = {
      top: Math.max(
        VIEWPORT_MARGIN,
        Math.min(props.position.top, window.innerHeight - height - VIEWPORT_MARGIN)
      ),
      left: Math.max(
        VIEWPORT_MARGIN,
        Math.min(props.position.left, window.innerWidth - width - VIEWPORT_MARGIN)
      ),
    };
  },
  { immediate: true }
);
</script>

<style scoped>
.upgrade-popover {
  background: var(--color-background-elevated);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  box-shadow: var(--shadow-xl);
  color: var(--color-text-primary);
  animation: var(--animate-fadeIn);
}
</style>
