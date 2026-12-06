import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, X } from '@phosphor-icons/react';
import type { MessageNode } from '../types';
import { renderMarkdown } from '../utils/chat';
import { useModalA11y } from '../hooks/useModalA11y';
import { copyToClipboard } from '../lib/clipboard';
import './MessageViewerModal.css';

interface MessageViewerModalProps {
  isOpen: boolean;
  message: MessageNode | null;
  onClose?: () => void;
}

export default function MessageViewerModal({ isOpen, message, onClose }: MessageViewerModalProps) {
  if (!isOpen || !message) return null;
  return <MessageViewerDialog message={message} onClose={onClose} />;
}

function MessageViewerDialog({ message, onClose }: { message: MessageNode; onClose?: () => void }) {
  const modalRef = useRef<HTMLDivElement>(null);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copied, setCopied] = useState(false);
  useModalA11y(true, modalRef);

  useEffect(
    () => () => {
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    },
    []
  );

  const html = useMemo(() => renderMarkdown(message.content), [message.content]);
  const authorLabel = message.type === 'user' ? 'You' : (message.model?.name ?? 'Assistant');

  async function handleCopy() {
    if (!(await copyToClipboard(message.content))) return;
    setCopied(true);
    if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = setTimeout(() => {
      setCopied(false);
      copyTimeoutRef.current = null;
    }, 2000);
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
        aria-labelledby="message-viewer-title"
        className="modal-content w-[760px] max-h-[80vh] flex flex-col"
      >
        <div className="flex items-center justify-between gap-4 px-6 pt-5 pb-4">
          <div className="min-w-0">
            <h2 id="message-viewer-title" className="text-base font-semibold truncate">
              {authorLabel}
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
              {new Date(message.timestamp).toLocaleString()}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button type="button" className="btn-material" onClick={handleCopy}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              className="icon-btn -mr-1.5"
              aria-label="Close"
              onClick={() => onClose?.()}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 pb-6">
          <div
            className="mv-markdown break-words leading-relaxed text-sm"
            dangerouslySetInnerHTML={{ __html: html }}
          ></div>

          {message.state === 'error' && message.error && (
            <p
              role="alert"
              className="mt-4 rounded-lg px-3 py-2 text-[13px]"
              style={{ background: 'var(--color-error-bg)', color: 'var(--color-error)' }}
            >
              {message.error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
