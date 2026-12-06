<template>
  <div
    v-if="isOpen"
    ref="modalEl"
    tabindex="-1"
    role="dialog"
    aria-modal="true"
    aria-label="Thread"
    class="fixed inset-0 z-[200] outline-none"
  >
    <ChatHistory
      layout="full"
      :path="path"
      :selected-node-id="selectedNodeId"
      :is-new-root-mode="isNewRootMode"
      :all-nodes="allNodes"
      :settings="settings"
      :is-sending="isSending"
      :current-user="currentUser"
      @send="(...args) => emit('send', ...args)"
      @resend="(...args) => emit('resend', ...args)"
      @node-select="(id) => emit('node-select', id)"
      @branch-from-text="(...args) => emit('branch-from-text', ...args)"
      @chat-model-changed="(ids) => emit('chat-model-changed', ids)"
      @close="emit('close')"
    />
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { MessageNode, Settings, LLMModel } from '../types';
import ChatHistory from './ChatHistory.vue';
import type { ChatPanelUser } from '../composables/useChatPanel';
import { useModalA11y } from '../composables/useModalA11y';

const props = defineProps<{
  isOpen: boolean;
  path: MessageNode[];
  selectedNodeId: string | null;
  isNewRootMode?: boolean;
  allNodes?: Record<string, MessageNode>;
  settings?: Settings;
  isSending?: boolean;
  currentUser?: ChatPanelUser | null;
}>();

const emit = defineEmits<{
  close: [];
  send: [content: string, models: LLMModel[], webSearchEnabled: boolean];
  'node-select': [nodeId: string];
  'branch-from-text': [
    nodeId: string,
    highlightedText: string,
    elaborationPrompt: string,
    models: LLMModel[],
    webSearchEnabled: boolean,
  ];
  'chat-model-changed': [modelIds: string[]];
  resend: [userNodeId: string, models: LLMModel[], webSearchEnabled: boolean];
}>();

const modalEl = ref<HTMLElement | null>(null);
useModalA11y(() => props.isOpen, modalEl);
</script>
