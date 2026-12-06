import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { LLMModel, MessageNode, River } from '../types';

const storage = vi.hoisted(() => ({
  saveRiver: vi.fn(async (_river: River) => {}),
  saveSettings: vi.fn(async () => {}),
  getRivers: vi.fn(async () => []),
  getRiver: vi.fn(async () => null),
  deleteRiver: vi.fn(async () => {}),
  getSettings: vi.fn(),
}));

const llm = vi.hoisted(() => ({ streamResponse: vi.fn() }));

vi.mock('../services/firestore-storage', () => ({
  FirestoreStorageService: storage,
  defaultSettings: () => ({ lastUsedModelId: null, selectedModelIds: [] }),
}));
vi.mock('../services/llm-api', () => ({ LLMAPIService: llm }));
vi.mock('../lib/analytics', () => ({ analytics: { capture: vi.fn() } }));
vi.mock('./subscription', () => ({
  useSubscriptionStore: {
    getState: () => ({
      tier: 'free',
      applyUsageUpdate: vi.fn(),
      refreshBalance: vi.fn(async () => {}),
    }),
  },
}));

const {
  useRiverStore,
  settleInterruptedNodes,
  pathToNode,
  focusedNodeId,
  collectSubtree,
  positionForNewNode,
  INTERRUPTED_MESSAGE,
} = await import('./river');

const model = { id: 'test/model', name: 'Test', category: 'budget' } as LLMModel;

function node(id: string, parentId: string | null, extra: Partial<MessageNode> = {}): MessageNode {
  return { id, type: 'user', content: id, timestamp: 0, parentId, state: 'complete', ...extra };
}

function river(nodes: MessageNode[]): River {
  return {
    id: 'r1',
    name: 'River',
    createdAt: '',
    lastModified: '',
    nodes: Object.fromEntries(nodes.map((n) => [n.id, n])),
    rootNodeId: nodes[0]?.id ?? null,
  };
}

function loadRiver(r: River) {
  useRiverStore.setState({ currentRiver: r, focus: { kind: 'none' }, status: 'ready' });
}

beforeEach(() => {
  vi.clearAllMocks();
  useRiverStore.setState({ currentRiver: null, focus: { kind: 'none' }, status: 'idle' });
});

describe('pure helpers', () => {
  it('settles nodes that were still generating', () => {
    const r = river([node('a', null), node('b', 'a', { type: 'ai', state: 'generating' })]);
    settleInterruptedNodes(r);
    expect(r.nodes.b!.state).toBe('error');
    expect(r.nodes.b!.error).toBe(INTERRUPTED_MESSAGE);
    expect(r.nodes.a!.state).toBe('complete');
  });

  it('builds the path from root to node', () => {
    const r = river([node('a', null), node('b', 'a'), node('c', 'b'), node('d', 'a')]);
    expect(pathToNode(r.nodes, 'c').map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(pathToNode(r.nodes, null)).toEqual([]);
    expect(pathToNode(undefined, 'c')).toEqual([]);
  });

  it('collects a node and all its descendants', () => {
    const r = river([node('a', null), node('b', 'a'), node('c', 'b'), node('d', 'a'), node('e', null)]);
    expect([...collectSubtree(r, 'b')].sort()).toEqual(['b', 'c']);
    expect([...collectSubtree(r, 'a')].sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('places new nodes below the parent and right of siblings', () => {
    const r = river([node('a', null, { position: { x: 0, y: 0 } })]);
    const child = positionForNewNode(r, 'a')!;
    expect(child.x).toBe(0);
    expect(child.y).toBeGreaterThan(0);

    r.nodes.b = node('b', 'a', { position: child });
    const sibling = positionForNewNode(r, 'a')!;
    expect(sibling.y).toBe(child.y);
    expect(sibling.x).toBe(360);

    expect(positionForNewNode(r, null)).toEqual({ x: 420, y: 0 });
  });
});

describe('river store', () => {
  it('adds user nodes and sets the root', () => {
    loadRiver({ ...river([]), rootNodeId: null });
    const created = useRiverStore.getState().createUserNode('Hello');
    const state = useRiverStore.getState();
    expect(state.currentRiver!.nodes[created.id]!.content).toBe('Hello');
    expect(state.currentRiver!.rootNodeId).toBe(created.id);
  });

  it('throws without a river', () => {
    expect(() => useRiverStore.getState().createUserNode('x')).toThrow('No active river');
  });

  it('creates a branch node with metadata and selects it', () => {
    loadRiver(river([node('a', null, { position: { x: 0, y: 0 } })]));
    const branch = useRiverStore.getState().createBranchNode('a', 'quoted', 'Why?');
    const state = useRiverStore.getState();
    expect(focusedNodeId(state.focus)).toBe(branch.id);
    expect(state.currentRiver!.nodes[branch.id]!.branchMetadata).toEqual({
      sourceNodeId: 'a',
      highlightedText: 'quoted',
      elaborationPrompt: 'Why?',
    });
  });

  it('deletes a subtree and clears selection and root', () => {
    loadRiver(river([node('a', null), node('b', 'a'), node('c', 'b'), node('z', null)]));
    useRiverStore.setState({ focus: { kind: 'node', id: 'c' } });
    useRiverStore.getState().deleteNode('a');
    const state = useRiverStore.getState();
    expect(Object.keys(state.currentRiver!.nodes)).toEqual(['z']);
    expect(focusedNodeId(state.focus)).toBeNull();
    expect(state.currentRiver!.rootNodeId).toBe('z');
  });

  it('streams tokens into a reply node', async () => {
    loadRiver(river([node('a', null)]));
    llm.streamResponse.mockImplementation(async (_m, _p, _w, onToken, onComplete) => {
      onToken('Hel');
      onToken('lo');
      onComplete();
    });
    await useRiverStore.getState().generateAIResponse('a', model);
    const state = useRiverStore.getState();
    const reply = Object.values(state.currentRiver!.nodes).find((n) => n.type === 'ai')!;
    expect(reply.content).toBe('Hello');
    expect(reply.state).toBe('complete');
    expect(reply.model).toEqual(model);
    expect(focusedNodeId(state.focus)).toBe(reply.id);
    expect(state.settings.lastUsedModelId).toBe('test/model');
  });

  it('marks a reply as failed when the stream ends early', async () => {
    loadRiver(river([node('a', null)]));
    llm.streamResponse.mockImplementation(async (_m, _p, _w, onToken) => onToken('Par'));
    await useRiverStore.getState().generateAIResponse('a', model);
    const reply = Object.values(useRiverStore.getState().currentRiver!.nodes).find(
      (n) => n.type === 'ai'
    )!;
    expect(reply.content).toBe('Par');
    expect(reply.state).toBe('error');
    expect(reply.error).toBe(INTERRUPTED_MESSAGE);
  });

  it('records stream errors on the reply', async () => {
    loadRiver(river([node('a', null)]));
    llm.streamResponse.mockImplementation(async (_m, _p, _w, _t, _c, onError) =>
      onError('Out of credits')
    );
    await useRiverStore.getState().generateAIResponse('a', model);
    const reply = Object.values(useRiverStore.getState().currentRiver!.nodes).find(
      (n) => n.type === 'ai'
    )!;
    expect(reply.state).toBe('error');
    expect(reply.error).toBe('Out of credits');
  });

  describe('autosave', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('saves the river once after edits settle', async () => {
      loadRiver(river([node('a', null)]));
      useRiverStore.getState().createUserNode('one', 'a');
      useRiverStore.getState().createUserNode('two', 'a');
      expect(storage.saveRiver).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1000);
      expect(storage.saveRiver).toHaveBeenCalledTimes(1);
      const saved = storage.saveRiver.mock.calls[0]![0];
      expect(Object.keys(saved.nodes)).toHaveLength(3);
    });

    it('shows a save error and clears it on the next good save', async () => {
      loadRiver(river([node('a', null)]));
      storage.saveRiver.mockRejectedValueOnce(new Error('Too big'));
      useRiverStore.getState().createUserNode('one', 'a');
      await vi.advanceTimersByTimeAsync(1000);
      expect(useRiverStore.getState().saveError).toBe('Too big');
      useRiverStore.getState().createUserNode('two', 'a');
      await vi.advanceTimersByTimeAsync(1000);
      expect(useRiverStore.getState().saveError).toBeNull();
    });

    it('saves pending edits before switching to a new river', async () => {
      loadRiver(river([node('a', null)]));
      useRiverStore.getState().createUserNode('unsaved', 'a');
      await useRiverStore.getState().createRiver('Next');
      const saved = storage.saveRiver.mock.calls.map((c) => c[0]);
      const old = saved.find((r) => r.id === 'r1')!;
      expect(Object.keys(old.nodes)).toHaveLength(2);
      expect(saved.some((r) => r.name === 'Next')).toBe(true);
    });

    it('does not save while loading', async () => {
      useRiverStore.setState({ currentRiver: river([node('a', null)]), status: 'loading' });
      useRiverStore.getState().createUserNode('one', 'a');
      await vi.advanceTimersByTimeAsync(1500);
      expect(storage.saveRiver).not.toHaveBeenCalled();
    });
  });
});
