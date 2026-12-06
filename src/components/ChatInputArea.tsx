import { useLayoutEffect, type KeyboardEvent, type MouseEvent, type RefObject } from 'react';
import { ArrowBendDownRight, X, Globe, Plus, ArrowsClockwise, ArrowUp } from '@phosphor-icons/react';
import type { MessageNode } from '../types';
import ModelDropdown from './ModelDropdown';
import './ChatInputArea.css';

export type ComposerMode = { kind: 'compose' } | { kind: 'resend'; message: MessageNode };

interface Props {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  mode: ComposerMode;
  value: string;
  onChange: (value: string) => void;
  compact: boolean;
  modelIds: string[];
  maxModels: number;
  webSearchOn: boolean;
  canUseWebSearch: boolean;
  isSending: boolean;
  quote: string | null;
  onWebSearchClick: (event: MouseEvent<HTMLButtonElement>) => void;
  onModelSelect: (index: number, modelId: string) => void;
  onAddModel: () => void;
  onRemoveModel: (index: number) => void;
  onSend: () => void;
  onResend: () => void;
  onClearQuote: () => void;
}

const MAX_INPUT_HEIGHT = 200;

export default function ChatInputArea(props: Props) {
  const { textareaRef, mode, value, modelIds, isSending, quote } = props;
  const multiple = modelIds.length > 1;

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, MAX_INPUT_HEIGHT)}px`;
  }, [value, mode.kind, textareaRef]);

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    props.onSend();
  }

  return (
    <div className={`composer${props.compact ? ' is-compact' : ''}`}>
      {mode.kind === 'resend' ? (
        <div className="composer-resend">{mode.message.content}</div>
      ) : (
        <>
          {quote && (
            <div className="composer-context">
              <ArrowBendDownRight size={14} className="shrink-0 mt-0.5" />
              <span className="composer-context-text">{quote}</span>
              <button
                className="icon-btn composer-context-clear"
                title="Remove selected text"
                aria-label="Remove selected text"
                onClick={props.onClearQuote}
              >
                <X size={12} />
              </button>
            </div>
          )}
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => props.onChange(e.target.value)}
            onKeyDown={onKeyDown}
            data-chat-input
            className="composer-input"
            placeholder={quote ? 'Ask about the selected text' : 'Message'}
            rows={1}
          />
        </>
      )}

      <div className="composer-bar">
        <button
          className={`icon-btn${props.webSearchOn ? ' is-on' : ''}`}
          aria-pressed={props.webSearchOn}
          aria-label="Web search"
          title={
            !props.canUseWebSearch
              ? 'Web search needs Pro'
              : props.webSearchOn
                ? 'Web search on'
                : 'Web search off'
          }
          onClick={props.onWebSearchClick}
        >
          <Globe size={16} />
        </button>

        <div className="composer-models">
          {modelIds.map((modelId, index) => (
            <div key={index} className="composer-model">
              <ModelDropdown selectedModelId={modelId} onSelect={(id) => props.onModelSelect(index, id)} />
              {multiple && (
                <button
                  className="composer-model-remove"
                  title="Remove model"
                  aria-label="Remove model"
                  onClick={() => props.onRemoveModel(index)}
                >
                  <X size={10} />
                </button>
              )}
            </div>
          ))}
          {modelIds.length < props.maxModels && (
            <button
              className="icon-btn composer-add"
              title="Compare with another model"
              aria-label="Compare with another model"
              onClick={props.onAddModel}
            >
              <Plus size={14} />
            </button>
          )}
        </div>

        {mode.kind === 'resend' ? (
          <button
            className="btn-primary composer-resend-btn"
            disabled={isSending}
            title={multiple ? `Send again to ${modelIds.length} models` : 'Send again'}
            onClick={props.onResend}
          >
            {isSending ? <span className="spinner spinner-light" /> : <ArrowsClockwise size={14} />}
            Send again
          </button>
        ) : (
          <button
            className="composer-send"
            aria-label="Send"
            disabled={!value.trim() || isSending}
            title={multiple ? `Send to ${modelIds.length} models` : 'Send'}
            onClick={props.onSend}
          >
            {isSending ? <span className="spinner spinner-light" /> : <ArrowUp size={16} weight="bold" />}
          </button>
        )}
      </div>
    </div>
  );
}
