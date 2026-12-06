import { describe, it, expect } from 'vitest';
import { MODELS, DEFAULT_MODEL, resolveModelIds } from './models';
import { CATEGORY_MIN_TIER } from '../../functions/src/config/tiers';

describe('client model list', () => {
  it('has a free default model', () => {
    expect(DEFAULT_MODEL).toBeDefined();
    expect(CATEGORY_MIN_TIER[DEFAULT_MODEL.category]).toBe('free');
  });

  it('has unique IDs', () => {
    expect(new Set(MODELS.map((m) => m.id)).size).toBe(MODELS.length);
  });

  it('resolves known IDs in order and drops unknown ones', () => {
    const [a, b] = MODELS;
    expect(resolveModelIds([b!.id, 'gone/model', a!.id]).map((m) => m.id)).toEqual([b!.id, a!.id]);
  });
});
