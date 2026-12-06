import { useEffect, useRef } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';

interface EditResubmitModalProps {
  isOpen: boolean;
  modelValue: string;
  onUpdateModelValue: (value: string) => void;
  onConfirm?: () => void;
  onClose?: () => void;
}

export default function EditResubmitModal(props: EditResubmitModalProps) {
  if (!props.isOpen) return null;
  return <EditResubmitDialog {...props} />;
}

function EditResubmitDialog({
  modelValue,
  onUpdateModelValue,
  onConfirm,
  onClose,
}: EditResubmitModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useModalA11y(true, modalRef);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.selectionStart = el.value.length;
    el.selectionEnd = el.value.length;
  }, []);

  function submit() {
    if (modelValue.trim()) onConfirm?.();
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
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-resubmit-modal-title"
        aria-describedby="edit-resubmit-modal-description"
        className="modal-content w-[540px] p-6"
      >
        <h2 id="edit-resubmit-modal-title" className="text-base font-semibold mb-1">
          Edit and resend
        </h2>
        <p
          id="edit-resubmit-modal-description"
          className="text-[13px] mb-4"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          The edit goes into a new branch. The original stays as it is.
        </p>
        <textarea
          ref={textareaRef}
          value={modelValue}
          aria-label="Message"
          className="textarea-material"
          style={{ minHeight: 120, maxHeight: 300 }}
          onChange={(e) => onUpdateModelValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              submit();
            }
          }}
        ></textarea>
        <div className="flex justify-end gap-2 mt-5">
          <button type="button" className="btn-material" onClick={() => onClose?.()}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!modelValue.trim()}
            onClick={submit}
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
