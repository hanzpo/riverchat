import { ref, type Ref, type ComputedRef } from 'vue';
import type { River, MessageNode, Settings, LLMModel } from '../types';
import { resolveModelIds, DEFAULT_MODEL_ID } from '../types';
import type { usePostHog } from './usePostHog';
import type { ShowToast } from './useToast';

export interface PendingMessage {
  content: string;
  models: LLMModel[];
  webSearchEnabled: boolean;
}

export interface MessagingDeps {
  currentRiver: Ref<River | null>;
  currentPath: ComputedRef<MessageNode[]>;
  isNewRootMode: Ref<boolean>;
  settings: Ref<Settings>;
  availableModels: Ref<LLMModel[]>;
  createUserNode: (content: string, parentId: string | null) => MessageNode;
  createBranchNode: (sourceNodeId: string, highlightedText: string, prompt: string) => MessageNode;
  generateAIResponse: (
    parentNodeId: string,
    model: LLMModel,
    webSearchEnabled?: boolean
  ) => Promise<void>;
  selectNode: (nodeId: string | null) => void;
  analytics: ReturnType<typeof usePostHog>;
  showToast: ShowToast;
  onRequireRiver: () => void;
  onMessageSent: () => void;
  onResponsesSettled: () => void;
}

export function useMessaging(deps: MessagingDeps) {
  const isSendingMessage = ref(false);
  const pendingMessage = ref<PendingMessage | null>(null);

  function errorMessage(error: unknown, fallback: string): string {
    return error instanceof Error ? error.message : fallback;
  }

  async function generateAll(
    userNodeId: string,
    models: LLMModel[],
    webSearchEnabled: boolean,
    fallbackMessage: string
  ) {
    const results = await Promise.allSettled(
      models.map((model) => deps.generateAIResponse(userNodeId, model, webSearchEnabled))
    );
    const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failure) deps.showToast(errorMessage(failure.reason, fallbackMessage), 'error');
  }

  async function withSending(fallbackMessage: string, task: () => Promise<void>) {
    isSendingMessage.value = true;
    try {
      await task();
    } catch (error) {
      deps.showToast(errorMessage(error, fallbackMessage), 'error');
    } finally {
      isSendingMessage.value = false;
    }
  }

  async function sendMessage(content: string, models: LLMModel[], webSearchEnabled: boolean) {
    if (!deps.currentRiver.value) {
      pendingMessage.value = { content, models, webSearchEnabled };
      deps.onRequireRiver();
      return;
    }

    await withSending('Failed to send message', async () => {
      const path = deps.currentPath.value;
      const parentId = deps.isNewRootMode.value ? null : (path[path.length - 1]?.id ?? null);
      deps.isNewRootMode.value = false;

      const userNode = deps.createUserNode(content, parentId);
      deps.selectNode(userNode.id);

      deps.analytics.capture('message_sent', {
        model_count: models.length,
        is_root: parentId === null,
        web_search: webSearchEnabled,
      });
      deps.onMessageSent();

      await generateAll(userNode.id, models, webSearchEnabled, 'Failed to send message');
      deps.onResponsesSettled();
    });
  }

  async function resend(userNodeId: string, models: LLMModel[], webSearchEnabled: boolean) {
    const userNode = deps.currentRiver.value?.nodes[userNodeId];
    if (!userNode || userNode.type !== 'user') return;

    await withSending('Failed to resend message', () =>
      generateAll(userNodeId, models, webSearchEnabled, 'Failed to resend message')
    );
  }

  async function branchFromSelection(
    nodeId: string,
    highlightedText: string,
    userPrompt: string,
    models: LLMModel[],
    webSearchEnabled: boolean
  ) {
    if (!deps.currentRiver.value) return;

    await withSending('Failed to create branch', async () => {
      const branchNode = deps.createBranchNode(nodeId, highlightedText, userPrompt);
      await generateAll(branchNode.id, models, webSearchEnabled, 'Failed to create branch');
    });
  }

  async function regenerate(aiNodeId: string) {
    const aiNode = deps.currentRiver.value?.nodes[aiNodeId];
    if (!aiNode?.parentId) return;

    const modelId = aiNode.model?.id || deps.settings.value.lastUsedModelId || DEFAULT_MODEL_ID;
    const model =
      resolveModelIds([modelId], deps.availableModels.value)[0] ??
      aiNode.model ??
      deps.availableModels.value[0];
    if (!model) {
      deps.showToast('No models available', 'error');
      return;
    }

    try {
      await deps.generateAIResponse(aiNode.parentId, model, false);
    } catch (error) {
      deps.showToast(errorMessage(error, 'Failed to regenerate response'), 'error');
    }
  }

  function consumePendingMessage(): PendingMessage | null {
    const saved = pendingMessage.value;
    pendingMessage.value = null;
    return saved;
  }

  function clearPendingMessage() {
    pendingMessage.value = null;
  }

  return {
    isSendingMessage,
    pendingMessage,
    sendMessage,
    resend,
    branchFromSelection,
    regenerate,
    consumePendingMessage,
    clearPendingMessage,
  };
}
