import { useRef, useState } from 'react';
import { WarningCircle, X } from '@phosphor-icons/react';
import { useModalA11y } from '../hooks/useModalA11y';
import './CreditWarningBanner.css';

interface CreditWarningBannerProps {
  isLow: boolean;
  isCritical: boolean;
  isZero: boolean;
  onUpgrade?: () => void;
  onUpgradeTo?: (tier: 'pro' | 'max') => void;
}

export default function CreditWarningBanner({
  isLow,
  isCritical,
  isZero,
  onUpgrade,
  onUpgradeTo,
}: CreditWarningBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  const [prevCritical, setPrevCritical] = useState(isCritical);
  const modalRef = useRef<HTMLDivElement>(null);
  useModalA11y(isZero, modalRef);

  if (isCritical !== prevCritical) {
    setPrevCritical(isCritical);
    if (isCritical) setDismissed(false);
  }

  const visible = isLow || isCritical;
  const message = isCritical ? 'Almost out of credits' : 'Credits running low';

  return (
    <>
      {visible && !dismissed && (
        <div
          role="status"
          className="cwb-banner fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] max-w-md"
        >
          <WarningCircle
            size={16}
            className="shrink-0"
            style={{ color: isCritical ? 'var(--color-error)' : 'var(--color-warning)' }}
          />
          <span className="text-[13px] flex-1">{message}</span>
          <button type="button" className="btn-primary shrink-0" onClick={() => onUpgrade?.()}>
            Upgrade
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
      )}

      {isZero && (
        <div className="modal-backdrop z-[150]">
          <div
            ref={modalRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="out-of-credits-title"
            className="modal-content w-[400px] p-6"
          >
            <h2 id="out-of-credits-title" className="text-base font-semibold mb-1">
              Out of credits
            </h2>
            <p className="text-[13px] mb-5" style={{ color: 'var(--color-text-secondary)' }}>
              Upgrade to keep chatting, or wait for your free credits to reset next month.
            </p>
            <div className="flex gap-2 justify-end">
              <button type="button" className="btn-material" onClick={() => onUpgradeTo?.('max')}>
                Max · $100/mo
              </button>
              <button type="button" className="btn-primary" onClick={() => onUpgradeTo?.('pro')}>
                Pro · $20/mo
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
