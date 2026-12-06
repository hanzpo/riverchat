import { useState } from 'react';
import { ArrowLeft, Lock as LockIcon, SignOut } from '@phosphor-icons/react';
import type { SubscriptionTier } from '../types';
import {
  CATEGORY_ORDER,
  CATEGORY_LABELS,
  CATEGORY_MIN_TIER,
  TIER_CONFIGS,
  TIER_ORDER,
  allowedCategories,
  tierCanAccessCategory,
} from '../../functions/src/config/tiers';
import { MODELS } from '../config/models';
import { useSubscriptionStore, formatCents, daysUntil, type PaidTier } from '../stores/subscription';
import type { ChatPanelUser } from '../stores/ui';
import { showToast } from '../stores/ui';
import './SettingsPage.css';

interface SettingsPageProps {
  currentUser: ChatPanelUser | null;
  signingOut: boolean;
  onClose: () => void;
  onSignIn: () => void;
  onLogout: () => void;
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
  { name: 'DOMPurify', url: 'https://github.com/cure53/DOMPurify', license: 'MPL-2.0 or Apache-2.0' },
  { name: 'Tailwind CSS', url: 'https://tailwindcss.com', license: 'MIT' },
  { name: 'Firebase', url: 'https://firebase.google.com', license: 'Apache-2.0' },
];

const MIN_TOPUP_DOLLARS = 5;
const MAX_TOPUP_DOLLARS = 500;
const PRESET_TOPUPS = [500, 1000, 2000];

type Checkout = { kind: 'idle' } | { kind: 'plan'; tier: PaidTier } | { kind: 'topup' };

function planFeatures(tier: SubscriptionTier): string[] {
  const config = TIER_CONFIGS[tier];
  const categories = allowedCategories(tier).map((c) => CATEGORY_LABELS[c].toLowerCase());
  return [
    `${formatCents(config.monthlyCredits).replace('.00', '')} in credits each month`,
    tier === 'max' ? 'All models' : `${categories.join(', ')} models`.replace(/^./, (c) => c.toUpperCase()),
    Number.isFinite(config.maxModelsPerPrompt)
      ? `${config.maxModelsPerPrompt} models per prompt`
      : 'Any number of models per prompt',
    ...(config.webSearchEnabled ? ['Web search'] : []),
  ];
}

function formatContextLength(length: number): string {
  if (length >= 1_000_000) return `${(length / 1_000_000).toFixed(1).replace('.0', '')}M`;
  return `${Math.round(length / 1000)}K`;
}

const formatPrice = (price: number) => (price < 0.01 ? price.toFixed(4) : price.toFixed(2));

function parseTopup(value: string): number | null {
  const amount = Number(value);
  if (!value.trim() || !Number.isFinite(amount)) return null;
  return amount >= MIN_TOPUP_DOLLARS && amount <= MAX_TOPUP_DOLLARS ? amount : null;
}

export default function SettingsPage({
  currentUser,
  signingOut,
  onClose,
  onSignIn,
  onLogout,
}: SettingsPageProps) {
  const tier = useSubscriptionStore((s) => s.tier);
  const subscriptionCredits = useSubscriptionStore((s) => s.subscriptionCredits);
  const prepaidCredits = useSubscriptionStore((s) => s.prepaidCredits);
  const currentPeriodEnd = useSubscriptionStore((s) => s.currentPeriodEnd);

  const [activeTab, setActiveTab] = useState<TabId>('plan');
  const [checkout, setCheckout] = useState<Checkout>({ kind: 'idle' });
  const [customTopupAmount, setCustomTopupAmount] = useState('');

  const daysUntilReset = daysUntil(currentPeriodEnd);
  const customTopup = parseTopup(customTopupAmount);
  const progressPct = Math.max(
    0,
    Math.min(100, (subscriptionCredits / TIER_CONFIGS[tier].monthlyCredits) * 100)
  );
  const nextTier = TIER_ORDER[TIER_ORDER.indexOf(tier) + 1];
  const busy = checkout.kind !== 'idle';

  async function startCheckout(next: Checkout, run: () => Promise<void>, failure: string) {
    if (busy) return;
    setCheckout(next);
    try {
      await run();
    } catch (error) {
      console.error(failure, error);
      showToast(failure, 'error');
    } finally {
      setCheckout({ kind: 'idle' });
    }
  }

  const store = () => useSubscriptionStore.getState();
  const upgradeTo = (target: PaidTier) =>
    startCheckout({ kind: 'plan', tier: target }, () => store().upgradeToTier(target), 'Could not start checkout');
  const buyCredits = (amountCents: number) =>
    startCheckout({ kind: 'topup' }, () => store().buyCredits(amountCents), 'Could not start the payment');

  async function manageBilling() {
    try {
      await store().openBillingPortal();
    } catch {
      showToast('Could not open billing', 'error');
    }
  }

  return (
    <div className="fixed inset-0 flex z-[100]" style={{ background: 'var(--color-background)' }}>
      <nav
        className="w-56 shrink-0 flex flex-col gap-4 p-3 border-r"
        style={{ borderColor: 'var(--color-border)', background: 'var(--color-background-secondary)' }}
      >
        <button type="button" className="btn-ghost self-start" onClick={onClose}>
          <ArrowLeft size={14} />
          Back
        </button>
        <div className="flex flex-col gap-0.5">
          <h2 className="px-3 pb-1 text-xs font-medium" style={{ color: 'var(--color-text-tertiary)' }}>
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
                  <span className="sp-pill">{TIER_CONFIGS[tier].name}</span>
                </div>
                {tier !== 'free' && (
                  <button type="button" className="btn-material" onClick={manageBilling}>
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
                      {formatCents(subscriptionCredits)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full" style={{ background: 'var(--color-background-hover)' }}>
                    <div
                      className="h-1.5 rounded-full"
                      style={{ background: 'var(--color-primary)', width: `${progressPct}%` }}
                    />
                  </div>
                  {daysUntilReset !== null && (
                    <div className="text-xs mt-1.5" style={{ color: 'var(--color-text-tertiary)' }}>
                      Resets in {daysUntilReset} {daysUntilReset === 1 ? 'day' : 'days'}
                    </div>
                  )}
                </div>

                <div className="flex justify-between items-baseline">
                  <span className="text-[13px]" style={{ color: 'var(--color-text-secondary)' }}>
                    Prepaid credits
                  </span>
                  <span className="text-[13px] font-medium tabular-nums">{formatCents(prepaidCredits)}</span>
                </div>

                <div
                  className="pt-4 border-t flex justify-between items-baseline"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <span className="text-[13px] font-medium">Total</span>
                  <span className="text-base font-semibold tabular-nums">
                    {formatCents(subscriptionCredits + prepaidCredits)}
                  </span>
                </div>
              </div>
            </section>

            <section>
              <h2 className="sp-section-title mb-4">Plans</h2>
              <div className="grid grid-cols-3 gap-3">
                {TIER_ORDER.map((planId) => {
                  const plan = TIER_CONFIGS[planId];
                  const isCurrent = tier === planId;
                  const canUpgrade = TIER_ORDER.indexOf(planId) > TIER_ORDER.indexOf(tier);
                  return (
                    <div
                      key={planId}
                      className="card-material p-4 flex flex-col"
                      style={isCurrent ? { borderColor: 'var(--color-border-strong)' } : undefined}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[13px] font-semibold">{plan.name}</span>
                        {isCurrent && <span className="sp-pill">Current</span>}
                      </div>
                      <div className="text-xl font-semibold mb-3 tabular-nums">
                        {formatCents(plan.priceCents).replace('.00', '')}
                        <span className="text-xs font-normal" style={{ color: 'var(--color-text-tertiary)' }}>
                          /mo
                        </span>
                      </div>
                      <ul className="flex flex-col gap-1.5 text-xs mb-4" style={{ color: 'var(--color-text-secondary)' }}>
                        {planFeatures(planId).map((feature) => (
                          <li key={feature}>{feature}</li>
                        ))}
                      </ul>
                      {canUpgrade && planId !== 'free' && (
                        <button
                          type="button"
                          className={`mt-auto w-full ${planId === nextTier ? 'btn-primary' : 'btn-material'}`}
                          disabled={busy}
                          onClick={() => void upgradeTo(planId)}
                        >
                          {checkout.kind === 'plan' && checkout.tier === planId
                            ? 'Opening checkout'
                            : `Upgrade to ${plan.name}`}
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
                Prepaid credits do not expire. They are used after your monthly credits run out.
              </p>
              {tier === 'free' ? (
                <p className="text-[13px]" style={{ color: 'var(--color-text-secondary)' }}>
                  Upgrade to Pro or Max to buy prepaid credits.
                </p>
              ) : (
                <>
                  <div className="flex gap-2 mb-2">
                    {PRESET_TOPUPS.map((amount) => (
                      <button
                        key={amount}
                        type="button"
                        className="btn-material flex-1"
                        disabled={busy}
                        onClick={() => void buyCredits(amount)}
                      >
                        {formatCents(amount).replace('.00', '')}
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
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && customTopup !== null) void buyCredits(Math.round(customTopup * 100));
                      }}
                    />
                    <button
                      type="button"
                      className="btn-material"
                      disabled={busy || customTopup === null}
                      onClick={() => customTopup !== null && void buyCredits(Math.round(customTopup * 100))}
                    >
                      Buy
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>
        )}

        {activeTab === 'models' && (
          <div className="max-w-3xl px-10 py-8">
            <div className="flex items-baseline gap-2 mb-6">
              <h2 className="sp-section-title">Models</h2>
              <span className="text-xs tabular-nums" style={{ color: 'var(--color-text-tertiary)' }}>
                {MODELS.length}
              </span>
            </div>

            {CATEGORY_ORDER.map((category) => {
              const accessible = tierCanAccessCategory(tier, category);
              return (
                <section key={category} className="mb-8">
                  <div className="flex items-center gap-2 mb-3">
                    <h3 className="text-[13px] font-semibold">{CATEGORY_LABELS[category]}</h3>
                    {!accessible && (
                      <span className="sp-pill">
                        <LockIcon size={11} />
                        {TIER_CONFIGS[CATEGORY_MIN_TIER[category]].name}
                      </span>
                    )}
                  </div>

                  <div className={`grid grid-cols-2 gap-2${accessible ? '' : ' opacity-50'}`}>
                    {MODELS.filter((m) => m.category === category).map((model) => (
                      <div key={model.id} className="card-material p-3">
                        <div className="text-[13px] font-medium truncate">{model.name}</div>
                        <div
                          className="flex justify-between gap-2 text-xs mt-1"
                          style={{ color: 'var(--color-text-tertiary)' }}
                        >
                          <span className="truncate">{model.provider}</span>
                          <span className="shrink-0 tabular-nums">
                            {formatContextLength(model.contextLength)} · ${formatPrice(model.pricing.prompt)} / $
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
                    <span>{currentUser.email}</span>
                  </div>
                  {currentUser.displayName && (
                    <div className="sp-account-row">
                      <span style={{ color: 'var(--color-text-secondary)' }}>Name</span>
                      <span>{currentUser.displayName}</span>
                    </div>
                  )}
                </div>
                <button type="button" className="btn-material" disabled={signingOut} onClick={onLogout}>
                  <SignOut size={14} />
                  {signingOut ? 'Signing out' : 'Sign out'}
                </button>
              </>
            ) : (
              <div className="card-material p-4 flex items-center justify-between gap-4">
                <p className="text-[13px]" style={{ color: 'var(--color-text-secondary)' }}>
                  Sign in with Google to keep your rivers on every device.
                </p>
                <button type="button" className="btn-primary shrink-0" onClick={onSignIn}>
                  Sign in
                </button>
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
                  <a className="sp-credit-link" href={credit.url} target="_blank" rel="noopener noreferrer">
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
