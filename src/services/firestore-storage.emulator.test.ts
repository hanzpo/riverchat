// @vitest-environment node
import { describe, it, expect, vi, beforeAll } from 'vitest';
import type { MessageNode, River } from '../types';

const emulator = process.env.FIRESTORE_EMULATOR_HOST;

const fb = vi.hoisted(() => ({ app: null as unknown, db: null as unknown, auth: null as unknown }));

vi.mock('../config/firebase', async () => {
  const { initializeApp } = await import('firebase/app');
  const { getFirestore, connectFirestoreEmulator } = await import('firebase/firestore');
  const { getAuth, connectAuthEmulator } = await import('firebase/auth');
  const app = initializeApp({ projectId: 'demo-riverchat', apiKey: 'demo-key' }, 'emulator-test');
  const db = getFirestore(app);
  const auth = getAuth(app);
  if (emulator) {
    const [host, port] = emulator.split(':');
    connectFirestoreEmulator(db, host!, Number(port));
    connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, {
      disableWarnings: true,
    });
  }
  Object.assign(fb, { app, db, auth });
  return { app, db, auth };
});

vi.mock('./auth', () => ({
  AuthService: {
    getCurrentUserAsync: async () => (fb.auth as import('firebase/auth').Auth).currentUser,
  },
}));

vi.mock('./cache', () => ({
  CacheService: {
    getCachedRiversMetadata: () => null,
    cacheRiversMetadata: () => {},
    clearRiversMetadata: () => {},
  },
}));

const { FirestoreStorageService } = await import('./firestore-storage');
const { doc, getDoc, getDocs, collection, setDoc } = await import('firebase/firestore');
const { signInAnonymously, signOut } = await import('firebase/auth');

function node(id: string, parentId: string | null, content = id): MessageNode {
  return { id, type: parentId ? 'ai' : 'user', content, timestamp: 1, parentId, state: 'complete' };
}

function river(id: string, nodes: MessageNode[]): River {
  return {
    id,
    name: 'Test',
    createdAt: '2026-01-01T00:00:00.000Z',
    lastModified: '2026-01-01T00:00:00.000Z',
    rootNodeId: nodes[0]?.id ?? null,
    nodes: Object.fromEntries(nodes.map((n) => [n.id, n])),
  };
}

describe.skipIf(!emulator)('FirestoreStorageService on the emulator', () => {
  let uid = '';
  const db = () => fb.db as import('firebase/firestore').Firestore;
  const nodeIds = async (riverId: string) =>
    (await getDocs(collection(db(), 'users', uid, 'rivers', riverId, 'nodes'))).docs
      .map((d) => d.id)
      .sort();

  beforeAll(async () => {
    const cred = await signInAnonymously(fb.auth as import('firebase/auth').Auth);
    uid = cred.user.uid;
  });

  it('stores each message as its own document', async () => {
    await FirestoreStorageService.saveRiver(river('r1', [node('a', null), node('b', 'a')]));
    const meta = (await getDoc(doc(db(), 'users', uid, 'rivers', 'r1'))).data()!;
    expect(meta.nodes).toBeUndefined();
    expect(meta.nodeCount).toBe(2);
    expect(await nodeIds('r1')).toEqual(['a', 'b']);
  });

  it('writes changes and removes deleted messages', async () => {
    const loaded = (await FirestoreStorageService.getRiver('r1'))!;
    expect(Object.keys(loaded.nodes).sort()).toEqual(['a', 'b']);
    const { b: _b, ...rest } = loaded.nodes;
    await FirestoreStorageService.saveRiver({
      ...loaded,
      nodes: { ...rest, a: { ...rest.a!, content: 'edited' }, c: node('c', 'a') },
    });
    expect(await nodeIds('r1')).toEqual(['a', 'c']);
    const again = (await FirestoreStorageService.getRiver('r1'))!;
    expect(again.nodes.a!.content).toBe('edited');
  });

  it('moves a river saved in the old single-document layout', async () => {
    await setDoc(
      doc(db(), 'users', uid, 'rivers', 'legacy'),
      river('legacy', [node('x', null), node('y', 'x')])
    );
    const loaded = (await FirestoreStorageService.getRiver('legacy'))!;
    expect(Object.keys(loaded.nodes).sort()).toEqual(['x', 'y']);
    const meta = (await getDoc(doc(db(), 'users', uid, 'rivers', 'legacy'))).data()!;
    expect(meta.nodes).toBeUndefined();
    expect(meta.nodeCount).toBe(2);
    expect(await nodeIds('legacy')).toEqual(['x', 'y']);
  });

  it('keeps stored messages when an old client wrote an empty nodes map', async () => {
    await FirestoreStorageService.saveRiver(river('mixed', [node('m1', null), node('m2', 'm1')]));
    await setDoc(doc(db(), 'users', uid, 'rivers', 'mixed'), river('mixed', []));
    const loaded = (await FirestoreStorageService.getRiver('mixed'))!;
    expect(Object.keys(loaded.nodes).sort()).toEqual(['m1', 'm2']);
    const meta = (await getDoc(doc(db(), 'users', uid, 'rivers', 'mixed'))).data()!;
    expect(meta.nodes).toBeUndefined();
    expect(meta.nodeCount).toBe(2);
  });

  it('saves and loads a river far above the old 1 MB limit', async () => {
    const big = 'x'.repeat(2000);
    const nodes = [node('n0', null, big)];
    for (let i = 1; i < 1500; i++) nodes.push(node(`n${i}`, `n${i - 1}`, big));
    await FirestoreStorageService.saveRiver(river('big', nodes));
    const loaded = (await FirestoreStorageService.getRiver('big'))!;
    expect(Object.keys(loaded.nodes)).toHaveLength(1500);
    expect(loaded.nodes.n1499!.content).toHaveLength(2000);
  }, 60000);

  it('renames without touching messages and lists metadata', async () => {
    await FirestoreStorageService.renameRiver('r1', 'Renamed');
    const list = await FirestoreStorageService.getRivers(false);
    const r1 = list.find((r) => r.id === 'r1')!;
    expect(r1).toMatchObject({ name: 'Renamed', nodeCount: 2 });
    expect('nodes' in r1).toBe(false);
    expect(await nodeIds('r1')).toEqual(['a', 'c']);
  });

  it('deletes a river with all its messages', async () => {
    await FirestoreStorageService.deleteRiver('big');
    expect((await getDoc(doc(db(), 'users', uid, 'rivers', 'big'))).exists()).toBe(false);
    expect(await nodeIds('big')).toEqual([]);
  }, 60000);

  it('blocks other users from reading messages', async () => {
    const owner = uid;
    await signOut(fb.auth as import('firebase/auth').Auth);
    await signInAnonymously(fb.auth as import('firebase/auth').Auth);
    await expect(
      getDocs(collection(db(), 'users', owner, 'rivers', 'r1', 'nodes'))
    ).rejects.toThrow();
  });
});
