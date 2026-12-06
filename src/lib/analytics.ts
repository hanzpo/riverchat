import posthog from 'posthog-js';
import type { UserProfile } from '../services/auth';

let isInitialized = false;

let errorListenersRegistered = false;
let onWindowError: ((event: ErrorEvent) => void) | null = null;
let onUnhandledRejection: ((event: PromiseRejectionEvent) => void) | null = null;

function registerErrorListeners() {
  if (errorListenersRegistered || typeof window === 'undefined') {
    return;
  }

  onWindowError = (event) => {
    captureException(event.error || new Error(event.message), {
      type: 'uncaught_error',
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    });
  };

  onUnhandledRejection = (event) => {
    captureException(event.reason, {
      type: 'unhandled_rejection',
    });
  };

  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
  errorListenersRegistered = true;
}

export function initPostHog() {
  if (isInitialized) {
    return;
  }

  const apiKey = import.meta.env.VITE_POSTHOG_KEY;
  const apiHost = import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com';

  if (!apiKey) {
    console.warn('PostHog API key not found. Analytics will not be initialized.');
    return;
  }

  posthog.init(apiKey, {
    api_host: apiHost,
    person_profiles: 'identified_only',
    capture_pageview: true,
    session_recording: {
      recordCrossOriginIframes: false,
      maskAllInputs: true,
      maskTextSelector: '[data-sensitive]',
    },
    autocapture: {
      dom_event_allowlist: ['click', 'change', 'submit'],
    },
    loaded: () => registerErrorListeners(),
  });

  isInitialized = true;
}

type Props = Record<string, unknown>;

export const analytics = {
  get posthog() {
    return isInitialized ? posthog : null;
  },
  identify(userId: string, userProfile?: UserProfile) {
    if (!isInitialized) return;
    const properties: Props = {};
    if (userProfile) {
      properties.email = userProfile.email;
      properties.subscription_tier = userProfile.subscriptionTier;
      properties.created_at = userProfile.createdAt;
    }
    posthog.identify(userId, properties);
  },
  reset() {
    if (isInitialized) posthog.reset();
  },
  capture(eventName: string, properties?: Props) {
    if (isInitialized) posthog.capture(eventName, properties);
  },
  setUserProperties(properties: Props) {
    if (isInitialized) posthog.setPersonProperties(properties);
  },
  getFeatureFlag(flagKey: string): string | boolean | undefined {
    return isInitialized ? posthog.getFeatureFlag(flagKey) : undefined;
  },
};

export type Analytics = typeof analytics;

export function captureException(error: unknown, context?: Props) {
  if (!isInitialized) return;

  const err = error as { message?: string; name?: string; stack?: string } | null;
  const errorProperties: Props = {
    $exception_message: err?.message || String(error),
    $exception_type: err?.name || 'Error',
    $exception_stack: err?.stack || '',
    ...context,
  };

  posthog.capture('$exception', errorProperties);
  console.error('[PostHog] Exception captured:', error);
}
