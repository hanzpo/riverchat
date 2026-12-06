import { create } from 'zustand';
import type { SubscriptionTier, LLMModel, ModelCategory, UsageMetadata } from '../types';
import { CATEGORY_MIN_TIER } from '../types';
import {
  callGetBalance,
  callGetModels,
  callCreateCheckout,
  callCreateTopupCheckout,
  callCreatePortalSession,
} from '../services/cloud-functions';
import { FALLBACK_MODELS } from '../config/models';

const TIER_ORDER: Record<SubscriptionTier, number> = { free: 0, pro: 1, max: 2 };

interface SubscriptionState {
  tier: SubscriptionTier;
  subscriptionCredits: number;
  prepaidCredits: number;
  currentPeriodEnd: number | null;
  availableModels: LLMModel[];
  isLoadingBalance: boolean;
  isLoadingModels: boolean;
  refreshBalance: () => Promise<void>;
  refreshModels: () => Promise<void>;
  applyUsageUpdate: (usage: UsageMetadata) => void;
  upgradeToTier: (tier: 'pro' | 'max') => Promise<void>;
  buyCredits: (amountCents: number) => Promise<void>;
  openBillingPortal: () => Promise<void>;
}

let redirecting = false;

async function redirectOnce(getUrl: () => Promise<string>) {
  if (redirecting) return;
  redirecting = true;
  try {
    window.location.href = await getUrl();
  } catch (error) {
    redirecting = false;
    throw error;
  }
}

export const useSubscriptionStore = create<SubscriptionState>()((set, get) => ({
  tier: 'free',
  subscriptionCredits: 0,
  prepaidCredits: 0,
  currentPeriodEnd: null,
  availableModels: FALLBACK_MODELS,
  isLoadingBalance: false,
  isLoadingModels: false,

  async refreshBalance() {
    set({ isLoadingBalance: true });
    try {
      const balance = await callGetBalance();
      set({
        tier: balance.tier,
        subscriptionCredits: balance.subscriptionCredits,
        prepaidCredits: balance.prepaidCredits,
        currentPeriodEnd: balance.currentPeriodEnd,
      });
    } catch (error) {
      console.error('[Subscription] Failed to refresh balance:', error);
    } finally {
      set({ isLoadingBalance: false });
    }
  },

  async refreshModels() {
    set({ isLoadingModels: true });
    try {
      const models = await callGetModels();
      set({ availableModels: models.length > 0 ? models : FALLBACK_MODELS });
    } catch (error) {
      console.error('[Subscription] Failed to load models, using fallback catalog:', error);
      set({ availableModels: FALLBACK_MODELS });
    } finally {
      set({ isLoadingModels: false });
    }
  },

  applyUsageUpdate(usage) {
    if (usage.balanceAfter) {
      set({
        subscriptionCredits: usage.balanceAfter.subscriptionCredits,
        prepaidCredits: usage.balanceAfter.prepaidCredits,
      });
    } else {
      void get().refreshBalance();
    }
  },

  async upgradeToTier(targetTier) {
    await redirectOnce(() => callCreateCheckout(targetTier));
  },

  async buyCredits(amountCents) {
    await redirectOnce(() => callCreateTopupCheckout(amountCents));
  },

  async openBillingPortal() {
    window.open(await callCreatePortalSession(), '_blank');
  },
}));

type Slice = Pick<SubscriptionState, 'tier' | 'subscriptionCredits' | 'prepaidCredits'>;

export const totalBalance = (s: Slice) => s.subscriptionCredits + s.prepaidCredits;

export const canAccessCategory = (tier: SubscriptionTier, category: ModelCategory) =>
  TIER_ORDER[tier] >= TIER_ORDER[CATEGORY_MIN_TIER[category]];

export const canAccessModel = (tier: SubscriptionTier, model: LLMModel) =>
  canAccessCategory(tier, model.category);

export const maxModelsPerPrompt = (tier: SubscriptionTier) =>
  tier === 'free' ? 2 : tier === 'pro' ? 5 : Infinity;

export const webSearchAllowed = (tier: SubscriptionTier) => tier !== 'free';

export const isLowBalance = (s: Slice) =>
  s.tier === 'free' && totalBalance(s) > 0 && totalBalance(s) < 50;

export const isCriticalBalance = (s: Slice) =>
  s.tier === 'free' && totalBalance(s) > 0 && totalBalance(s) < 10;

export const isZeroBalance = (s: Slice) => totalBalance(s) <= 0;

export const formatCents = (cents: number) => (cents / 100).toFixed(2);

export function daysUntil(epochMs: number | null): number | null {
  if (!epochMs) return null;
  return Math.max(0, Math.ceil((epochMs - Date.now()) / 86_400_000));
}
