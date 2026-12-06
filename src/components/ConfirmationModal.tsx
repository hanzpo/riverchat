import { useRef } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';

interface ConfirmationModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  isDangerous?: boolean;
  onConfirm?: () => void;
  onClose?: () => void;
}

export default function ConfirmationModal(props: ConfirmationModalProps) {
  if (!props.isOpen) return null;
  return <ConfirmationDialog {...props} />;
}

function ConfirmationDialog({
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isDangerous = false,
  onConfirm,
  onClose,
}: ConfirmationModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useModalA11y(true, modalRef);

  function handleConfirm() {
    onConfirm?.();
    onClose?.();
  }

  return (
    <div
      className="modal-backdrop z-[200]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirmation-modal-title"
        aria-describedby="confirmation-modal-message"
        className="modal-content w-[420px] p-6"
      >
        <h2 id="confirmation-modal-title" className="text-base font-semibold mb-1">
          {title}
        </h2>
        <p
          id="confirmation-modal-message"
          className="text-[13px] leading-relaxed mb-5"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          {message}
        </p>

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-material" onClick={() => onClose?.()}>
            {cancelText}
          </button>
          <button
            type="button"
            className={isDangerous ? 'btn-danger' : 'btn-primary'}
            onClick={handleConfirm}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
