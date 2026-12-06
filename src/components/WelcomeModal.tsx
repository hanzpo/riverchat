import { useRef } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';

interface WelcomeModalProps {
  isOpen: boolean;
  canDismiss?: boolean;
  onClose?: () => void;
}

export default function WelcomeModal(props: WelcomeModalProps) {
  if (!props.isOpen) return null;
  return <WelcomeDialog {...props} />;
}

function WelcomeDialog({ canDismiss = false, onClose }: WelcomeModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useModalA11y(true, modalRef);

  return (
    <div
      className="modal-backdrop z-[200]"
      onClick={(e) => {
        if (e.target === e.currentTarget && canDismiss) onClose?.();
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-modal-title"
        className="modal-content w-[400px] p-6"
      >
        <h1 id="welcome-modal-title" className="text-base font-semibold mb-1">
          Your AI conversations, visualized
        </h1>
        <p className="text-[13px] mb-5" style={{ color: 'var(--color-text-secondary)' }}>
          Branch, compare and explore ideas across models. No sign-up needed.
        </p>

        <div className="card-material flex items-baseline justify-between px-4 py-3 mb-5">
          <span className="text-[13px]" style={{ color: 'var(--color-text-secondary)' }}>
            Free credits, refreshed monthly
          </span>
          <span className="text-base font-semibold tabular-nums">$2.00</span>
        </div>

        <button
          type="button"
          className="btn-primary w-full"
          style={{ padding: '8px 12px' }}
          onClick={() => onClose?.()}
        >
          Start chatting
        </button>
      </div>
    </div>
  );
}
