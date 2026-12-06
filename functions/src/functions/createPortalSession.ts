import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { redirectOrigin } from '../config/origins.js';
import * as admin from 'firebase-admin';
import { createPortalSession as createPortal } from '../services/stripe.js';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

export const createPortalSession = onCall(
  { region: 'us-central1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }

    const userDoc = await db.doc(`users/${request.auth.uid}`).get();
    const customerId = userDoc.data()?.stripeCustomerId;

    if (!customerId || customerId === '__creating__') {
      throw new HttpsError(
        'failed-precondition',
        'No billing account found. Please subscribe first.'
      );
    }

    const origin = redirectOrigin(request.rawRequest.headers.origin);
    const url = await createPortal(customerId, origin);

    return { url };
  }
);
