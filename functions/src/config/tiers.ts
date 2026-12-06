export type SubscriptionTier = 'free' | 'pro' | 'max';
export type PaidTier = Exclude<SubscriptionTier, 'free'>;
export type ModelCategory = 'budget' | 'standard' | 'premium' | 'frontier';

export interface TierConfig {
  name: string;
  priceCents: number;
  monthlyCredits: number;
  maxModelsPerPrompt: number;
  webSearchEnabled: boolean;
}

export const TIER_CONFIGS: Record<SubscriptionTier, TierConfig> = {
  free: {
    name: 'Free',
    priceCents: 0,
    monthlyCredits: 200,
    maxModelsPerPrompt: 2,
    webSearchEnabled: false,
  },
  pro: {
    name: 'Pro',
    priceCents: 2000,
    monthlyCredits: 2000,
    maxModelsPerPrompt: 5,
    webSearchEnabled: true,
  },
  max: {
    name: 'Max',
    priceCents: 10000,
    monthlyCredits: 12000,
    maxModelsPerPrompt: Infinity,
    webSearchEnabled: true,
  },
};

export const TIER_ORDER: SubscriptionTier[] = ['free', 'pro', 'max'];

export const CATEGORY_ORDER: ModelCategory[] = ['budget', 'standard', 'premium', 'frontier'];

export const CATEGORY_LABELS: Record<ModelCategory, string> = {
  budget: 'Budget',
  standard: 'Standard',
  premium: 'Premium',
  frontier: 'Frontier',
};

export const CATEGORY_MIN_TIER: Record<ModelCategory, SubscriptionTier> = {
  budget: 'free',
  standard: 'pro',
  premium: 'pro',
  frontier: 'max',
};

export const MARKUP_MULTIPLIER = 1.5;

export function tierCanAccessCategory(tier: SubscriptionTier, category: ModelCategory): boolean {
  return TIER_ORDER.indexOf(tier) >= TIER_ORDER.indexOf(CATEGORY_MIN_TIER[category]);
}

export function allowedCategories(tier: SubscriptionTier): ModelCategory[] {
  return CATEGORY_ORDER.filter((category) => tierCanAccessCategory(tier, category));
}

export function stripePriceIds(): Record<PaidTier, string> {
  return {
    pro: process.env.STRIPE_PRO_PRICE_ID ?? '',
    max: process.env.STRIPE_MAX_PRICE_ID ?? '',
  };
}

export function getTierFromPriceId(
  priceId: string | undefined,
  ids: Record<PaidTier, string> = stripePriceIds()
): PaidTier | null {
  if (!priceId) return null;
  if (ids.pro && priceId === ids.pro) return 'pro';
  if (ids.max && priceId === ids.max) return 'max';
  return null;
}
