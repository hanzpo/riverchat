import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  GitBranch,
  WarningCircle,
  ArrowsOut,
  ArrowLeft,
  ArrowBendDownRight,
  Plus,
  X,
} from '@phosphor-icons/react';
import type { MessageNode } from '../types';
import { renderMarkdown } from '../utils/chat';
import { MODELS, resolveModelIds } from '../config/models';
import { useRiverStore, pathToNode, focusedNodeId } from '../stores/river';
import {
  useSubscriptionStore,
  canAccessModel,
  maxModelsPerPrompt,
  webSearchAllowed,
} from '../stores/subscription';
import { useUIStore } from '../stores/ui';
import { analytics } from '../lib/analytics';
import {
  sendMessage,
  resend,
  branchFromSelection,
  setChatModels,
  continueReply,
  upgrade,
  selectedModels,
} from '../app/actions';
import TextHighlightPopover from './TextHighlightPopover';
import UpgradePopover, { type UpgradeOffer } from './UpgradePopover';
import ChatInputArea, { type ComposerMode } from './ChatInputArea';
import './ChatHistory.css';

const MULTI_MODEL_KEY = 'riverchat:multiModelPromptDismissed';
const UPGRADE_NUDGE_KEY = 'riverchat:upgradeNudgeDismissed';

function usePersistentFlag(key: string): [boolean, () => void] {
  const [value, setValue] = useState(() => localStorage.getItem(key) === 'true');
  const set = useCallback(() => {
    localStorage.setItem(key, 'true');
    setValue(true);
  }, [key]);
  return [value, set];
}

const MarkdownBody = memo(function MarkdownBody({ content }: { content: string }) {
  return <div dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }} />;
});

interface Props {
  layout: 'panel' | 'full';
  onClose: () => void;
  onPopOut?: () => void;
}

interface Quote {
  text: string;
  sourceNodeId: string;
}

type Highlight = Quote & { position: { x: number; y: number } };

export default function ChatHistory({ layout, onClose, onPopOut }: Props) {
  const nodes = useRiverStore((s) => s.currentRiver?.nodes);
  const focus = useRiverStore((s) => s.focus);
  const selectedModelIds = useRiverStore((s) => s.settings.selectedModelIds);
  const isSending = useUIStore((s) => s.isSendingMessage);
  const signedIn = useUIStore((s) => !!s.currentUser);
  const tier = useSubscriptionStore((s) => s.tier);

  const path = useMemo(() => pathToNode(nodes, focusedNodeId(focus)), [nodes, focus]);
  const isNewThread = focus.kind === 'new-thread' || path.length === 0;
  const hasNodes = Object.keys(nodes ?? {}).length > 0;
  const tail = path.at(-1);
  const maxModels = maxModelsPerPrompt(tier);

  const branchCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const node of Object.values(nodes ?? {})) {
      const source = node.branchMetadata?.sourceNodeId;
      if (source) counts[source] = (counts[source] ?? 0) + 1;
    }
    return counts;
  }, [nodes]);

  const modelIds = useMemo(() => {
    const valid = resolveModelIds(selectedModelIds);
    return (valid.length > 0 ? valid : selectedModels()).map((m) => m.id);
  }, [selectedModelIds]);

  const mode: ComposerMode =
    tail?.type === 'user' && !isNewThread ? { kind: 'resend', message: tail } : { kind: 'compose' };

  const [inputText, setInputText] = useState('');
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [webSearchOffer, setWebSearchOffer] = useState<UpgradeOffer | null>(null);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [multiModelDismissed, dismissMultiModel] = usePersistentFlag(MULTI_MODEL_KEY);
  const [upgradeNudgeDismissed, dismissUpgradeNudge] = usePersistentFlag(UPGRADE_NUDGE_KEY);

  const [prevTailId, setPrevTailId] = useState(tail?.id);
  if (prevTailId !== tail?.id) {
    setPrevTailId(tail?.id);
    setQuote(null);
    setHighlight(null);
  }

  const messagesRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const stickToBottomRef = useRef(true);
  const lastTailIdRef = useRef<string | undefined>(undefined);

  const canUseWebSearch = signedIn && webSearchAllowed(tier);
  const webSearchOn = webSearchEnabled && canUseWebSearch;
  const completedReplies = path.filter((m) => m.type === 'ai' && m.state === 'complete').length;

  const showMultiModelPrompt =
    !multiModelDismissed && completedReplies > 0 && modelIds.length === 1 && maxModels > 1;
  const showUpgradeNudge =
    !upgradeNudgeDismissed && !showMultiModelPrompt && tier === 'free' && completedReplies >= 2;

  useLayoutEffect(() => {
    const tailChanged = tail?.id !== lastTailIdRef.current;
    lastTailIdRef.current = tail?.id;
    if (!tailChanged && !stickToBottomRef.current) return;
    const frame = requestAnimationFrame(() => {
      const el = messagesRef.current;
      if (el) el.scrollTop = el.scrollHeight;
      stickToBottomRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [path, tail?.id]);

  const composing = mode.kind === 'compose';
  useEffect(() => {
    if (!composing) return;
    const frame = requestAnimationFrame(() => {
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && messagesRef.current?.contains(selection.anchorNode)) {
        return;
      }
      textareaRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [composing, focus]);

  useEffect(() => {
    if (!highlight) return;
    const onMouseDown = (event: globalThis.MouseEvent) => {
      if (!(event.target as HTMLElement).closest('.text-highlight-popover')) setHighlight(null);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [highlight]);

  function onMessagesScroll() {
    const el = messagesRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  function selectModel(index: number, modelId: string) {
    if (modelIds.some((id, i) => id === modelId && i !== index)) return;
    setChatModels(modelIds.map((id, i) => (i === index ? modelId : id)));
  }

  function addModel() {
    if (modelIds.length >= maxModels) return;
    const next = MODELS.find((m) => !modelIds.includes(m.id) && canAccessModel(tier, m));
    if (next) setChatModels([...modelIds, next.id]);
  }

  function removeModel(index: number) {
    if (modelIds.length > 1) setChatModels(modelIds.filter((_, i) => i !== index));
  }

  function toggleWebSearch(event: MouseEvent<HTMLButtonElement>) {
    if (canUseWebSearch) {
      setWebSearchEnabled((on) => !on);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setWebSearchOffer({
      position: { top: rect.bottom + 4, left: rect.left },
      title: 'Web search',
      description: 'Let models search the web for current information.',
      tier: 'pro',
    });
  }

  function send() {
    const content = inputText.trim();
    const models = resolveModelIds(modelIds);
    if (!content || models.length === 0 || isSending) return;
    if (quote) {
      void branchFromSelection(quote.sourceNodeId, quote.text, content, models, webSearchOn);
      setQuote(null);
    } else {
      void sendMessage(content, models, webSearchOn);
    }
    setInputText('');
  }

  function sendAgain() {
    if (mode.kind !== 'resend' || isSending) return;
    void resend(mode.message.id, resolveModelIds(modelIds), webSearchOn);
  }

  function onTextSelected(nodeId: string) {
    requestAnimationFrame(() => {
      const selection = window.getSelection();
      const text = selection?.toString().trim();
      if (!selection || !text || selection.rangeCount === 0) return;
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      setHighlight({ text, sourceNodeId: nodeId, position: { x: rect.left, y: rect.top } });
    });
  }

  function quoteHighlight() {
    if (!highlight) return;
    setQuote({ text: highlight.text, sourceNodeId: highlight.sourceNodeId });
    setHighlight(null);
    window.getSelection()?.removeAllRanges();
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  return (
    <div className={`chat chat-${layout}`}>
      {highlight &&
        createPortal(
          <TextHighlightPopover position={highlight.position} onBranch={quoteHighlight} />,
          document.body
        )}

      <header className="chat-header">
        {layout === 'full' ? (
          <button className="btn-ghost" onClick={onClose}>
            <ArrowLeft size={14} />
            Back to graph
          </button>
        ) : (
          <h2 className="chat-title">{isNewThread ? 'New thread' : 'Thread'}</h2>
        )}

        {layout === 'panel' && hasNodes && (
          <div className="chat-header-actions">
            <button className="icon-btn" title="Open full screen" aria-label="Open full screen" onClick={onPopOut}>
              <ArrowsOut size={16} />
            </button>
            <button className="icon-btn" title="Close" aria-label="Close" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        )}
      </header>

      <div ref={messagesRef} role="log" aria-live="polite" className="chat-scroll" onScroll={onMessagesScroll}>
        <div className="chat-messages">
          {path.map((message) => (
            <Message
              key={message.id}
              message={message}
              branches={branchCounts[message.id] ?? 0}
              isTail={message.id === tail?.id}
              isSending={isSending}
              onTextSelected={onTextSelected}
            />
          ))}

          {showMultiModelPrompt && (
            <div className="chat-nudge">
              <span>Compare this answer with another model</span>
              <button
                className="btn-ghost"
                onClick={() => {
                  addModel();
                  dismissMultiModel();
                  analytics.capture('multi_model_prompt_clicked');
                }}
              >
                <Plus size={12} />
                Add model
              </button>
              <button className="icon-btn" title="Dismiss" aria-label="Dismiss" onClick={dismissMultiModel}>
                <X size={12} />
              </button>
            </div>
          )}

          {showUpgradeNudge && (
            <div className="chat-nudge">
              <span>Claude, GPT and Gemini models come with Pro</span>
              <button className="btn-ghost" onClick={() => upgrade('pro', 'post_response')}>
                Upgrade
              </button>
              <button className="icon-btn" title="Dismiss" aria-label="Dismiss" onClick={dismissUpgradeNudge}>
                <X size={12} />
              </button>
            </div>
          )}
        </div>
      </div>

      {webSearchOffer && (
        <UpgradePopover
          offer={webSearchOffer}
          onClose={() => setWebSearchOffer(null)}
          onUpgrade={(target) => upgrade(target, 'web_search')}
        />
      )}

      <div className="chat-input">
        <ChatInputArea
          textareaRef={textareaRef}
          mode={mode}
          value={inputText}
          onChange={setInputText}
          compact={layout === 'panel'}
          modelIds={modelIds}
          maxModels={maxModels}
          webSearchOn={webSearchOn}
          canUseWebSearch={canUseWebSearch}
          isSending={isSending}
          quote={quote?.text ?? null}
          onWebSearchClick={toggleWebSearch}
          onModelSelect={selectModel}
          onAddModel={addModel}
          onRemoveModel={removeModel}
          onSend={send}
          onResend={sendAgain}
          onClearQuote={() => setQuote(null)}
        />
      </div>
    </div>
  );
}

interface MessageProps {
  message: MessageNode;
  branches: number;
  isTail: boolean;
  isSending: boolean;
  onTextSelected: (nodeId: string) => void;
}

function Message({ message, branches, isTail, isSending, onTextSelected }: MessageProps) {
  return (
    <article className={`msg ${message.type === 'user' ? 'msg-user' : 'msg-ai'}`}>
      {message.branchMetadata && (
        <p className="msg-quote">
          <ArrowBendDownRight size={12} className="shrink-0 mt-0.5" />
          <span>{message.branchMetadata.highlightedText}</span>
        </p>
      )}

      {message.type === 'ai' && (
        <div className="msg-meta">
          <span className="msg-model">{message.model?.name ?? 'Assistant'}</span>
          {branches > 0 && (
            <span
              className="msg-branches"
              title={`${branches} ${branches === 1 ? 'branch' : 'branches'} from selected text`}
            >
              <GitBranch size={12} />
              {branches}
            </span>
          )}
          {message.state === 'generating' && <span className="spinner" />}
        </div>
      )}

      <div className="msg-body markdown-content" onMouseUp={() => onTextSelected(message.id)}>
        {message.content ? (
          <MarkdownBody content={message.content} />
        ) : message.state === 'generating' ? (
          <span className="msg-muted">Thinking</span>
        ) : null}
      </div>

      {message.truncated && message.state === 'complete' && (
        <p className="msg-truncated">
          <span>The reply reached the length limit.</span>
          {isTail && (
            <button className="btn-ghost" disabled={isSending} onClick={() => continueReply(message)}>
              Continue
            </button>
          )}
        </p>
      )}

      {message.state === 'error' && (
        <p className="msg-error">
          <WarningCircle size={14} className="shrink-0 mt-px" />
          <span>{message.error || 'The reply failed.'}</span>
        </p>
      )}
    </article>
  );
}
