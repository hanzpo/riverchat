import { useId, useRef, type ReactNode } from 'react';
import { X } from '@phosphor-icons/react';
import { useModalA11y } from '../hooks/useModalA11y';

interface DialogProps {
  title?: string;
  description?: ReactNode;
  label?: string;
  width: number;
  role?: 'dialog' | 'alertdialog';
  showClose?: boolean;
  className?: string;
  onClose?: () => void;
  children: ReactNode;
}

export default function Dialog({
  title,
  description,
  label,
  width,
  role = 'dialog',
  showClose = false,
  className = 'p-6',
  onClose,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useModalA11y(ref);

  return (
    <div
      className="modal-backdrop z-[200]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role={role}
        aria-modal="true"
        aria-label={title ? undefined : label}
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        className={`modal-content ${className}`}
        style={{ width }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && onClose) {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        {title && (
          <div className={`flex items-center justify-between gap-4 ${description ? 'mb-1' : 'mb-4'}`}>
            <h2 id={titleId} className="text-base font-semibold">
              {title}
            </h2>
            {showClose && onClose && (
              <button type="button" className="icon-btn -mr-1.5" aria-label="Close" onClick={onClose}>
                <X size={16} />
              </button>
            )}
          </div>
        )}
        {description && (
          <p
            id={descriptionId}
            className="text-[13px] leading-relaxed mb-5"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            {description}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
