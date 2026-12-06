import { useState } from 'react';
import { WarningCircle, X } from '@phosphor-icons/react';
import type { CreditLevel, PaidTier } from '../stores/subscription';
import { planLabel } from '../stores/subscription';
import Dialog from './Dialog';
import './CreditWarningBanner.css';

interface CreditWarningBannerProps {
  level: CreditLevel;
  onUpgrade: (tier: PaidTier) => void;
}

export default function CreditWarningBanner({ level, onUpgrade }: CreditWarningBannerProps) {
  const [dismissed, setDismissed] = useState<CreditLevel | null>(null);
  if (level === 'ok' || dismissed === level) return null;

  if (level === 'empty') {
    return (
      <Dialog
        title="Out of credits"
        description="Upgrade to keep chatting, or wait for your free credits to reset next month."
        width={400}
        onClose={() => setDismissed(level)}
      >
        <div className="flex gap-2 justify-end">
          <button type="button" className="btn-ghost mr-auto" onClick={() => setDismissed(level)}>
            Not now
          </button>
          <button type="button" className="btn-material" onClick={() => onUpgrade('max')}>
            {planLabel('max')}
          </button>
          <button type="button" className="btn-primary" onClick={() => onUpgrade('pro')}>
            {planLabel('pro')}
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    <div role="status" className="cwb-banner fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] max-w-md">
      <WarningCircle
        size={16}
        className="shrink-0"
        style={{ color: level === 'critical' ? 'var(--color-error)' : 'var(--color-warning)' }}
      />
      <span className="text-[13px] flex-1">
        {level === 'critical' ? 'Almost out of credits' : 'Credits running low'}
      </span>
      <button type="button" className="btn-primary shrink-0" onClick={() => onUpgrade('pro')}>
        Upgrade
      </button>
      <button
        type="button"
        className="icon-btn shrink-0"
        style={{ width: 26, height: 26 }}
        aria-label="Dismiss"
        onClick={() => setDismissed(level)}
      >
        <X size={14} />
      </button>
    </div>
  );
}
