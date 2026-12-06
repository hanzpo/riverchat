import { describe, it, expect, vi, beforeEach } from 'vitest';

const stripe = vi.hoisted(() => ({
  checkout: { sessions: { list: vi.fn(), expire: vi.fn(), create: vi.fn() } },
  subscriptions: { cancel: vi.fn() },
  invoices: { retrieve: vi.fn() },
  refunds: { create: vi.fn() },
  billingPortal: {
    configurations: { list: vi.fn(), create: vi.fn() },
    sessions: { create: vi.fn() },
  },
}));

vi.mock('stripe', () => ({ default: vi.fn(() => stripe) }));
vi.mock('firebase-admin', () => ({ apps: [{}], firestore: () => ({}) }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: {} }));

process.env.STRIPE_SECRET_KEY = 'sk_test';
const {
  createSubscriptionCheckout,
  cancelDuplicateSubscription,
  createPortalSession,
} = await import('./stripe.js');

const checkout = (tier = 'pro') =>
  createSubscriptionCheckout('cus_1', 'price_pro', 'uid1', tier, 'https://a/ok', 'https://a/no');

beforeEach(() => vi.clearAllMocks());

describe('createSubscriptionCheckout', () => {
  it('reuses an open session for the same tier', async () => {
    stripe.checkout.sessions.list.mockResolvedValue({
      data: [{ id: 'cs_1', mode: 'subscription', metadata: { tier: 'pro' }, url: 'https://pay/1' }],
    });
    expect(await checkout()).toBe('https://pay/1');
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('expires open sessions for another tier and creates one with an idempotency key', async () => {
    stripe.checkout.sessions.list.mockResolvedValue({
      data: [
        { id: 'cs_max', mode: 'subscription', metadata: { tier: 'max' }, url: 'https://pay/m' },
        { id: 'cs_topup', mode: 'payment', metadata: {}, url: 'https://pay/t' },
      ],
    });
    stripe.checkout.sessions.create.mockResolvedValue({ url: 'https://pay/new' });
    expect(await checkout()).toBe('https://pay/new');
    expect(stripe.checkout.sessions.expire).toHaveBeenCalledTimes(1);
    expect(stripe.checkout.sessions.expire).toHaveBeenCalledWith('cs_max');
    const [, options] = stripe.checkout.sessions.create.mock.calls[0]!;
    expect(options.idempotencyKey).toMatch(/^subscription-checkout-uid1-pro-\d+-https:\/\/a\/ok$/);
  });

  it('returns null when the shared session is already completed', async () => {
    stripe.checkout.sessions.list.mockResolvedValue({ data: [] });
    stripe.checkout.sessions.create.mockResolvedValue({ url: null });
    expect(await checkout()).toBeNull();
  });
});

describe('cancelDuplicateSubscription', () => {
  it('cancels the subscription and refunds its first payment', async () => {
    stripe.invoices.retrieve.mockResolvedValue({ amount_paid: 2000, payment_intent: 'pi_1' });
    await cancelDuplicateSubscription({
      id: 'sub_2',
      status: 'active',
      latest_invoice: 'in_1',
    } as never);
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith('sub_2', { prorate: false });
    expect(stripe.refunds.create).toHaveBeenCalledWith(
      { payment_intent: 'pi_1', reason: 'duplicate' },
      { idempotencyKey: 'duplicate-subscription-refund-sub_2' }
    );
  });

  it('does not refund an unpaid invoice', async () => {
    stripe.invoices.retrieve.mockResolvedValue({ amount_paid: 0, payment_intent: 'pi_1' });
    await cancelDuplicateSubscription({
      id: 'sub_2',
      status: 'canceled',
      latest_invoice: 'in_1',
    } as never);
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });
});

describe('createPortalSession', () => {
  it('uses one portal configuration without plan switching', async () => {
    stripe.billingPortal.configurations.list.mockReturnValue(
      (async function* () {
        yield { id: 'bpc_other', metadata: {} };
      })()
    );
    stripe.billingPortal.configurations.create.mockResolvedValue({ id: 'bpc_new' });
    stripe.billingPortal.sessions.create.mockResolvedValue({ url: 'https://portal' });

    expect(await createPortalSession('cus_1', 'https://a')).toBe('https://portal');
    await createPortalSession('cus_1', 'https://a');

    expect(stripe.billingPortal.configurations.create).toHaveBeenCalledTimes(1);
    const [params] = stripe.billingPortal.configurations.create.mock.calls[0]!;
    expect(params.features.subscription_update).toEqual({ enabled: false });
    expect(stripe.billingPortal.sessions.create).toHaveBeenLastCalledWith({
      customer: 'cus_1',
      return_url: 'https://a',
      configuration: 'bpc_new',
    });
  });
});
