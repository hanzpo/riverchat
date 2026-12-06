<template>
  <div v-if="isOpen" class="modal-backdrop z-[200]" @click.self="onBackdropClick">
    <div
      ref="modalEl"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-modal-title"
      class="modal-content w-[460px] p-6"
    >
      <svg
        class="mx-auto mb-5"
        width="220"
        height="120"
        viewBox="0 0 220 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <g stroke="var(--color-border-strong)" stroke-width="1.5">
          <path d="M110,26 C110,42 57,42 57,50" />
          <path d="M110,26 C110,42 163,42 163,50" />
          <path d="M57,72 C57,86 29,86 29,94" />
          <path d="M57,72 C57,86 85,86 85,94" />
        </g>
        <g transform="translate(92,4)">
          <rect
            width="36"
            height="22"
            rx="6"
            fill="var(--color-primary-muted)"
            stroke="var(--color-primary)"
            stroke-width="1.5"
          />
          <rect x="7" y="7" width="22" height="2.5" rx="1.25" fill="#fff" opacity="0.55" />
          <rect x="7" y="12.5" width="14" height="2.5" rx="1.25" fill="#fff" opacity="0.3" />
        </g>
        <g transform="translate(39,50)">
          <rect
            width="36"
            height="22"
            rx="6"
            fill="var(--color-background-tertiary)"
            stroke="var(--color-border-strong)"
            stroke-width="1.5"
          />
          <rect x="7" y="7" width="22" height="2.5" rx="1.25" fill="#fff" opacity="0.45" />
          <rect x="7" y="12.5" width="16" height="2.5" rx="1.25" fill="#fff" opacity="0.25" />
        </g>
        <g transform="translate(145,50)">
          <rect
            width="36"
            height="22"
            rx="6"
            fill="var(--color-background-tertiary)"
            stroke="var(--color-text-secondary)"
            stroke-width="1.5"
          />
          <rect x="7" y="7" width="22" height="2.5" rx="1.25" fill="#fff" opacity="0.45" />
          <rect x="7" y="12.5" width="16" height="2.5" rx="1.25" fill="#fff" opacity="0.25" />
        </g>
        <g opacity="0.7">
          <g transform="translate(13,94)">
            <rect
              width="32"
              height="20"
              rx="5.5"
              fill="var(--color-background-tertiary)"
              stroke="var(--color-border-strong)"
              stroke-width="1.25"
            />
            <rect x="6" y="6" width="20" height="2.25" rx="1.1" fill="#fff" opacity="0.35" />
            <rect x="6" y="11" width="13" height="2.25" rx="1.1" fill="#fff" opacity="0.2" />
          </g>
          <g transform="translate(69,94)">
            <rect
              width="32"
              height="20"
              rx="5.5"
              fill="var(--color-primary-muted)"
              stroke="var(--color-primary)"
              stroke-width="1.25"
            />
            <rect x="6" y="6" width="20" height="2.25" rx="1.1" fill="#fff" opacity="0.35" />
            <rect x="6" y="11" width="13" height="2.25" rx="1.1" fill="#fff" opacity="0.2" />
          </g>
        </g>
      </svg>

      <h1 id="onboarding-modal-title" class="text-base font-semibold text-center mb-1">
        AI conversations that branch and compare
      </h1>
      <p class="text-[13px] text-center mb-6" style="color: var(--color-text-secondary)">
        Send one prompt to several models, then branch any reply to explore it.
      </p>

      <label for="onboarding-first-message" class="block text-[13px] font-medium mb-2">
        Try it now
      </label>
      <div class="flex items-end gap-2">
        <textarea
          id="onboarding-first-message"
          ref="textareaRef"
          v-model="message"
          class="textarea-material flex-1"
          placeholder="Ask anything"
          rows="2"
          style="resize: none; min-height: 60px; max-height: 120px"
          @keydown="handleKeydown"
        ></textarea>
        <button
          type="button"
          class="btn-primary shrink-0"
          style="width: 36px; height: 36px; padding: 0"
          aria-label="Send"
          :disabled="!message.trim()"
          @click="handleSend"
        >
          <PhArrowUp :size="16" weight="bold" />
        </button>
      </div>

      <div class="mt-4 flex items-center justify-between">
        <p class="text-xs" style="color: var(--color-text-tertiary)">$2.00 free credits included</p>
        <button type="button" class="btn-ghost -mr-2.5" @click="emit('skip')">Skip</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import { useModalA11y } from '../composables/useModalA11y';
import { PhArrowUp } from '@phosphor-icons/vue';

interface Props {
  isOpen: boolean;
  canDismiss?: boolean;
}

interface Emits {
  (e: 'send-first-message', content: string): void;
  (e: 'skip'): void;
}

const props = withDefaults(defineProps<Props>(), {
  canDismiss: false,
});

const emit = defineEmits<Emits>();

const message = ref('');
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const modalEl = ref<HTMLElement | null>(null);
useModalA11y(() => props.isOpen, modalEl);

function onBackdropClick() {
  if (props.canDismiss) {
    emit('skip');
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    handleSend();
  }
}

function handleSend() {
  if (message.value.trim()) {
    emit('send-first-message', message.value.trim());
  }
}

watch(
  () => props.isOpen,
  async (isOpen) => {
    if (isOpen) {
      await nextTick();
      requestAnimationFrame(() => {
        textareaRef.value?.focus();
      });
    }
  },
  { immediate: true }
);
</script>
