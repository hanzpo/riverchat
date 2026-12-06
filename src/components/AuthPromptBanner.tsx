import { X } from '@phosphor-icons/react';
import './AuthPromptBanner.css';

interface AuthPromptBannerProps {
  message: string;
  onSignIn: () => void;
  onDismiss: () => void;
}

export default function AuthPromptBanner({ message, onSignIn, onDismiss }: AuthPromptBannerProps) {
  return (
    <div role="status" className="apb-banner fixed bottom-4 left-1/2 -translate-x-1/2 z-[80] max-w-md">
      <span className="text-[13px] flex-1">{message}</span>
      <button type="button" className="btn-primary shrink-0" onClick={onSignIn}>
        Sign in
      </button>
      <button
        type="button"
        className="icon-btn shrink-0"
        style={{ width: 26, height: 26 }}
        aria-label="Dismiss"
        onClick={onDismiss}
      >
        <X size={14} />
      </button>
    </div>
  );
}
