import { onRequest } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import Stripe from 'stripe';
import {
  cancelDuplicateSubscription,
  constructWebhookEvent,
  retrieveSubscription,
} from '../services/stripe.js';
import { applyCreditChange } from '../services/credits.js';
import {
  TIER_CONFIGS,
  getTierFromPriceId,
  type SubscriptionTier,
} from '../config/tiers.js';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const FREE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

export const stripeWebhook = onRequest(
  {
    region: 'us-central1',
    // Must not use JSON body parser — Stripe needs raw body
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).send('Method not allowed');
      return;
    }

    const sig = req.headers['stripe-signature'] as string;
    if (!sig) {
      res.status(400).send('Missing stripe-signature header');
      return;
    }

    let event: Stripe.Event;
    try {
      event = constructWebhookEvent(req.rawBody, sig);
    } catch (err) {
      console.error('Webhook signature verification failed:', err);
      res.status(400).send('Invalid signature');
      return;
    }

    // Idempotency check — claim the event before processing
    const eventRef = db.doc(`processed_events/${event.id}`);
    try {
      await eventRef.create({
        type: event.type,
        claimedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } catch (err: unknown) {
      if ((err as { code?: number }).code === 6) {
        // ALREADY_EXISTS — check if fully processed or previously failed
        const existingDoc = await eventRef.get();
        if (existingDoc.data()?.processedAt) {
          res.status(200).json({ received: true, duplicate: true });
          return;
        }
      } else {
        throw err;
      }
    }

    try {
      switch (event.type) {
        case 'checkout.session.completed':
        case 'checkout.session.async_payment_succeeded':
          await handleCheckoutCompleted(event.data.object);
          break;

        case 'customer.subscription.updated':
          await handleSubscriptionUpdated(event.data.object);
          break;

        case 'customer.subscription.deleted':
          await handleSubscriptionDeleted(event.data.object);
          break;

        case 'invoice.payment_succeeded':
          await handleInvoicePaymentSucceeded(event.data.object);
          break;

        case 'invoice.payment_failed':
          await handleInvoicePaymentFailed(event.data.object);
          break;

        default:
          console.log(`Unhandled event type: ${event.type}`);
      }

      await eventRef.update({
        processedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } catch (err) {
      console.error(`Error processing ${event.type}:`, err);
      await eventRef.update({
        failedAt: admin.firestore.FieldValue.serverTimestamp(),
        error: String(err),
      }).catch(() => {});
      res.status(500).json({ error: 'Processing failed' });
      return;
    }

    res.status(200).json({ received: true });
  }
);

function customerIdOf(
  customer: string | Stripe.Customer | Stripe.DeletedCustomer | null
): string | null {
  if (!customer) return null;
  return typeof customer === 'string' ? customer : customer.id;
}

function subscriptionIdOf(
  subscription: string | Stripe.Subscription | null
): string | null {
  if (!subscription) return null;
  return typeof subscription === 'string' ? subscription : subscription.id;
}

function isLive(status: Stripe.Subscription.Status): boolean {
  return status === 'active' || status === 'trialing';
}

function periodEndTimestamp(subscription: Stripe.Subscription): admin.firestore.Timestamp {
  return admin.firestore.Timestamp.fromMillis(subscription.current_period_end * 1000);
}

async function handleCheckoutCompleted(
  session: Stripe.Checkout.Session
): Promise<void> {
  const uid = session.client_reference_id;
  if (!uid) {
    console.error('No client_reference_id in checkout session');
    return;
  }

  if (session.mode === 'subscription') {
    // Credits are assigned by invoice.payment_succeeded; here we link the
    // subscription and set the tier from its price (never from metadata).
    const subscriptionId = subscriptionIdOf(session.subscription);
    if (!subscriptionId) {
      throw new Error(
        `handleCheckoutCompleted: no subscription ID on session ${session.id} for user ${uid}`
      );
    }

    const subscription = await retrieveSubscription(subscriptionId);
    if (!subscription) {
      throw new Error(`handleCheckoutCompleted: subscription ${subscriptionId} not found`);
    }
    const priceId = subscription.items.data[0]?.price?.id;
    const tier: SubscriptionTier | null = getTierFromPriceId(priceId);
    if (!tier) {
      throw new Error(
        `handleCheckoutCompleted: unrecognized price ID ${priceId} for subscription ${subscriptionId} (user ${uid}). Check STRIPE_PRO_PRICE_ID and STRIPE_MAX_PRICE_ID env vars.`
      );
    }

    if (await isDuplicateSubscription(uid, subscriptionId)) {
      console.warn(
        `Cancelling duplicate subscription ${subscriptionId} for user ${uid}: another one is live`
      );
      await cancelDuplicateSubscription(subscription);
      return;
    }

    const customerId = customerIdOf(session.customer);
    await db.doc(`users/${uid}`).update({
      stripeSubscriptionId: subscriptionId,
      ...(customerId && { stripeCustomerId: customerId }),
      subscriptionStatus: subscription.status,
      ...(isLive(subscription.status) && {
        subscriptionTier: tier,
        currentPeriodEnd: periodEndTimestamp(subscription),
      }),
    });
  } else if (session.mode === 'payment') {
    if (session.payment_status !== 'paid') {
      console.log(`Top-up session ${session.id} not paid yet (${session.payment_status})`);
      return;
    }
    const amountCents = parseInt(session.metadata?.amountCents || '0', 10);
    if (amountCents > 0) {
      await applyCreditChange(
        uid,
        {
          type: 'topup',
          amountCents,
          stripePaymentIntentId:
            typeof session.payment_intent === 'string'
              ? session.payment_intent
              : session.payment_intent?.id,
        },
        `Credit top-up: $${(amountCents / 100).toFixed(2)}`,
        session.id
      );
    }
  }
}

async function isDuplicateSubscription(uid: string, subscriptionId: string): Promise<boolean> {
  const current = (await db.doc(`users/${uid}`).get()).data()?.stripeSubscriptionId;
  if (typeof current !== 'string' || !current || current === subscriptionId) return false;
  const existing = await retrieveSubscription(current);
  return !!existing && (isLive(existing.status) || existing.status === 'past_due');
}

async function handleSubscriptionUpdated(
  eventSubscription: Stripe.Subscription
): Promise<void> {
  const user = await findUserForSubscription(
    customerIdOf(eventSubscription.customer),
    eventSubscription.id
  );
  if (!user) return;

  // Events can arrive out of order: act on Stripe's current state.
  const subscription = await retrieveSubscription(eventSubscription.id);
  if (!subscription || ['canceled', 'unpaid', 'incomplete_expired'].includes(subscription.status)) {
    await downgradeToFree(user.ref, eventSubscription.id);
    return;
  }
  if (!isLive(subscription.status) && subscription.status !== 'past_due') return;

  const priceId = subscription.items.data[0]?.price?.id;
  const tier = getTierFromPriceId(priceId);
  if (!tier) {
    console.error(`Skipping subscription update for user ${user.id}: unrecognized price ID ${priceId}`);
    return;
  }

  // Credit changes are applied only by handleInvoicePaymentSucceeded.
  await user.ref.update({
    subscriptionTier: tier,
    subscriptionStatus: subscription.status,
    currentPeriodEnd: periodEndTimestamp(subscription),
  });
}

async function handleSubscriptionDeleted(
  subscription: Stripe.Subscription
): Promise<void> {
  const user = await findUserForSubscription(
    customerIdOf(subscription.customer),
    subscription.id
  );
  if (!user) return;
  await downgradeToFree(user.ref, subscription.id);
}

/**
 * Downgrade to free if `subscriptionId` is still the user's current
 * subscription. Prepaid credits are kept; the subscription balance is reset
 * to the free allowance and the epoch bump voids in-flight refunds of the
 * old paid balance.
 */
async function downgradeToFree(
  userRef: FirebaseFirestore.DocumentReference,
  subscriptionId: string
): Promise<void> {
  await db.runTransaction(async (tx) => {
    const doc = await tx.get(userRef);
    if (!doc.exists || doc.data()?.stripeSubscriptionId !== subscriptionId) return;
    tx.update(userRef, {
      subscriptionTier: 'free',
      subscriptionStatus: 'canceled',
      stripeSubscriptionId: null,
      subscriptionCredits: TIER_CONFIGS.free.monthlyCredits,
      creditTier: 'free',
      creditEpoch: (doc.data()?.creditEpoch ?? 0) + 1,
      currentPeriodEnd: admin.firestore.Timestamp.fromMillis(Date.now() + FREE_PERIOD_MS),
    });
  });
}

async function handleInvoicePaymentFailed(
  invoice: Stripe.Invoice
): Promise<void> {
  const subscriptionId = subscriptionIdOf(invoice.subscription);
  if (!subscriptionId) return;

  const user = await findUserForSubscription(customerIdOf(invoice.customer), subscriptionId);
  if (!user) return;

  console.error(
    `Invoice payment failed for user ${user.id} (invoice ${invoice.id})`
  );

  // Dunning ends in customer.subscription.updated/deleted, which adjust tier/credits.
  await user.ref.update({
    subscriptionStatus: 'past_due',
  });
}

async function handleInvoicePaymentSucceeded(
  invoice: Stripe.Invoice
): Promise<void> {
  const subscriptionId = subscriptionIdOf(invoice.subscription);
  if (!subscriptionId) return;

  const isCreate = invoice.billing_reason === 'subscription_create';
  const user = await findUserForSubscription(
    customerIdOf(invoice.customer),
    subscriptionId,
    isCreate
  );
  if (!user) return;

  const subscription = await retrieveSubscription(subscriptionId);
  if (!subscription) return;
  const priceId = subscription.items.data[0]?.price?.id;
  const tier = getTierFromPriceId(priceId);
  if (!tier) {
    console.error(`Skipping invoice processing for user ${user.id}: unrecognized price ID ${priceId}`);
    return;
  }

  if (isCreate || invoice.billing_reason === 'subscription_cycle') {
    await applyCreditChange(
      user.id,
      { type: 'subscription_credit', tier },
      `Monthly credits reset (${tier} plan)`,
      invoice.id
    );
  } else if (invoice.billing_reason === 'subscription_update') {
    await applyCreditChange(
      user.id,
      { type: 'plan_change', tier },
      `Plan changed to ${tier}`,
      invoice.id
    );
  }

  await user.ref.update({
    stripeSubscriptionId: subscriptionId,
    subscriptionStatus: subscription.status,
    ...(isLive(subscription.status) && {
      subscriptionTier: tier,
      currentPeriodEnd: periodEndTimestamp(subscription),
    }),
  });
}

/**
 * Find the user for a Stripe customer, but only if `subscriptionId` is that
 * user's current subscription (or, for a new subscription's first invoice,
 * the user has none yet).
 */
async function findUserForSubscription(
  customerId: string | null,
  subscriptionId: string,
  allowUnlinked = false
): Promise<FirebaseFirestore.QueryDocumentSnapshot | null> {
  if (!customerId) return null;
  const snapshot = await db
    .collection('users')
    .where('stripeCustomerId', '==', customerId)
    .limit(1)
    .get();

  if (snapshot.empty) {
    console.error(`No user found for Stripe customer: ${customerId}`);
    return null;
  }

  const user = snapshot.docs[0];
  const current = user.data().stripeSubscriptionId ?? null;
  if (current === subscriptionId || (allowUnlinked && current === null)) {
    return user;
  }
  console.warn(
    `Ignoring event for subscription ${subscriptionId}: user ${user.id} is on ${current}`
  );
  return null;
}
