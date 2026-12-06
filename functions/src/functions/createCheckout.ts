import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import Stripe from 'stripe';
import { TIER_CONFIGS, type SubscriptionTier } from '../config/tiers.js';
import { redirectOrigin } from '../config/origins.js';
import {
  getOrCreateCustomer,
  createSubscriptionCheckout,
  createPortalSession,
  changeSubscriptionPlan,
  retrieveSubscription,
} from '../services/stripe.js';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

export const createCheckout = onCall(
  { region: 'us-central1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }

    const { tier } = request.data as { tier: string };
    if (tier !== 'pro' && tier !== 'max') {
      throw new HttpsError(
        'invalid-argument',
        'Tier must be "pro" or "max"'
      );
    }

    const tierConfig = TIER_CONFIGS[tier as SubscriptionTier];
    if (!tierConfig.stripePriceId) {
      throw new HttpsError(
        'failed-precondition',
        'Stripe price not configured for this tier'
      );
    }

    const origin = redirectOrigin(request.rawRequest.headers.origin);
    const userDoc = await db.doc(`users/${request.auth.uid}`).get();
    const currentSubscriptionId = userDoc.data()?.stripeSubscriptionId;

    if (typeof currentSubscriptionId === 'string' && currentSubscriptionId) {
      const subscription = await retrieveSubscription(currentSubscriptionId);
      if (subscription?.status === 'active' || subscription?.status === 'trialing') {
        if (subscription.items.data[0]?.price?.id === tierConfig.stripePriceId) {
          throw new HttpsError('already-exists', 'You are already on this plan.');
        }
        try {
          await changeSubscriptionPlan(subscription, tierConfig.stripePriceId);
        } catch (err) {
          if (err instanceof Stripe.errors.StripeCardError) {
            throw new HttpsError(
              'failed-precondition',
              'The payment for the plan change failed. Update your card in billing settings.'
            );
          }
          throw err;
        }
        return { url: `${origin}/?checkout=success` };
      }
      if (
        subscription?.status === 'past_due' ||
        subscription?.status === 'unpaid' ||
        subscription?.status === 'incomplete'
      ) {
        const customerId =
          typeof subscription.customer === 'string'
            ? subscription.customer
            : subscription.customer.id;
        return { url: await createPortalSession(customerId, origin) };
      }
    }

    const customerId = await getOrCreateCustomer(
      request.auth.uid,
      request.auth.token.email || ''
    );

    const url = await createSubscriptionCheckout(
      customerId,
      tierConfig.stripePriceId,
      request.auth.uid,
      tier,
      `${origin}/?checkout=success`,
      `${origin}/?checkout=cancel`
    );
    if (!url) {
      throw new HttpsError(
        'already-exists',
        'Your payment for this plan is being processed. Refresh in a moment.'
      );
    }

    return { url };
  }
);
