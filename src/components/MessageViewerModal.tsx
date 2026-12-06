import { useMemo } from 'react';
import { Copy, X } from '@phosphor-icons/react';
import type { MessageNode } from '../types';
import { renderMarkdown } from '../utils/chat';
import { copyMessage } from '../app/actions';
import Dialog from './Dialog';
import './MessageViewerModal.css';

interface MessageViewerModalProps {
  message: MessageNode;
  onClose: () => void;
}

export default function MessageViewerModal({ message, onClose }: MessageViewerModalProps) {
  const html = useMemo(() => renderMarkdown(message.content), [message.content]);
  const author = message.type === 'user' ? 'You' : (message.model?.name ?? 'Assistant');

  return (
    <Dialog
      label={author}
      width={760}
      className="max-h-[80vh] flex flex-col"
      onClose={onClose}
    >
      <div className="flex items-center justify-between gap-4 px-6 pt-5 pb-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold truncate">{author}</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
            {new Date(message.timestamp).toLocaleString()}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            className="btn-material"
            onClick={() => void copyMessage(message.content)}
          >
            <Copy size={14} />
            Copy
          </button>
          <button type="button" className="icon-btn -mr-1.5" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 pb-6">
        <div
          className="mv-markdown break-words leading-relaxed text-sm"
          dangerouslySetInnerHTML={{ __html: html }}
        />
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
    </Dialog>
  );
}
