import { useState } from 'react';
import { SignInError } from '../services/auth';
import { signInWithGoogle } from '../app/actions';
import Dialog from './Dialog';

type Step =
  | { kind: 'choose'; error: string | null }
  | { kind: 'conflict' }
  | { kind: 'busy'; from: 'choose' | 'conflict' };

interface AuthModalProps {
  isAnonymous: boolean;
  riverCount: number;
  onClose: () => void;
}

function GoogleLogo() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 18 18"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"
        fill="#4285F4"
      />
      <path
        d="M9.003 18c2.43 0 4.467-.806 5.956-2.184L12.05 13.56c-.806.54-1.836.86-3.047.86-2.344 0-4.328-1.584-5.036-3.711H.96v2.332C2.438 15.983 5.482 18 9.003 18z"
        fill="#34A853"
      />
      <path
        d="M3.964 10.712c-.18-.54-.282-1.117-.282-1.71 0-.593.102-1.17.282-1.71V4.96H.957C.347 6.175 0 7.55 0 9.002c0 1.452.348 2.827.957 4.042l3.007-2.332z"
        fill="#FBBC05"
      />
      <path
        d="M9.003 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.464.891 11.426 0 9.003 0 5.482 0 2.438 2.017.96 4.958L3.967 7.29c.708-2.127 2.692-3.71 5.036-3.71z"
        fill="#EA4335"
      />
    </svg>
  );
}

export default function AuthModal({ isAnonymous, riverCount, onClose }: AuthModalProps) {
  const [step, setStep] = useState<Step>({ kind: 'choose', error: null });
  const busy = step.kind === 'busy';
  const onConflict = step.kind === 'conflict' || (busy && step.from === 'conflict');

  async function signIn(useExistingAccount: boolean) {
    setStep({ kind: 'busy', from: useExistingAccount ? 'conflict' : 'choose' });
    try {
      await signInWithGoogle(useExistingAccount);
    } catch (error) {
      const kind = error instanceof SignInError ? error.kind : 'failed';
      if (kind === 'conflict') setStep({ kind: 'conflict' });
      else
        setStep({
          kind: 'choose',
          error: kind === 'cancelled' ? null : (error as Error).message || 'Sign-in failed.',
        });
    }
  }

  if (onConflict) {
    return (
      <Dialog
        title="You already have an account"
        description="Signing in opens that account. Chats from this session do not carry over."
        width={380}
        onClose={onClose}
      >
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className="btn-primary w-full"
            style={{ padding: '8px 12px' }}
            disabled={busy}
            onClick={() => void signIn(true)}
          >
            {busy ? 'Signing in' : 'Open that account'}
          </button>
          <button
            type="button"
            className="btn-ghost w-full"
            disabled={busy}
            onClick={() => setStep({ kind: 'choose', error: null })}
          >
            Use another Google account
          </button>
        </div>
      </Dialog>
    );
  }

  const description = !isAnonymous
    ? 'Pick up where you left off.'
    : riverCount > 0
      ? `Link Google to keep your ${riverCount} ${riverCount === 1 ? 'river' : 'rivers'} and credits on any device.`
      : 'Link Google to keep your chats and credits on any device.';

  return (
    <Dialog
      title={isAnonymous ? 'Keep your conversations' : 'Sign in'}
      description={description}
      width={380}
      onClose={onClose}
    >
      {step.kind === 'choose' && step.error && (
        <p
          role="alert"
          className="mb-4 rounded-lg px-3 py-2 text-[13px]"
          style={{ background: 'var(--color-error-bg)', color: 'var(--color-error)' }}
        >
          {step.error}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          className="btn-material w-full"
          style={{ padding: '8px 12px', gap: 10 }}
          disabled={busy}
          onClick={() => void signIn(false)}
        >
          <GoogleLogo />
          {busy ? 'Signing in' : 'Continue with Google'}
        </button>
        <button type="button" className="btn-ghost w-full" disabled={busy} onClick={onClose}>
          Not now
        </button>
      </div>
    </Dialog>
  );
}
