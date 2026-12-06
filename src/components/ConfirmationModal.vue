<template>
  <div v-if="isOpen" class="modal-backdrop z-[200]" @click.self="emit('close')">
    <div
      ref="modalEl"
      tabindex="-1"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirmation-modal-title"
      aria-describedby="confirmation-modal-message"
      class="modal-content w-[420px] p-6"
    >
      <h2 id="confirmation-modal-title" class="text-base font-semibold mb-1">
        {{ title }}
      </h2>
      <p
        id="confirmation-modal-message"
        class="text-[13px] leading-relaxed mb-5"
        style="color: var(--color-text-secondary)"
      >
        {{ message }}
      </p>

      <div class="flex justify-end gap-2">
        <button type="button" class="btn-material" @click="emit('close')">
          {{ cancelText }}
        </button>
        <button
          type="button"
          :class="isDangerous ? 'btn-danger' : 'btn-primary'"
          @click="handleConfirm"
        >
          {{ confirmText }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useModalA11y } from '../composables/useModalA11y';

interface Props {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  isDangerous?: boolean;
}

interface Emits {
  (e: 'confirm'): void;
  (e: 'close'): void;
}

const props = withDefaults(defineProps<Props>(), {
  confirmText: 'Confirm',
  cancelText: 'Cancel',
  isDangerous: false,
});

const emit = defineEmits<Emits>();

const modalEl = ref<HTMLElement | null>(null);
useModalA11y(() => props.isOpen, modalEl);

function handleConfirm() {
  emit('confirm');
  emit('close');
}
</script>
