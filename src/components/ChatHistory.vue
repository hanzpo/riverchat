<template>
  <div class="chat" :class="`chat-${layout}`">
    <Teleport to="body">
      <TextHighlightPopover
        :visible="highlightPopover.visible"
        :position="highlightPopover.position"
        @branch="handleSetBranchContext"
      />
    </Teleport>

    <header class="chat-header">
      <button v-if="layout === 'full'" class="btn-ghost" @click="$emit('close')">
        <PhArrowLeft :size="14" />
        Back to graph
      </button>
      <h2 v-else class="chat-title">{{ isNewRootMode ? 'New thread' : 'Thread' }}</h2>

      <div class="chat-header-actions">
        <button
          v-if="layout === 'panel'"
          class="icon-btn"
          title="Open full screen"
          @click="$emit('pop-out')"
        >
          <PhArrowsOut :size="16" />
        </button>
        <button v-if="layout === 'panel'" class="icon-btn" title="Close" @click="$emit('close')">
          <PhX :size="16" />
        </button>
      </div>
    </header>

    <div ref="messagesContainer" role="log" aria-live="polite" class="chat-scroll">
      <div class="chat-messages">
        <template v-if="!isNewRootMode">
          <article
            v-for="message in path"
            :key="message.id"
            class="msg"
            :class="[
              message.type === 'user' ? 'msg-user' : 'msg-ai',
              { 'is-selected': message.id === selectedNodeId },
            ]"
            @click.stop="$emit('node-select', message.id)"
          >
            <p v-if="message.branchMetadata" class="msg-quote">
              <PhArrowBendDownRight :size="12" class="shrink-0 mt-0.5" />
              <span>{{ message.branchMetadata.highlightedText }}</span>
            </p>

            <div v-if="message.type === 'ai'" class="msg-meta">
              <span class="msg-model">{{ message.model?.name ?? 'Assistant' }}</span>
              <span
                v-if="branchCounts[message.id]"
                class="msg-branches"
                :title="`${branchCounts[message.id]} ${branchCounts[message.id] === 1 ? 'branch' : 'branches'} from selected text`"
              >
                <PhGitBranch :size="12" />
                {{ branchCounts[message.id] }}
              </span>
              <span v-if="message.state === 'generating'" class="spinner"></span>
            </div>

            <div
              class="msg-body markdown-content"
              @mouseup.stop="handleTextSelection($event, message.id)"
            >
              <div v-if="message.content" v-html="renderMarkdown(message.content)"></div>
              <span v-else-if="message.state === 'generating'" class="msg-muted">Thinking</span>
            </div>

            <p v-if="message.state === 'error'" class="msg-error">
              <PhWarningCircle :size="14" class="shrink-0 mt-px" />
              <span>{{ message.error || 'The response failed.' }}</span>
            </p>
          </article>

          <div v-if="showMultiModelPrompt" class="chat-nudge">
            <span>Compare this answer with another model</span>
            <button
              class="btn-ghost"
              @click="
                addModelSlot();
                multiModelPromptDismissed = true;
                chatAnalytics.capture('multi_model_prompt_clicked');
              "
            >
              <PhPlus :size="12" />
              Add model
            </button>
            <button class="icon-btn" title="Dismiss" @click="multiModelPromptDismissed = true">
              <PhX :size="12" />
            </button>
          </div>

          <div v-if="showUpgradeNudge" class="chat-nudge">
            <span>Claude, GPT and Gemini models come with Pro</span>
            <button
              class="btn-ghost"
              @click="
                chatAnalytics.capture('upgrade_prompt_clicked', {
                  source: 'post_response',
                  target_tier: 'pro',
                });
                subscription.upgradeToTier('pro');
              "
            >
              Upgrade
            </button>
            <button class="icon-btn" title="Dismiss" @click="upgradeNudgeDismissed = true">
              <PhX :size="12" />
            </button>
          </div>
        </template>
      </div>
    </div>

    <UpgradePopover
      :visible="webSearchUpgrade.visible"
      :position="webSearchUpgrade.position"
      title="Web search"
      description="Search the web during AI responses for up-to-date information."
      target-tier="pro"
      @close="webSearchUpgrade.visible = false"
      @upgrade="
        (tier: 'pro' | 'max') => {
          webSearchUpgrade.visible = false;
          chatAnalytics.capture('upgrade_prompt_clicked', {
            source: 'web_search',
            target_tier: tier,
          });
          subscription.upgradeToTier(tier);
        }
      "
    />

    <div class="chat-input">
      <ChatInputArea
        ref="inputArea"
        v-model="inputText"
        :compact="layout === 'panel'"
        :resend-mode="resendMode"
        :selected-user-message="selectedUserMessage"
        :selected-model-ids="selectedModelIds"
        :available-models="subscription.availableModels.value"
        :max-models-per-prompt="subscription.maxModelsPerPrompt.value"
        :web-search-enabled="webSearchEnabled"
        :can-enable-web-search="canEnableWebSearch"
        :can-send="canSend"
        :is-sending="!!isSending"
        :branch-context-text="branchContext.text"
        @web-search-click="handleWebSearchClick"
        @model-select="handleModelSelect"
        @add-model="addModelSlot"
        @remove-model="removeModelSlot"
        @send="handleSend"
        @resend="handleResend"
        @keydown="handleKeydown"
        @textarea-input="autoResizeTextarea"
        @clear-branch-context="clearBranchContext"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, watchEffect, nextTick } from 'vue';
import type { MessageNode, Settings, LLMModel } from '../types';
import {
  PhGitBranch,
  PhWarningCircle,
  PhArrowsOut,
  PhArrowLeft,
  PhArrowBendDownRight,
  PhPlus,
  PhX,
} from '@phosphor-icons/vue';
import { renderMarkdown } from '../utils/chat';
import TextHighlightPopover from './TextHighlightPopover.vue';
import ChatInputArea from './ChatInputArea.vue';
import UpgradePopover from './UpgradePopover.vue';
import { useChatPanel, type ChatPanelUser } from '../composables/useChatPanel';
import { usePostHog } from '../composables/usePostHog';

const chatAnalytics = usePostHog();

const props = withDefaults(
  defineProps<{
    path: MessageNode[];
    selectedNodeId: string | null;
    isNewRootMode?: boolean;
    allNodes?: Record<string, MessageNode>;
    settings?: Settings;
    isSending?: boolean;
    currentUser?: ChatPanelUser | null;
    layout?: 'panel' | 'full';
  }>(),
  { layout: 'panel' }
);

const emit = defineEmits<{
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
  close: [];
  'pop-out': [];
  resend: [userNodeId: string, models: LLMModel[], webSearchEnabled: boolean];
}>();

const branchCounts = computed(() => {
  const counts: Record<string, number> = {};
  for (const node of Object.values(props.allNodes ?? {})) {
    const source = node.branchMetadata?.sourceNodeId;
    if (source) counts[source] = (counts[source] ?? 0) + 1;
  }
  return counts;
});

function persistentFlag(key: string) {
  const flag = ref(localStorage.getItem(key) === 'true');
  watch(flag, (value) => {
    if (value) localStorage.setItem(key, 'true');
  });
  return flag;
}

const multiModelPromptDismissed = persistentFlag('riverchat:multiModelPromptDismissed');
const upgradeNudgeDismissed = persistentFlag('riverchat:upgradeNudgeDismissed');

const completedAI = computed(() =>
  props.path.filter((m) => m.type === 'ai' && m.state === 'complete')
);

const showMultiModelPrompt = computed(
  () =>
    !multiModelPromptDismissed.value &&
    !props.settings?.hasSeenMultiModelPrompt &&
    completedAI.value.length > 0 &&
    selectedModelIds.value.length === 1 &&
    selectedModelIds.value.length < subscription.maxModelsPerPrompt.value
);

const showUpgradeNudge = computed(
  () =>
    !upgradeNudgeDismissed.value &&
    !showMultiModelPrompt.value &&
    subscription.tier.value === 'free' &&
    completedAI.value.length >= 2
);

const {
  inputText,
  selectedModelIds,
  messagesContainer,
  textareaRef,
  webSearchEnabled,
  webSearchUpgrade,
  highlightPopover,
  branchContext,
  subscription,
  canEnableWebSearch,
  canSend,
  selectedUserMessage,
  handleWebSearchClick,
  handleModelSelect,
  addModelSlot,
  removeModelSlot,
  autoResizeTextarea,
  handleKeydown,
  handleSend,
  handleResend,
  handleTextSelection,
  handleSetBranchContext,
  clearBranchContext,
} = useChatPanel(
  () => props,
  {
    send: (...args) => emit('send', ...args),
    'branch-from-text': (...args) => emit('branch-from-text', ...args),
    'chat-model-changed': (...args) => emit('chat-model-changed', ...args),
    resend: (...args) => emit('resend', ...args),
  },
  { textareaMinHeight: '24px' }
);

const resendMode = computed(
  () =>
    !canSend.value && !props.isNewRootMode && props.path.length > 0 && !!selectedUserMessage.value
);

const inputArea = ref<InstanceType<typeof ChatInputArea> | null>(null);
watchEffect(() => {
  textareaRef.value = inputArea.value?.textarea ?? null;
});

watch(
  [() => props.isNewRootMode, () => props.selectedNodeId, canSend],
  async () => {
    if (props.isNewRootMode || (canSend.value && props.path.length > 0)) {
      await nextTick();
      requestAnimationFrame(() => textareaRef.value?.focus());
    }
  },
  { immediate: true, flush: 'post' }
);
</script>

<style scoped>
@import './chat-panel.css';
</style>
