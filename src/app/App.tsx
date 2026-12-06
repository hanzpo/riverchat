import { lazy, Suspense, useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Plus, CheckCircle, WarningCircle, Info } from '@phosphor-icons/react';
import { useRiverStore, type RiverState } from '../stores/river';
import { useSubscriptionStore, creditLevel } from '../stores/subscription';
import {
  useUIStore,
  setUI,
  showToast,
  openDialog,
  closeDialog,
  activeTip,
  type Dialog,
} from '../stores/ui';
import { analytics } from '../lib/analytics';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useModalA11y } from '../hooks/useModalA11y';
import { usePanelResize } from '../hooks/usePanelResize';
import {
  boot,
  onboarding,
  riverOps,
  deleteBranches,
  editAndResend,
  upgrade,
  logout,
  startNewThread,
  closeThread,
} from './actions';
import AppHeader from '../components/AppHeader';
import GraphCanvas from '../components/GraphCanvas';
import ChatHistory from '../components/ChatHistory';
import OnboardingModal from '../components/OnboardingModal';
import './App.css';

const OnboardingTooltip = lazy(() => import('../components/OnboardingTooltip'));
const AuthPromptBanner = lazy(() => import('../components/AuthPromptBanner'));
const SettingsPage = lazy(() => import('../components/SettingsPage'));
const RiverDashboard = lazy(() => import('../components/RiverDashboard'));
const MessageViewerModal = lazy(() => import('../components/MessageViewerModal'));
const ConfirmationModal = lazy(() => import('../components/ConfirmationModal'));
const EditResubmitModal = lazy(() => import('../components/EditResubmitModal'));
const KeyboardShortcutsModal = lazy(() => import('../components/KeyboardShortcutsModal'));
const AuthModal = lazy(() => import('../components/AuthModal'));
const CreditWarningBanner = lazy(() => import('../components/CreditWarningBanner'));

const DEFAULT_TITLE = 'RiverChat - Branching AI Conversations | Chat with Multiple AI Models';

function riverList(s: RiverState) {
  const current = s.currentRiver;
  if (!current) return s.allRivers;
  const nodeCount = Object.keys(current.nodes).length;
  return s.allRivers.map((r) =>
    r.id === current.id ? { ...r, name: current.name, nodeCount } : r
  );
}

function DialogLayer({ dialog }: { dialog: Dialog }) {
  const riverState = useRiverStore();
  const rivers = riverList(riverState);
  const currentUser = useUIStore((s) => s.currentUser);
  const busy = useUIStore((s) => s.isRiverOperationLoading);
  const nodes = riverState.currentRiver?.nodes ?? {};

  switch (dialog.kind) {
    case 'onboarding':
      return <OnboardingModal onSend={onboarding.sendFirstMessage} onSkip={onboarding.skip} />;
    case 'rivers':
      return (
        <RiverDashboard
          rivers={rivers}
          activeRiverId={riverState.currentRiver?.id ?? null}
          busy={busy}
          onCreate={(name) => void riverOps.create(name)}
          onOpen={(id) => void riverOps.open(id)}
          onRename={(id, name) => void riverOps.rename(id, name)}
          onDelete={(id) => void riverOps.remove(id)}
          onClose={closeDialog}
        />
      );
    case 'shortcuts':
      return <KeyboardShortcutsModal onClose={closeDialog} />;
    case 'auth':
      return (
        <AuthModal
          isAnonymous={currentUser?.isAnonymous ?? true}
          riverCount={rivers.length}
          onClose={closeDialog}
        />
      );
    case 'message': {
      const message = nodes[dialog.nodeId];
      return message ? <MessageViewerModal message={message} onClose={closeDialog} /> : null;
    }
    case 'delete': {
      const count = dialog.nodeIds.length;
      return (
        <ConfirmationModal
          title={count === 1 ? 'Delete this branch?' : `Delete ${count} messages?`}
          message={
            count === 1
              ? 'This message and every reply under it will be deleted.'
              : 'The selected messages and every reply under them will be deleted.'
          }
          onConfirm={() => deleteBranches(dialog.nodeIds)}
          onClose={closeDialog}
        />
      );
    }
    case 'edit': {
      const message = nodes[dialog.nodeId];
      return message ? (
        <EditResubmitModal
          initialContent={message.content}
          onConfirm={(content) => editAndResend(dialog.nodeId, content)}
          onClose={closeDialog}
        />
      ) : null;
    }
  }
}

function FullThread() {
  const ref = useRef<HTMLDivElement | null>(null);
  useModalA11y(ref);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Thread"
      className="fixed inset-0 z-[200] outline-none"
    >
      <ChatHistory layout="full" onClose={() => setUI({ threadLayout: 'panel' })} />
    </div>
  );
}

function Toast() {
  const toast = useUIStore((s) => s.toast);
  if (!toast) return null;
  const Icon =
    toast.type === 'success' ? CheckCircle : toast.type === 'error' ? WarningCircle : Info;
  return (
    <div className={`toast z-[800] toast-${toast.type}`} role="status" aria-live="polite">
      <Icon size={16} />
      <span>{toast.message}</span>
    </div>
  );
}

export default function App() {
  const { riverId, riverName, nodeCount, focusKind, saveError } = useRiverStore(
    useShallow((s) => ({
      riverId: s.currentRiver?.id ?? null,
      riverName: s.currentRiver?.name ?? null,
      nodeCount: s.currentRiver ? Object.keys(s.currentRiver.nodes).length : 0,
      focusKind: s.focus.kind,
      saveError: s.saveError,
    }))
  );
  const ui = useUIStore();
  const level = useSubscriptionStore(creditLevel);
  const { width: panelWidth, startResize } = usePanelResize();

  useEffect(() => {
    void boot();
  }, []);

  useKeyboardShortcuts();

  useEffect(() => {
    if (saveError) showToast(saveError, 'error');
  }, [saveError]);

  useEffect(() => {
    document.title = riverName ? `${riverName} - RiverChat` : DEFAULT_TITLE;
  }, [riverName]);

  useEffect(() => {
    const { currentRiver, allRivers } = useRiverStore.getState();
    if (!riverId || !currentRiver || !useUIStore.getState().currentUser) return;
    analytics.setUserProperties({
      river_count: allRivers.length,
      active_river_node_count: Object.keys(currentRiver.nodes).length,
    });
  }, [riverId]);

  const onCanvas = ui.page === 'canvas';
  const showPanel =
    (focusKind !== 'none' || nodeCount === 0) &&
    !ui.hasMultipleNodesSelected &&
    ui.threadLayout === 'panel';
  const tip = activeTip(ui);
  const isAnonymous = !ui.currentUser || !!ui.currentUser.isAnonymous;

  return (
    <div
      className="w-screen h-screen overflow-hidden relative"
      style={{ background: 'var(--color-background)' }}
      data-booted={ui.booted || undefined}
    >
      {onCanvas && (
        <AppHeader
          riverName={riverName}
          showSignIn={isAnonymous}
          onShowRivers={() => openDialog({ kind: 'rivers' })}
          onShowShortcuts={() => openDialog({ kind: 'shortcuts' })}
          onShowSettings={() => setUI({ page: 'settings' })}
          onSignIn={() => openDialog({ kind: 'auth' })}
        />
      )}

      <div className="flex h-screen">
        <div className="flex-1 relative overflow-hidden">
          <GraphCanvas />

          {!showPanel && onCanvas && ui.threadLayout === 'panel' && (
            <button
              onClick={startNewThread}
              className="fixed top-3 right-3 z-50 btn-material h-[44px] px-4 rounded-xl"
            >
              <Plus size={14} />
              New thread
            </button>
          )}

          {ui.authPrompt && isAnonymous && !ui.dialog && !tip && onCanvas && (
            <Suspense fallback={null}>
              <AuthPromptBanner
                onSignIn={() => {
                  openDialog({ kind: 'auth' });
                  analytics.capture('upgrade_prompt_clicked', { source: 'auth_banner' });
                }}
                onDismiss={() => setUI({ authPrompt: false })}
              />
            </Suspense>
          )}
        </div>

        {showPanel && (
          <div
            className="flex flex-col relative"
            style={{ width: panelWidth, borderLeft: '1px solid var(--color-border)' }}
          >
            <div className="resize-handle z-10" onMouseDown={startResize} />
            <ChatHistory
              layout="panel"
              onClose={closeThread}
              onPopOut={() => setUI({ threadLayout: 'full' })}
            />
          </div>
        )}
      </div>

      {ui.threadLayout === 'full' && <FullThread />}

      <Suspense fallback={null}>
        {tip && !ui.dialog && onCanvas && (
          <OnboardingTooltip
            tip={tip}
            onDismiss={onboarding.dismissTip}
            onDismissAll={onboarding.dismissAllTips}
          />
        )}

        {ui.page === 'settings' && (
          <SettingsPage
            currentUser={ui.currentUser}
            signingOut={ui.signingOut}
            onClose={() => setUI({ page: 'canvas' })}
            onSignIn={() => openDialog({ kind: 'auth' })}
            onLogout={() => void logout()}
          />
        )}

        {ui.dialog && <DialogLayer dialog={ui.dialog} />}

        {!ui.dialog && (
          <CreditWarningBanner
            level={level}
            onUpgrade={(tier) => upgrade(tier, 'credit_warning')}
          />
        )}
      </Suspense>

      <Toast />
    </div>
  );
}
