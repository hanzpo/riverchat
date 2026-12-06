import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowsClockwise, Lock as LockIcon, SignOut } from '@phosphor-icons/react';
import type { Settings, LLMModel, ModelCategory, SubscriptionTier } from '../types';
import { CATEGORY_ORDER, CATEGORY_LABELS, CATEGORY_MIN_TIER } from '../types';
import {
  useSubscriptionStore,
  canAccessCategory,
  formatCents,
  daysUntil,
} from '../stores/subscription';
import { sortModels } from '../config/models';
import './SettingsPage.css';

interface SettingsPageProps {
  settings: Settings;
  currentUser?: {
    uid: string;
    email: string | null;
    displayName: string | null;
    isAnonymous?: boolean;
  } | null;
  isAuthenticating?: boolean;
  onSave?: (settings: Settings) => void;
  onClose?: () => void;
  onLogout?: () => void;
}

type TabId = 'plan' | 'models' | 'account' | 'credits';

const TABS: Array<{ id: TabId; name: string }> = [
  { id: 'plan', name: 'Plan and usage' },
  { id: 'models', name: 'Models' },
  { id: 'account', name: 'Account' },
  { id: 'credits', name: 'Open source' },
];

const CREDITS: Array<{ name: string; url: string; license: string }> = [
  { name: 'React Flow', url: 'https://reactflow.dev', license: 'MIT' },
  { name: 'React', url: 'https://react.dev', license: 'MIT' },
  { name: 'Zustand', url: 'https://github.com/pmndrs/zustand', license: 'MIT' },
  { name: 'Immer', url: 'https://immerjs.github.io/immer', license: 'MIT' },
  { name: 'Phosphor Icons', url: 'https://phosphoricons.com', license: 'MIT' },
  { name: 'Marked', url: 'https://marked.js.org', license: 'MIT' },
  {
    name: 'DOMPurify',
    url: 'https://github.com/cure53/DOMPurify',
    license: 'MPL-2.0 or Apache-2.0',
  },
  { name: 'Tailwind CSS', url: 'https://tailwindcss.com', license: 'MIT' },
  { name: 'Firebase', url: 'https://firebase.google.com', license: 'Apache-2.0' },
];

const PLANS: Array<{ id: SubscriptionTier; name: string; price: string; features: string[] }> = [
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
const PRESET_TOPUPS = [500, 1000, 2000];

function canUpgrade(current: SubscriptionTier, target: SubscriptionTier): target is 'pro' | 'max' {
  return target !== 'free' && TIER_RANK[target] > TIER_RANK[current];
}

function nextTierFor(tier: SubscriptionTier): SubscriptionTier | null {
  if (tier === 'free') return 'pro';
  if (tier === 'pro') return 'max';
  return null;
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

function formatLastRefresh(lastRefresh: number | undefined, now: number): string {
  if (!lastRefresh) return 'never';
  const diff = now - lastRefresh;
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} min ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return new Date(lastRefresh).toLocaleDateString();
}

function parseTopup(value: string): number | null {
  if (value.trim() === '') return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < MIN_TOPUP_DOLLARS || amount > MAX_TOPUP_DOLLARS) {
    return null;
  }
  return amount;
}

export default function SettingsPage({
  settings,
  currentUser,
  isAuthenticating = false,
  onSave,
  onClose,
  onLogout,
}: SettingsPageProps) {
  const tier = useSubscriptionStore((s) => s.tier);
  const subscriptionCredits = useSubscriptionStore((s) => s.subscriptionCredits);
  const prepaidCredits = useSubscriptionStore((s) => s.prepaidCredits);
  const currentPeriodEnd = useSubscriptionStore((s) => s.currentPeriodEnd);
  const availableModels = useSubscriptionStore((s) => s.availableModels);

  const [activeTab, setActiveTab] = useState<TabId>('plan');
  const [upgradingTier, setUpgradingTier] = useState<'pro' | 'max' | null>(null);
  const [isBuyingCredits, setIsBuyingCredits] = useState(false);
  const [customTopupAmount, setCustomTopupAmount] = useState('');
  const [isRefreshingModels, setIsRefreshingModels] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const sortedModels = useMemo(() => sortModels([...availableModels]), [availableModels]);

  const tierLabel = PLANS.find((p) => p.id === tier)?.name ?? 'Free';
  const nextTier = nextTierFor(tier);
  const daysUntilReset = daysUntil(currentPeriodEnd);
  const customTopup = parseTopup(customTopupAmount);
  const monthlyMax = TIER_MONTHLY_CREDITS[tier] || TIER_MONTHLY_CREDITS.free;
  const progressPct = Math.max(0, Math.min(100, (subscriptionCredits / monthlyMax) * 100));

  function modelsInCategory(cat: ModelCategory): LLMModel[] {
    return sortedModels.filter((m) => m.category === cat);
  }

  async function handleRefreshModels() {
    if (isRefreshingModels) return;
    setIsRefreshingModels(true);
    try {
      await useSubscriptionStore.getState().refreshModels();
      const refreshedAt = Date.now();
      setNow(refreshedAt);
      onSave?.({ ...settings, lastModelRefresh: refreshedAt });
    } catch (error) {
      console.error('[SettingsPage] Failed to refresh models:', error);
      alert('Failed to refresh models. Please check your connection and try again.');
    } finally {
      setIsRefreshingModels(false);
    }
  }

  async function handleUpgrade(target: 'pro' | 'max') {
    setUpgradingTier(target);
    try {
      await useSubscriptionStore.getState().upgradeToTier(target);
    } catch (error) {
      console.error('Failed to start checkout:', error);
      alert('Failed to start checkout. Please try again.');
    } finally {
      setUpgradingTier(null);
    }
  }

  async function handleBuyCredits(amountCents: number) {
    if (isBuyingCredits) return;
    setIsBuyingCredits(true);
    try {
      await useSubscriptionStore.getState().buyCredits(amountCents);
    } catch (error) {
      console.error('Failed to start top-up:', error);
      alert('Failed to start top-up. Please try again.');
    } finally {
      setIsBuyingCredits(false);
    }
  }

  async function handleCustomTopup() {
    if (customTopup === null) return;
    await handleBuyCredits(Math.round(customTopup * 100));
  }

  async function handleManageBilling() {
    try {
      await useSubscriptionStore.getState().openBillingPortal();
    } catch (error) {
      console.error('Failed to open billing portal:', error);
      alert('Failed to open billing portal. Please try again.');
    }
  }

  return (
    <div className="fixed inset-0 flex z-[100]" style={{ background: 'var(--color-background)' }}>
      <nav
        className="w-56 shrink-0 flex flex-col gap-4 p-3 border-r"
        style={{
          borderColor: 'var(--color-border)',
          background: 'var(--color-background-secondary)',
        }}
      >
        <button type="button" className="btn-ghost self-start" onClick={() => onClose?.()}>
          <ArrowLeft size={14} />
          Back
        </button>
        <div className="flex flex-col gap-0.5">
          <h2
            className="px-3 pb-1 text-xs font-medium"
            style={{ color: 'var(--color-text-tertiary)' }}
          >
            Settings
          </h2>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`sp-tab${activeTab === tab.id ? ' sp-tab-active' : ''}`}
              aria-current={activeTab === tab.id ? 'page' : undefined}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.name}
            </button>
          ))}
        </div>
      </nav>

      <main className="flex-1 overflow-y-auto">
        {activeTab === 'plan' && (
          <div className="max-w-3xl px-10 py-8 flex flex-col gap-8">
            <section>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <h2 className="sp-section-title">Plan</h2>
                  <span className="sp-pill">{tierLabel}</span>
                </div>
                {tier !== 'free' && (
                  <button type="button" className="btn-material" onClick={handleManageBilling}>
                    Manage billing
                  </button>
                )}
              </div>

              <div className="card-material p-5 flex flex-col gap-4">
                <div>
                  <div className="flex justify-between items-baseline mb-2">
                    <span className="text-[13px]" style={{ color: 'var(--color-text-secondary)' }}>
                      Monthly credits
                    </span>
                    <span className="text-[13px] font-medium tabular-nums">
                      ${formatCents(subscriptionCredits)}
                    </span>
                  </div>
                  <div
                    className="h-1.5 rounded-full"
                    style={{ background: 'var(--color-background-hover)' }}
                  >
                    <div
                      className="h-1.5 rounded-full"
                      style={{ background: 'var(--color-primary)', width: `${progressPct}%` }}
                    ></div>
                  </div>
                  {daysUntilReset !== null && (
                    <div className="text-xs mt-1.5" style={{ color: 'var(--color-text-tertiary)' }}>
                      Resets in {daysUntilReset} day{daysUntilReset !== 1 ? 's' : ''}
                    </div>
                  )}
                </div>

                <div className="flex justify-between items-baseline">
                  <span className="text-[13px]" style={{ color: 'var(--color-text-secondary)' }}>
                    Prepaid credits
                  </span>
                  <span className="text-[13px] font-medium tabular-nums">
                    ${formatCents(prepaidCredits)}
                  </span>
                </div>

                <div
                  className="pt-4 border-t flex justify-between items-baseline"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <span className="text-[13px] font-medium">Total</span>
                  <span className="text-base font-semibold tabular-nums">
                    ${formatCents(subscriptionCredits + prepaidCredits)}
                  </span>
                </div>
              </div>
            </section>

            <section>
              <h2 className="sp-section-title mb-4">Plans</h2>
              <div className="grid grid-cols-3 gap-3">
                {PLANS.map((plan) => {
                  const planId = plan.id;
                  return (
                    <div
                      key={planId}
                      className="card-material p-4 flex flex-col"
                      style={
                        tier === planId ? { borderColor: 'var(--color-border-strong)' } : undefined
                      }
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[13px] font-semibold">{plan.name}</span>
                        {tier === planId && <span className="sp-pill">Current</span>}
                      </div>
                      <div className="text-xl font-semibold mb-3 tabular-nums">
                        {plan.price}
                        <span
                          className="text-xs font-normal"
                          style={{ color: 'var(--color-text-tertiary)' }}
                        >
                          /mo
                        </span>
                      </div>
                      <ul
                        className="flex flex-col gap-1.5 text-xs mb-4"
                        style={{ color: 'var(--color-text-secondary)' }}
                      >
                        {plan.features.map((feature) => (
                          <li key={feature}>{feature}</li>
                        ))}
                      </ul>
                      {canUpgrade(tier, planId) && (
                        <button
                          type="button"
                          className={`mt-auto w-full ${planId === nextTier ? 'btn-primary' : 'btn-material'}`}
                          disabled={upgradingTier !== null}
                          onClick={() => handleUpgrade(planId)}
                        >
                          {upgradingTier === planId ? 'Redirecting...' : `Upgrade to ${plan.name}`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section>
              <h2 className="sp-section-title mb-1">Buy credits</h2>
              <p className="text-xs mb-4" style={{ color: 'var(--color-text-tertiary)' }}>
                Prepaid credits never expire. They are used after your monthly credits run out.
              </p>
              {tier !== 'free' ? (
                <>
                  <div className="flex gap-2 mb-2">
                    {PRESET_TOPUPS.map((amount) => (
                      <button
                        key={amount}
                        type="button"
                        className="btn-material flex-1"
                        disabled={isBuyingCredits}
                        onClick={() => handleBuyCredits(amount)}
                      >
                        ${amount / 100}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={customTopupAmount}
                      type="number"
                      min={MIN_TOPUP_DOLLARS}
                      max={MAX_TOPUP_DOLLARS}
                      placeholder={`Other amount, $${MIN_TOPUP_DOLLARS} to $${MAX_TOPUP_DOLLARS}`}
                      className="input-material flex-1"
                      onChange={(e) => setCustomTopupAmount(e.target.value)}
                      onKeyUp={(e) => {
                        if (e.key === 'Enter') void handleCustomTopup();
                      }}
                    />
                    <button
                      type="button"
                      className="btn-material"
                      disabled={isBuyingCredits || customTopup === null}
                      onClick={handleCustomTopup}
                    >
                      Buy
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-[13px]" style={{ color: 'var(--color-text-secondary)' }}>
                  Upgrade to Pro or Max to buy prepaid credits.
                </p>
              )}
            </section>
          </div>
        )}

        {activeTab === 'models' && (
          <div className="max-w-3xl px-10 py-8">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-baseline gap-2">
                <h2 className="sp-section-title">Models</h2>
                <span
                  className="text-xs tabular-nums"
                  style={{ color: 'var(--color-text-tertiary)' }}
                >
                  {availableModels.length}
                </span>
              </div>
              <div className="flex items-center gap-3">
                {settings.lastModelRefresh ? (
                  <span className="text-xs" style={{ color: 'var(--color-text-tertiary)' }}>
                    Updated {formatLastRefresh(settings.lastModelRefresh, now)}
                  </span>
                ) : null}
                <button
                  type="button"
                  className="btn-material"
                  disabled={isRefreshingModels}
                  onClick={handleRefreshModels}
                >
                  {isRefreshingModels ? (
                    <span className="spinner"></span>
                  ) : (
                    <ArrowsClockwise size={14} />
                  )}
                  Refresh
                </button>
              </div>
            </div>

            {CATEGORY_ORDER.map((cat) => {
              const accessible = canAccessCategory(tier, cat);
              return (
                <section key={cat} className="mb-8">
                  <div className="flex items-center gap-2 mb-3">
                    <h3 className="text-[13px] font-semibold">{CATEGORY_LABELS[cat]}</h3>
                    {!accessible && (
                      <span className="sp-pill">
                        <LockIcon size={11} />
                        {CATEGORY_MIN_TIER[cat] === 'pro' ? 'Pro' : 'Max'}
                      </span>
                    )}
                  </div>

                  <div className={`grid grid-cols-2 gap-2${accessible ? '' : ' opacity-50'}`}>
                    {modelsInCategory(cat).map((model) => (
                      <div key={model.id} className="card-material p-3">
                        <div className="text-[13px] font-medium truncate">{model.name}</div>
                        <div
                          className="flex justify-between gap-2 text-xs mt-1"
                          style={{ color: 'var(--color-text-tertiary)' }}
                        >
                          <span className="truncate">{model.provider}</span>
                          <span className="shrink-0 tabular-nums">
                            {formatContextLength(model.contextLength)} · $
                            {formatPrice(model.pricing.prompt)} / $
                            {formatPrice(model.pricing.completion)} per 1M
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {activeTab === 'account' && (
          <div className="max-w-2xl px-10 py-8">
            <h2 className="sp-section-title mb-4">Account</h2>
            {currentUser && !currentUser.isAnonymous ? (
              <>
                <div className="card-material mb-4">
                  <div className="sp-account-row">
                    <span style={{ color: 'var(--color-text-secondary)' }}>Email</span>
                    <span>{currentUser.email || 'Not available'}</span>
                  </div>
                  {currentUser.displayName && (
                    <div className="sp-account-row">
                      <span style={{ color: 'var(--color-text-secondary)' }}>Name</span>
                      <span>{currentUser.displayName}</span>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-material"
                  disabled={isAuthenticating}
                  onClick={() => onLogout?.()}
                >
                  <SignOut size={14} />
                  {isAuthenticating ? 'Signing out...' : 'Sign out'}
                </button>
              </>
            ) : (
              <div className="card-material p-4">
                <p className="text-[13px] font-medium mb-1">Not signed in</p>
                <p className="text-xs" style={{ color: 'var(--color-text-tertiary)' }}>
                  Sign in with Google to sync your chats across devices.
                </p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'credits' && (
          <div className="max-w-2xl px-10 py-8">
            <h2 className="sp-section-title mb-4">Open source</h2>
            <div className="card-material">
              {CREDITS.map((credit) => (
                <div key={credit.name} className="sp-account-row">
                  <a
                    className="sp-credit-link"
                    href={credit.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {credit.name}
                  </a>
                  <span style={{ color: 'var(--color-text-tertiary)' }}>{credit.license}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
