import { X } from '@phosphor-icons/react';
import './AuthPromptBanner.css';

interface AuthPromptBannerProps {
  onSignIn: () => void;
  onDismiss: () => void;
}

export default function AuthPromptBanner({ onSignIn, onDismiss }: AuthPromptBannerProps) {
  return (
    <div role="status" className="apb-banner absolute bottom-5 left-1/2 -translate-x-1/2 z-[80]">
      <span className="text-[13px] whitespace-nowrap">Sign in to keep your rivers</span>
      <button type="button" className="apb-signin" onClick={onSignIn}>
        Sign in
      </button>
      <button
        type="button"
        className="icon-btn"
        style={{ width: 24, height: 24 }}
        aria-label="Dismiss"
        onClick={onDismiss}
      >
        <X size={12} />
      </button>
    </div>
  );
}
