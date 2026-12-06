import type { KeyboardEvent, MouseEvent, Ref } from 'react';
import { ArrowBendDownRight, X, Globe, Plus, ArrowsClockwise, ArrowUp } from '@phosphor-icons/react';
import type { MessageNode, LLMModel } from '../types';
import ModelDropdown from './ModelDropdown';
import './ChatInputArea.css';

interface Props {
  textareaRef: Ref<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
  resendMode: boolean;
  selectedUserMessage: MessageNode | null;
  selectedModelIds: string[];
  availableModels: LLMModel[];
  maxModelsPerPrompt: number;
  webSearchEnabled: boolean;
  canEnableWebSearch: boolean;
  canSend: boolean;
  isSending: boolean;
  branchContextText: string;
  onWebSearchClick: (event: MouseEvent<HTMLButtonElement>) => void;
  onModelSelect: (index: number, modelId: string) => void;
  onAddModel: () => void;
  onRemoveModel: (index: number) => void;
  onSend: () => void;
  onResend: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onClearBranchContext: () => void;
}

export default function ChatInputArea({ textareaRef, ...props }: Props) {
  const {
    selectedModelIds,
    webSearchEnabled,
    canEnableWebSearch,
    isSending,
    resendMode,
    selectedUserMessage,
    branchContextText,
  } = props;
  const webSearchOn = webSearchEnabled && canEnableWebSearch;
  const showResend = resendMode && !!selectedUserMessage;

  return (
    <div className={`composer${props.compact ? ' is-compact' : ''}`}>
      {showResend ? (
        <div className="composer-resend">{selectedUserMessage.content}</div>
      ) : (
        <>
          {branchContextText && (
            <div className="composer-context">
              <ArrowBendDownRight size={14} className="shrink-0 mt-0.5" />
              <span className="composer-context-text">{branchContextText}</span>
              <button
                className="icon-btn composer-context-clear"
                title="Remove selected text"
                onClick={props.onClearBranchContext}
              >
                <X size={12} />
              </button>
            </div>
          )}
          <textarea
            ref={textareaRef}
            value={props.value}
            onChange={(e) => props.onChange(e.target.value)}
            onKeyDown={props.onKeyDown}
            data-chat-input
            className="composer-input"
            placeholder={branchContextText ? 'Ask about the selected text' : 'Message'}
            rows={1}
          />
        </>
      )}

      <div className="composer-bar">
        <button
          className={`icon-btn${webSearchOn ? ' is-on' : ''}`}
          aria-pressed={webSearchOn}
          title={
            canEnableWebSearch
              ? webSearchEnabled
                ? 'Web search on'
                : 'Web search off'
              : 'Web search needs Pro'
          }
          onClick={props.onWebSearchClick}
        >
          <Globe size={16} />
        </button>

        <div className="composer-models">
          {selectedModelIds.map((modelId, index) => (
            <div key={index} className="composer-model">
              <ModelDropdown
                selectedModelId={modelId}
                availableModels={props.availableModels}
                onSelect={(id: string) => props.onModelSelect(index, id)}
              />
              {selectedModelIds.length > 1 && (
                <button
                  className="composer-model-remove"
                  title="Remove model"
                  onClick={() => props.onRemoveModel(index)}
                >
                  <X size={10} />
                </button>
              )}
            </div>
          ))}
          {selectedModelIds.length < props.maxModelsPerPrompt && (
            <button
              className="icon-btn composer-add"
              title="Compare with another model"
              onClick={props.onAddModel}
            >
              <Plus size={14} />
            </button>
          )}
        </div>

        {showResend ? (
          <button
            className="btn-primary composer-resend-btn"
            disabled={selectedModelIds.length === 0 || isSending}
            title={
              selectedModelIds.length > 1
                ? `Send again to ${selectedModelIds.length} models`
                : 'Send again'
            }
            onClick={props.onResend}
          >
            {isSending ? (
              <span className="spinner spinner-light" />
            ) : (
              <ArrowsClockwise size={14} />
            )}
            Send again
          </button>
        ) : (
          <button
            className="composer-send"
            disabled={
              !props.value.trim() || !props.canSend || selectedModelIds.length === 0 || isSending
            }
            title={
              selectedModelIds.length > 1 ? `Send to ${selectedModelIds.length} models` : 'Send'
            }
            onClick={props.onSend}
          >
            {isSending ? (
              <span className="spinner spinner-light" />
            ) : (
              <ArrowUp size={16} weight="bold" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}
