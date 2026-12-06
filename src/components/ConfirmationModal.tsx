import Dialog from './Dialog';

interface ConfirmationModalProps {
  title: string;
  message: string;
  confirmText?: string;
  onConfirm: () => void;
  onClose: () => void;
}

export default function ConfirmationModal({
  title,
  message,
  confirmText = 'Delete',
  onConfirm,
  onClose,
}: ConfirmationModalProps) {
  return (
    <Dialog title={title} description={message} width={420} role="alertdialog" onClose={onClose}>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-material" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmText}
        </button>
      </div>
    </Dialog>
  );
}
