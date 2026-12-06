import { useEffect, useRef, useState } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';

interface CreateRiverModalProps {
  isOpen: boolean;
  onCreate?: (name: string) => void;
  onClose?: () => void;
}

export default function CreateRiverModal(props: CreateRiverModalProps) {
  if (!props.isOpen) return null;
  return <CreateRiverDialog {...props} />;
}

function CreateRiverDialog({ onCreate, onClose }: CreateRiverModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [riverName, setRiverName] = useState('');
  useModalA11y(true, modalRef);

  useEffect(() => {
    nameInputRef.current?.focus();
  }, []);

  function handleCreate() {
    const trimmed = riverName.trim();
    if (trimmed) {
      onCreate?.(trimmed);
      onClose?.();
    }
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
        aria-labelledby="create-river-modal-title"
        className="modal-content w-[420px] p-6"
      >
        <h2 id="create-river-modal-title" className="text-base font-semibold mb-4">
          New river
        </h2>

        <input
          ref={nameInputRef}
          value={riverName}
          type="text"
          placeholder="Name"
          aria-label="River name"
          className="input-material mb-5"
          onChange={(e) => setRiverName(e.target.value)}
          onKeyUp={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleCreate();
          }}
        />

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-material" onClick={() => onClose?.()}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!riverName.trim()}
            onClick={handleCreate}
          >
            Create river
          </button>
        </div>
      </div>
    </div>
  );
}
