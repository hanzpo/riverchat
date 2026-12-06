import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { LLMModel, MessageNode, River } from '../types';

const storage = vi.hoisted(() => ({
  saveRiver: vi.fn(async () => {}),
  saveSettings: vi.fn(async () => {}),
  getRivers: vi.fn(async () => []),
  getRiver: vi.fn(async () => null),
  deleteRiver: vi.fn(async () => {}),
  getSettings: vi.fn(),
}));

vi.mock('../services/firestore-storage', () => ({
  FirestoreStorageService: storage,
  defaultSettings: () => ({ lastUsedModelId: null, selectedModelIds: ['test/model'] }),
}));
vi.mock('../services/llm-api', () => ({
  LLMAPIService: {
    streamResponse: vi.fn(async (_m, _p, _n, _w, onToken, onComplete) => {
      onToken('ok');
      onComplete();
    }),
  },
}));
vi.mock('../services/auth', () => ({ AuthService: {} }));
vi.mock('../config/firebase', () => ({ auth: {} }));
vi.mock('../lib/analytics', () => ({
  analytics: { capture: vi.fn(), getFeatureFlag: vi.fn() },
  captureException: vi.fn(),
}));
vi.mock('../stores/subscription', () => ({
  useSubscriptionStore: {
    getState: () => ({
      tier: 'free',
      availableModels: [{ id: 'test/model', name: 'Test', category: 'budget' }],
      applyUsageUpdate: vi.fn(),
      refreshBalance: vi.fn(async () => {}),
    }),
  },
}));

const { useRiverStore } = await import('../stores/river');
const { useUIStore, setUI } = await import('../stores/ui');
const actions = await import('./actions');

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

beforeEach(() => {
  vi.clearAllMocks();
  useRiverStore.setState({ currentRiver: null, selectedNodeId: null, isInitializing: true });
  setUI({ showCreateRiver: false, isNewRootMode: false });
});

describe('batch delete', () => {
  it('skips nodes whose ancestor is also selected', () => {
    useRiverStore.setState({
      currentRiver: river([node('a', null), node('b', 'a'), node('c', 'b'), node('d', null)]),
    });
    const spy = vi.spyOn(useRiverStore.getState(), 'deleteNode');
    actions.requestDeleteBranchesBatch(['c', 'a', 'b']);
    actions.confirmDeleteBranchesBatch();
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['a']);
    expect(Object.keys(useRiverStore.getState().currentRiver!.nodes)).toEqual(['d']);
    expect(useUIStore.getState().deleteBatchConfirmation.isOpen).toBe(false);
  });
});

describe('edit and resend', () => {
  it('creates a sibling, keeps the original and asks for a reply', async () => {
    useRiverStore.setState({
      currentRiver: river([
        node('root', null),
        node('q', 'root', {
          branchMetadata: { sourceNodeId: 'root', highlightedText: 't', elaborationPrompt: 'q' },
        }),
      ]),
      isInitializing: false,
    });
    actions.requestEditResubmit('q');
    setUI((s) => ({ editConfirmation: { ...s.editConfirmation, content: 'q edited' } }));
    actions.confirmEditResubmit();
    await vi.waitFor(() =>
      expect(Object.values(useRiverStore.getState().currentRiver!.nodes)).toHaveLength(4)
    );

    const nodes = Object.values(useRiverStore.getState().currentRiver!.nodes);
    const edited = nodes.find((n) => n.content === 'q edited')!;
    expect(edited.parentId).toBe('root');
    expect(edited.branchMetadata?.elaborationPrompt).toBe('q edited');
    expect(nodes.find((n) => n.id === 'q')!.content).toBe('q');
    expect(nodes.some((n) => n.type === 'ai' && n.parentId === edited.id)).toBe(true);
  });

  it('does nothing when the text is unchanged', () => {
    useRiverStore.setState({ currentRiver: river([node('q', null)]) });
    actions.requestEditResubmit('q');
    actions.confirmEditResubmit();
    expect(Object.keys(useRiverStore.getState().currentRiver!.nodes)).toEqual(['q']);
    expect(useUIStore.getState().editConfirmation.isOpen).toBe(false);
  });
});

describe('sending without a river', () => {
  it('asks for a river, then sends the queued message', async () => {
    await actions.sendMessage('Hello', [model], false);
    expect(useUIStore.getState().showCreateRiver).toBe(true);

    useRiverStore.setState({ isInitializing: false });
    await actions.riverOps.createFromModal('New');
    const nodes = Object.values(useRiverStore.getState().currentRiver!.nodes);
    expect(nodes.find((n) => n.type === 'user')!.content).toBe('Hello');
    expect(nodes.some((n) => n.type === 'ai')).toBe(true);
  });
});
