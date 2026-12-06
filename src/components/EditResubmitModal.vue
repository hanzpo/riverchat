<template>
  <div v-if="isOpen" class="modal-backdrop z-[200]" @click.self="$emit('close')">
    <div
      ref="modalEl"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-resubmit-modal-title"
      aria-describedby="edit-resubmit-modal-description"
      class="modal-content w-[540px] p-6"
    >
      <h2 id="edit-resubmit-modal-title" class="text-base font-semibold mb-1">Edit and resend</h2>
      <p
        id="edit-resubmit-modal-description"
        class="text-[13px] mb-4"
        style="color: var(--color-text-secondary)"
      >
        The edit goes into a new branch. The original stays as it is.
      </p>
      <textarea
        ref="textareaEl"
        v-model="content"
        aria-label="Message"
        class="textarea-material"
        style="min-height: 120px; max-height: 300px"
        @keydown.ctrl.enter.prevent="submit"
        @keydown.meta.enter.prevent="submit"
      ></textarea>
      <div class="flex justify-end gap-2 mt-5">
        <button type="button" class="btn-material" @click="$emit('close')">Cancel</button>
        <button type="button" class="btn-primary" :disabled="!content.trim()" @click="submit">
          Send
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import { useModalA11y } from '../composables/useModalA11y';

const props = defineProps<{ isOpen: boolean }>();
const emit = defineEmits<{ confirm: []; close: [] }>();

const content = defineModel<string>({ required: true });

const modalEl = ref<HTMLElement | null>(null);
const textareaEl = ref<HTMLTextAreaElement | null>(null);
useModalA11y(() => props.isOpen, modalEl);

function submit() {
  if (content.value.trim()) emit('confirm');
}

watch(
  () => props.isOpen,
  (open) => {
    if (!open) return;
    nextTick(() => {
      const el = textareaEl.value;
      if (el) {
        el.focus();
        el.selectionStart = el.value.length;
        el.selectionEnd = el.value.length;
      }
    });
  }
);
</script>
