import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { planLabel, type PaidTier } from '../stores/subscription';
import './UpgradePopover.css';

export interface UpgradeOffer {
  position: { top: number; left: number };
  title: string;
  description: string;
  tier: PaidTier;
}

interface UpgradePopoverProps {
  offer: UpgradeOffer;
  onClose: () => void;
  onUpgrade: (tier: PaidTier) => void;
}

const VIEWPORT_MARGIN = 8;

export default function UpgradePopover({ offer, onClose, onUpgrade }: UpgradePopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const { top, left } = offer.position;

  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    el.style.top = `${Math.max(VIEWPORT_MARGIN, Math.min(top, window.innerHeight - height - VIEWPORT_MARGIN))}px`;
    el.style.left = `${Math.max(VIEWPORT_MARGIN, Math.min(left, window.innerWidth - width - VIEWPORT_MARGIN))}px`;
  }, [top, left]);

  return createPortal(
    <>
      <div className="fixed inset-0 z-[450]" onClick={onClose} />
      <div
        ref={popoverRef}
        role="dialog"
        aria-label={offer.title}
        className="up-popover fixed z-[450] w-[240px] p-3"
        style={{ top, left }}
      >
        <p className="text-[13px] font-medium mb-1">{offer.title}</p>
        <p className="text-xs mb-3" style={{ color: 'var(--color-text-secondary)' }}>
          {offer.description}
        </p>
        <button
          type="button"
          className="btn-primary w-full"
          onClick={() => {
            onClose();
            onUpgrade(offer.tier);
          }}
        >
          Upgrade to {planLabel(offer.tier)}
        </button>
      </div>
    </>,
    document.body
  );
}
