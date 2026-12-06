<template>
  <div v-if="isOpen && message" class="modal-backdrop z-[200]" @click.self="emit('close')">
    <div
      ref="modalEl"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="message-viewer-title"
      class="modal-content w-[760px] max-h-[80vh] flex flex-col"
    >
      <div class="flex items-center justify-between gap-4 px-6 pt-5 pb-4">
        <div class="min-w-0">
          <h2 id="message-viewer-title" class="text-base font-semibold truncate">
            {{ authorLabel }}
          </h2>
          <p class="text-xs mt-0.5" style="color: var(--color-text-tertiary)">
            {{ formatTimestamp(message.timestamp) }}
          </p>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" class="btn-material" @click="handleCopy">
            <PhCheck v-if="copied" :size="14" />
            <PhCopy v-else :size="14" />
            {{ copied ? 'Copied' : 'Copy' }}
          </button>
          <button type="button" class="icon-btn -mr-1.5" aria-label="Close" @click="emit('close')">
            <PhX :size="16" />
          </button>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto px-6 pb-6">
        <div
          class="markdown-content break-words leading-relaxed text-sm"
          v-html="renderMarkdown(message.content)"
        ></div>

        <p
          v-if="message.state === 'error' && message.error"
          role="alert"
          class="mt-4 rounded-lg px-3 py-2 text-[13px]"
          style="background: var(--color-error-bg); color: var(--color-error)"
        >
          {{ message.error }}
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue';
import type { MessageNode } from '../types';
import { renderMarkdown } from '../utils/chat';
import { useModalA11y } from '../composables/useModalA11y';
import { copyToClipboard } from '../composables/useClipboard';
import { PhCheck, PhCopy, PhX } from '@phosphor-icons/vue';

interface Props {
  isOpen: boolean;
  message: MessageNode | null;
}

interface Emits {
  (e: 'close'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const copied = ref(false);
let copyTimeout: ReturnType<typeof setTimeout> | null = null;

const modalEl = ref<HTMLElement | null>(null);
useModalA11y(() => props.isOpen, modalEl);

const authorLabel = computed(() => {
  if (!props.message) return '';
  if (props.message.type === 'user') return 'You';
  return props.message.model?.name ?? 'Assistant';
});

function clearCopyTimeout() {
  if (copyTimeout) {
    clearTimeout(copyTimeout);
    copyTimeout = null;
  }
}

watch(
  () => props.isOpen,
  (open) => {
    if (!open) {
      copied.value = false;
      clearCopyTimeout();
    }
  }
);

onUnmounted(clearCopyTimeout);

function formatTimestamp(timestamp: number): string {
  return new Date(timestamp).toLocaleString();
}

async function handleCopy() {
  if (props.message && (await copyToClipboard(props.message.content))) {
    copied.value = true;
    clearCopyTimeout();
    copyTimeout = setTimeout(() => {
      copied.value = false;
      copyTimeout = null;
    }, 2000);
  }
}
</script>

<style scoped>
.markdown-content {
  color: var(--color-text-primary);
}

.markdown-content :deep(p) {
  margin-bottom: 0.75em;
}

.markdown-content :deep(p:last-child) {
  margin-bottom: 0;
}

.markdown-content :deep(h1),
.markdown-content :deep(h2),
.markdown-content :deep(h3),
.markdown-content :deep(h4),
.markdown-content :deep(h5),
.markdown-content :deep(h6) {
  font-weight: 600;
  margin-top: 1em;
  margin-bottom: 0.5em;
  line-height: 1.3;
}

.markdown-content :deep(h1) {
  font-size: 1.4em;
}
.markdown-content :deep(h2) {
  font-size: 1.25em;
}
.markdown-content :deep(h3) {
  font-size: 1.1em;
}
.markdown-content :deep(h4) {
  font-size: 1em;
}

.markdown-content :deep(code) {
  background: var(--color-background-tertiary);
  padding: 0.15em 0.4em;
  border-radius: 4px;
  font-family: var(--font-mono);
  font-size: 0.9em;
}

.markdown-content :deep(pre) {
  background: var(--color-background);
  padding: 0.75em;
  border-radius: 8px;
  overflow-x: auto;
  margin: 0.75em 0;
  border: 1px solid var(--color-border);
}

.markdown-content :deep(pre code) {
  background: transparent;
  padding: 0;
  border-radius: 0;
  font-size: 0.85em;
  line-height: 1.5;
}

.markdown-content :deep(ul),
.markdown-content :deep(ol) {
  margin: 0.5em 0;
  padding-left: 1.5em;
}

.markdown-content :deep(ul) {
  list-style: disc;
}

.markdown-content :deep(ol) {
  list-style: decimal;
}

.markdown-content :deep(li) {
  margin: 0.25em 0;
}

.markdown-content :deep(blockquote) {
  margin: 0.75em 0;
  padding: 0.5em 0.75em;
  border-radius: 6px;
  background: var(--color-background-secondary);
  color: var(--color-text-secondary);
}

.markdown-content :deep(a) {
  color: var(--color-primary);
  text-decoration: underline;
}

.markdown-content :deep(a:hover) {
  color: var(--color-primary-hover);
}

.markdown-content :deep(hr) {
  border: none;
  border-top: 1px solid var(--color-border);
  margin: 1em 0;
}

.markdown-content :deep(table) {
  border-collapse: collapse;
  margin: 0.75em 0;
  width: 100%;
}

.markdown-content :deep(th),
.markdown-content :deep(td) {
  border: 1px solid var(--color-border);
  padding: 0.5em;
  text-align: left;
}

.markdown-content :deep(th) {
  background: var(--color-background-tertiary);
  font-weight: 600;
}

.markdown-content :deep(strong) {
  font-weight: 600;
}

.markdown-content :deep(em) {
  font-style: italic;
}
</style>
