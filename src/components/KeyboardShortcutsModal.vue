<template>
  <div v-if="isOpen" class="modal-backdrop z-[200]" @click.self="$emit('close')">
    <div
      ref="modalEl"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      class="modal-content w-[760px] p-6 flex flex-col"
    >
      <div class="flex items-center justify-between mb-5">
        <h2 id="shortcuts-modal-title" class="text-base font-semibold">Keyboard shortcuts</h2>
        <button type="button" class="icon-btn -mr-1.5" aria-label="Close" @click="$emit('close')">
          <PhX :size="16" />
        </button>
      </div>

      <div class="shortcuts-grid">
        <section v-for="section in sections" :key="section.title">
          <h3 class="section-title">{{ section.title }}</h3>
          <dl>
            <div v-for="item in section.items" :key="item.label" class="shortcut-row">
              <dt>{{ item.label }}</dt>
              <dd class="flex gap-1">
                <kbd v-for="key in item.keys" :key="key">{{ displayKey(key) }}</kbd>
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <section class="mt-6">
        <h3 class="section-title">Tips</h3>
        <ul class="tips">
          <li>
            Hold <kbd>{{ displayKey('mod') }}</kbd> and click nodes to select more than one.
          </li>
          <li>Right-click a node to see all actions.</li>
          <li>Select text in a message to start a branch from it.</li>
        </ul>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { PhX } from '@phosphor-icons/vue';
import { useModalA11y } from '../composables/useModalA11y';

interface Props {
  isOpen: boolean;
}

const props = defineProps<Props>();
defineEmits<{
  (e: 'close'): void;
}>();

const modalEl = ref<HTMLElement | null>(null);
useModalA11y(() => props.isOpen, modalEl);

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

const MODIFIER_LABELS: Record<string, [mac: string, other: string]> = {
  mod: ['⌘', 'Ctrl'],
  alt: ['⌥', 'Alt'],
  shift: ['⇧', 'Shift'],
};

function displayKey(key: string): string {
  const labels = MODIFIER_LABELS[key];
  if (!labels) return key;
  return isMac ? labels[0] : labels[1];
}

const sections: Array<{ title: string; items: Array<{ label: string; keys: string[] }> }> = [
  {
    title: 'General',
    items: [
      { label: 'Show shortcuts', keys: ['mod', '?'] },
      { label: 'Open settings', keys: ['mod', ','] },
      { label: 'Open rivers', keys: ['mod', 'K'] },
      { label: 'New river', keys: ['mod', 'N'] },
      { label: 'Close dialog or panel', keys: ['Esc'] },
    ],
  },
  {
    title: 'Chat',
    items: [
      { label: 'Send message', keys: ['mod', 'Enter'] },
      { label: 'Focus chat input', keys: ['mod', '['] },
      { label: 'Close chat panel', keys: ['mod', ']'] },
    ],
  },
  {
    title: 'Nodes',
    items: [
      { label: 'Branch from node', keys: ['mod', 'B'] },
      { label: 'Regenerate response', keys: ['mod', 'G'] },
      { label: 'Edit and resubmit', keys: ['mod', 'E'] },
      { label: 'Copy message', keys: ['mod', 'C'] },
      { label: 'View full message', keys: ['mod', 'shift', 'V'] },
      { label: 'Delete branch', keys: ['mod', 'Delete'] },
      { label: 'New root node', keys: ['alt', 'R'] },
      { label: 'Deselect node', keys: ['mod', 'D'] },
    ],
  },
  {
    title: 'Canvas',
    items: [
      { label: 'Select all nodes', keys: ['mod', 'A'] },
      { label: 'Delete selected nodes', keys: ['Delete'] },
      { label: 'Zoom in', keys: ['mod', '+'] },
      { label: 'Zoom out', keys: ['mod', '-'] },
      { label: 'Reset zoom', keys: ['mod', '0'] },
      { label: 'Toggle minimap', keys: ['mod', 'M'] },
    ],
  },
];
</script>

<style scoped>
.shortcuts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 24px 32px;
}

.section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin-bottom: 6px;
}

.shortcut-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 5px 0;
  font-size: 13px;
  color: var(--color-text-secondary);
}

.shortcut-row + .shortcut-row {
  border-top: 1px solid var(--color-border);
}

kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border: 1px solid var(--color-border-light);
  border-radius: 4px;
  background: var(--color-background-tertiary);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1;
  color: var(--color-text-primary);
}

.tips {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  color: var(--color-text-secondary);
}

.tips kbd {
  margin: 0 2px;
}

@media (max-width: 720px) {
  .shortcuts-grid {
    grid-template-columns: 1fr;
  }
}
</style>
