import { describe, expect, it } from 'vitest';
import {
  TIER_CONFIGS,
  TIER_ORDER,
  CATEGORY_ORDER,
  CATEGORY_MIN_TIER,
  MARKUP_MULTIPLIER,
  tierCanAccessCategory,
  allowedCategories,
  getTierFromPriceId,
} from './tiers.js';

describe('TIER_CONFIGS invariants', () => {
  it('has positive integer monthly credits for every tier', () => {
    for (const tier of TIER_ORDER) {
      expect(TIER_CONFIGS[tier].monthlyCredits).toBeGreaterThan(0);
      expect(Number.isInteger(TIER_CONFIGS[tier].monthlyCredits)).toBe(true);
    }
  });

  it('free tier costs nothing, paid tiers cost more as they go up', () => {
    expect(TIER_CONFIGS.free.priceCents).toBe(0);
    expect(TIER_CONFIGS.pro.priceCents).toBeGreaterThan(0);
    expect(TIER_CONFIGS.max.priceCents).toBeGreaterThan(TIER_CONFIGS.pro.priceCents);
  });

  it('higher tiers have a superset of lower-tier model access', () => {
    expect(allowedCategories('free')).toEqual(['budget']);
    expect(allowedCategories('pro')).toEqual(['budget', 'standard', 'premium']);
    expect(allowedCategories('max')).toEqual(CATEGORY_ORDER);
  });

  it('reserves web search for paid tiers', () => {
    expect(TIER_CONFIGS.free.webSearchEnabled).toBe(false);
    expect(TIER_CONFIGS.pro.webSearchEnabled).toBe(true);
    expect(TIER_CONFIGS.max.webSearchEnabled).toBe(true);
  });

  it('applies a markup above cost', () => {
    expect(MARKUP_MULTIPLIER).toBeGreaterThan(1);
  });
});

describe('tierCanAccessCategory', () => {
  it('every category is accessible from its minimum tier', () => {
    for (const category of CATEGORY_ORDER) {
      expect(tierCanAccessCategory(CATEGORY_MIN_TIER[category], category)).toBe(true);
    }
  });

  it('frontier requires max', () => {
    expect(tierCanAccessCategory('pro', 'frontier')).toBe(false);
    expect(tierCanAccessCategory('max', 'frontier')).toBe(true);
  });
});

describe('getTierFromPriceId', () => {
  const ids = { pro: 'price_pro_123', max: 'price_max_456' };

  it('maps configured price IDs to their tier', () => {
    expect(getTierFromPriceId('price_pro_123', ids)).toBe('pro');
    expect(getTierFromPriceId('price_max_456', ids)).toBe('max');
  });

  it('fails closed for unknown or missing price IDs', () => {
    expect(getTierFromPriceId('price_unknown', ids)).toBeNull();
    expect(getTierFromPriceId(undefined, ids)).toBeNull();
    expect(getTierFromPriceId('', ids)).toBeNull();
  });

  it('never matches a tier whose price ID is not configured', () => {
    expect(getTierFromPriceId('price_pro_123', { pro: '', max: '' })).toBeNull();
  });
});
