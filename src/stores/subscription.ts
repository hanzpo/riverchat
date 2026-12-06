import { create } from 'zustand';
import type { SubscriptionTier, LLMModel, UsageMetadata } from '../types';
import { TIER_CONFIGS, tierCanAccessCategory } from '../../functions/src/config/tiers';
import type { PaidTier } from '../../functions/src/config/tiers';
import {
  callGetBalance,
  callCreateCheckout,
  callCreateTopupCheckout,
  callCreatePortalSession,
} from '../services/cloud-functions';

export type { PaidTier };

interface Balance {
  tier: SubscriptionTier;
  subscriptionCredits: number;
  prepaidCredits: number;
  currentPeriodEnd: number | null;
}

interface SubscriptionState extends Balance {
  balanceLoaded: boolean;
  refreshBalance: () => Promise<void>;
  applyUsageUpdate: (usage: UsageMetadata) => void;
  upgradeToTier: (tier: PaidTier) => Promise<void>;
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
  balanceLoaded: false,

  async refreshBalance() {
    try {
      const balance = await callGetBalance();
      set({
        tier: balance.tier,
        subscriptionCredits: balance.subscriptionCredits,
        prepaidCredits: balance.prepaidCredits,
        currentPeriodEnd: balance.currentPeriodEnd,
        balanceLoaded: true,
      });
    } catch (error) {
      console.error('[Subscription] Failed to refresh balance:', error);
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

const totalBalance = (s: Pick<Balance, 'subscriptionCredits' | 'prepaidCredits'>) =>
  s.subscriptionCredits + s.prepaidCredits;

export const canAccessModel = (tier: SubscriptionTier, model: LLMModel) =>
  tierCanAccessCategory(tier, model.category);

export const maxModelsPerPrompt = (tier: SubscriptionTier) => TIER_CONFIGS[tier].maxModelsPerPrompt;

export const webSearchAllowed = (tier: SubscriptionTier) => TIER_CONFIGS[tier].webSearchEnabled;

export type CreditLevel = 'ok' | 'low' | 'critical' | 'empty';

export function creditLevel(s: Balance & { balanceLoaded: boolean }): CreditLevel {
  if (!s.balanceLoaded || s.tier !== 'free') return 'ok';
  const total = totalBalance(s);
  if (total <= 0) return 'empty';
  if (total < 10) return 'critical';
  if (total < 50) return 'low';
  return 'ok';
}

export const formatCents = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export const planLabel = (tier: SubscriptionTier) =>
  `${TIER_CONFIGS[tier].name} · ${formatCents(TIER_CONFIGS[tier].priceCents).replace('.00', '')}/mo`;

export function daysUntil(epochMs: number | null): number | null {
  if (!epochMs) return null;
  return Math.max(0, Math.ceil((epochMs - Date.now()) / 86_400_000));
}
