import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUp } from '@phosphor-icons/react';
import { useModalA11y } from '../hooks/useModalA11y';

interface OnboardingModalProps {
  isOpen: boolean;
  canDismiss?: boolean;
  onSendFirstMessage?: (content: string) => void;
  onSkip?: () => void;
}

export default function OnboardingModal(props: OnboardingModalProps) {
  if (!props.isOpen) return null;
  return <OnboardingDialog {...props} />;
}

function RiverIllustration() {
  return (
    <svg
      className="mx-auto mb-5"
      width="220"
      height="120"
      viewBox="0 0 220 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <g stroke="var(--color-border-strong)" strokeWidth="1.5">
        <path d="M110,26 C110,42 57,42 57,50" />
        <path d="M110,26 C110,42 163,42 163,50" />
        <path d="M57,72 C57,86 29,86 29,94" />
        <path d="M57,72 C57,86 85,86 85,94" />
      </g>
      <g transform="translate(92,4)">
        <rect
          width="36"
          height="22"
          rx="6"
          fill="var(--color-primary-muted)"
          stroke="var(--color-primary)"
          strokeWidth="1.5"
        />
        <rect x="7" y="7" width="22" height="2.5" rx="1.25" fill="#fff" opacity="0.55" />
        <rect x="7" y="12.5" width="14" height="2.5" rx="1.25" fill="#fff" opacity="0.3" />
      </g>
      <g transform="translate(39,50)">
        <rect
          width="36"
          height="22"
          rx="6"
          fill="var(--color-background-tertiary)"
          stroke="var(--color-border-strong)"
          strokeWidth="1.5"
        />
        <rect x="7" y="7" width="22" height="2.5" rx="1.25" fill="#fff" opacity="0.45" />
        <rect x="7" y="12.5" width="16" height="2.5" rx="1.25" fill="#fff" opacity="0.25" />
      </g>
      <g transform="translate(145,50)">
        <rect
          width="36"
          height="22"
          rx="6"
          fill="var(--color-background-tertiary)"
          stroke="var(--color-text-secondary)"
          strokeWidth="1.5"
        />
        <rect x="7" y="7" width="22" height="2.5" rx="1.25" fill="#fff" opacity="0.45" />
        <rect x="7" y="12.5" width="16" height="2.5" rx="1.25" fill="#fff" opacity="0.25" />
      </g>
      <g opacity="0.7">
        <g transform="translate(13,94)">
          <rect
            width="32"
            height="20"
            rx="5.5"
            fill="var(--color-background-tertiary)"
            stroke="var(--color-border-strong)"
            strokeWidth="1.25"
          />
          <rect x="6" y="6" width="20" height="2.25" rx="1.1" fill="#fff" opacity="0.35" />
          <rect x="6" y="11" width="13" height="2.25" rx="1.1" fill="#fff" opacity="0.2" />
        </g>
        <g transform="translate(69,94)">
          <rect
            width="32"
            height="20"
            rx="5.5"
            fill="var(--color-primary-muted)"
            stroke="var(--color-primary)"
            strokeWidth="1.25"
          />
          <rect x="6" y="6" width="20" height="2.25" rx="1.1" fill="#fff" opacity="0.35" />
          <rect x="6" y="11" width="13" height="2.25" rx="1.1" fill="#fff" opacity="0.2" />
        </g>
      </g>
    </svg>
  );
}

function OnboardingDialog({
  canDismiss = false,
  onSendFirstMessage,
  onSkip,
}: OnboardingModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [message, setMessage] = useState('');
  useModalA11y(true, modalRef);

  useEffect(() => {
    const frame = requestAnimationFrame(() => textareaRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  function handleSend() {
    const trimmed = message.trim();
    if (trimmed) onSendFirstMessage?.(trimmed);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      handleSend();
    }
  }

  return (
    <div
      className="modal-backdrop z-[200]"
      onClick={(e) => {
        if (e.target === e.currentTarget && canDismiss) onSkip?.();
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-modal-title"
        className="modal-content w-[460px] p-6"
      >
        <RiverIllustration />

        <h1 id="onboarding-modal-title" className="text-base font-semibold text-center mb-1">
          AI conversations that branch and compare
        </h1>
        <p
          className="text-[13px] text-center mb-6"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Send one prompt to several models, then branch any reply to explore it.
        </p>

        <label htmlFor="onboarding-first-message" className="block text-[13px] font-medium mb-2">
          Try it now
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id="onboarding-first-message"
            ref={textareaRef}
            value={message}
            className="textarea-material flex-1"
            placeholder="Ask anything"
            rows={2}
            style={{ resize: 'none', minHeight: 60, maxHeight: 120 }}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyDown}
          ></textarea>
          <button
            type="button"
            className="btn-primary shrink-0"
            style={{ width: 36, height: 36, padding: 0 }}
            aria-label="Send"
            disabled={!message.trim()}
            onClick={handleSend}
          >
            <ArrowUp size={16} weight="bold" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <p className="text-xs" style={{ color: 'var(--color-text-tertiary)' }}>
            $2.00 free credits included
          </p>
          <button type="button" className="btn-ghost -mr-2.5" onClick={() => onSkip?.()}>
            Skip
          </button>
        </div>
      </div>
    </div>
  );
}
