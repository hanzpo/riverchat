import { useEffect, useRef, useState } from 'react';
import Dialog from './Dialog';

interface EditResubmitModalProps {
  initialContent: string;
  onConfirm: (content: string) => void;
  onClose: () => void;
}

export default function EditResubmitModal({
  initialContent,
  onConfirm,
  onClose,
}: EditResubmitModalProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [content, setContent] = useState(initialContent);
  const changed = !!content.trim() && content.trim() !== initialContent.trim();

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  function submit() {
    if (!changed) return;
    onConfirm(content);
    onClose();
  }

  return (
    <Dialog
      title="Edit and resend"
      description="The edit goes into a new branch. The original stays as it is."
      width={540}
      onClose={onClose}
    >
      <textarea
        ref={textareaRef}
        value={content}
        aria-label="Message"
        className="textarea-material"
        style={{ minHeight: 120, maxHeight: 300 }}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="flex justify-end gap-2 mt-5">
        <button type="button" className="btn-material" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn-primary" disabled={!changed} onClick={submit}>
          Send
        </button>
      </div>
    </Dialog>
  );
}
