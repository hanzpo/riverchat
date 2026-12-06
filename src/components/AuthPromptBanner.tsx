import { useState } from 'react';
import { X } from '@phosphor-icons/react';
import './AuthPromptBanner.css';

interface AuthPromptBannerProps {
  visible: boolean;
  message: string;
  onSignUp?: () => void;
}

export default function AuthPromptBanner({ visible, message, onSignUp }: AuthPromptBannerProps) {
  const [dismissed, setDismissed] = useState(false);

  if (!visible || dismissed) return null;

  return (
    <div
      role="status"
      className="apb-banner fixed bottom-4 left-1/2 -translate-x-1/2 z-[80] max-w-md"
    >
      <span className="text-[13px] flex-1">{message}</span>
      <button type="button" className="btn-primary shrink-0" onClick={() => onSignUp?.()}>
        Sign in
      </button>
      <button
        type="button"
        className="icon-btn shrink-0"
        style={{ width: 26, height: 26 }}
        aria-label="Dismiss"
        onClick={() => setDismissed(true)}
      >
        <X size={14} />
      </button>
    </div>
  );
}
