<template>
  <div class="fixed inset-0 flex z-[100]" style="background: var(--color-background)">
    <nav
      class="w-56 shrink-0 flex flex-col gap-4 p-3 border-r"
      style="border-color: var(--color-border); background: var(--color-background-secondary)"
    >
      <button type="button" class="btn-ghost self-start" @click="handleBack">
        <PhArrowLeft :size="14" />
        Back
      </button>
      <div class="flex flex-col gap-0.5">
        <h2 class="px-3 pb-1 text-xs font-medium" style="color: var(--color-text-tertiary)">
          Settings
        </h2>
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          class="settings-tab"
          :class="{ 'settings-tab-active': activeTab === tab.id }"
          :aria-current="activeTab === tab.id ? 'page' : undefined"
          @click="activeTab = tab.id"
        >
          {{ tab.name }}
        </button>
      </div>
    </nav>

    <main class="flex-1 overflow-y-auto">
      <div v-if="activeTab === 'plan'" class="max-w-3xl px-10 py-8 flex flex-col gap-8">
        <section>
          <div class="flex items-center justify-between mb-4">
            <div class="flex items-center gap-2">
              <h2 class="section-title">Plan</h2>
              <span class="pill">{{ tierLabel }}</span>
            </div>
            <button
              v-if="subscription.tier.value !== 'free'"
              type="button"
              class="btn-material"
              @click="handleManageBilling"
            >
              Manage billing
            </button>
          </div>

          <div class="card-material p-5 flex flex-col gap-4">
            <div>
              <div class="flex justify-between items-baseline mb-2">
                <span class="text-[13px]" style="color: var(--color-text-secondary)">
                  Monthly credits
                </span>
                <span class="text-[13px] font-medium tabular-nums">
                  ${{ subscription.displayBalance.value.subscription }}
                </span>
              </div>
              <div class="h-1.5 rounded-full" style="background: var(--color-background-hover)">
                <div
                  class="h-1.5 rounded-full"
                  style="background: var(--color-primary)"
                  :style="{ width: subscriptionProgressWidth }"
                ></div>
              </div>
              <div
                v-if="subscription.daysUntilReset.value !== null"
                class="text-xs mt-1.5"
                style="color: var(--color-text-tertiary)"
              >
                Resets in {{ subscription.daysUntilReset.value }} day{{
                  subscription.daysUntilReset.value !== 1 ? 's' : ''
                }}
              </div>
            </div>

            <div class="flex justify-between items-baseline">
              <span class="text-[13px]" style="color: var(--color-text-secondary)">
                Prepaid credits
              </span>
              <span class="text-[13px] font-medium tabular-nums">
                ${{ subscription.displayBalance.value.prepaid }}
              </span>
            </div>

            <div
              class="pt-4 border-t flex justify-between items-baseline"
              style="border-color: var(--color-border)"
            >
              <span class="text-[13px] font-medium">Total</span>
              <span class="text-base font-semibold tabular-nums">
                ${{ subscription.displayBalance.value.total }}
              </span>
            </div>
          </div>
        </section>

        <section>
          <h2 class="section-title mb-4">Plans</h2>
          <div class="grid grid-cols-3 gap-3">
            <div
              v-for="plan in plans"
              :key="plan.id"
              class="card-material p-4 flex flex-col"
              :style="
                subscription.tier.value === plan.id
                  ? 'border-color: var(--color-border-strong)'
                  : undefined
              "
            >
              <div class="flex items-center justify-between mb-1">
                <span class="text-[13px] font-semibold">{{ plan.name }}</span>
                <span v-if="subscription.tier.value === plan.id" class="pill">Current</span>
              </div>
              <div class="text-xl font-semibold mb-3 tabular-nums">
                {{ plan.price
                }}<span class="text-xs font-normal" style="color: var(--color-text-tertiary)"
                  >/mo</span
                >
              </div>
              <ul
                class="flex flex-col gap-1.5 text-xs mb-4"
                style="color: var(--color-text-secondary)"
              >
                <li v-for="feature in plan.features" :key="feature">{{ feature }}</li>
              </ul>
              <button
                v-if="plan.id !== 'free' && canUpgradeTo(plan.id)"
                type="button"
                class="mt-auto w-full"
                :class="plan.id === nextTier ? 'btn-primary' : 'btn-material'"
                :disabled="upgradingTier !== null"
                @click="handleUpgrade(plan.id)"
              >
                {{ upgradingTier === plan.id ? 'Redirecting...' : `Upgrade to ${plan.name}` }}
              </button>
            </div>
          </div>
        </section>

        <section>
          <h2 class="section-title mb-1">Buy credits</h2>
          <p class="text-xs mb-4" style="color: var(--color-text-tertiary)">
            Prepaid credits never expire. They are used after your monthly credits run out.
          </p>
          <template v-if="subscription.tier.value !== 'free'">
            <div class="flex gap-2 mb-2">
              <button
                v-for="amount in [500, 1000, 2000]"
                :key="amount"
                type="button"
                class="btn-material flex-1"
                :disabled="isBuyingCredits"
                @click="handleBuyCredits(amount)"
              >
                ${{ amount / 100 }}
              </button>
            </div>
            <div class="flex gap-2">
              <input
                v-model.number="customTopupAmount"
                type="number"
                :min="MIN_TOPUP_DOLLARS"
                :max="MAX_TOPUP_DOLLARS"
                :placeholder="`Other amount, $${MIN_TOPUP_DOLLARS} to $${MAX_TOPUP_DOLLARS}`"
                class="input-material flex-1"
                @keyup.enter="handleCustomTopup"
              />
              <button
                type="button"
                class="btn-material"
                :disabled="isBuyingCredits || !isCustomTopupValid"
                @click="handleCustomTopup"
              >
                Buy
              </button>
            </div>
          </template>
          <p v-else class="text-[13px]" style="color: var(--color-text-secondary)">
            Upgrade to Pro or Max to buy prepaid credits.
          </p>
        </section>
      </div>

      <div v-if="activeTab === 'models'" class="max-w-3xl px-10 py-8">
        <div class="flex items-center justify-between mb-6">
          <div class="flex items-baseline gap-2">
            <h2 class="section-title">Models</h2>
            <span class="text-xs tabular-nums" style="color: var(--color-text-tertiary)">
              {{ availableModels.length }}
            </span>
          </div>
          <div class="flex items-center gap-3">
            <span
              v-if="props.settings.lastModelRefresh"
              class="text-xs"
              style="color: var(--color-text-tertiary)"
            >
              Updated {{ formatLastRefresh() }}
            </span>
            <button
              type="button"
              class="btn-material"
              :disabled="isRefreshingModels"
              @click="handleRefreshModels"
            >
              <span v-if="isRefreshingModels" class="spinner"></span>
              <PhArrowsClockwise v-else :size="14" />
              Refresh
            </button>
          </div>
        </div>

        <section v-for="cat in CATEGORY_ORDER" :key="cat" class="mb-8">
          <div class="flex items-center gap-2 mb-3">
            <h3 class="text-[13px] font-semibold">{{ CATEGORY_LABELS[cat] }}</h3>
            <span v-if="!subscription.canAccessCategory(cat)" class="pill">
              <PhLock :size="11" />
              {{ CATEGORY_MIN_TIER[cat] === 'pro' ? 'Pro' : 'Max' }}
            </span>
          </div>

          <div
            class="grid grid-cols-2 gap-2"
            :class="{ 'opacity-50': !subscription.canAccessCategory(cat) }"
          >
            <div v-for="model in modelsInCategory(cat)" :key="model.id" class="card-material p-3">
              <div class="text-[13px] font-medium truncate">{{ model.name }}</div>
              <div
                class="flex justify-between gap-2 text-xs mt-1"
                style="color: var(--color-text-tertiary)"
              >
                <span class="truncate">{{ model.provider }}</span>
                <span class="shrink-0 tabular-nums">
                  {{ formatContextLength(model.contextLength) }} · ${{
                    formatPrice(model.pricing.prompt)
                  }}
                  / ${{ formatPrice(model.pricing.completion) }}
                  per 1M
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <div v-if="activeTab === 'account'" class="max-w-2xl px-10 py-8">
        <h2 class="section-title mb-4">Account</h2>
        <template v-if="currentUser && !currentUser.isAnonymous">
          <div class="card-material mb-4">
            <div class="account-row">
              <span style="color: var(--color-text-secondary)">Email</span>
              <span>{{ currentUser.email || 'Not available' }}</span>
            </div>
            <div v-if="currentUser.displayName" class="account-row">
              <span style="color: var(--color-text-secondary)">Name</span>
              <span>{{ currentUser.displayName }}</span>
            </div>
          </div>
          <button
            type="button"
            class="btn-material"
            :disabled="isAuthenticating"
            @click="emit('logout')"
          >
            <PhSignOut :size="14" />
            {{ isAuthenticating ? 'Signing out...' : 'Sign out' }}
          </button>
        </template>
        <div v-else class="card-material p-4">
          <p class="text-[13px] font-medium mb-1">Not signed in</p>
          <p class="text-xs" style="color: var(--color-text-tertiary)">
            Sign in with Google to sync your chats across devices.
          </p>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { Settings, LLMModel, ModelCategory, SubscriptionTier } from '../types';
import { CATEGORY_ORDER, CATEGORY_LABELS, CATEGORY_MIN_TIER } from '../types';
import { useSubscription } from '../composables/useSubscription';
import { sortModels } from '../services/openrouter';
import { PhArrowLeft, PhArrowsClockwise, PhLock, PhSignOut } from '@phosphor-icons/vue';

interface Props {
  settings: Settings;
  currentUser?: {
    uid: string;
    email: string | null;
    displayName: string | null;
    isAnonymous?: boolean;
  } | null;
  isAuthenticating?: boolean;
}

interface Emits {
  (e: 'save', settings: Settings): void;
  (e: 'close'): void;
  (e: 'logout'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const subscription = useSubscription();

type TabId = 'plan' | 'models' | 'account';

const tabs: Array<{ id: TabId; name: string }> = [
  { id: 'plan', name: 'Plan and usage' },
  { id: 'models', name: 'Models' },
  { id: 'account', name: 'Account' },
];

const plans: Array<{ id: SubscriptionTier; name: string; price: string; features: string[] }> = [
  {
    id: 'free',
    name: 'Free',
    price: '$0',
    features: ['$2 in credits each month', 'Budget models', '2 models per prompt'],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '$20',
    features: [
      '$20 in credits each month',
      'Budget, standard and premium models',
      '5 models per prompt',
      'Web search',
    ],
  },
  {
    id: 'max',
    name: 'Max',
    price: '$100',
    features: [
      '$120 in credits each month',
      'All models, including frontier',
      'Unlimited models per prompt',
      'Web search',
    ],
  },
];

const TIER_RANK: Record<SubscriptionTier, number> = { free: 0, pro: 1, max: 2 };
const TIER_MONTHLY_CREDITS: Record<SubscriptionTier, number> = { free: 200, pro: 2000, max: 12000 };
const MIN_TOPUP_DOLLARS = 5;
const MAX_TOPUP_DOLLARS = 500;

const activeTab = ref<TabId>('plan');

const availableModels = computed(() => subscription.availableModels.value);
const sortedModels = computed(() => sortModels([...availableModels.value]));

const upgradingTier = ref<'pro' | 'max' | null>(null);
const isBuyingCredits = ref(false);
const customTopupAmount = ref<number | null>(null);
const isRefreshingModels = ref(false);

const tierLabel = computed(
  () => plans.find((p) => p.id === subscription.tier.value)?.name ?? 'Free'
);

const nextTier = computed<SubscriptionTier | null>(() => {
  if (subscription.tier.value === 'free') return 'pro';
  if (subscription.tier.value === 'pro') return 'max';
  return null;
});

const isCustomTopupValid = computed(() => {
  const amount = customTopupAmount.value;
  return (
    typeof amount === 'number' &&
    Number.isFinite(amount) &&
    amount >= MIN_TOPUP_DOLLARS &&
    amount <= MAX_TOPUP_DOLLARS
  );
});

const subscriptionProgressWidth = computed(() => {
  const max = TIER_MONTHLY_CREDITS[subscription.tier.value] || TIER_MONTHLY_CREDITS.free;
  const pct = Math.max(0, Math.min(100, (subscription.subscriptionCredits.value / max) * 100));
  return `${pct}%`;
});

function canUpgradeTo(tier: SubscriptionTier): tier is 'pro' | 'max' {
  return tier !== 'free' && TIER_RANK[tier] > TIER_RANK[subscription.tier.value];
}

function modelsInCategory(cat: ModelCategory): LLMModel[] {
  return sortedModels.value.filter((m) => m.category === cat);
}

function formatContextLength(length: number): string {
  if (length >= 1000000) return `${(length / 1000000).toFixed(1)}M`;
  if (length >= 1000) return `${(length / 1000).toFixed(0)}K`;
  return length.toString();
}

function formatPrice(price: number): string {
  if (price === 0) return '0';
  if (price < 0.01) return price.toFixed(4);
  return price.toFixed(2);
}

function formatLastRefresh(): string {
  if (!props.settings.lastModelRefresh) return 'never';
  const diff = Date.now() - props.settings.lastModelRefresh;
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} min ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return new Date(props.settings.lastModelRefresh).toLocaleDateString();
}

async function handleRefreshModels() {
  if (isRefreshingModels.value) return;
  isRefreshingModels.value = true;
  try {
    await subscription.refreshModels();
    emit('save', { ...props.settings, lastModelRefresh: Date.now() });
  } catch (error) {
    console.error('[SettingsPage] Failed to refresh models:', error);
    alert('Failed to refresh models. Please check your connection and try again.');
  } finally {
    isRefreshingModels.value = false;
  }
}

async function handleUpgrade(tier: 'pro' | 'max') {
  upgradingTier.value = tier;
  try {
    await subscription.upgradeToTier(tier);
  } catch (error) {
    console.error('Failed to start checkout:', error);
    alert('Failed to start checkout. Please try again.');
  } finally {
    upgradingTier.value = null;
  }
}

async function handleBuyCredits(amountCents: number) {
  if (isBuyingCredits.value) return;
  isBuyingCredits.value = true;
  try {
    await subscription.buyCredits(amountCents);
  } catch (error) {
    console.error('Failed to start top-up:', error);
    alert('Failed to start top-up. Please try again.');
  } finally {
    isBuyingCredits.value = false;
  }
}

async function handleCustomTopup() {
  if (!isCustomTopupValid.value || customTopupAmount.value === null) return;
  await handleBuyCredits(Math.round(customTopupAmount.value * 100));
}

async function handleManageBilling() {
  try {
    await subscription.openBillingPortal();
  } catch (error) {
    console.error('Failed to open billing portal:', error);
    alert('Failed to open billing portal. Please try again.');
  }
}

function handleBack() {
  emit('close');
}
</script>

<style scoped>
.section-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.settings-tab {
  width: 100%;
  text-align: left;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 13px;
  color: var(--color-text-secondary);
  transition:
    background-color 0.12s var(--ease-in-out),
    color 0.12s var(--ease-in-out);
}

.settings-tab:hover {
  background: var(--color-background-hover);
  color: var(--color-text-primary);
}

.settings-tab-active {
  background: var(--color-background-hover);
  color: var(--color-text-primary);
  font-weight: 500;
}

.pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid var(--color-border-light);
  font-size: 11px;
  font-weight: 500;
  color: var(--color-text-secondary);
}

.account-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 16px;
  font-size: 13px;
}

.account-row + .account-row {
  border-top: 1px solid var(--color-border);
}
</style>
