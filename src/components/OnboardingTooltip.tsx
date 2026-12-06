import { createPortal } from 'react-dom';
import { X } from '@phosphor-icons/react';
import type { TourTip } from '../stores/ui';
import './OnboardingTooltip.css';

interface OnboardingTooltipProps {
  visible: boolean;
  tip: TourTip | null;
  onDismiss?: (tipId: string) => void;
  onDismissAll?: () => void;
}

export default function OnboardingTooltip({
  visible,
  tip,
  onDismiss,
  onDismissAll,
}: OnboardingTooltipProps) {
  if (!visible || !tip) return null;

  return createPortal(
    <div role="status" className="ot-tip fixed z-[500] max-w-xs">
      <div className="flex items-start gap-2">
        <p className="flex-1 text-[13px] leading-relaxed pt-0.5">{tip.message}</p>
        <button
          type="button"
          className="icon-btn shrink-0 -mt-0.5 -mr-1"
          style={{ width: 24, height: 24 }}
          aria-label="Dismiss tip"
          onClick={() => onDismiss?.(tip.id)}
        >
          <X size={14} />
        </button>
      </div>
      <button type="button" className="ot-link" onClick={() => onDismissAll?.()}>
        Don&apos;t show tips
      </button>
    </div>,
    document.body
  );
}
