import { useRef } from 'react';
import ChatHistory from './ChatHistory';
import { useModalA11y } from '../hooks/useModalA11y';

export default function ChatModal({ onClose }: { onClose: () => void }) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  useModalA11y(true, modalRef);

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Thread"
      className="fixed inset-0 z-[200] outline-none"
    >
      <ChatHistory layout="full" onClose={onClose} />
    </div>
  );
}
