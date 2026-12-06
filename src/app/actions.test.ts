import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { LLMModel, MessageNode, River } from '../types';

const storage = vi.hoisted(() => ({
  saveRiver: vi.fn(async () => {}),
  saveSettings: vi.fn(async () => {}),
  getRivers: vi.fn(async () => []),
  getRiver: vi.fn(async () => null),
  deleteRiver: vi.fn(async () => {}),
  getSettings: vi.fn(async () => ({ lastUsedModelId: null, selectedModelIds: [] })),
}));

vi.mock('../services/firestore-storage', () => ({
  FirestoreStorageService: storage,
  defaultSettings: () => ({ lastUsedModelId: null, selectedModelIds: [] }),
}));
vi.mock('../services/llm-api', () => ({
  LLMAPIService: {
    streamResponse: vi.fn(async (_m, _p, _w, onToken, onComplete) => {
      onToken('ok');
      onComplete();
    }),
  },
}));
vi.mock('../services/auth', () => ({
  AuthService: {
    cachedUser: () => null,
    ensureAnonymousSession: vi.fn(async () => {}),
    onAuthStateChanged: vi.fn(),
    currentUser: vi.fn(async () => null),
  },
  SignInError: class extends Error {},
}));
vi.mock('../config/firebase', () => ({ auth: {} }));
vi.mock('../lib/analytics', () => ({ analytics: { capture: vi.fn() } }));
vi.mock('../stores/subscription', () => ({
  useSubscriptionStore: {
    getState: () => ({
      tier: 'free',
      applyUsageUpdate: vi.fn(),
      refreshBalance: vi.fn(async () => {}),
    }),
  },
}));

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
});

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

beforeEach(async () => {
  vi.clearAllMocks();
  await actions.boot();
  useRiverStore.setState({ currentRiver: null, focus: { kind: 'none' }, status: 'ready' });
  setUI({ dialog: null });
});

describe('boot', () => {
  it('marks the visit and finishes booting', () => {
    expect(localStorage.getItem('riverchat:visited')).toBe('1');
    expect(useUIStore.getState().booted).toBe(true);
  });
});

describe('deleting branches', () => {
  it('skips nodes whose ancestor is also selected', () => {
    useRiverStore.setState({
      currentRiver: river([node('a', null), node('b', 'a'), node('c', 'b'), node('d', null)]),
    });
    const spy = vi.spyOn(useRiverStore.getState(), 'deleteNode');
    actions.requestDelete(['c', 'a', 'b']);
    expect(useUIStore.getState().dialog).toEqual({ kind: 'delete', nodeIds: ['c', 'a', 'b'] });
    actions.deleteBranches(['c', 'a', 'b']);
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['a']);
    expect(Object.keys(useRiverStore.getState().currentRiver!.nodes)).toEqual(['d']);
  });

  it('does not open a dialog for an empty selection', () => {
    actions.requestDelete([]);
    expect(useUIStore.getState().dialog).toBeNull();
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
    });
    actions.requestEdit('q');
    expect(useUIStore.getState().dialog).toEqual({ kind: 'edit', nodeId: 'q' });
    actions.editAndResend('q', 'q edited');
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
    actions.editAndResend('q', 'q');
    expect(Object.keys(useRiverStore.getState().currentRiver!.nodes)).toEqual(['q']);
  });
});

describe('sending without a river', () => {
  it('creates a river named after the message and sends it', async () => {
    await actions.sendMessage('Hello there\nsecond line', [model], false);
    const current = useRiverStore.getState().currentRiver!;
    expect(current.name).toBe('Hello there');
    const nodes = Object.values(current.nodes);
    expect(nodes.find((n) => n.type === 'user')!.content).toBe('Hello there\nsecond line');
    expect(nodes.some((n) => n.type === 'ai')).toBe(true);
  });
});

describe('closing layers', () => {
  it('closes the dialog first, then the full thread, then the thread', () => {
    useRiverStore.setState({ focus: { kind: 'new-thread' } });
    setUI({ dialog: { kind: 'shortcuts' }, threadLayout: 'full' });
    actions.closeTopLayer();
    expect(useUIStore.getState().dialog).toBeNull();
    actions.closeTopLayer();
    expect(useUIStore.getState().threadLayout).toBe('panel');
    actions.closeTopLayer();
    expect(useRiverStore.getState().focus).toEqual({ kind: 'none' });
  });
});
