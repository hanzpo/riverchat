<template>
  <div v-if="isOpen" class="modal-backdrop z-[200]" @click.self="emit('close')">
    <div
      ref="modalEl"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-river-modal-title"
      class="modal-content w-[420px] p-6"
    >
      <h2 id="create-river-modal-title" class="text-base font-semibold mb-4">New river</h2>

      <input
        ref="nameInput"
        v-model="riverName"
        type="text"
        placeholder="Name"
        aria-label="River name"
        class="input-material mb-5"
        @keyup.enter="handleCreate"
      />

      <div class="flex justify-end gap-2">
        <button type="button" class="btn-material" @click="emit('close')">Cancel</button>
        <button
          type="button"
          class="btn-primary"
          :disabled="!riverName.trim()"
          @click="handleCreate"
        >
          Create river
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import { useModalA11y } from '../composables/useModalA11y';

interface Props {
  isOpen: boolean;
}

interface Emits {
  (e: 'create', name: string): void;
  (e: 'close'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const riverName = ref('');
const nameInput = ref<HTMLInputElement | null>(null);
const modalEl = ref<HTMLElement | null>(null);
useModalA11y(() => props.isOpen, modalEl);

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      riverName.value = '';
      nextTick(() => {
        nameInput.value?.focus();
      });
    }
  }
);

function handleCreate() {
  const trimmed = riverName.value.trim();
  if (trimmed) {
    emit('create', trimmed);
    emit('close');
  }
}
</script>
