import {
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signInAnonymously,
  linkWithPopup,
  type User,
  type OAuthCredential,
} from 'firebase/auth';
import { doc, setDoc, getDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { analytics } from '../lib/analytics';
import type { SubscriptionTier } from '../types';

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  subscriptionTier: SubscriptionTier;
  createdAt?: unknown;
}

export interface CachedUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  isAnonymous: boolean;
}

export type SignInErrorKind = 'cancelled' | 'conflict' | 'failed';

export class SignInError extends Error {
  readonly kind: SignInErrorKind;

  constructor(kind: SignInErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

const AUTH_CACHE_KEY = 'riverchat:user';
const CANCEL_CODES = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/user-cancelled',
]);

const ERROR_MESSAGES: Record<string, string> = {
  'auth/popup-blocked': 'The browser blocked the sign-in window. Allow pop-ups and try again.',
  'auth/network-request-failed': 'No connection. Check your network and try again.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
};

let pendingCredential: OAuthCredential | null = null;

function cacheUser(user: User | null) {
  if (!user) {
    localStorage.removeItem(AUTH_CACHE_KEY);
    return;
  }
  const cached: CachedUser = {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    isAnonymous: user.isAnonymous,
  };
  localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(cached));
}

async function getProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? (snap.data() as UserProfile) : null;
}

async function createProfile(user: User) {
  await setDoc(doc(db, 'users', user.uid), {
    uid: user.uid,
    email: user.email ?? '',
    displayName: user.displayName ?? '',
    createdAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
    subscriptionTier: 'free',
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    subscriptionCredits: 200,
    prepaidCredits: 0,
    creditEpoch: 0,
    currentPeriodStart: serverTimestamp(),
    currentPeriodEnd: Timestamp.fromMillis(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });
}

async function touchProfile(user: User) {
  const google = user.providerData.find((p) => p.providerId === 'google.com');
  await setDoc(
    doc(db, 'users', user.uid),
    {
      email: user.email || google?.email || '',
      displayName: user.displayName || google?.displayName || '',
      lastLoginAt: serverTimestamp(),
    },
    { merge: true }
  );
}

function toSignInError(error: unknown): SignInError {
  if (error instanceof SignInError) return error;
  const code = (error as { code?: string } | null)?.code ?? '';
  if (CANCEL_CODES.has(code)) return new SignInError('cancelled', '');
  return new SignInError('failed', ERROR_MESSAGES[code] ?? 'Sign-in failed. Try again.');
}

export const AuthService = {
  async signInWithGoogle(useExistingAccount = false): Promise<void> {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const current = auth.currentUser;

    try {
      let user: User;
      let linked = false;
      if (useExistingAccount && pendingCredential) {
        user = (await signInWithCredential(auth, pendingCredential)).user;
        pendingCredential = null;
      } else if (current?.isAnonymous) {
        try {
          user = (await linkWithPopup(current, provider)).user;
          linked = true;
        } catch (error) {
          if ((error as { code?: string }).code !== 'auth/credential-already-in-use') throw error;
          pendingCredential = GoogleAuthProvider.credentialFromError(error as never);
          throw new SignInError('conflict', 'This Google account already has a RiverChat account.');
        }
      } else {
        user = (await signInWithPopup(auth, provider)).user;
      }

      const existing = await getProfile(user.uid);
      if (existing) await touchProfile(user);
      else await createProfile(user);
      cacheUser(user);

      analytics.identify(user.uid, existing ?? undefined);
      analytics.capture('user_signed_in', {
        method: 'google',
        is_new_user: !existing,
        was_anonymous: linked || useExistingAccount,
      });
    } catch (error) {
      throw toSignInError(error);
    }
  },

  async ensureAnonymousSession(): Promise<void> {
    await auth.authStateReady();
    if (auth.currentUser) return;
    const { user } = await signInAnonymously(auth);
    if (!(await getProfile(user.uid))) await createProfile(user);
    cacheUser(user);
    analytics.identify(user.uid);
    analytics.capture('anonymous_user_created');
  },

  async logout(): Promise<void> {
    analytics.capture('user_signed_out');
    analytics.reset();
    cacheUser(null);
    await signOut(auth);
  },

  onAuthStateChanged(callback: (user: User | null) => void): () => void {
    return onAuthStateChanged(auth, (user) => {
      cacheUser(user);
      callback(user);
      if (user) {
        void getProfile(user.uid)
          .then((profile) => analytics.identify(user.uid, profile ?? undefined))
          .catch(() => undefined);
      }
    });
  },

  cachedUser(): CachedUser | null {
    try {
      const raw = localStorage.getItem(AUTH_CACHE_KEY);
      return raw ? (JSON.parse(raw) as CachedUser) : null;
    } catch {
      return null;
    }
  },

  async currentUser(): Promise<User | null> {
    await auth.authStateReady();
    return auth.currentUser;
  },
};
