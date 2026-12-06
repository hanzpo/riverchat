import type { LLMModel } from '../types';
import { MODEL_CATALOG, DEFAULT_MODEL_ID } from '../../functions/src/config/models';

export { DEFAULT_MODEL_ID };

export const MODELS: LLMModel[] = MODEL_CATALOG.map((m) => ({
  id: m.id,
  name: m.displayName,
  provider: m.provider,
  category: m.category,
  contextLength: m.contextLength,
  pricing: m.pricing,
}));

const byId = new Map(MODELS.map((m) => [m.id, m]));

export function findModel(id: string | null | undefined): LLMModel | undefined {
  return id ? byId.get(id) : undefined;
}

export function resolveModelIds(ids: string[]): LLMModel[] {
  return ids.map((id) => byId.get(id)).filter((m): m is LLMModel => !!m);
}

export const DEFAULT_MODEL = findModel(DEFAULT_MODEL_ID)!;
