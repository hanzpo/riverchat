import { ref, computed, watch } from 'vue';
import { v4 as uuidv4 } from 'uuid';
import type { River, MessageNode, LLMModel, Settings } from '../types';
import { DEFAULT_MODEL_ID } from '../types';
import { FirestoreStorageService, defaultSettings } from '../services/firestore-storage';
import { LLMAPIService } from '../services/llm-api';
import { useSubscription } from './useSubscription';
import { usePostHog, captureException } from './usePostHog';

function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): ((...args: Parameters<T>) => void) & { cancel: () => void } {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  const run = (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => {
      timeout = null;
      func(...args);
    }, wait);
  };

  run.cancel = () => {
    if (timeout) {
      clearTimeout(timeout);
      timeout = null;
    }
  };

  return run;
}

export const INTERRUPTED_MESSAGE = 'The response was interrupted before it finished.';

export function settleInterruptedNodes(river: River): River {
  for (const node of Object.values(river.nodes)) {
    if (node.state === 'generating') {
      node.state = 'error';
      node.error = INTERRUPTED_MESSAGE;
    }
  }
  return river;
}

const NODE_WIDTH = 300;
const NODE_GAP_X = 60;
const NODE_GAP_Y = 60;

export function estimateNodeHeight(node: MessageNode): number {
  const lines = Math.min(4, Math.ceil((node.content.length || 1) / 40));
  return 56 + lines * 20 + (node.branchMetadata ? 44 : 0);
}

const currentRiver = ref<River | null>(null);
const settings = ref<Settings>(defaultSettings());
const selectedNodeId = ref<string | null>(null);
const allRivers = ref<River[]>([]);
const isLoading = ref(false);
const isInitializing = ref(true);
const saveError = ref<string | null>(null);

const activeStreamControllers = new Set<AbortController>();

export function useRiverChat() {
  const subscription = useSubscription();
  const analytics = usePostHog();

  const selectedNode = computed(() => {
    if (!currentRiver.value || !selectedNodeId.value) return null;
    return currentRiver.value.nodes[selectedNodeId.value] || null;
  });

  const debouncedSaveRiver = debounce(async (river: River) => {
    try {
      await FirestoreStorageService.saveRiver(river);
      saveError.value = null;
    } catch (error) {
      saveError.value =
        error instanceof Error ? error.message : 'Could not save this river to the cloud.';
    }
  }, 1000);

  const debouncedSaveSettings = debounce(async (newSettings: Settings) => {
    await FirestoreStorageService.saveSettings(newSettings);
  }, 2000);

  watch(
    currentRiver,
    (river) => {
      if (river && !isInitializing.value) debouncedSaveRiver(river);
    },
    { deep: true, flush: 'post' }
  );

  watch(
    settings,
    (newSettings) => {
      if (!isInitializing.value) debouncedSaveSettings(newSettings);
    },
    { deep: true, flush: 'post' }
  );

  async function refreshRivers(forceRefresh: boolean = false): Promise<void> {
    allRivers.value = await FirestoreStorageService.getRivers(!forceRefresh);
  }

  async function createRiver(name: string): Promise<River> {
    const now = new Date().toISOString();
    const river: River = {
      id: uuidv4(),
      name,
      createdAt: now,
      lastModified: now,
      nodes: {},
      rootNodeId: null,
    };

    await FirestoreStorageService.saveRiver(river);
    currentRiver.value = river;
    selectedNodeId.value = null;
    settings.value.lastVisitedRiverId = river.id;
    await FirestoreStorageService.saveSettings(settings.value);
    await refreshRivers(true);

    analytics.capture('river_created', { river_id: river.id, river_name: name });
    return river;
  }

  function abortActiveStreams(): void {
    for (const ctrl of activeStreamControllers) ctrl.abort();
    activeStreamControllers.clear();
  }

  async function loadRiver(riverId: string): Promise<boolean> {
    abortActiveStreams();

    const river = await FirestoreStorageService.getRiver(riverId);
    if (!river) return false;

    currentRiver.value = settleInterruptedNodes(river);
    selectedNodeId.value = null;
    settings.value.lastVisitedRiverId = riverId;
    if (!isInitializing.value) {
      await FirestoreStorageService.saveSettings(settings.value);
    }

    analytics.capture('river_loaded', {
      river_id: riverId,
      node_count: Object.keys(river.nodes).length,
    });
    return true;
  }

  async function deleteRiver(riverId: string): Promise<void> {
    const river = allRivers.value.find((r) => r.id === riverId);
    const nodeCount = river ? Object.keys(river.nodes).length : 0;

    await FirestoreStorageService.deleteRiver(riverId);
    if (currentRiver.value?.id === riverId) {
      abortActiveStreams();
      debouncedSaveRiver.cancel();
      currentRiver.value = null;
      selectedNodeId.value = null;
    }
    if (settings.value.lastVisitedRiverId === riverId) {
      settings.value.lastVisitedRiverId = null;
      await FirestoreStorageService.saveSettings(settings.value);
    }
    await refreshRivers(true);

    analytics.capture('river_deleted', { river_id: riverId, node_count: nodeCount });
  }

  async function renameRiver(riverId: string, newName: string): Promise<void> {
    if (currentRiver.value?.id === riverId) {
      currentRiver.value.name = newName;
      debouncedSaveRiver.cancel();
      await FirestoreStorageService.saveRiver(currentRiver.value);
    } else {
      const river = await FirestoreStorageService.getRiver(riverId);
      if (!river) return;
      river.name = newName;
      await FirestoreStorageService.saveRiver(river);
    }
    await refreshRivers(true);
  }

  function positionForNewNode(parentId: string | null): { x: number; y: number } | undefined {
    const river = currentRiver.value;
    if (!river) return undefined;
    const nodes = Object.values(river.nodes);

    if (!parentId) {
      const xs = nodes.filter((n) => n.position).map((n) => n.position!.x);
      if (xs.length === 0) return { x: 0, y: 0 };
      return { x: Math.max(...xs) + NODE_WIDTH + NODE_GAP_X * 2, y: 0 };
    }

    const parent = river.nodes[parentId];
    if (!parent?.position) return undefined;

    const y = parent.position.y + estimateNodeHeight(parent) + NODE_GAP_Y;
    const siblingXs = nodes
      .filter((n) => n.parentId === parentId && n.position)
      .map((n) => n.position!.x);

    if (siblingXs.length === 0) return { x: parent.position.x, y };
    return { x: Math.max(...siblingXs) + NODE_WIDTH + NODE_GAP_X, y };
  }

  function addNode(node: Omit<MessageNode, 'id' | 'timestamp' | 'position'>): MessageNode {
    const river = currentRiver.value;
    if (!river) throw new Error('No active river');

    const created: MessageNode = {
      ...node,
      id: uuidv4(),
      timestamp: Date.now(),
      position: positionForNewNode(node.parentId),
    };
    river.nodes[created.id] = created;
    if (!river.rootNodeId) river.rootNodeId = created.id;
    return river.nodes[created.id]!;
  }

  function createUserNode(content: string, parentId: string | null = null): MessageNode {
    return addNode({ type: 'user', content, parentId, state: 'complete' });
  }

  function createBranchNode(
    sourceNodeId: string,
    highlightedText: string,
    prompt: string
  ): MessageNode {
    const river = currentRiver.value;
    if (!river) throw new Error('No active river');
    if (!river.nodes[sourceNodeId]) throw new Error('Source node not found');

    const node = addNode({
      type: 'user',
      content: prompt,
      parentId: sourceNodeId,
      state: 'complete',
      branchMetadata: { sourceNodeId, highlightedText, elaborationPrompt: prompt },
    });
    selectedNodeId.value = node.id;

    analytics.capture('branch_created', {
      river_id: river.id,
      source_node_id: sourceNodeId,
      highlighted_text_length: highlightedText.length,
      prompt_length: prompt.length,
    });
    return node;
  }

  async function generateAIResponse(
    userNodeId: string,
    model: LLMModel,
    webSearchEnabled: boolean = false
  ): Promise<void> {
    const river = currentRiver.value;
    if (!river) throw new Error('No active river');

    const userNode = river.nodes[userNodeId];
    if (!userNode) throw new Error('User node not found');

    const aiNode = addNode({
      type: 'ai',
      content: '',
      parentId: userNodeId,
      state: 'generating',
      model,
    });
    selectedNodeId.value = aiNode.id;
    settings.value.lastUsedModelId = model.id;

    const riverId = river.id;
    const controller = new AbortController();
    activeStreamControllers.add(controller);
    const startTime = Date.now();

    const liveNode = () =>
      currentRiver.value?.id === riverId ? currentRiver.value.nodes[aiNode.id] : undefined;

    analytics.capture('ai_response_requested', {
      river_id: riverId,
      model: model.id,
      web_search_enabled: webSearchEnabled,
      message_length: userNode.content.length,
      tier: subscription.tier.value,
    });

    await LLMAPIService.streamResponse(
      model,
      userNode,
      river.nodes,
      webSearchEnabled,
      (token) => {
        const node = liveNode();
        if (node) node.content += token;
      },
      (usage) => {
        activeStreamControllers.delete(controller);
        const node = liveNode();
        if (!node) return;
        node.state = 'complete';
        if (usage) subscription.applyUsageUpdate(usage);
        analytics.capture('ai_response_completed', {
          river_id: riverId,
          model: model.id,
          duration_ms: Date.now() - startTime,
          response_length: node.content.length,
          web_search_enabled: webSearchEnabled,
          cost_cents: usage?.cost,
        });
      },
      (error) => {
        activeStreamControllers.delete(controller);
        subscription.refreshBalance();
        const node = liveNode();
        if (!node) return;
        node.state = 'error';
        node.error = error;
        captureException(new Error(error), {
          context: 'ai_response_generation',
          river_id: riverId,
          model: model.id,
          web_search_enabled: webSearchEnabled,
        });
      },
      controller.signal
    );

    activeStreamControllers.delete(controller);
    const node = liveNode();
    if (node?.state === 'generating') {
      node.state = 'error';
      node.error = INTERRUPTED_MESSAGE;
    }
  }

  function deleteNode(nodeId: string): void {
    const river = currentRiver.value;
    if (!river) return;

    const childrenOf = new Map<string, string[]>();
    for (const node of Object.values(river.nodes)) {
      if (!node.parentId) continue;
      const list = childrenOf.get(node.parentId) ?? [];
      list.push(node.id);
      childrenOf.set(node.parentId, list);
    }

    const toDelete = new Set<string>();
    const stack = [nodeId];
    while (stack.length > 0) {
      const id = stack.pop()!;
      toDelete.add(id);
      stack.push(...(childrenOf.get(id) ?? []));
    }

    for (const id of toDelete) delete river.nodes[id];

    if (selectedNodeId.value && toDelete.has(selectedNodeId.value)) {
      selectedNodeId.value = null;
    }
    if (river.rootNodeId && toDelete.has(river.rootNodeId)) {
      river.rootNodeId = Object.values(river.nodes).find((n) => !n.parentId)?.id ?? null;
    }
  }

  function updateNodeContent(nodeId: string, content: string): void {
    const node = currentRiver.value?.nodes[nodeId];
    if (node) node.content = content;
  }

  function updateNodePosition(nodeId: string, position: { x: number; y: number }): void {
    const node = currentRiver.value?.nodes[nodeId];
    if (node) node.position = position;
  }

  function updateNodePositionsBatch(
    updates: Array<{ nodeId: string; position: { x: number; y: number } }>
  ): void {
    for (const { nodeId, position } of updates) updateNodePosition(nodeId, position);
  }

  function getPathToNode(nodeId: string): MessageNode[] {
    const river = currentRiver.value;
    if (!river) return [];

    const path: MessageNode[] = [];
    let node: MessageNode | undefined = river.nodes[nodeId];
    while (node) {
      path.unshift(node);
      node = node.parentId ? river.nodes[node.parentId] : undefined;
    }
    return path;
  }

  async function updateSettings(
    newSettings: Partial<Settings>,
    immediate: boolean = false
  ): Promise<void> {
    const merged = { ...settings.value, ...newSettings };
    settings.value = merged;
    if (immediate) debouncedSaveSettings.cancel();
    await FirestoreStorageService.saveSettings(merged);
  }

  function selectNode(nodeId: string | null): void {
    selectedNodeId.value = nodeId;
  }

  function clearState(): void {
    abortActiveStreams();
    debouncedSaveRiver.cancel();
    debouncedSaveSettings.cancel();
    currentRiver.value = null;
    selectedNodeId.value = null;
    saveError.value = null;
  }

  async function validateSelectedModels(): Promise<void> {
    const models = subscription.availableModels.value;
    if (models.length === 0) return;

    const availableIds = new Set(models.map((m) => m.id));
    const currentIds = settings.value.selectedModelIds || [];
    const validIds = currentIds.filter((id) => availableIds.has(id));

    if (validIds.length === 0) {
      const fallback = models.find((m) => m.id === DEFAULT_MODEL_ID) ?? models[0]!;
      settings.value.selectedModelIds = [fallback.id];
      await FirestoreStorageService.saveSettings(settings.value);
    } else if (validIds.length !== currentIds.length) {
      settings.value.selectedModelIds = validIds;
      await FirestoreStorageService.saveSettings(settings.value);
    }
    settings.value.lastModelRefresh = Date.now();
  }

  let pendingForceRefresh = false;
  let initPromise: Promise<void> | null = null;

  async function initialize(forceRefresh: boolean = false): Promise<void> {
    if (isLoading.value) {
      if (forceRefresh) pendingForceRefresh = true;
      if (initPromise) await initPromise;
      return;
    }

    isLoading.value = true;
    isInitializing.value = true;
    debouncedSaveRiver.cancel();
    debouncedSaveSettings.cancel();

    initPromise = (async () => {
      try {
        const backgroundRefresh = Promise.all([
          subscription.refreshBalance(),
          subscription.refreshModels(),
        ]);

        const [loadedSettings] = await Promise.all([
          FirestoreStorageService.getSettings(!forceRefresh),
          refreshRivers(forceRefresh),
        ]);
        settings.value = loadedSettings;

        void backgroundRefresh.then(() =>
          validateSelectedModels().catch((error) =>
            console.error('[useRiverChat] Failed to validate selected models:', error)
          )
        );

        if (allRivers.value.length > 0) {
          const lastVisitedId = settings.value.lastVisitedRiverId;
          const target =
            lastVisitedId && allRivers.value.some((r) => r.id === lastVisitedId)
              ? lastVisitedId
              : allRivers.value[0]!.id;
          await loadRiver(target);
        } else {
          currentRiver.value = null;
        }
      } catch (error) {
        console.error('Failed to initialize:', error);
      } finally {
        isLoading.value = false;
        isInitializing.value = false;
        if (pendingForceRefresh) {
          pendingForceRefresh = false;
          await initialize(true);
        }
      }
    })();

    await initPromise;
  }

  return {
    currentRiver,
    settings,
    selectedNodeId,
    allRivers,
    isLoading,
    saveError,
    subscription,
    selectedNode,
    createRiver,
    loadRiver,
    deleteRiver,
    renameRiver,
    refreshRivers,
    createUserNode,
    createBranchNode,
    generateAIResponse,
    deleteNode,
    updateNodeContent,
    updateNodePosition,
    updateNodePositionsBatch,
    getPathToNode,
    updateSettings,
    selectNode,
    clearState,
    initialize,
  };
}
