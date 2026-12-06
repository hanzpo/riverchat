import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import type { River, MessageNode, LLMModel, Settings } from '../types';
import { DEFAULT_MODEL_ID } from '../types';
import { FirestoreStorageService, defaultSettings } from '../services/firestore-storage';
import { LLMAPIService } from '../services/llm-api';
import { analytics, captureException } from '../lib/analytics';
import { debounce } from '../lib/debounce';
import { useSubscriptionStore } from './subscription';

export const INTERRUPTED_MESSAGE = 'The response was interrupted before it finished.';

export const NODE_WIDTH = 300;
const NODE_GAP_X = 60;
const NODE_GAP_Y = 60;

export function settleInterruptedNodes(river: River): River {
  for (const node of Object.values(river.nodes)) {
    if (node.state === 'generating') {
      node.state = 'error';
      node.error = INTERRUPTED_MESSAGE;
    }
  }
  return river;
}

export function estimateNodeHeight(node: MessageNode): number {
  const lines = Math.min(4, Math.ceil((node.content.length || 1) / 40));
  return 56 + lines * 20 + (node.branchMetadata ? 44 : 0);
}

export function positionForNewNode(
  river: River,
  parentId: string | null
): { x: number; y: number } | undefined {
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

export function collectSubtree(river: River, nodeId: string): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const node of Object.values(river.nodes)) {
    if (!node.parentId) continue;
    const list = childrenOf.get(node.parentId) ?? [];
    list.push(node.id);
    childrenOf.set(node.parentId, list);
  }

  const result = new Set<string>();
  const stack = [nodeId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    result.add(id);
    stack.push(...(childrenOf.get(id) ?? []));
  }
  return result;
}

export function pathToNode(river: River | null, nodeId: string | null): MessageNode[] {
  if (!river || !nodeId) return [];
  const path: MessageNode[] = [];
  let node: MessageNode | undefined = river.nodes[nodeId];
  while (node) {
    path.unshift(node);
    node = node.parentId ? river.nodes[node.parentId] : undefined;
  }
  return path;
}

type NewNode = Omit<MessageNode, 'id' | 'timestamp' | 'position'>;

interface RiverState {
  currentRiver: River | null;
  settings: Settings;
  selectedNodeId: string | null;
  allRivers: River[];
  isLoading: boolean;
  isInitializing: boolean;
  saveError: string | null;

  refreshRivers: (forceRefresh?: boolean) => Promise<void>;
  createRiver: (name: string) => Promise<River>;
  loadRiver: (riverId: string) => Promise<boolean>;
  deleteRiver: (riverId: string) => Promise<void>;
  renameRiver: (riverId: string, newName: string) => Promise<void>;
  createUserNode: (content: string, parentId?: string | null) => MessageNode;
  createBranchNode: (sourceNodeId: string, highlightedText: string, prompt: string) => MessageNode;
  setBranchMetadata: (nodeId: string, metadata: MessageNode['branchMetadata']) => void;
  generateAIResponse: (userNodeId: string, model: LLMModel, webSearch?: boolean) => Promise<void>;
  deleteNode: (nodeId: string) => void;
  updateNodePosition: (nodeId: string, position: { x: number; y: number }) => void;
  updateNodePositionsBatch: (
    updates: Array<{ nodeId: string; position: { x: number; y: number } }>
  ) => void;
  updateSettings: (newSettings: Partial<Settings>, immediate?: boolean) => Promise<void>;
  patchSettings: (patch: Partial<Settings>) => void;
  selectNode: (nodeId: string | null) => void;
  clearState: () => void;
  initialize: (forceRefresh?: boolean) => Promise<void>;
}

const activeStreamControllers = new Set<AbortController>();

function abortActiveStreams() {
  for (const ctrl of activeStreamControllers) ctrl.abort();
  activeStreamControllers.clear();
}

let pendingForceRefresh = false;
let initPromise: Promise<void> | null = null;

export const useRiverStore = create<RiverState>()(
  immer((set, get) => {
    function addNode(node: NewNode): MessageNode {
      const river = get().currentRiver;
      if (!river) throw new Error('No active river');
      const created: MessageNode = {
        ...node,
        id: crypto.randomUUID(),
        timestamp: Date.now(),
        position: positionForNewNode(river, node.parentId),
      };
      set((s) => {
        if (!s.currentRiver) return;
        s.currentRiver.nodes[created.id] = created;
        if (!s.currentRiver.rootNodeId) s.currentRiver.rootNodeId = created.id;
      });
      return created;
    }

    function updateLiveNode(riverId: string, nodeId: string, fn: (node: MessageNode) => void) {
      set((s) => {
        if (s.currentRiver?.id !== riverId) return;
        const node = s.currentRiver.nodes[nodeId];
        if (node) fn(node);
      });
    }

    async function validateSelectedModels() {
      const models = useSubscriptionStore.getState().availableModels;
      if (models.length === 0) return;

      const availableIds = new Set(models.map((m) => m.id));
      const currentIds = get().settings.selectedModelIds || [];
      const validIds = currentIds.filter((id) => availableIds.has(id));

      if (validIds.length === 0) {
        const fallback = models.find((m) => m.id === DEFAULT_MODEL_ID) ?? models[0]!;
        set((s) => {
          s.settings.selectedModelIds = [fallback.id];
        });
        await FirestoreStorageService.saveSettings(get().settings);
      } else if (validIds.length !== currentIds.length) {
        set((s) => {
          s.settings.selectedModelIds = validIds;
        });
        await FirestoreStorageService.saveSettings(get().settings);
      }
      set((s) => {
        s.settings.lastModelRefresh = Date.now();
      });
    }

    return {
      currentRiver: null,
      settings: defaultSettings(),
      selectedNodeId: null,
      allRivers: [],
      isLoading: false,
      isInitializing: true,
      saveError: null,

      async refreshRivers(forceRefresh = false) {
        const rivers = await FirestoreStorageService.getRivers(!forceRefresh);
        set({ allRivers: rivers });
      },

      async createRiver(name) {
        const now = new Date().toISOString();
        const river: River = {
          id: crypto.randomUUID(),
          name,
          createdAt: now,
          lastModified: now,
          nodes: {},
          rootNodeId: null,
        };

        await FirestoreStorageService.saveRiver(river);
        set((s) => {
          s.currentRiver = river;
          s.selectedNodeId = null;
          s.settings.lastVisitedRiverId = river.id;
        });
        await FirestoreStorageService.saveSettings(get().settings);
        await get().refreshRivers(true);

        analytics.capture('river_created', { river_id: river.id, river_name: name });
        return get().currentRiver ?? river;
      },

      async loadRiver(riverId) {
        abortActiveStreams();

        const river = await FirestoreStorageService.getRiver(riverId);
        if (!river) return false;

        set((s) => {
          s.currentRiver = settleInterruptedNodes(river);
          s.selectedNodeId = null;
          s.settings.lastVisitedRiverId = riverId;
        });
        if (!get().isInitializing) {
          await FirestoreStorageService.saveSettings(get().settings);
        }

        analytics.capture('river_loaded', {
          river_id: riverId,
          node_count: Object.keys(river.nodes).length,
        });
        return true;
      },

      async deleteRiver(riverId) {
        const river = get().allRivers.find((r) => r.id === riverId);
        const nodeCount = river ? Object.keys(river.nodes).length : 0;

        await FirestoreStorageService.deleteRiver(riverId);
        if (get().currentRiver?.id === riverId) {
          abortActiveStreams();
          saveRiverDebounced.cancel();
          set({ currentRiver: null, selectedNodeId: null });
        }
        if (get().settings.lastVisitedRiverId === riverId) {
          set((s) => {
            s.settings.lastVisitedRiverId = null;
          });
          await FirestoreStorageService.saveSettings(get().settings);
        }
        await get().refreshRivers(true);

        analytics.capture('river_deleted', { river_id: riverId, node_count: nodeCount });
      },

      async renameRiver(riverId, newName) {
        if (get().currentRiver?.id === riverId) {
          set((s) => {
            if (s.currentRiver) s.currentRiver.name = newName;
          });
          saveRiverDebounced.cancel();
          await FirestoreStorageService.saveRiver(get().currentRiver!);
        } else {
          const river = await FirestoreStorageService.getRiver(riverId);
          if (!river) return;
          await FirestoreStorageService.saveRiver({ ...river, name: newName });
        }
        await get().refreshRivers(true);
      },

      createUserNode(content, parentId = null) {
        return addNode({ type: 'user', content, parentId, state: 'complete' });
      },

      createBranchNode(sourceNodeId, highlightedText, prompt) {
        const river = get().currentRiver;
        if (!river) throw new Error('No active river');
        if (!river.nodes[sourceNodeId]) throw new Error('Source node not found');

        const node = addNode({
          type: 'user',
          content: prompt,
          parentId: sourceNodeId,
          state: 'complete',
          branchMetadata: { sourceNodeId, highlightedText, elaborationPrompt: prompt },
        });
        set({ selectedNodeId: node.id });

        analytics.capture('branch_created', {
          river_id: river.id,
          source_node_id: sourceNodeId,
          highlighted_text_length: highlightedText.length,
          prompt_length: prompt.length,
        });
        return node;
      },

      setBranchMetadata(nodeId, metadata) {
        set((s) => {
          const node = s.currentRiver?.nodes[nodeId];
          if (node) node.branchMetadata = metadata;
        });
      },

      async generateAIResponse(userNodeId, model, webSearchEnabled = false) {
        const river = get().currentRiver;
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
        set((s) => {
          s.selectedNodeId = aiNode.id;
          s.settings.lastUsedModelId = model.id;
        });

        const riverId = river.id;
        const controller = new AbortController();
        activeStreamControllers.add(controller);
        const startTime = Date.now();
        const subscription = useSubscriptionStore.getState();

        analytics.capture('ai_response_requested', {
          river_id: riverId,
          model: model.id,
          web_search_enabled: webSearchEnabled,
          message_length: userNode.content.length,
          tier: subscription.tier,
        });

        let pending = '';
        let flushHandle: number | null = null;
        const flush = () => {
          flushHandle = null;
          if (!pending) return;
          const chunk = pending;
          pending = '';
          updateLiveNode(riverId, aiNode.id, (node) => {
            node.content += chunk;
          });
        };

        await LLMAPIService.streamResponse(
          model,
          userNode,
          get().currentRiver?.nodes ?? river.nodes,
          webSearchEnabled,
          (token) => {
            pending += token;
            if (flushHandle === null) flushHandle = requestAnimationFrame(flush);
          },
          (usage, truncated) => {
            activeStreamControllers.delete(controller);
            flush();
            let length = 0;
            updateLiveNode(riverId, aiNode.id, (node) => {
              node.state = 'complete';
              if (truncated) node.truncated = true;
              length = node.content.length;
            });
            if (get().currentRiver?.id !== riverId) return;
            if (usage) useSubscriptionStore.getState().applyUsageUpdate(usage);
            analytics.capture('ai_response_completed', {
              river_id: riverId,
              model: model.id,
              duration_ms: Date.now() - startTime,
              response_length: length,
              web_search_enabled: webSearchEnabled,
              cost_cents: usage?.cost,
            });
          },
          (error) => {
            activeStreamControllers.delete(controller);
            flush();
            void useSubscriptionStore.getState().refreshBalance();
            if (get().currentRiver?.id !== riverId) return;
            updateLiveNode(riverId, aiNode.id, (node) => {
              node.state = 'error';
              node.error = error;
            });
            captureException(new Error(error), {
              context: 'ai_response_generation',
              river_id: riverId,
              model: model.id,
              web_search_enabled: webSearchEnabled,
            });
          },
          controller.signal
        );

        if (flushHandle !== null) cancelAnimationFrame(flushHandle);
        flush();
        activeStreamControllers.delete(controller);
        updateLiveNode(riverId, aiNode.id, (node) => {
          if (node.state === 'generating') {
            node.state = 'error';
            node.error = INTERRUPTED_MESSAGE;
          }
        });
      },

      deleteNode(nodeId) {
        const river = get().currentRiver;
        if (!river) return;
        const toDelete = collectSubtree(river, nodeId);

        set((s) => {
          const r = s.currentRiver;
          if (!r) return;
          for (const id of toDelete) delete r.nodes[id];
          if (s.selectedNodeId && toDelete.has(s.selectedNodeId)) s.selectedNodeId = null;
          if (r.rootNodeId && toDelete.has(r.rootNodeId)) {
            r.rootNodeId = Object.values(r.nodes).find((n) => !n.parentId)?.id ?? null;
          }
        });
      },

      updateNodePosition(nodeId, position) {
        set((s) => {
          const node = s.currentRiver?.nodes[nodeId];
          if (node) node.position = position;
        });
      },

      updateNodePositionsBatch(updates) {
        set((s) => {
          for (const { nodeId, position } of updates) {
            const node = s.currentRiver?.nodes[nodeId];
            if (node) node.position = position;
          }
        });
      },

      async updateSettings(newSettings, immediate = false) {
        set((s) => {
          Object.assign(s.settings, newSettings);
        });
        if (immediate) saveSettingsDebounced.cancel();
        await FirestoreStorageService.saveSettings(get().settings);
      },

      patchSettings(patch) {
        set((s) => {
          Object.assign(s.settings, patch);
        });
      },

      selectNode(nodeId) {
        set({ selectedNodeId: nodeId });
      },

      clearState() {
        abortActiveStreams();
        saveRiverDebounced.cancel();
        saveSettingsDebounced.cancel();
        set({ currentRiver: null, selectedNodeId: null, saveError: null });
      },

      async initialize(forceRefresh = false) {
        if (get().isLoading) {
          if (forceRefresh) pendingForceRefresh = true;
          if (initPromise) await initPromise;
          return;
        }

        set({ isLoading: true, isInitializing: true });
        saveRiverDebounced.cancel();
        saveSettingsDebounced.cancel();

        initPromise = (async () => {
          try {
            const subscription = useSubscriptionStore.getState();
            const backgroundRefresh = Promise.all([
              subscription.refreshBalance(),
              subscription.refreshModels(),
            ]);

            const [loadedSettings] = await Promise.all([
              FirestoreStorageService.getSettings(!forceRefresh),
              get().refreshRivers(forceRefresh),
            ]);
            set({ settings: loadedSettings });

            void backgroundRefresh.then(() =>
              validateSelectedModels().catch((error) =>
                console.error('[river] Failed to validate selected models:', error)
              )
            );

            const rivers = get().allRivers;
            if (rivers.length > 0) {
              const lastVisitedId = get().settings.lastVisitedRiverId;
              const target =
                lastVisitedId && rivers.some((r) => r.id === lastVisitedId)
                  ? lastVisitedId
                  : rivers[0]!.id;
              await get().loadRiver(target);
            } else {
              set({ currentRiver: null });
            }
          } catch (error) {
            console.error('Failed to initialize:', error);
          } finally {
            set({ isLoading: false, isInitializing: false });
            if (pendingForceRefresh) {
              pendingForceRefresh = false;
              await get().initialize(true);
            }
          }
        })();

        await initPromise;
      },
    };
  })
);

const saveRiverDebounced = debounce(async (river: River) => {
  try {
    await FirestoreStorageService.saveRiver(river);
    useRiverStore.setState({ saveError: null });
  } catch (error) {
    useRiverStore.setState({
      saveError: error instanceof Error ? error.message : 'Could not save this river to the cloud.',
    });
  }
}, 1000);

const saveSettingsDebounced = debounce((settings: Settings) => {
  void FirestoreStorageService.saveSettings(settings);
}, 2000);

useRiverStore.subscribe((state, prev) => {
  if (state.isInitializing) return;
  if (state.currentRiver && state.currentRiver !== prev.currentRiver) {
    const switched = state.currentRiver.id !== prev.currentRiver?.id;
    if (!switched) saveRiverDebounced(state.currentRiver);
  }
  if (state.settings !== prev.settings && !prev.isInitializing) {
    saveSettingsDebounced(state.settings);
  }
});

export const selectCurrentPath = (s: Pick<RiverState, 'currentRiver' | 'selectedNodeId'>) =>
  pathToNode(s.currentRiver, s.selectedNodeId);
