import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import type { River, RiverMetadata, MessageNode, LLMModel, Settings } from '../types';
import { FirestoreStorageService, defaultSettings } from '../services/firestore-storage';
import { LLMAPIService } from '../services/llm-api';
import { analytics } from '../lib/analytics';
import { debounce } from '../lib/debounce';
import { DEFAULT_MODEL_ID, resolveModelIds } from '../config/models';
import { useSubscriptionStore } from './subscription';

export const INTERRUPTED_MESSAGE = 'The response was interrupted before it finished.';

const NODE_WIDTH = 300;
const NODE_GAP_X = 60;
const NODE_GAP_Y = 60;

export type Focus = { kind: 'none' } | { kind: 'node'; id: string } | { kind: 'new-thread' };

const NO_FOCUS: Focus = { kind: 'none' };

export type LoadStatus = 'idle' | 'loading' | 'ready';

export function settleInterruptedNodes(river: River): River {
  for (const node of Object.values(river.nodes)) {
    if (node.state === 'generating') {
      node.state = 'error';
      node.error = INTERRUPTED_MESSAGE;
    }
  }
  return river;
}

function estimateNodeHeight(node: MessageNode): number {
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

export function pathToNode(
  nodes: Record<string, MessageNode> | undefined,
  nodeId: string | null
): MessageNode[] {
  if (!nodes || !nodeId) return [];
  const path: MessageNode[] = [];
  let node: MessageNode | undefined = nodes[nodeId];
  while (node) {
    path.unshift(node);
    node = node.parentId ? nodes[node.parentId] : undefined;
  }
  return path;
}

export function focusedNodeId(focus: Focus): string | null {
  return focus.kind === 'node' ? focus.id : null;
}

function validModelIds(settings: Settings): string[] {
  const valid = resolveModelIds(settings.selectedModelIds).map((m) => m.id);
  if (valid.length > 0) return valid;
  return resolveModelIds([settings.lastUsedModelId ?? '']).length > 0
    ? [settings.lastUsedModelId!]
    : [DEFAULT_MODEL_ID];
}

function toMetadata(river: River): RiverMetadata {
  const { nodes, ...meta } = river;
  return { ...meta, nodeCount: Object.keys(nodes).length };
}

type NewNode = Omit<MessageNode, 'id' | 'timestamp' | 'position'>;

export interface RiverState {
  status: LoadStatus;
  currentRiver: River | null;
  settings: Settings;
  focus: Focus;
  allRivers: RiverMetadata[];
  saveError: string | null;

  initialize: () => Promise<void>;
  createRiver: (name: string) => Promise<River>;
  loadRiver: (riverId: string) => Promise<boolean>;
  deleteRiver: (riverId: string) => Promise<void>;
  renameRiver: (riverId: string, newName: string) => Promise<void>;
  createUserNode: (content: string, parentId?: string | null) => MessageNode;
  createBranchNode: (sourceNodeId: string, highlightedText: string, prompt: string) => MessageNode;
  setBranchMetadata: (nodeId: string, metadata: MessageNode['branchMetadata']) => void;
  generateAIResponse: (userNodeId: string, model: LLMModel, webSearch?: boolean) => Promise<void>;
  deleteNode: (nodeId: string) => void;
  updateNodePositions: (
    updates: Array<{ nodeId: string; position: { x: number; y: number } }>
  ) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setFocus: (focus: Focus) => void;
  selectNode: (nodeId: string | null) => void;
  clearState: () => void;
}

const activeStreamControllers = new Set<AbortController>();

function abortActiveStreams() {
  for (const ctrl of activeStreamControllers) ctrl.abort();
  activeStreamControllers.clear();
}

let initRun: Promise<void> | null = null;
let initAgain = false;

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

    async function load() {
      set({ status: 'loading' });
      abortActiveStreams();
      saveRiverDebounced.cancel();
      saveSettingsDebounced.cancel();
      try {
        const [settings, rivers] = await Promise.all([
          FirestoreStorageService.getSettings(),
          FirestoreStorageService.getRivers(),
        ]);
        set({
          settings: { ...settings, selectedModelIds: validModelIds(settings) },
          allRivers: rivers,
          currentRiver: null,
          focus: NO_FOCUS,
        });
        const target =
          rivers.find((r) => r.id === settings.lastVisitedRiverId)?.id ?? rivers[0]?.id;
        if (target) await get().loadRiver(target);
      } catch (error) {
        console.error('[river] Failed to load:', error);
      } finally {
        set({ status: 'ready' });
      }
    }

    return {
      status: 'idle',
      currentRiver: null,
      settings: defaultSettings(),
      focus: NO_FOCUS,
      allRivers: [],
      saveError: null,

      initialize() {
        if (initRun) {
          initAgain = true;
          return initRun;
        }
        initRun = (async () => {
          do {
            initAgain = false;
            await load();
          } while (initAgain);
          initRun = null;
        })();
        return initRun;
      },

      async createRiver(name) {
        abortActiveStreams();
        const pendingSave = saveRiverDebounced.flush();
        const now = new Date().toISOString();
        const river: River = {
          id: crypto.randomUUID(),
          name,
          createdAt: now,
          lastModified: now,
          nodes: {},
          rootNodeId: null,
        };
        set((s) => {
          s.currentRiver = river;
          s.focus = NO_FOCUS;
          s.settings.lastVisitedRiverId = river.id;
          s.allRivers.unshift(toMetadata(river));
        });
        analytics.capture('river_created', { river_id: river.id });
        await Promise.all([pendingSave, FirestoreStorageService.saveRiver(river)]);
        return river;
      },

      async loadRiver(riverId) {
        abortActiveStreams();
        await saveRiverDebounced.flush();
        const river = await FirestoreStorageService.getRiver(riverId);
        if (!river) return false;

        set((s) => {
          s.currentRiver = settleInterruptedNodes(river);
          s.focus = NO_FOCUS;
          s.settings.lastVisitedRiverId = riverId;
        });
        analytics.capture('river_loaded', {
          river_id: riverId,
          node_count: Object.keys(river.nodes).length,
        });
        return true;
      },

      async deleteRiver(riverId) {
        const nodeCount = get().allRivers.find((r) => r.id === riverId)?.nodeCount ?? 0;
        if (get().currentRiver?.id === riverId) {
          abortActiveStreams();
          saveRiverDebounced.cancel();
        }
        await FirestoreStorageService.deleteRiver(riverId);
        set((s) => {
          s.allRivers = s.allRivers.filter((r) => r.id !== riverId);
          if (s.currentRiver?.id === riverId) {
            s.currentRiver = null;
            s.focus = NO_FOCUS;
          }
          if (s.settings.lastVisitedRiverId === riverId) s.settings.lastVisitedRiverId = null;
        });
        analytics.capture('river_deleted', { river_id: riverId, node_count: nodeCount });
      },

      async renameRiver(riverId, newName) {
        set((s) => {
          if (s.currentRiver?.id === riverId) s.currentRiver.name = newName;
          const meta = s.allRivers.find((r) => r.id === riverId);
          if (meta) meta.name = newName;
        });
        const current = get().currentRiver;
        if (current?.id === riverId) {
          saveRiverDebounced.cancel();
          await FirestoreStorageService.saveRiver(current);
        } else {
          await FirestoreStorageService.renameRiver(riverId, newName);
        }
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
        set({ focus: { kind: 'node', id: node.id } });

        analytics.capture('branch_created', {
          river_id: river.id,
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
          s.focus = { kind: 'node', id: aiNode.id };
          s.settings.lastUsedModelId = model.id;
        });

        const riverId = river.id;
        const controller = new AbortController();
        activeStreamControllers.add(controller);
        const startTime = Date.now();

        analytics.capture('ai_response_requested', {
          river_id: riverId,
          model: model.id,
          web_search_enabled: webSearchEnabled,
          message_length: userNode.content.length,
          tier: useSubscriptionStore.getState().tier,
        });

        let pending = '';
        let flushHandle: number | null = null;
        const flush = () => {
          if (flushHandle !== null) cancelAnimationFrame(flushHandle);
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
          pathToNode(get().currentRiver?.nodes ?? river.nodes, userNodeId),
          webSearchEnabled,
          (token) => {
            pending += token;
            if (flushHandle === null) flushHandle = requestAnimationFrame(flush);
          },
          (usage, truncated) => {
            flush();
            let length = 0;
            updateLiveNode(riverId, aiNode.id, (node) => {
              node.state = 'complete';
              if (truncated) node.truncated = true;
              length = node.content.length;
            });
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
            flush();
            void useSubscriptionStore.getState().refreshBalance();
            updateLiveNode(riverId, aiNode.id, (node) => {
              node.state = 'error';
              node.error = error;
            });
          },
          controller.signal
        );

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
          if (s.focus.kind === 'node' && toDelete.has(s.focus.id)) s.focus = NO_FOCUS;
          if (r.rootNodeId && toDelete.has(r.rootNodeId)) {
            r.rootNodeId = Object.values(r.nodes).find((n) => !n.parentId)?.id ?? null;
          }
        });
      },

      updateNodePositions(updates) {
        set((s) => {
          for (const { nodeId, position } of updates) {
            const node = s.currentRiver?.nodes[nodeId];
            if (node) node.position = position;
          }
        });
      },

      updateSettings(patch) {
        set((s) => {
          Object.assign(s.settings, patch);
        });
      },

      setFocus(focus) {
        set({ focus });
      },

      selectNode(nodeId) {
        set({ focus: nodeId ? { kind: 'node', id: nodeId } : NO_FOCUS });
      },

      clearState() {
        abortActiveStreams();
        saveRiverDebounced.cancel();
        saveSettingsDebounced.cancel();
        set({ currentRiver: null, focus: NO_FOCUS, saveError: null });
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
      saveError: error instanceof Error ? error.message : 'Could not save this river.',
    });
  }
}, 1000);

const saveSettingsDebounced = debounce((settings: Settings) => {
  void FirestoreStorageService.saveSettings(settings);
}, 1000);

useRiverStore.subscribe((state, prev) => {
  if (state.status !== 'ready' || prev.status !== 'ready') return;
  if (state.currentRiver && state.currentRiver !== prev.currentRiver) {
    if (state.currentRiver.id === prev.currentRiver?.id) saveRiverDebounced(state.currentRiver);
  }
  if (state.settings !== prev.settings) saveSettingsDebounced(state.settings);
});

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    void saveRiverDebounced.flush();
    void saveSettingsDebounced.flush();
  });
}

export const selectCurrentPath = (s: Pick<RiverState, 'currentRiver' | 'focus'>) =>
  pathToNode(s.currentRiver?.nodes, focusedNodeId(s.focus));
