<template>
  <div
    class="river-node"
    :class="{
      'is-user': data.type === 'user',
      'is-error': data.state === 'error',
      'is-selected': selected,
    }"
  >
    <Handle type="target" :position="Position.Top" class="river-handle" />

    <div class="node-head">
      <span class="node-who">
        <PhArrowBendDownRight v-if="data.branchMetadata" :size="12" />
        {{ data.type === 'user' ? 'You' : (data.model?.name ?? 'Assistant') }}
      </span>
      <span v-if="data.state === 'generating'" class="spinner" aria-label="Generating"></span>
      <PhWarningCircle
        v-else-if="data.state === 'error'"
        :size="14"
        class="node-error-icon"
        aria-label="Failed"
      />
      <span v-else class="node-time">{{ formatTime(data.timestamp) }}</span>
    </div>

    <p v-if="data.branchMetadata" class="node-quote">
      {{ data.branchMetadata.highlightedText }}
    </p>

    <p v-if="preview" class="node-text">{{ preview }}</p>
    <p v-else-if="data.state === 'generating'" class="node-text node-muted">Thinking</p>

    <p v-if="data.state === 'error' && data.error" class="node-error" :title="data.error">
      {{ data.error }}
    </p>

    <Handle type="source" :position="Position.Bottom" class="river-handle" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Handle, Position } from '@vue-flow/core';
import { PhWarningCircle, PhArrowBendDownRight } from '@phosphor-icons/vue';
import type { MessageNode } from '../types';
import { toPlainText, formatTime } from '../utils/chat';

const props = defineProps<{
  data: MessageNode;
  selected?: boolean;
}>();

const preview = computed(() => toPlainText(props.data.content.slice(0, 600)));
</script>

<style scoped>
.river-node {
  width: 300px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--color-background-secondary);
  border: 1px solid var(--color-border);
  cursor: pointer;
  transition:
    border-color 0.12s var(--ease-in-out),
    background-color 0.12s var(--ease-in-out);
}

.river-node:hover {
  border-color: var(--color-border-strong);
}

.river-node.is-user {
  background: var(--color-background-tertiary);
}

.river-node.is-error {
  border-color: rgba(240, 82, 82, 0.5);
}

.river-node.is-selected {
  border-color: var(--color-primary);
  outline: 1px solid var(--color-primary);
}

.node-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--color-text-secondary);
}

.node-who {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.node-time {
  flex-shrink: 0;
  color: var(--color-text-tertiary);
}

.node-error-icon {
  flex-shrink: 0;
  color: var(--color-error);
}

.node-quote {
  margin-bottom: 8px;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--color-background-hover);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-style: italic;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.node-text {
  font-size: 13px;
  line-height: 1.5;
  color: var(--color-text-primary);
  white-space: pre-line;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.node-muted {
  color: var(--color-text-tertiary);
}

.node-error {
  margin-top: 6px;
  font-size: 12px;
  color: var(--color-error);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.river-handle {
  opacity: 0;
  pointer-events: none;
  width: 1px;
  height: 1px;
  min-width: 0;
  min-height: 0;
  border: none;
}
</style>
