import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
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
import { resolveModelIds, DEFAULT_MODEL_ID } from '../types';
import { renderMarkdown } from '../utils/chat';
import { useRiverStore, pathToNode } from '../stores/river';
import {
  useSubscriptionStore,
  canAccessModel,
  maxModelsPerPrompt as maxModelsFor,
  webSearchAllowed,
} from '../stores/subscription';
import { useUIStore } from '../stores/ui';
import { analytics } from '../lib/analytics';
import { sendMessage, resend, branchFromSelection, setChatModels } from '../app/actions';
import TextHighlightPopover from './TextHighlightPopover';
import UpgradePopover from './UpgradePopover';
import ChatInputArea from './ChatInputArea';
import './ChatHistory.css';

const TEXTAREA_MIN_HEIGHT = '24px';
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
  layout?: 'panel' | 'full';
  onClose: () => void;
  onPopOut?: () => void;
}

interface HighlightState {
  visible: boolean;
  position: { x: number; y: number };
  selectedText: string;
  sourceNodeId: string;
}

const EMPTY_BRANCH = { text: '', sourceNodeId: '' };

export default function ChatHistory({ layout = 'panel', onClose, onPopOut }: Props) {
  const currentRiver = useRiverStore((s) => s.currentRiver);
  const selectedNodeId = useRiverStore((s) => s.selectedNodeId);
  const settings = useRiverStore((s) => s.settings);
  const isNewRootMode = useUIStore((s) => s.isNewRootMode);
  const isSending = useUIStore((s) => s.isSendingMessage);
  const currentUser = useUIStore((s) => s.currentUser);
  const tier = useSubscriptionStore((s) => s.tier);
  const availableModels = useSubscriptionStore((s) => s.availableModels);

  const path = useMemo(
    () => pathToNode(currentRiver, selectedNodeId),
    [currentRiver, selectedNodeId]
  );
  const allNodes = currentRiver?.nodes;
  const maxModels = maxModelsFor(tier);

  const branchCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const node of Object.values(allNodes ?? {})) {
      const source = node.branchMetadata?.sourceNodeId;
      if (source) counts[source] = (counts[source] ?? 0) + 1;
    }
    return counts;
  }, [allNodes]);

  const selectedModelIds = useMemo(() => {
    if (settings.selectedModelIds.length > 0) return settings.selectedModelIds;
    const fallback = availableModels.find((m) => m.id === DEFAULT_MODEL_ID) ?? availableModels[0];
    return fallback ? [fallback.id] : [];
  }, [settings.selectedModelIds, availableModels]);

  const [inputText, setInputText] = useState('');
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [webSearchUpgrade, setWebSearchUpgrade] = useState({
    visible: false,
    position: { top: 0, left: 0 },
  });
  const [highlight, setHighlight] = useState<HighlightState>({
    visible: false,
    position: { x: 0, y: 0 },
    selectedText: '',
    sourceNodeId: '',
  });
  const [branchContext, setBranchContext] = useState(EMPTY_BRANCH);
  const [multiModelDismissed, dismissMultiModel] = usePersistentFlag(MULTI_MODEL_KEY);
  const [upgradeNudgeDismissed, dismissUpgradeNudge] = usePersistentFlag(UPGRADE_NUDGE_KEY);

  const [prevSelectedId, setPrevSelectedId] = useState(selectedNodeId);
  if (prevSelectedId !== selectedNodeId) {
    setPrevSelectedId(selectedNodeId);
    setBranchContext(EMPTY_BRANCH);
    setHighlight((h) => (h.visible ? { ...h, visible: false } : h));
  }

  const messagesRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isSelectingRef = useRef(false);
  const stickToBottomRef = useRef(true);
  const lastTailIdRef = useRef<string | undefined>(undefined);

  const canEnableWebSearch = !!currentUser && webSearchAllowed(tier);
  const webSearchOn = webSearchEnabled && canEnableWebSearch;

  const canSend = isNewRootMode || path.length === 0 || path[path.length - 1]?.type === 'ai';

  const selectedUserMessage =
    selectedNodeId && path.length > 0
      ? (path.find((m) => m.id === selectedNodeId && m.type === 'user') ?? null)
      : null;

  const resendMode = !canSend && !isNewRootMode && path.length > 0 && !!selectedUserMessage;

  const completedAICount = path.filter((m) => m.type === 'ai' && m.state === 'complete').length;

  const showMultiModelPrompt =
    !multiModelDismissed &&
    !settings.hasSeenMultiModelPrompt &&
    completedAICount > 0 &&
    selectedModelIds.length === 1 &&
    selectedModelIds.length < maxModels;

  const showUpgradeNudge =
    !upgradeNudgeDismissed && !showMultiModelPrompt && tier === 'free' && completedAICount >= 2;

  useLayoutEffect(() => {
    const tailId = path[path.length - 1]?.id;
    const tailChanged = tailId !== lastTailIdRef.current;
    lastTailIdRef.current = tailId;
    if (!tailChanged && !stickToBottomRef.current) return;
    const frame = requestAnimationFrame(() => {
      const el = messagesRef.current;
      if (el) el.scrollTop = el.scrollHeight;
      stickToBottomRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [path]);

  useEffect(() => {
    if (!(isNewRootMode || (canSend && path.length > 0))) return;
    const frame = requestAnimationFrame(() => {
      const selection = window.getSelection();
      if (
        selection &&
        !selection.isCollapsed &&
        messagesRef.current?.contains(selection.anchorNode)
      )
        return;
      textareaRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [isNewRootMode, selectedNodeId, canSend, path.length]);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = TEXTAREA_MIN_HEIGHT;
    textarea.style.height = Math.min(textarea.scrollHeight, 200) + 'px';
  }, [inputText, resendMode]);

  useEffect(() => {
    const onMouseDown = (event: globalThis.MouseEvent) => {
      if (isSelectingRef.current) return;
      const target = event.target as HTMLElement;
      if (!target.closest('.text-highlight-popover') && !target.closest('.popover-button')) {
        setHighlight((h) => (h.visible ? { ...h, visible: false } : h));
      }
    };
    const timeout = setTimeout(() => document.addEventListener('mousedown', onMouseDown), 0);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, []);

  function onMessagesScroll() {
    const el = messagesRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  function setModelIds(ids: string[]) {
    if (ids.length > 0) void setChatModels(ids);
  }

  function handleModelSelect(index: number, modelId: string) {
    if (selectedModelIds.some((id, i) => id === modelId && i !== index)) return;
    const next = [...selectedModelIds];
    next[index] = modelId;
    setModelIds(next);
  }

  function addModelSlot() {
    if (selectedModelIds.length >= maxModels) return;
    const used = new Set(selectedModelIds);
    const nextModel = availableModels.find((m) => !used.has(m.id) && canAccessModel(tier, m));
    if (nextModel) setModelIds([...selectedModelIds, nextModel.id]);
  }

  function removeModelSlot(index: number) {
    if (selectedModelIds.length > 1) setModelIds(selectedModelIds.filter((_, i) => i !== index));
  }

  function handleWebSearchClick(event: MouseEvent<HTMLButtonElement>) {
    if (canEnableWebSearch) {
      setWebSearchEnabled((on) => !on);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setWebSearchUpgrade({ visible: true, position: { top: rect.bottom + 4, left: rect.left } });
  }

  function handleSend() {
    const content = inputText.trim();
    if (!content || selectedModelIds.length === 0 || !canSend || isSending) return;
    const models = resolveModelIds(selectedModelIds, availableModels);
    if (models.length === 0) return;

    if (branchContext.text && branchContext.sourceNodeId) {
      void branchFromSelection(
        branchContext.sourceNodeId,
        branchContext.text,
        content,
        models,
        webSearchOn
      );
      setBranchContext(EMPTY_BRANCH);
    } else {
      void sendMessage(content, models, webSearchOn);
    }
    setInputText('');
  }

  function handleResend() {
    if (!selectedUserMessage || selectedModelIds.length === 0 || isSending) return;
    const models = resolveModelIds(selectedModelIds, availableModels);
    if (models.length === 0) return;
    void resend(selectedUserMessage.id, models, webSearchOn);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    handleSend();
  }

  function handleTextSelection(event: MouseEvent, nodeId: string) {
    event.stopPropagation();
    setTimeout(() => {
      const selection = window.getSelection();
      const hide = () => {
        if (!isSelectingRef.current) setHighlight((h) => ({ ...h, visible: false }));
      };
      if (!selection || selection.rangeCount === 0) return hide();

      const selectedText = selection.toString().trim();
      if (!selectedText) return hide();

      const rect = selection.getRangeAt(0).getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        isSelectingRef.current = true;
        setHighlight({
          visible: true,
          position: { x: rect.left, y: rect.top },
          selectedText,
          sourceNodeId: nodeId,
        });
        setTimeout(() => {
          isSelectingRef.current = false;
        }, 150);
      }
    }, 50);
  }

  function handleSetBranchContext() {
    if (!highlight.selectedText || !highlight.sourceNodeId) return;
    setBranchContext({ text: highlight.selectedText, sourceNodeId: highlight.sourceNodeId });
    setHighlight((h) => ({ ...h, visible: false }));
    window.getSelection()?.removeAllRanges();
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function upgrade(tierTarget: 'pro' | 'max', source: string) {
    analytics.capture('upgrade_prompt_clicked', { source, target_tier: tierTarget });
    void useSubscriptionStore.getState().upgradeToTier(tierTarget);
  }

  return (
    <div className={`chat chat-${layout}`}>
      {createPortal(
        <TextHighlightPopover
          visible={highlight.visible}
          position={highlight.position}
          onBranch={handleSetBranchContext}
        />,
        document.body
      )}

      <header className="chat-header">
        {layout === 'full' ? (
          <button className="btn-ghost" onClick={onClose}>
            <ArrowLeft size={14} />
            Back to graph
          </button>
        ) : (
          <h2 className="chat-title">{isNewRootMode ? 'New thread' : 'Thread'}</h2>
        )}

        <div className="chat-header-actions">
          {layout === 'panel' && (
            <>
              <button className="icon-btn" title="Open full screen" onClick={onPopOut}>
                <ArrowsOut size={16} />
              </button>
              <button className="icon-btn" title="Close" onClick={onClose}>
                <X size={16} />
              </button>
            </>
          )}
        </div>
      </header>

      <div
        ref={messagesRef}
        role="log"
        aria-live="polite"
        className="chat-scroll"
        onScroll={onMessagesScroll}
      >
        <div className="chat-messages">
          {!isNewRootMode && (
            <>
              {path.map((message) => {
                const branches = branchCounts[message.id];
                return (
                  <article
                    key={message.id}
                    className={`msg ${message.type === 'user' ? 'msg-user' : 'msg-ai'}${
                      message.id === selectedNodeId ? ' is-selected' : ''
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      useRiverStore.getState().selectNode(message.id);
                    }}
                  >
                    {message.branchMetadata && (
                      <p className="msg-quote">
                        <ArrowBendDownRight size={12} className="shrink-0 mt-0.5" />
                        <span>{message.branchMetadata.highlightedText}</span>
                      </p>
                    )}

                    {message.type === 'ai' && (
                      <div className="msg-meta">
                        <span className="msg-model">{message.model?.name ?? 'Assistant'}</span>
                        {!!branches && (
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

                    <div
                      className="msg-body markdown-content"
                      onMouseUp={(e) => handleTextSelection(e, message.id)}
                    >
                      {message.content ? (
                        <MarkdownBody content={message.content} />
                      ) : message.state === 'generating' ? (
                        <span className="msg-muted">Thinking</span>
                      ) : null}
                    </div>

                    {message.truncated && message.state === 'complete' && (
                      <p className="msg-truncated">
                        <span>The reply reached the length limit.</span>
                        {message.id === path[path.length - 1]?.id && message.model && (
                          <button
                            className="btn-ghost"
                            disabled={isSending}
                            onClick={(e) => {
                              e.stopPropagation();
                              void sendMessage('Continue', [message.model!], false);
                            }}
                          >
                            Continue
                          </button>
                        )}
                      </p>
                    )}

                    {message.state === 'error' && (
                      <p className="msg-error">
                        <WarningCircle size={14} className="shrink-0 mt-px" />
                        <span>{message.error || 'The response failed.'}</span>
                      </p>
                    )}
                  </article>
                );
              })}

              {showMultiModelPrompt && (
                <div className="chat-nudge">
                  <span>Compare this answer with another model</span>
                  <button
                    className="btn-ghost"
                    onClick={() => {
                      addModelSlot();
                      dismissMultiModel();
                      analytics.capture('multi_model_prompt_clicked');
                    }}
                  >
                    <Plus size={12} />
                    Add model
                  </button>
                  <button className="icon-btn" title="Dismiss" onClick={dismissMultiModel}>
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
                  <button className="icon-btn" title="Dismiss" onClick={dismissUpgradeNudge}>
                    <X size={12} />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <UpgradePopover
        visible={webSearchUpgrade.visible}
        position={webSearchUpgrade.position}
        title="Web search"
        description="Search the web during AI responses for up-to-date information."
        targetTier="pro"
        onClose={() => setWebSearchUpgrade((s) => ({ ...s, visible: false }))}
        onUpgrade={(tierTarget: 'pro' | 'max') => {
          setWebSearchUpgrade((s) => ({ ...s, visible: false }));
          upgrade(tierTarget, 'web_search');
        }}
      />

      <div className="chat-input">
        <ChatInputArea
          textareaRef={textareaRef}
          value={inputText}
          onChange={setInputText}
          compact={layout === 'panel'}
          resendMode={resendMode}
          selectedUserMessage={selectedUserMessage}
          selectedModelIds={selectedModelIds}
          availableModels={availableModels}
          maxModelsPerPrompt={maxModels}
          webSearchEnabled={webSearchOn}
          canEnableWebSearch={canEnableWebSearch}
          canSend={canSend}
          isSending={isSending}
          branchContextText={branchContext.text}
          onWebSearchClick={handleWebSearchClick}
          onModelSelect={handleModelSelect}
          onAddModel={addModelSlot}
          onRemoveModel={removeModelSlot}
          onSend={handleSend}
          onResend={handleResend}
          onKeyDown={handleKeyDown}
          onClearBranchContext={() => setBranchContext(EMPTY_BRANCH)}
        />
      </div>
    </div>
  );
}
