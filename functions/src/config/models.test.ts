import { describe, expect, it } from 'vitest';
import {
  MODEL_CATALOG,
  getModelConfig,
  calculateCostCents,
  toMicroDollarsPerMillion,
  planOutputBudget,
  userCostCentsFromUsd,
  OUTPUT_TOKEN_CAP,
  MIN_OUTPUT_TOKENS,
} from './models.js';
import { MARKUP_MULTIPLIER } from './tiers.js';

describe('MODEL_CATALOG', () => {
  it('has unique model IDs', () => {
    const ids = MODEL_CATALOG.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has positive pricing for every model', () => {
    for (const model of MODEL_CATALOG) {
      expect(model.openRouterPricing.prompt).toBeGreaterThan(0);
      expect(model.openRouterPricing.completion).toBeGreaterThan(0);
      expect(model.pricing.prompt).toBeGreaterThan(0);
      expect(model.pricing.completion).toBeGreaterThan(0);
    }
  });

  it('derives display pricing from the rounded integer micro-dollar values (no toFixed drift)', () => {
    for (const model of MODEL_CATALOG) {
      expect(model.pricing.prompt).toBe(
        Math.round(model.openRouterPricing.prompt * MARKUP_MULTIPLIER * 1e6) / 1e6
      );
      expect(model.pricing.completion).toBe(
        Math.round(model.openRouterPricing.completion * MARKUP_MULTIPLIER * 1e6) / 1e6
      );
    }
  });

  it('marks up every model by the markup multiplier', () => {
    for (const model of MODEL_CATALOG) {
      expect(model.pricing.prompt).toBeCloseTo(
        model.openRouterPricing.prompt * MARKUP_MULTIPLIER,
        6
      );
      expect(model.pricing.completion).toBeCloseTo(
        model.openRouterPricing.completion * MARKUP_MULTIPLIER,
        6
      );
    }
  });
});

describe('getModelConfig', () => {
  it('finds a known model', () => {
    const model = getModelConfig('anthropic/claude-sonnet-5');
    expect(model).toBeDefined();
    expect(model!.provider).toBe('Anthropic');
  });

  it('returns undefined for unknown models', () => {
    expect(getModelConfig('not/a-model')).toBeUndefined();
  });
});

describe('toMicroDollarsPerMillion', () => {
  it('converts dollar prices to integer micro-dollars', () => {
    expect(toMicroDollarsPerMillion(0.27)).toBe(270_000);
    expect(toMicroDollarsPerMillion(3.0)).toBe(3_000_000);
    expect(toMicroDollarsPerMillion(168.0)).toBe(168_000_000);
  });

  it('always produces integers (the float-drift fix)', () => {
    for (const model of MODEL_CATALOG) {
      expect(
        Number.isInteger(toMicroDollarsPerMillion(model.openRouterPricing.prompt))
      ).toBe(true);
      expect(
        Number.isInteger(
          toMicroDollarsPerMillion(model.openRouterPricing.prompt * MARKUP_MULTIPLIER)
        )
      ).toBe(true);
    }
  });
});

describe('calculateCostCents', () => {
  it('throws for unknown models', () => {
    expect(() => calculateCostCents('not/a-model', 100, 100)).toThrow(
      'Unknown model'
    );
  });

  it('costs zero for zero tokens', () => {
    const { ourCostCents, userCostCents } = calculateCostCents(
      'anthropic/claude-sonnet-5',
      0,
      0
    );
    expect(ourCostCents).toBe(0);
    expect(userCostCents).toBe(0);
  });

  it('rounds any non-zero usage up to at least 1 cent', () => {
    const { ourCostCents, userCostCents } = calculateCostCents(
      'deepseek/deepseek-v4-flash-0731', // cheapest model
      1,
      0
    );
    expect(ourCostCents).toBe(1);
    expect(userCostCents).toBe(1);
  });

  it('computes exact known values (claude-sonnet-5, 1k prompt + 2k completion)', () => {
    // our: 1000 * $2/M + 2000 * $10/M = $0.022 -> ceil(2.2c) = 3c
    // user: 1000 * $3/M + 2000 * $15/M = $0.033 -> ceil(3.3c) = 4c
    const { ourCostCents, userCostCents } = calculateCostCents(
      'anthropic/claude-sonnet-5',
      1000,
      2000
    );
    expect(ourCostCents).toBe(3);
    expect(userCostCents).toBe(4);
  });

  it('computes exact integer-cent values without float drift (1M tokens)', () => {
    // 1M prompt tokens of amazon/nova-2-lite-v1 (or $0.33/M, user $0.495/M):
    // our = 33c, user = 49.5c -> ceil 50c.
    const { ourCostCents, userCostCents } = calculateCostCents(
      'amazon/nova-2-lite-v1',
      1_000_000,
      0
    );
    expect(ourCostCents).toBe(33);
    expect(userCostCents).toBe(50);
  });

  it('always charges the user at least our cost', () => {
    for (const model of MODEL_CATALOG) {
      const { ourCostCents, userCostCents } = calculateCostCents(
        model.id,
        12_345,
        6_789
      );
      expect(userCostCents).toBeGreaterThanOrEqual(ourCostCents);
    }
  });

  it('is deterministic and monotonic in token counts', () => {
    const a = calculateCostCents('openai/gpt-5.6-sol', 50_000, 10_000);
    const b = calculateCostCents('openai/gpt-5.6-sol', 50_000, 10_000);
    expect(a).toEqual(b);

    const more = calculateCostCents('openai/gpt-5.6-sol', 50_001, 10_000);
    expect(more.userCostCents).toBeGreaterThanOrEqual(a.userCostCents);
  });
});

describe('userCostCentsFromUsd', () => {
  it('applies the markup and rounds up to whole cents', () => {
    expect(userCostCentsFromUsd(0)).toBe(0);
    expect(userCostCentsFromUsd(0.000001)).toBe(1);
    expect(userCostCentsFromUsd(0.0123)).toBe(2);
  });

  it('has no float drift on exact values', () => {
    expect(userCostCentsFromUsd(0.02)).toBe(3);
    expect(userCostCentsFromUsd(1)).toBe(150);
  });

  it('matches token math for the same usage', () => {
    // claude-sonnet-5: 1000 * $2/M + 2000 * $10/M = $0.022
    const fromTokens = calculateCostCents('anthropic/claude-sonnet-5', 1000, 2000);
    expect(userCostCentsFromUsd(0.022)).toBe(fromTokens.userCostCents);
  });
});

describe('planOutputBudget', () => {
  const sonnet = 'anthropic/claude-sonnet-5';

  it('uses the full output cap when the balance covers it', () => {
    // prompt: 1000 * $3/M = 0.3c; cap: 65536 * $15/M = 98.304c -> 99c total
    expect(planOutputBudget(sonnet, 1000, 1000)).toEqual({
      maxTokens: OUTPUT_TOKEN_CAP,
      promptCostCents: 1,
      reserveCents: 99,
    });
  });

  it("uses the model's own output limit when it is below the cap", () => {
    expect(planOutputBudget('meta-llama/llama-4-scout', 1000, 1_000_000)?.maxTokens).toBe(16384);
  });

  it('shrinks max_tokens to what the balance can pay for', () => {
    // (10c - 0.3c) / 15e-4 c per token = 6466 tokens
    expect(planOutputBudget(sonnet, 1000, 10)).toEqual({
      maxTokens: 6466,
      promptCostCents: 1,
      reserveCents: 10,
    });
  });

  it('floors max_tokens at the minimum and reserves only the balance', () => {
    expect(planOutputBudget(sonnet, 3000, 1)).toEqual({
      maxTokens: MIN_OUTPUT_TOKENS,
      promptCostCents: 1,
      reserveCents: 1,
    });
  });

  it('returns null when the balance does not cover the prompt', () => {
    // 1M prompt tokens * $3/M = 300c
    expect(planOutputBudget(sonnet, 1_000_000, 299)).toBeNull();
    expect(planOutputBudget(sonnet, 1_000_000, 300)?.promptCostCents).toBe(300);
  });

  it('never reserves more than the balance and keeps max_tokens in range', () => {
    for (const model of MODEL_CATALOG) {
      for (const available of [1, 7, 55, 333, 5000, 1_000_000]) {
        const plan = planOutputBudget(model.id, 2000, available);
        if (!plan) continue;
        expect(plan.reserveCents).toBeLessThanOrEqual(available);
        expect(plan.reserveCents).toBeGreaterThanOrEqual(1);
        expect(plan.maxTokens).toBeGreaterThanOrEqual(MIN_OUTPUT_TOKENS);
        expect(plan.maxTokens).toBeLessThanOrEqual(Math.min(model.maxOutput, OUTPUT_TOKEN_CAP));
        if (plan.maxTokens > MIN_OUTPUT_TOKENS) {
          const cost = calculateCostCents(model.id, 2000, plan.maxTokens).userCostCents;
          expect(cost).toBeLessThanOrEqual(available);
        }
      }
    }
  });
});
