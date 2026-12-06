<template>
  <div class="composer" :class="{ 'is-compact': compact }">
    <div v-if="resendMode && selectedUserMessage" class="composer-resend">
      {{ selectedUserMessage.content }}
    </div>

    <template v-else>
      <div v-if="branchContextText" class="composer-context">
        <PhArrowBendDownRight :size="14" class="shrink-0 mt-0.5" />
        <span class="composer-context-text">{{ branchContextText }}</span>
        <button
          class="icon-btn composer-context-clear"
          title="Remove selected text"
          @click="$emit('clear-branch-context')"
        >
          <PhX :size="12" />
        </button>
      </div>

      <textarea
        ref="textarea"
        v-model="inputText"
        data-chat-input
        class="composer-input"
        :placeholder="branchContextText ? 'Ask about the selected text' : 'Message'"
        rows="1"
        @input="$emit('textarea-input')"
        @keydown="$emit('keydown', $event)"
      ></textarea>
    </template>

    <div class="composer-bar">
      <button
        class="icon-btn"
        :class="{ 'is-on': webSearchEnabled && canEnableWebSearch }"
        :aria-pressed="webSearchEnabled && canEnableWebSearch"
        :title="
          canEnableWebSearch
            ? webSearchEnabled
              ? 'Web search on'
              : 'Web search off'
            : 'Web search needs Pro'
        "
        @click="$emit('web-search-click', $event)"
      >
        <PhGlobe :size="16" />
      </button>

      <div class="composer-models">
        <div v-for="(modelId, index) in selectedModelIds" :key="index" class="composer-model">
          <ModelDropdown
            :selected-model-id="modelId"
            :available-models="availableModels"
            @select="(id: string) => $emit('model-select', index, id)"
          />
          <button
            v-if="selectedModelIds.length > 1"
            class="composer-model-remove"
            title="Remove model"
            @click="$emit('remove-model', index)"
          >
            <PhX :size="10" />
          </button>
        </div>
        <button
          v-if="selectedModelIds.length < maxModelsPerPrompt"
          class="icon-btn composer-add"
          title="Compare with another model"
          @click="$emit('add-model')"
        >
          <PhPlus :size="14" />
        </button>
      </div>

      <button
        v-if="resendMode && selectedUserMessage"
        class="btn-primary composer-resend-btn"
        :disabled="selectedModelIds.length === 0 || isSending"
        :title="
          selectedModelIds.length > 1
            ? `Send again to ${selectedModelIds.length} models`
            : 'Send again'
        "
        @click="$emit('resend')"
      >
        <span v-if="isSending" class="spinner spinner-light"></span>
        <PhArrowsClockwise v-else :size="14" />
        Send again
      </button>
      <button
        v-else
        class="composer-send"
        :disabled="!inputText.trim() || !canSend || selectedModelIds.length === 0 || isSending"
        :title="selectedModelIds.length > 1 ? `Send to ${selectedModelIds.length} models` : 'Send'"
        @click="$emit('send')"
      >
        <span v-if="isSending" class="spinner spinner-light"></span>
        <PhArrowUp v-else :size="16" weight="bold" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { MessageNode, LLMModel } from '../types';
import {
  PhArrowBendDownRight,
  PhX,
  PhGlobe,
  PhPlus,
  PhArrowsClockwise,
  PhArrowUp,
} from '@phosphor-icons/vue';
import ModelDropdown from './ModelDropdown.vue';

withDefaults(
  defineProps<{
    compact?: boolean;
    resendMode: boolean;
    selectedUserMessage: MessageNode | null;
    selectedModelIds: string[];
    availableModels: LLMModel[];
    maxModelsPerPrompt: number;
    webSearchEnabled: boolean;
    canEnableWebSearch: boolean;
    canSend: boolean;
    isSending: boolean;
    branchContextText: string;
  }>(),
  { compact: false }
);

defineEmits<{
  'web-search-click': [event: MouseEvent];
  'model-select': [index: number, modelId: string];
  'add-model': [];
  'remove-model': [index: number];
  send: [];
  resend: [];
  keydown: [event: KeyboardEvent];
  'textarea-input': [];
  'clear-branch-context': [];
}>();

const inputText = defineModel<string>({ required: true });
const textarea = ref<HTMLTextAreaElement | null>(null);

defineExpose({ textarea });
</script>

<style scoped>
.composer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 14px;
  background: var(--color-background-elevated);
  border: 1px solid var(--color-border);
  transition: border-color 0.12s var(--ease-in-out);
}

.composer:focus-within {
  border-color: var(--color-border-strong);
}

.composer-input {
  width: 100%;
  min-height: 24px;
  max-height: 200px;
  padding: 4px 6px;
  resize: none;
  background: transparent;
  border: none;
  outline: none;
  color: var(--color-text-primary);
  font-size: 14px;
  line-height: 1.5;
}

.composer-input::placeholder {
  color: var(--color-text-tertiary);
}

.composer-resend {
  padding: 4px 6px;
  font-size: 14px;
  line-height: 1.5;
  color: var(--color-text-secondary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.composer-context {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 6px 4px 6px 8px;
  border-radius: 8px;
  background: var(--color-background-hover);
  color: var(--color-text-secondary);
  font-size: 12px;
}

.composer-context-text {
  flex: 1;
  min-width: 0;
  font-style: italic;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.composer-context-clear {
  width: 22px;
  height: 22px;
}

.composer-bar {
  display: flex;
  align-items: center;
  gap: 4px;
}

.composer-models {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}

.composer-model {
  position: relative;
  display: flex;
  align-items: center;
}

.composer-model-remove {
  position: absolute;
  top: -5px;
  right: -5px;
  display: none;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--color-background-hover);
  border: 1px solid var(--color-border-light);
  color: var(--color-text-secondary);
  cursor: pointer;
}

.composer-model:hover .composer-model-remove,
.composer-model-remove:focus-visible {
  display: flex;
}

.composer-add {
  width: 28px;
  height: 28px;
}

.icon-btn.is-on {
  color: var(--color-primary);
  background: var(--color-primary-muted);
}

.composer-send {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: 50%;
  border: none;
  background: var(--color-text-primary);
  color: var(--color-background);
  cursor: pointer;
  transition: opacity 0.12s var(--ease-in-out);
}

.composer-send:disabled {
  opacity: 0.25;
  cursor: not-allowed;
}

.composer-resend-btn {
  flex-shrink: 0;
}

.spinner-light {
  border-color: rgba(0, 0, 0, 0.2);
  border-top-color: currentColor;
}
</style>
