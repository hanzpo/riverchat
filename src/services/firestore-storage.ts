import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { AuthService } from './auth';
import { CacheService } from './cache';
import type { River, RiverMetadata, MessageNode, Settings, RiverChatData } from '../types';

const STORAGE_KEY = 'riverchat_data';

export function defaultSettings(): Settings {
  return { lastUsedModelId: null, selectedModelIds: [] };
}

function normalizeSettings(raw: Record<string, any> | undefined | null): Settings {
  const data = raw ?? {};
  return {
    lastUsedModelId: data.lastUsedModelId || data.lastUsedModel?.id || null,
    selectedModelIds:
      data.selectedModelIds || data.lastChatSelectedModels?.map((m: { id: string }) => m.id) || [],
    lastModelRefresh: data.lastModelRefresh ?? undefined,
    lastVisitedRiverId: data.lastVisitedRiverId || null,
    dismissedTips: data.dismissedTips || [],
    messageCount: data.messageCount || 0,
    sessionCount: data.sessionCount || 0,
    firstVisitTimestamp: data.firstVisitTimestamp ?? undefined,
    hasSeenMultiModelPrompt: data.hasSeenMultiModelPrompt || false,
  };
}

function settingsForFirestore(settings: Settings) {
  return {
    lastUsedModelId: settings.lastUsedModelId ?? null,
    selectedModelIds: settings.selectedModelIds || [],
    lastModelRefresh: settings.lastModelRefresh ?? null,
    lastVisitedRiverId: settings.lastVisitedRiverId ?? null,
    dismissedTips: settings.dismissedTips || [],
    messageCount: settings.messageCount || 0,
    sessionCount: settings.sessionCount || 0,
    firstVisitTimestamp: settings.firstVisitTimestamp ?? null,
    hasSeenMultiModelPrompt: settings.hasSeenMultiModelPrompt || false,
    updatedAt: serverTimestamp(),
  };
}

function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const BATCH_LIMIT = 450;

const savedNodes = new Map<string, Map<string, string>>();
const saveQueues = new Map<string, Promise<unknown>>();

function riverRef(uid: string, riverId: string) {
  return doc(db, 'users', uid, 'rivers', riverId);
}

function nodesRef(uid: string, riverId: string) {
  return collection(db, 'users', uid, 'rivers', riverId, 'nodes');
}

function toMetadata(river: River & { nodeCount?: number }): RiverMetadata {
  return {
    id: river.id,
    name: river.name,
    createdAt: river.createdAt,
    lastModified: river.lastModified,
    rootNodeId: river.rootNodeId ?? null,
    nodeCount: river.nodeCount ?? Object.keys(river.nodes ?? {}).length,
  };
}

async function commitInBatches(ops: Array<(batch: WriteBatch) => void>) {
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + BATCH_LIMIT)) op(batch);
    await batch.commit();
  }
}

function enqueue<T>(riverId: string, task: () => Promise<T>): Promise<T> {
  const previous = saveQueues.get(riverId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  saveQueues.set(riverId, next);
  return next;
}

async function storedNodeIds(uid: string, riverId: string): Promise<Map<string, string>> {
  const snapshot = await getDocs(nodesRef(uid, riverId));
  return new Map(snapshot.docs.map((d) => [d.id, '']));
}

async function writeRiver(uid: string, river: River): Promise<void> {
  const { nodes, ...meta } = river;
  const saved = savedNodes.get(river.id) ?? (await storedNodeIds(uid, river.id));
  const next = new Map(Object.entries(nodes).map(([id, node]) => [id, JSON.stringify(node)]));
  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const [id, json] of next) {
    if (saved.get(id) !== json) {
      ops.push((batch) => batch.set(doc(nodesRef(uid, river.id), id), nodes[id]!));
    }
  }
  for (const id of saved.keys()) {
    if (!next.has(id)) ops.push((batch) => batch.delete(doc(nodesRef(uid, river.id), id)));
  }
  ops.push((batch) =>
    batch.set(riverRef(uid, river.id), {
      ...meta,
      nodeCount: next.size,
      updatedAt: serverTimestamp(),
    })
  );

  await commitInBatches(ops);
  savedNodes.set(river.id, next);
}

export class FirestoreStorageService {
  static async getRivers(useCache: boolean = true): Promise<RiverMetadata[]> {
    const user = await AuthService.getCurrentUserAsync();

    if (!user) {
      return this.getLocalRivers().map(toMetadata);
    }

    if (useCache) {
      const cached = CacheService.getCachedRiversMetadata();
      if (cached) return cached;
    }

    try {
      const snapshot = await getDocs(collection(db, 'users', user.uid, 'rivers'));
      const rivers = snapshot.docs
        .map((d) => toMetadata(d.data() as River))
        .sort((a, b) => new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime());

      CacheService.cacheRiversMetadata(rivers);
      return rivers;
    } catch (error) {
      console.error('Error fetching rivers from Firestore:', error);
      return this.getLocalRivers().map(toMetadata);
    }
  }

  static async getRiver(id: string): Promise<River | null> {
    const user = await AuthService.getCurrentUserAsync();

    if (!user) {
      return this.getLocalRiver(id);
    }

    try {
      const riverSnap = await getDoc(riverRef(user.uid, id));
      if (!riverSnap.exists()) return null;

      const data = riverSnap.data() as River & { nodeCount?: number; updatedAt?: unknown };
      const { nodeCount: _nodeCount, updatedAt: _updatedAt, nodes: legacyNodes, ...meta } = data;

      const nodeSnap = await getDocs(nodesRef(user.uid, id));
      const stored: Record<string, MessageNode> = {};
      for (const d of nodeSnap.docs) stored[d.id] = d.data() as MessageNode;
      savedNodes.set(
        id,
        new Map(Object.entries(stored).map(([nodeId, node]) => [nodeId, JSON.stringify(node)]))
      );
      if (!legacyNodes) return { ...meta, nodes: stored };

      const river: River = { ...meta, nodes: { ...stored, ...legacyNodes } };
      await enqueue(id, () => writeRiver(user.uid, river));
      return river;
    } catch (error) {
      console.error('Error fetching river from Firestore:', error);
      return this.getLocalRiver(id);
    }
  }

  static async saveRiver(input: River): Promise<void> {
    const user = await AuthService.getCurrentUserAsync();
    const river: River = stripUndefined({ ...input, lastModified: new Date().toISOString() });

    if (!user) {
      this.saveLocalRiver(river);
      return;
    }

    try {
      await enqueue(river.id, () => writeRiver(user.uid, river));
    } catch (error) {
      console.error('Error saving river to Firestore:', error);
      this.saveLocalRiver(river);
      throw new Error(
        'Could not save this river to the cloud. Changes are kept in this browser only.',
        { cause: error }
      );
    } finally {
      CacheService.clearRiversMetadata();
    }
  }

  static async deleteRiver(id: string): Promise<void> {
    const user = await AuthService.getCurrentUserAsync();

    if (!user) {
      this.deleteLocalRiver(id);
      return;
    }

    try {
      await enqueue(id, async () => {
        const nodeSnap = await getDocs(nodesRef(user.uid, id));
        await commitInBatches(nodeSnap.docs.map((d) => (batch) => batch.delete(d.ref)));
        await deleteDoc(riverRef(user.uid, id));
        savedNodes.delete(id);
      });
    } catch (error) {
      console.error('Error deleting river from Firestore:', error);
      this.deleteLocalRiver(id);
    } finally {
      CacheService.clearRiversMetadata();
    }
  }

  static async renameRiver(id: string, name: string): Promise<void> {
    const user = await AuthService.getCurrentUserAsync();
    const lastModified = new Date().toISOString();

    if (!user) {
      const river = this.getLocalRiver(id);
      if (river) this.saveLocalRiver({ ...river, name, lastModified });
      return;
    }

    try {
      await enqueue(id, () =>
        updateDoc(riverRef(user.uid, id), { name, lastModified, updatedAt: serverTimestamp() })
      );
    } finally {
      CacheService.clearRiversMetadata();
    }
  }

  static async getSettings(useCache: boolean = true): Promise<Settings> {
    const user = await AuthService.getCurrentUserAsync();

    if (!user) {
      return this.getLocalSettings();
    }

    if (useCache) {
      const cached = CacheService.getCachedSettings();
      if (cached) {
        return cached;
      }
    }

    try {
      const settingsRef = doc(db, 'users', user.uid, 'settings', 'preferences');
      const settingsSnap = await getDoc(settingsRef);

      if (settingsSnap.exists()) {
        const settings = normalizeSettings(settingsSnap.data());
        CacheService.cacheSettings(settings);
        return settings;
      }

      return defaultSettings();
    } catch (error) {
      console.error('Error fetching settings from Firestore:', error);
      return this.getLocalSettings();
    }
  }

  static async saveSettings(settings: Settings): Promise<void> {
    const user = await AuthService.getCurrentUserAsync();

    if (!user) {
      this.saveLocalSettings(settings);
      return;
    }

    try {
      const settingsRef = doc(db, 'users', user.uid, 'settings', 'preferences');
      await setDoc(settingsRef, settingsForFirestore(settings));

      CacheService.cacheSettings(settings);
    } catch (error) {
      console.error('Error saving settings to Firestore:', error);
      this.saveLocalSettings(settings);
    }
  }

  static async migrateLocalDataToFirestore(): Promise<void> {
    const user = await AuthService.getCurrentUserAsync();
    if (!user) return;

    try {
      const localData = this.getLocalData();
      if (!localData.rivers.length) return;

      const batch = writeBatch(db);
      let hasBatchOperations = false;

      for (const river of localData.rivers) {
        const riverRef = doc(db, 'users', user.uid, 'rivers', river.id);
        const existingRiver = await getDoc(riverRef);

        if (!existingRiver.exists()) {
          batch.set(riverRef, { ...river, migratedAt: serverTimestamp() });
          hasBatchOperations = true;
        }
      }

      if (hasBatchOperations) {
        await batch.commit();
      }
    } catch (error) {
      console.error('Error migrating data to Firestore:', error);
    }
  }

  private static getLocalData(): RiverChatData {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (!data) {
        return { rivers: [], settings: defaultSettings(), activeRiverId: null };
      }
      return JSON.parse(data) as RiverChatData;
    } catch (error) {
      console.warn(
        '[FirestoreStorage] Failed to read local data; falling back to empty state:',
        error
      );
      return { rivers: [], settings: defaultSettings(), activeRiverId: null };
    }
  }

  private static saveLocalData(data: RiverChatData): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
      console.error('Error writing to localStorage:', error);
    }
  }

  private static getLocalRivers(): River[] {
    return this.getLocalData().rivers;
  }

  private static getLocalRiver(id: string): River | null {
    return this.getLocalData().rivers.find((river) => river.id === id) || null;
  }

  private static saveLocalRiver(river: River): void {
    const data = this.getLocalData();
    const index = data.rivers.findIndex((r) => r.id === river.id);
    if (index >= 0) {
      data.rivers[index] = river;
    } else {
      data.rivers.push(river);
    }
    this.saveLocalData(data);
  }

  private static deleteLocalRiver(id: string): void {
    const data = this.getLocalData();
    data.rivers = data.rivers.filter((river) => river.id !== id);
    if (data.activeRiverId === id) {
      data.activeRiverId = null;
    }
    this.saveLocalData(data);
  }

  private static getLocalSettings(): Settings {
    return normalizeSettings(this.getLocalData().settings);
  }

  private static saveLocalSettings(settings: Settings): void {
    const data = this.getLocalData();
    data.settings = settings;
    this.saveLocalData(data);
  }

  static clearLocalData(): void {
    localStorage.removeItem(STORAGE_KEY);
  }
}
