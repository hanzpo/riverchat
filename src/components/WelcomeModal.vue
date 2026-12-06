<template>
  <div v-if="isOpen" class="modal-backdrop z-[200]" @click.self="onBackdropClick">
    <div
      ref="modalEl"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-modal-title"
      class="modal-content w-[400px] p-6"
    >
      <h1 id="welcome-modal-title" class="text-base font-semibold mb-1">
        Your AI conversations, visualized
      </h1>
      <p class="text-[13px] mb-5" style="color: var(--color-text-secondary)">
        Branch, compare and explore ideas across models. No sign-up needed.
      </p>

      <div class="card-material flex items-baseline justify-between px-4 py-3 mb-5">
        <span class="text-[13px]" style="color: var(--color-text-secondary)">
          Free credits, refreshed monthly
        </span>
        <span class="text-base font-semibold tabular-nums">$2.00</span>
      </div>

      <button
        type="button"
        class="btn-primary w-full"
        style="padding: 8px 12px"
        @click="emit('close')"
      >
        Start chatting
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useModalA11y } from '../composables/useModalA11y';

interface Props {
  isOpen: boolean;
  canDismiss?: boolean;
}

interface Emits {
  (e: 'close'): void;
}

const props = withDefaults(defineProps<Props>(), {
  canDismiss: false,
});

const emit = defineEmits<Emits>();

const modalEl = ref<HTMLElement | null>(null);
useModalA11y(() => props.isOpen, modalEl);

function onBackdropClick() {
  if (props.canDismiss) {
    emit('close');
  }
}
</script>
