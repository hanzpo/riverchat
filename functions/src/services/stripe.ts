import Stripe from 'stripe';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

let stripeInstance: Stripe | null = null;

export function getStripe(): Stripe {
  if (!stripeInstance) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error('STRIPE_SECRET_KEY not configured');
    const accountId = process.env.STRIPE_ACCOUNT_ID;
    stripeInstance = new Stripe(key, {
      ...(accountId ? { stripeAccount: accountId } : {}),
    });
  }
  return stripeInstance;
}

const SENTINEL_TIMEOUT_MS = 60_000; // 60 seconds

/**
 * Get or create a Stripe customer for a Firebase user.
 * Uses a Firestore transaction with a sentinel value to prevent
 * concurrent calls from creating duplicate Stripe customers.
 */
export async function getOrCreateCustomer(
  uid: string,
  email: string
): Promise<string> {
  const userRef = db.doc(`users/${uid}`);

  // Phase 1: Transactionally check-and-claim
  const existingOrClaimed = await db.runTransaction(async (tx) => {
    const userDoc = await tx.get(userRef);
    const data = userDoc.data();
    const existingCustomerId = data?.stripeCustomerId;

    if (existingCustomerId && existingCustomerId !== '__creating__') {
      return existingCustomerId;
    }

    if (existingCustomerId === '__creating__') {
      // Check if the sentinel is stale (creator likely crashed)
      const creatingStartedAt = data?.stripeCustomerCreatingAt?.toMillis?.() ?? 0;
      const elapsed = Date.now() - creatingStartedAt;
      if (elapsed < SENTINEL_TIMEOUT_MS) {
        throw new Error('Stripe customer creation already in progress');
      }
      // Sentinel is stale — reclaim it
      console.warn(`Recovering stale __creating__ sentinel for user ${uid} (age: ${elapsed}ms)`);
    }

    // Claim the slot with a sentinel value and timestamp
    tx.update(userRef, {
      stripeCustomerId: '__creating__',
      stripeCustomerCreatingAt: FieldValue.serverTimestamp(),
    });
    return null;
  });

  if (existingOrClaimed) {
    return existingOrClaimed;
  }

  // Phase 2: Create the Stripe customer (outside the transaction)
  // Use uid as idempotency key so retries return the same Stripe customer
  let customer: Stripe.Customer | undefined;
  try {
    const stripe = getStripe();
    customer = await stripe.customers.create(
      {
        email,
        metadata: { firebaseUid: uid },
      },
      { idempotencyKey: `create-customer-${uid}` }
    );

    // Conditionally write the customer ID only if the sentinel is still ours
    await db.runTransaction(async (tx) => {
      const doc = await tx.get(userRef);
      const currentValue = doc.data()?.stripeCustomerId;
      if (currentValue !== '__creating__') {
        // Another caller already wrote a real customer ID — use theirs
        return;
      }
      tx.update(userRef, {
        stripeCustomerId: customer!.id,
        stripeCustomerCreatingAt: FieldValue.delete(),
      });
    });

    // Re-read to return whatever customer ID won
    const finalDoc = await userRef.get();
    return finalDoc.data()?.stripeCustomerId as string;
  } catch (err) {
    // If Stripe creation succeeded but Firestore failed, try to persist the ID
    if (customer) {
      await userRef.update({
        stripeCustomerId: customer.id,
        stripeCustomerCreatingAt: FieldValue.delete(),
      }).catch(() => {});
      return customer.id;
    }
    // Roll back the sentinel on failure
    await userRef.update({
      stripeCustomerId: null,
      stripeCustomerCreatingAt: FieldValue.delete(),
    }).catch(() => {});
    throw err;
  }
}

const CHECKOUT_DEDUP_WINDOW_MS = 10 * 60 * 1000;

/**
 * Create a Stripe Checkout session for a subscription (Pro or Max).
 * A customer has at most one open subscription checkout: an open session for
 * the same tier is reused, open sessions for another tier are expired, and
 * concurrent calls share one session through the idempotency key.
 */
export async function createSubscriptionCheckout(
  customerId: string,
  priceId: string,
  uid: string,
  tier: string,
  successUrl: string,
  cancelUrl: string
): Promise<string | null> {
  const stripe = getStripe();
  const open = await stripe.checkout.sessions.list({
    customer: customerId,
    status: 'open',
    limit: 100,
  });
  for (const session of open.data) {
    if (session.mode !== 'subscription') continue;
    if (session.metadata?.tier === tier && session.url) return session.url;
    await stripe.checkout.sessions.expire(session.id);
  }

  const window = Math.floor(Date.now() / CHECKOUT_DEDUP_WINDOW_MS);
  const session = await stripe.checkout.sessions.create(
    {
      customer: customerId,
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      client_reference_id: uid,
      metadata: { uid, tier },
    },
    { idempotencyKey: `subscription-checkout-${uid}-${tier}-${window}-${successUrl}` }
  );

  return session.url;
}

/**
 * Cancel a subscription that duplicates one the user already has, and refund
 * what its first invoice charged.
 */
export async function cancelDuplicateSubscription(
  subscription: Stripe.Subscription
): Promise<void> {
  const stripe = getStripe();
  if (subscription.status !== 'canceled') {
    await stripe.subscriptions.cancel(subscription.id, { prorate: false });
  }
  const invoiceId =
    typeof subscription.latest_invoice === 'string'
      ? subscription.latest_invoice
      : subscription.latest_invoice?.id;
  if (!invoiceId) return;
  const invoice = await stripe.invoices.retrieve(invoiceId);
  const paymentIntent =
    typeof invoice.payment_intent === 'string'
      ? invoice.payment_intent
      : invoice.payment_intent?.id;
  if (!paymentIntent || invoice.amount_paid <= 0) return;
  await stripe.refunds.create(
    { payment_intent: paymentIntent, reason: 'duplicate' },
    { idempotencyKey: `duplicate-subscription-refund-${subscription.id}` }
  );
}

/**
 * Create a Stripe Checkout session for a one-time credit top-up.
 */
export async function createTopupCheckout(
  customerId: string,
  amountCents: number,
  uid: string,
  successUrl: string,
  cancelUrl: string
): Promise<string> {
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.create({
    customer: customerId,
    mode: 'payment',
    line_items: [
      {
        price_data: {
          currency: 'usd',
          unit_amount: amountCents,
          product_data: {
            name: 'RiverChat Credits',
            description: `$${(amountCents / 100).toFixed(2)} credit top-up`,
          },
        },
        quantity: 1,
      },
    ],
    success_url: successUrl,
    cancel_url: cancelUrl,
    client_reference_id: uid,
    metadata: { uid, type: 'topup', amountCents: String(amountCents) },
  });

  return session.url!;
}

/**
 * Move an existing subscription to a new price. Prorations are invoiced and
 * charged at once; the call fails if that payment does not succeed.
 */
export async function changeSubscriptionPlan(
  subscription: Stripe.Subscription,
  priceId: string
): Promise<void> {
  const item = subscription.items.data[0];
  if (!item) {
    throw new Error(`Subscription ${subscription.id} has no items`);
  }
  await getStripe().subscriptions.update(subscription.id, {
    items: [{ id: item.id, price: priceId }],
    proration_behavior: 'always_invoice',
    payment_behavior: 'error_if_incomplete',
  });
}

/**
 * Retrieve a subscription, or null if Stripe no longer has it.
 */
export async function retrieveSubscription(
  subscriptionId: string
): Promise<Stripe.Subscription | null> {
  try {
    return await getStripe().subscriptions.retrieve(subscriptionId);
  } catch (err) {
    if ((err as { code?: string }).code === 'resource_missing') return null;
    throw err;
  }
}

const PORTAL_CONFIGURATION_KEY = 'riverchat-portal-v1';
let portalConfigurationId: string | null = null;

/**
 * Portal configuration without plan switching. Plan changes go through
 * createCheckout, which invoices the proration at once so the webhook can
 * apply the matching credit change; portal switches would bill the proration
 * on the next invoice and never adjust credits.
 */
async function getPortalConfigurationId(): Promise<string> {
  if (portalConfigurationId) return portalConfigurationId;
  const stripe = getStripe();
  for await (const config of stripe.billingPortal.configurations.list({
    active: true,
    limit: 100,
  })) {
    if (config.metadata?.key === PORTAL_CONFIGURATION_KEY) {
      portalConfigurationId = config.id;
      return config.id;
    }
  }
  const config = await stripe.billingPortal.configurations.create(
    {
      features: {
        customer_update: { enabled: true, allowed_updates: ['email', 'address'] },
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        subscription_cancel: {
          enabled: true,
          mode: 'at_period_end',
          proration_behavior: 'none',
        },
        subscription_update: { enabled: false },
      },
      metadata: { key: PORTAL_CONFIGURATION_KEY },
    },
    { idempotencyKey: PORTAL_CONFIGURATION_KEY }
  );
  portalConfigurationId = config.id;
  return config.id;
}

/**
 * Create a Stripe Customer Portal session.
 */
export async function createPortalSession(
  customerId: string,
  returnUrl: string
): Promise<string> {
  const stripe = getStripe();
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
    configuration: await getPortalConfigurationId(),
  });

  return session.url;
}

/**
 * Construct and verify a Stripe webhook event.
 */
export function constructWebhookEvent(
  rawBody: Buffer,
  signature: string
): Stripe.Event {
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    throw new Error('STRIPE_WEBHOOK_SECRET not configured');
  }

  return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
}
