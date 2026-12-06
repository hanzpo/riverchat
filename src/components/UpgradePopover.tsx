import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import './UpgradePopover.css';

interface UpgradePopoverProps {
  visible: boolean;
  position: { top: number; left: number };
  title: string;
  description: string;
  targetTier?: 'pro' | 'max';
  onClose?: () => void;
  onUpgrade?: (tier: 'pro' | 'max') => void;
}

const VIEWPORT_MARGIN = 8;

export default function UpgradePopover({
  visible,
  position,
  title,
  description,
  targetTier = 'pro',
  onClose,
  onUpgrade,
}: UpgradePopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const { top, left } = position;

  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!visible || !el) return;
    const { width, height } = el.getBoundingClientRect();
    const clampedTop = Math.max(
      VIEWPORT_MARGIN,
      Math.min(top, window.innerHeight - height - VIEWPORT_MARGIN)
    );
    const clampedLeft = Math.max(
      VIEWPORT_MARGIN,
      Math.min(left, window.innerWidth - width - VIEWPORT_MARGIN)
    );
    el.style.top = `${clampedTop}px`;
    el.style.left = `${clampedLeft}px`;
  }, [visible, top, left]);

  if (!visible) return null;

  return createPortal(
    <>
      <div className="fixed inset-0 z-[450]" onClick={() => onClose?.()} />
      <div
        ref={popoverRef}
        role="dialog"
        aria-label={title}
        className="up-popover fixed z-[450] w-[240px] p-3"
        style={{ top, left }}
      >
        <p className="text-[13px] font-medium mb-1">{title}</p>
        <p className="text-xs mb-3" style={{ color: 'var(--color-text-secondary)' }}>
          {description}
        </p>
        <button
          type="button"
          className="btn-primary w-full"
          onClick={() => onUpgrade?.(targetTier)}
        >
          Upgrade to {targetTier === 'max' ? 'Max' : 'Pro'} ·{' '}
          {targetTier === 'max' ? '$100' : '$20'}
          /mo
        </button>
      </div>
    </>,
    document.body
  );
}
