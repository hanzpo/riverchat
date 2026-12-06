import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Plus, CheckCircle, WarningCircle, Info } from '@phosphor-icons/react';
import type { Settings } from '../types';
import { useRiverStore } from '../stores/river';
import {
  useSubscriptionStore,
  isLowBalance,
  isCriticalBalance,
  isZeroBalance,
} from '../stores/subscription';
import {
  useUIStore,
  setUI,
  showToast,
  isAnyModalOpen,
  activeTip,
  type UIState,
} from '../stores/ui';
import { analytics } from '../lib/analytics';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import {
  authLifecycle,
  onboarding,
  riverOps,
  handleCheckoutRedirect,
  clearPendingMessage,
  confirmDeleteBranch,
  confirmDeleteBranchesBatch,
  confirmEditResubmit,
  createRootNode,
  closeChatPanel,
  showRiverDashboard,
  upgradeFromCreditWarning,
} from './actions';
import AppHeader from '../components/AppHeader';
import GraphCanvas from '../components/GraphCanvas';
import ChatHistory from '../components/ChatHistory';
import EditResubmitModal from '../components/EditResubmitModal';
import WelcomeModal from '../components/WelcomeModal';
import './App.css';

const ChatModal = lazy(() => import('../components/ChatModal'));
const OnboardingModal = lazy(() => import('../components/OnboardingModal'));
const OnboardingTooltip = lazy(() => import('../components/OnboardingTooltip'));
const AuthPromptBanner = lazy(() => import('../components/AuthPromptBanner'));
const SettingsPage = lazy(() => import('../components/SettingsPage'));
const RiverDashboard = lazy(() => import('../components/RiverDashboard'));
const MessageViewerModal = lazy(() => import('../components/MessageViewerModal'));
const ConfirmationModal = lazy(() => import('../components/ConfirmationModal'));
const KeyboardShortcutsModal = lazy(() => import('../components/KeyboardShortcutsModal'));
const AuthModal = lazy(() => import('../components/AuthModal'));
const CreateRiverModal = lazy(() => import('../components/CreateRiverModal'));
const CreditWarningBanner = lazy(() => import('../components/CreditWarningBanner'));

const PANEL_WIDTH_KEY = 'chatPanelWidth';
const PANEL_MIN_WIDTH = 300;
const PANEL_MAX_WIDTH = 800;
const PANEL_DEFAULT_WIDTH = 400;
const DEFAULT_TITLE = 'RiverChat - Branching AI Conversations | Chat with Multiple AI Models';

function savedPanelWidth(): number {
  const parsed = parseInt(sessionStorage.getItem(PANEL_WIDTH_KEY) ?? '', 10);
  return !isNaN(parsed) && parsed >= PANEL_MIN_WIDTH && parsed <= PANEL_MAX_WIDTH
    ? parsed
    : PANEL_DEFAULT_WIDTH;
}

let booted = false;

async function boot() {
  if (booted) return;
  booted = true;

  authLifecycle.restoreCachedUser();
  try {
    await authLifecycle.ensureSession();
  } catch (error) {
    console.error('[App] Failed to start a session:', error);
  }

  await useRiverStore.getState().initialize();
  setUI({ hasInitialized: true });

  authLifecycle.listenForAuthChanges();

  onboarding.initFromSettings();
  onboarding.resolveVariant();
  await onboarding.startIfNewUser();

  handleCheckoutRedirect();
}

const closeModal = (patch: Partial<UIState>) => () => setUI(patch);

export default function App() {
  const { currentRiver, selectedNodeId, settings, allRivers, isLoading, saveError } = useRiverStore(
    useShallow((s) => ({
      currentRiver: s.currentRiver,
      selectedNodeId: s.selectedNodeId,
      settings: s.settings,
      allRivers: s.allRivers,
      isLoading: s.isLoading,
      saveError: s.saveError,
    }))
  );
  const ui = useUIStore();
  const subscription = useSubscriptionStore(
    useShallow((s) => ({
      tier: s.tier,
      subscriptionCredits: s.subscriptionCredits,
      prepaidCredits: s.prepaidCredits,
      isLoadingBalance: s.isLoadingBalance,
    }))
  );

  const [panelWidth, setPanelWidth] = useState(savedPanelWidth);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void boot();
  }, []);

  useKeyboardShortcuts(ui.hasInitialized);

  useEffect(() => {
    if (saveError) showToast(saveError, 'error');
  }, [saveError]);

  const riverName = currentRiver?.name;
  useEffect(() => {
    document.title = riverName ? `${riverName} - RiverChat` : DEFAULT_TITLE;
  }, [riverName]);

  const riverId = currentRiver?.id;
  useEffect(() => {
    const { currentRiver: river, allRivers: rivers } = useRiverStore.getState();
    if (river && useUIStore.getState().currentUser) {
      analytics.setUserProperties({
        river_count: rivers.length,
        active_river_node_count: Object.keys(river.nodes).length,
      });
    }
  }, [riverId]);

  const currentId = currentRiver?.id;
  const currentName = currentRiver?.name;
  const currentNodeCount = currentRiver ? Object.keys(currentRiver.nodes).length : 0;
  const rivers = useMemo(
    () =>
      allRivers.map((r) =>
        r.id === currentId ? { ...r, name: currentName ?? r.name, nodeCount: currentNodeCount } : r
      ),
    [allRivers, currentId, currentName, currentNodeCount]
  );
  const totalMessageCount = useMemo(
    () => rivers.reduce((sum, r) => sum + r.nodeCount, 0),
    [rivers]
  );

  const tip = activeTip(ui);
  const anyModalOpen = isAnyModalOpen(ui);

  function startResize(e: ReactMouseEvent) {
    e.preventDefault();
    const panel = panelRef.current;
    if (!panel || window.innerWidth <= 768) return;

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (move: MouseEvent) => {
      const width = Math.max(
        PANEL_MIN_WIDTH,
        Math.min(PANEL_MAX_WIDTH, window.innerWidth - move.clientX)
      );
      panel.style.width = `${width}px`;
      setPanelWidth(width);
    };

    const stopResize = () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      const finalWidth = parseInt(panel.style.width, 10);
      if (!isNaN(finalWidth)) {
        setPanelWidth(finalWidth);
        sessionStorage.setItem(PANEL_WIDTH_KEY, finalWidth.toString());
      }
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', stopResize);
      window.removeEventListener('blur', stopResize);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', stopResize);
    window.addEventListener('blur', stopResize);
  }

  async function handleSaveSettings(newSettings: Settings) {
    await useRiverStore.getState().updateSettings(newSettings);
    setUI({ showSettings: false });
    showToast('Settings saved', 'success');
  }

  const showChatPanel =
    (!!selectedNodeId || ui.isNewRootMode) && !ui.hasMultipleNodesSelected && !ui.showChatModal;

  return (
    <div
      className="w-screen h-screen overflow-hidden relative"
      style={{ background: 'var(--color-background)' }}
      data-initialized={ui.hasInitialized || undefined}
    >
      {!ui.showSettings && (
        <AppHeader
          riverName={currentRiver?.name ?? null}
          currentUser={ui.currentUser}
          isAuthenticating={ui.isAuthenticating}
          onShowRivers={() => void showRiverDashboard()}
          onShowHelp={() => setUI({ showHelp: true })}
          onShowSettings={() => setUI({ showSettings: true })}
          onShowAuth={() => setUI({ showAuth: true })}
        />
      )}

      <div className="flex h-screen">
        <div className="flex-1 relative overflow-hidden">
          {currentRiver && <GraphCanvas />}

          {currentRiver &&
            !selectedNodeId &&
            !ui.isNewRootMode &&
            !ui.hasMultipleNodesSelected &&
            !ui.showSettings && (
              <button
                onClick={createRootNode}
                className="fixed top-3 right-3 z-50 btn-material h-[44px] px-4 rounded-xl"
              >
                <Plus size={14} />
                New thread
              </button>
            )}

          {!currentRiver && !isLoading && (
            <div className="flex items-center justify-center h-full">
              <button
                onClick={() => setUI({ showCreateRiver: true })}
                className="btn-primary px-4 py-2 text-sm"
              >
                <Plus size={14} />
                New river
              </button>
            </div>
          )}
        </div>

        {showChatPanel && (
          <div
            ref={panelRef}
            className="flex flex-col relative"
            style={{ width: `${panelWidth}px`, borderLeft: '1px solid var(--color-border)' }}
          >
            <div className="resize-handle z-10" onMouseDown={startResize} />
            <ChatHistory
              layout="panel"
              onClose={closeChatPanel}
              onPopOut={() => setUI({ showChatModal: true })}
            />
          </div>
        )}
      </div>

      <Suspense fallback={null}>
        {tip && !anyModalOpen && (
          <OnboardingTooltip
            visible
            tip={tip}
            onDismiss={onboarding.dismissTip}
            onDismissAll={onboarding.dismissAllTips}
          />
        )}

        {ui.currentUser?.isAnonymous && !ui.showAuth && !ui.showWelcome && !ui.showOnboarding && (
          <AuthPromptBanner
            visible={ui.showAuthPrompt}
            message={ui.authPromptMessage}
            onSignUp={() => {
              setUI({ showAuth: true });
              analytics.capture('upgrade_prompt_clicked', { source: 'auth_banner' });
            }}
          />
        )}

        {ui.onboardingVariant !== 'control' && ui.showOnboarding && (
          <OnboardingModal
            isOpen
            canDismiss
            onSendFirstMessage={(content: string) => void onboarding.handleFirstMessage(content)}
            onSkip={closeModal({ showOnboarding: false })}
          />
        )}

        {ui.showSettings && (
          <SettingsPage
            settings={settings}
            currentUser={ui.currentUser}
            isAuthenticating={ui.isAuthenticating}
            onSave={(next: Settings) => void handleSaveSettings(next)}
            onClose={closeModal({ showSettings: false })}
            onLogout={() => void authLifecycle.logout()}
          />
        )}

        {ui.showRiverDashboard && (
          <RiverDashboard
            isOpen
            rivers={rivers}
            activeRiverId={currentRiver?.id ?? null}
            isLoading={ui.isRiverOperationLoading}
            onCreate={(name: string) => void riverOps.create(name)}
            onOpen={(id: string) => void riverOps.open(id)}
            onRename={(id: string, name: string) => void riverOps.rename(id, name)}
            onDelete={(id: string) => void riverOps.remove(id)}
            onClose={closeModal({ showRiverDashboard: false })}
          />
        )}

        {ui.showMessageViewer && (
          <MessageViewerModal
            isOpen
            message={ui.viewingMessage}
            onClose={closeModal({ showMessageViewer: false })}
          />
        )}

        {ui.deleteConfirmation.isOpen && (
          <ConfirmationModal
            isOpen
            title="Delete this branch?"
            message="This message and every reply under it will be deleted."
            confirmText="Delete"
            cancelText="Cancel"
            isDangerous
            onConfirm={confirmDeleteBranch}
            onClose={closeModal({ deleteConfirmation: { isOpen: false, nodeId: '' } })}
          />
        )}

        {ui.deleteBatchConfirmation.isOpen && (
          <ConfirmationModal
            isOpen
            title={`Delete ${ui.deleteBatchConfirmation.nodeIds.length} messages?`}
            message="The selected messages and every reply under them will be deleted."
            confirmText="Delete"
            cancelText="Cancel"
            isDangerous
            onConfirm={confirmDeleteBranchesBatch}
            onClose={closeModal({ deleteBatchConfirmation: { isOpen: false, nodeIds: [] } })}
          />
        )}

        {ui.showHelp && <KeyboardShortcutsModal isOpen onClose={closeModal({ showHelp: false })} />}

        {ui.showChatModal && <ChatModal onClose={closeModal({ showChatModal: false })} />}

        {ui.showAuth && (
          <AuthModal
            isOpen
            riverCount={allRivers.length}
            messageCount={totalMessageCount}
            onClose={closeModal({ showAuth: false })}
            onAuthenticated={() => {
              setUI({ showAuth: false });
              showToast('Signed in', 'success');
            }}
          />
        )}

        {ui.showCreateRiver && (
          <CreateRiverModal
            isOpen
            onCreate={(name: string) => void riverOps.createFromModal(name)}
            onClose={() => {
              setUI({ showCreateRiver: false });
              clearPendingMessage();
            }}
          />
        )}

        {ui.hasInitialized && !subscription.isLoadingBalance && subscription.tier === 'free' && (
          <CreditWarningBanner
            isLow={isLowBalance(subscription)}
            isCritical={isCriticalBalance(subscription)}
            isZero={isZeroBalance(subscription)}
            onUpgrade={() => upgradeFromCreditWarning('pro')}
            onUpgradeTo={upgradeFromCreditWarning}
          />
        )}
      </Suspense>

      {ui.onboardingVariant === 'control' && (
        <WelcomeModal
          isOpen={ui.showWelcome}
          canDismiss
          onClose={closeModal({ showWelcome: false })}
        />
      )}

      <EditResubmitModal
        isOpen={ui.editConfirmation.isOpen}
        modelValue={ui.editConfirmation.content}
        onUpdateModelValue={(content: string) =>
          setUI((s) => ({ editConfirmation: { ...s.editConfirmation, content } }))
        }
        onConfirm={confirmEditResubmit}
        onClose={closeModal({ editConfirmation: { isOpen: false, nodeId: '', content: '' } })}
      />

      {ui.toast.visible && (
        <div className={`toast z-[800] toast-${ui.toast.type}`} role="status" aria-live="polite">
          {ui.toast.type === 'success' ? (
            <CheckCircle size={16} />
          ) : ui.toast.type === 'error' ? (
            <WarningCircle size={16} />
          ) : (
            <Info size={16} />
          )}
          <span>{ui.toast.message}</span>
        </div>
      )}

      {isLoading && (
        <div className="loading-overlay z-[700]">
          <div className="loading-spinner" />
        </div>
      )}
    </div>
  );
}
