import * as admin from 'firebase-admin';
import type { SubscriptionTier } from '../config/tiers.js';
import { TIER_CONFIGS } from '../config/tiers.js';
import {
  splitDeduction,
  computeReconciledBalances,
  planChangeSubCredits,
} from './creditMath.js';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

export interface UserBalance {
  subscriptionCredits: number; // cents
  prepaidCredits: number; // cents
  total: number; // cents
  tier: SubscriptionTier;
  currentPeriodEnd: admin.firestore.Timestamp | null;
}

export interface DeductionResult {
  subscriptionCredits: number;
  prepaidCredits: number;
  total: number;
}

/**
 * Check if a user document needs free-tier credit initialization.
 * A user is uninitialized if they have no currentPeriodEnd set
 * (meaning neither the reset job nor Stripe has ever provisioned them).
 */
function isUninitializedFreeUser(
  data: FirebaseFirestore.DocumentData
): boolean {
  return (
    !data.currentPeriodEnd &&
    (data.subscriptionTier ?? 'free') === 'free'
  );
}

/**
 * Check if a free-tier user's billing period has expired and credits
 * need to be reset. This catches the gap between period expiry and
 * the daily scheduled reset job.
 */
export function isExpiredFreeUser(
  data: FirebaseFirestore.DocumentData
): boolean {
  if ((data.subscriptionTier ?? 'free') !== 'free') return false;
  const periodEnd = data.currentPeriodEnd;
  if (!periodEnd) return false;
  const periodEndMs =
    typeof periodEnd.toMillis === 'function'
      ? periodEnd.toMillis()
      : periodEnd;
  return Date.now() > periodEndMs;
}

/**
 * Get a user's current balance from their profile.
 * If the user is an uninitialized or expired free-tier user, returns the
 * would-be provisioned balance without writing to Firestore. The actual
 * provisioning happens atomically inside reserveCredits() and the daily
 * reset job, avoiding race conditions with concurrent credit operations.
 */
export async function getBalance(uid: string): Promise<UserBalance> {
  const userRef = db.doc(`users/${uid}`);
  const doc = await userRef.get();
  if (!doc.exists) {
    throw new Error(`User ${uid} not found`);
  }
  const data = doc.data()!;

  if (isUninitializedFreeUser(data) || isExpiredFreeUser(data)) {
    const credits = TIER_CONFIGS.free.monthlyCredits;
    return {
      subscriptionCredits: credits,
      prepaidCredits: data.prepaidCredits ?? 0,
      total: credits + (data.prepaidCredits ?? 0),
      tier: 'free',
      currentPeriodEnd: data.currentPeriodEnd ?? null,
    };
  }

  const subCredits = data.subscriptionCredits ?? 0;
  const prepaidCredits = data.prepaidCredits ?? 0;
  return {
    subscriptionCredits: subCredits,
    prepaidCredits: prepaidCredits,
    total: subCredits + prepaidCredits,
    tier: data.subscriptionTier ?? 'free',
    currentPeriodEnd: data.currentPeriodEnd ?? null,
  };
}

export interface CreditReservation {
  uid: string;
  reservedCents: number;
  reservedFromSubscription: number;
  reservedFromPrepaid: number;
  creditEpoch: number;
  balanceAfter: DeductionResult;
}

/**
 * Atomically reserve credits before streaming begins. `plan` receives the
 * total available balance inside the transaction and returns how much to
 * reserve, or null if the user cannot afford the request.
 * Use reconcileReservation() after the stream completes to adjust.
 */
export async function reserveCredits<T extends { reserveCents: number }>(
  uid: string,
  plan: (availableCents: number) => T | null
): Promise<CreditReservation & { plan: T }> {
  const userRef = db.doc(`users/${uid}`);

  const result = await db.runTransaction(async (tx) => {
    const doc = await tx.get(userRef);
    if (!doc.exists) {
      throw new Error(`User ${uid} not found`);
    }

    const data = doc.data()!;
    let subCredits: number = data.subscriptionCredits ?? 0;
    const prepaidCredits: number = data.prepaidCredits ?? 0;
    let creditEpoch: number = data.creditEpoch ?? 0;
    const extraFields: Record<string, unknown> = {};

    if (isUninitializedFreeUser(data) || isExpiredFreeUser(data)) {
      subCredits = TIER_CONFIGS.free.monthlyCredits;
      creditEpoch += 1;
      extraFields.subscriptionTier = 'free';
      extraFields.creditTier = 'free';
      extraFields.currentPeriodEnd = admin.firestore.Timestamp.fromMillis(
        Date.now() + 30 * 24 * 60 * 60 * 1000
      );
      extraFields.creditEpoch = creditEpoch;

      const resetRef = db.collection(`users/${uid}/creditTransactions`).doc();
      tx.set(resetRef, {
        id: resetRef.id,
        userId: uid,
        amount: subCredits,
        type: 'subscription_credit',
        description: 'Monthly free credits reset',
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        balanceAfter: {
          subscription: subCredits,
          prepaid: prepaidCredits,
          total: subCredits + prepaidCredits,
        },
      });
    }

    const total = subCredits + prepaidCredits;
    const planned = total >= 1 ? plan(total) : null;
    if (!planned || planned.reserveCents > total) {
      throw new InsufficientBalanceError(total, planned?.reserveCents ?? 1);
    }

    const split = splitDeduction(subCredits, prepaidCredits, planned.reserveCents, false);

    tx.update(userRef, {
      subscriptionCredits: split.subCredits,
      prepaidCredits: split.prepaidCredits,
      ...extraFields,
    });

    return {
      planned,
      subDeduction: split.subDeduction,
      prepaidDeduction: split.prepaidDeduction,
      creditEpoch,
      balanceAfter: {
        subscriptionCredits: split.subCredits,
        prepaidCredits: split.prepaidCredits,
        total: split.subCredits + split.prepaidCredits,
      },
    };
  });

  return {
    uid,
    reservedCents: result.subDeduction + result.prepaidDeduction,
    reservedFromSubscription: result.subDeduction,
    reservedFromPrepaid: result.prepaidDeduction,
    creditEpoch: result.creditEpoch,
    balanceAfter: result.balanceAfter,
    plan: result.planned,
  };
}

/**
 * Reconcile a reservation after the actual cost is known.
 * - If actual < reserved: refund the difference to the original buckets.
 * - If actual > reserved: deduct the extra (allows overage).
 * - If actual == reserved: just write the audit record.
 */
export async function reconcileReservation(
  reservation: CreditReservation,
  actualCents: number,
  metadata: {
    modelId: string;
    promptTokens: number;
    completionTokens: number;
  }
): Promise<DeductionResult> {
  const { uid, reservedCents } = reservation;
  const diff = actualCents - reservedCents;
  const userRef = db.doc(`users/${uid}`);

  return db.runTransaction(async (tx) => {
    const doc = await tx.get(userRef);
    if (!doc.exists) {
      throw new Error(`User ${uid} not found`);
    }

    const data = doc.data()!;
    const currentEpoch: number = data.creditEpoch ?? 0;
    const epochChanged = currentEpoch !== reservation.creditEpoch;

    const { subCredits, prepaidCredits, droppedSubscriptionRefund } =
      computeReconciledBalances({
        subCredits: data.subscriptionCredits ?? 0,
        prepaidCredits: data.prepaidCredits ?? 0,
        diff,
        reservedFromPrepaid: reservation.reservedFromPrepaid,
        epochChanged,
      });

    tx.update(userRef, {
      subscriptionCredits: subCredits,
      prepaidCredits: prepaidCredits,
    });

    const effectiveCharge = actualCents + droppedSubscriptionRefund;
    const txRef = db.collection(`users/${uid}/creditTransactions`).doc();
    tx.set(txRef, {
      id: txRef.id,
      userId: uid,
      amount: -effectiveCharge,
      type: 'usage',
      description: `Chat completion: ${metadata.modelId}`,
      modelUsed: metadata.modelId,
      promptTokens: metadata.promptTokens,
      completionTokens: metadata.completionTokens,
      reservedCents,
      ...(droppedSubscriptionRefund > 0 && { droppedSubscriptionRefund }),
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      balanceAfter: {
        subscription: subCredits,
        prepaid: prepaidCredits,
        total: subCredits + prepaidCredits,
      },
    });

    return {
      subscriptionCredits: subCredits,
      prepaidCredits: prepaidCredits,
      total: subCredits + prepaidCredits,
    };
  });
}

/**
 * Refund a full reservation (e.g., when the stream fails before any tokens are produced).
 */
export async function refundReservation(
  reservation: CreditReservation
): Promise<void> {
  const { uid, reservedCents } = reservation;
  if (reservedCents <= 0) return;
  const userRef = db.doc(`users/${uid}`);

  await db.runTransaction(async (tx) => {
    const doc = await tx.get(userRef);
    if (!doc.exists) return;

    const data = doc.data()!;
    const subCredits: number = data.subscriptionCredits ?? 0;
    const prepaidCredits: number = data.prepaidCredits ?? 0;
    const currentEpoch: number = data.creditEpoch ?? 0;
    const epochChanged = currentEpoch !== reservation.creditEpoch;

    tx.update(userRef, {
      subscriptionCredits: subCredits + (epochChanged ? 0 : reservation.reservedFromSubscription),
      prepaidCredits: prepaidCredits + reservation.reservedFromPrepaid,
    });
  });
}

export class InsufficientBalanceError extends Error {
  balance: number;
  required: number;
  constructor(balance: number, required: number) {
    super('Insufficient credits');
    this.balance = balance;
    this.required = required;
  }
}

type CreditChange =
  | { type: 'subscription_credit'; tier: SubscriptionTier }
  | { type: 'plan_change'; tier: SubscriptionTier }
  | { type: 'topup'; amountCents: number; stripePaymentIntentId?: string };

/**
 * Apply a Stripe-driven credit change exactly once per idempotency key.
 * - subscription_credit: replace the subscription balance with the tier allowance.
 * - plan_change: shift the subscription balance by the allowance difference.
 * - topup: add to prepaid credits.
 */
export async function applyCreditChange(
  uid: string,
  change: CreditChange,
  description: string,
  idempotencyKey: string
): Promise<void> {
  const userRef = db.doc(`users/${uid}`);
  const idemRef = db.doc(`users/${uid}/creditIdempotency/${idempotencyKey}`);

  await db.runTransaction(async (tx) => {
    const idemDoc = await tx.get(idemRef);
    if (idemDoc.exists) return;

    const doc = await tx.get(userRef);
    if (!doc.exists) {
      throw new Error(`User ${uid} not found`);
    }

    const data = doc.data()!;
    let subCredits: number = data.subscriptionCredits ?? 0;
    let prepaidCredits: number = data.prepaidCredits ?? 0;
    const updateFields: Record<string, unknown> = {};
    let amount: number;

    if (change.type === 'topup') {
      amount = change.amountCents;
      prepaidCredits += amount;
    } else {
      const newAllowance = TIER_CONFIGS[change.tier].monthlyCredits;
      if (change.type === 'subscription_credit') {
        subCredits = newAllowance;
        amount = newAllowance;
      } else {
        const before = subCredits;
        const oldTier: SubscriptionTier =
          data.creditTier ?? data.subscriptionTier ?? 'free';
        subCredits = planChangeSubCredits(
          subCredits,
          TIER_CONFIGS[oldTier].monthlyCredits,
          newAllowance
        );
        amount = subCredits - before;
      }
      updateFields.creditTier = change.tier;
      updateFields.creditEpoch = (data.creditEpoch ?? 0) + 1;
    }

    tx.update(userRef, {
      subscriptionCredits: subCredits,
      prepaidCredits: prepaidCredits,
      ...updateFields,
    });

    const txRef = db.collection(`users/${uid}/creditTransactions`).doc();
    tx.set(txRef, {
      id: txRef.id,
      userId: uid,
      amount,
      type: change.type,
      description,
      idempotencyKey,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      balanceAfter: {
        subscription: subCredits,
        prepaid: prepaidCredits,
        total: subCredits + prepaidCredits,
      },
      ...(change.type === 'topup' &&
        change.stripePaymentIntentId && {
          stripePaymentIntentId: change.stripePaymentIntentId,
        }),
    });

    tx.set(idemRef, {
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      transactionId: txRef.id,
    });
  });
}
