import { useRef, useState } from 'react';
import { AuthService } from '../services/auth';
import { FirestoreStorageService } from '../services/firestore-storage';
import { auth } from '../config/firebase';
import { useModalA11y } from '../hooks/useModalA11y';

interface AuthModalProps {
  isOpen: boolean;
  riverCount?: number;
  messageCount?: number;
  onClose?: () => void;
  onAuthenticated?: () => void;
}

export default function AuthModal(props: AuthModalProps) {
  if (!props.isOpen) return null;
  return <AuthDialog {...props} />;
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

function AuthDialog({ riverCount = 0, onClose, onAuthenticated }: AuthModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useModalA11y(true, modalRef);

  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showAccountConflict, setShowAccountConflict] = useState(false);
  const isAnonymous = auth.currentUser?.isAnonymous ?? false;

  let description = 'Pick up where you left off.';
  if (isAnonymous) {
    description =
      riverCount > 0
        ? `Link Google to keep your ${riverCount} conversation${riverCount === 1 ? '' : 's'} and credits on any device.`
        : 'Link Google to keep your chats and credits on any device.';
  }

  async function handleGoogleSignIn(forceSignIn = false) {
    if (isLoading) return;

    setErrorMessage('');
    if (!forceSignIn) setShowAccountConflict(false);
    setIsLoading(true);

    try {
      await AuthService.signInWithGoogle(forceSignIn);

      if (!forceSignIn) {
        try {
          await FirestoreStorageService.migrateLocalDataToFirestore();
        } catch (migrationError) {
          console.error('Migration error:', migrationError);
        }
      }

      onAuthenticated?.();
      onClose?.();
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code === 'auth/credential-already-in-use') {
        setShowAccountConflict(true);
      } else {
        const message = error instanceof Error ? error.message : 'An error occurred';
        const userClosedPopup =
          message.includes('cancelled') || message.includes('closed the popup');
        setErrorMessage(userClosedPopup ? '' : message);
      }
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div
      className="modal-backdrop z-[200]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        aria-describedby="auth-modal-description"
        className="modal-content w-[380px] p-6"
      >
        {showAccountConflict ? (
          <>
            <h2 id="auth-modal-title" className="text-base font-semibold mb-1">
              You already have an account
            </h2>
            <p
              id="auth-modal-description"
              className="text-[13px] mb-5"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              Signing in loads that account. Chats from this session won&apos;t carry over.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                className="btn-primary w-full"
                style={{ padding: '8px 12px' }}
                disabled={isLoading}
                onClick={() => handleGoogleSignIn(true)}
              >
                {isLoading ? 'Signing in...' : 'Sign in to existing account'}
              </button>
              <button
                type="button"
                className="btn-ghost w-full"
                disabled={isLoading}
                onClick={() => setShowAccountConflict(false)}
              >
                Use a different Google account
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="auth-modal-title" className="text-base font-semibold mb-1">
              {isAnonymous ? 'Keep your conversations' : 'Sign in'}
            </h2>
            <p
              id="auth-modal-description"
              className="text-[13px] mb-5"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {description}
            </p>

            {errorMessage && (
              <p
                role="alert"
                className="mb-4 rounded-lg px-3 py-2 text-[13px]"
                style={{ background: 'var(--color-error-bg)', color: 'var(--color-error)' }}
              >
                {errorMessage}
              </p>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                className="btn-material w-full"
                style={{ padding: '8px 12px', gap: 10 }}
                disabled={isLoading}
                onClick={() => handleGoogleSignIn()}
              >
                <GoogleLogo />
                {isLoading ? 'Signing in...' : 'Continue with Google'}
              </button>
              <button
                type="button"
                className="btn-ghost w-full"
                disabled={isLoading}
                onClick={() => onClose?.()}
              >
                {isAnonymous ? 'Not now' : 'Cancel'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
