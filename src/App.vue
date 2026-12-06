<template>
  <div
    class="w-screen h-screen overflow-hidden relative"
    style="background: var(--color-background)"
    :data-initialized="hasInitialized || undefined"
  >
    <AppHeader
      v-if="!showSettings"
      :river-name="currentRiver?.name ?? null"
      :current-user="currentUser"
      :is-authenticating="isAuthenticating"
      @show-rivers="handleShowRiverDashboard"
      @show-help="showHelp = true"
      @show-settings="showSettings = true"
      @show-auth="showAuth = true"
    />

    <div class="flex h-screen">
      <div class="flex-1 relative overflow-hidden">
        <GraphCanvas
          ref="graphCanvas"
          v-if="currentRiver"
          :nodes="currentRiver.nodes"
          :root-node-id="currentRiver.rootNodeId"
          :selected-node-id="selectedNodeId"
          :show-minimap="showMinimap"
          @node-select="selectNode"
          @node-double-click="handleNodeDoubleClick"
          @branch-from="handleBranchFrom"
          @regenerate="regenerate"
          @edit-resubmit="requestEditResubmit"
          @delete-branch="requestDeleteBranch"
          @delete-branches-batch="requestDeleteBranchesBatch"
          @update-position="updateNodePosition"
          @update-positions-batch="updateNodePositionsBatch"
          @copy-message="handleCopyMessage"
          @create-root-node="handleCreateRootNode"
          @pane-click="handlePaneClick"
          @selection-change="handleSelectionChange"
        />

        <button
          v-if="
            currentRiver &&
            !selectedNodeId &&
            !isNewRootMode &&
            !hasMultipleNodesSelected &&
            !showSettings
          "
          @click="handleCreateRootNode"
          class="fixed top-3 right-3 z-50 btn-material h-[44px] px-4 rounded-xl"
        >
          <PhPlus :size="14" />
          New thread
        </button>

        <div v-if="!currentRiver && !isLoading" class="flex items-center justify-center h-full">
          <button @click="showCreateRiver = true" class="btn-primary px-4 py-2 text-sm">
            <PhPlus :size="14" />
            New river
          </button>
        </div>
      </div>

      <div
        ref="chatPanel"
        v-if="(selectedNodeId || isNewRootMode) && !hasMultipleNodesSelected && !showChatModal"
        class="flex flex-col relative"
        :style="{ width: `${chatPanelWidth}px`, borderLeft: '1px solid var(--color-border)' }"
      >
        <div class="resize-handle z-10" @mousedown="startResize"></div>

        <ChatHistory
          :path="currentPath"
          :selected-node-id="selectedNodeId"
          :is-new-root-mode="isNewRootMode"
          :all-nodes="currentRiver?.nodes || {}"
          :settings="settings"
          :is-sending="isSendingMessage"
          :current-user="currentUser"
          @send="sendMessage"
          @resend="resend"
          @node-select="selectNode"
          @branch-from-text="branchFromSelection"
          @chat-model-changed="handleChatModelChanged"
          @close="handleCloseChatPanel"
          @pop-out="handlePopOutChat"
        />
      </div>
    </div>

    <OnboardingTooltip
      :visible="!!tour.activeTip.value && !showSettings && !showWelcome && !showOnboarding && !showChatModal"
      :tip="tour.activeTip.value"
      @dismiss="onboarding.dismissTip"
      @dismiss-all="onboarding.dismissAllTips"
    />

    <AuthPromptBanner
      v-if="currentUser?.isAnonymous && !showAuth && !showWelcome && !showOnboarding"
      :visible="showAuthPrompt"
      :message="authPromptMessage"
      @sign-up="
        showAuth = true;
        analytics.capture('upgrade_prompt_clicked', { source: 'auth_banner' });
      "
    />

    <WelcomeModal
      v-if="onboardingVariant === 'control'"
      :is-open="showWelcome"
      :can-dismiss="true"
      @close="showWelcome = false"
    />
    <OnboardingModal
      v-else
      :is-open="showOnboarding"
      :can-dismiss="true"
      @send-first-message="onboarding.handleFirstMessage"
      @skip="showOnboarding = false"
    />

    <SettingsPage
      v-if="showSettings"
      :settings="settings"
      :current-user="currentUser"
      :is-authenticating="isAuthenticating"
      @save="handleSaveSettings"
      @close="showSettings = false"
      @logout="logout"
    />

    <RiverDashboard
      :is-open="showRiverDashboard"
      :rivers="allRivers || []"
      :active-river-id="currentRiver?.id || null"
      :is-loading="isRiverOperationLoading"
      @create="riverOps.create"
      @open="riverOps.open"
      @rename="riverOps.rename"
      @delete="riverOps.remove"
      @close="showRiverDashboard = false"
    />

    <MessageViewerModal
      :is-open="showMessageViewer"
      :message="viewingMessage"
      @close="showMessageViewer = false"
    />

    <ConfirmationModal
      :is-open="deleteConfirmation.isOpen"
      title="Delete this branch?"
      message="This message and every reply under it will be deleted."
      confirm-text="Delete"
      cancel-text="Cancel"
      :is-dangerous="true"
      @confirm="confirmDeleteBranch"
      @close="deleteConfirmation.isOpen = false"
    />

    <EditResubmitModal
      :is-open="editConfirmation.isOpen"
      v-model="editConfirmation.content"
      @confirm="confirmEditResubmit"
      @close="editConfirmation.isOpen = false"
    />

    <ConfirmationModal
      :is-open="deleteBatchConfirmation.isOpen"
      :title="`Delete ${deleteBatchConfirmation.nodeIds.length} messages?`"
      message="The selected messages and every reply under them will be deleted."
      confirm-text="Delete"
      cancel-text="Cancel"
      :is-dangerous="true"
      @confirm="confirmDeleteBranchesBatch"
      @close="deleteBatchConfirmation.isOpen = false"
    />

    <KeyboardShortcutsModal :is-open="showHelp" @close="showHelp = false" />

    <ChatModal
      v-if="showChatModal"
      :is-open="showChatModal"
      :path="currentPath"
      :selected-node-id="selectedNodeId"
      :is-new-root-mode="isNewRootMode"
      :all-nodes="currentRiver?.nodes || {}"
      :settings="settings"
      :is-sending="isSendingMessage"
      :current-user="currentUser"
      @send="sendMessage"
      @resend="resend"
      @node-select="selectNode"
      @branch-from-text="branchFromSelection"
      @chat-model-changed="handleChatModelChanged"
      @close="showChatModal = false"
    />

    <AuthModal
      :is-open="showAuth"
      :river-count="allRivers?.length ?? 0"
      :message-count="totalMessageCount"
      @close="showAuth = false"
      @authenticated="handleAuthenticated"
    />

    <CreateRiverModal
      :is-open="showCreateRiver"
      @create="riverOps.createFromModal"
      @close="
        showCreateRiver = false;
        clearPendingMessage();
      "
    />

    <!-- Credit Warning Banner (balance loads in the background — don't flash
         a zero-balance warning before the first refresh lands) -->
    <CreditWarningBanner
      v-if="
        hasInitialized && !subscription.isLoadingBalance.value && subscription.tier.value === 'free'
      "
      :is-low="subscription.isLowBalance.value"
      :is-critical="subscription.isCriticalBalance.value"
      :is-zero="subscription.isZeroBalance.value"
      @upgrade="handleCreditWarningUpgrade('pro')"
      @upgrade-to="handleCreditWarningUpgrade"
    />

    <div
      v-if="toast.visible"
      class="toast z-[800]"
      :class="`toast-${toast.type}`"
      role="status"
      aria-live="polite"
    >
      <PhCheckCircle v-if="toast.type === 'success'" :size="16" />
      <PhWarningCircle v-else-if="toast.type === 'error'" :size="16" />
      <PhInfo v-else :size="16" />
      <span>{{ toast.message }}</span>
    </div>

    <div v-if="isLoading" class="loading-overlay z-[700]">
      <div class="loading-spinner"></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch, defineAsyncComponent } from 'vue';
import { useRiverChat } from './composables/useRiverChat';
import { usePostHog } from './composables/usePostHog';
import { useOnboardingTour } from './composables/useOnboardingTour';
import { useModals } from './composables/useModals';
import { useKeyboardShortcuts } from './composables/useKeyboardShortcuts';
import { useToast } from './composables/useToast';
import { useResizablePanel } from './composables/useResizablePanel';
import { useAuthLifecycle } from './composables/useAuthLifecycle';
import { useNodeConfirmations } from './composables/useNodeConfirmations';
import { useMessaging } from './composables/useMessaging';
import { useRiverOperations } from './composables/useRiverOperations';
import { useOnboardingFlow } from './composables/useOnboardingFlow';
import { useCheckoutRedirect } from './composables/useCheckoutRedirect';
import { copyToClipboard } from './composables/useClipboard';
import type { MessageNode, Settings } from './types';
import { PhPlus, PhCheckCircle, PhWarningCircle, PhInfo } from '@phosphor-icons/vue';

import AppHeader from './components/AppHeader.vue';
import GraphCanvas from './components/GraphCanvas.vue';
import ChatHistory from './components/ChatHistory.vue';
import EditResubmitModal from './components/EditResubmitModal.vue';
import WelcomeModal from './components/WelcomeModal.vue';

const ChatModal = defineAsyncComponent(() => import('./components/ChatModal.vue'));
const OnboardingModal = defineAsyncComponent(() => import('./components/OnboardingModal.vue'));
const OnboardingTooltip = defineAsyncComponent(() => import('./components/OnboardingTooltip.vue'));
const AuthPromptBanner = defineAsyncComponent(() => import('./components/AuthPromptBanner.vue'));
const SettingsPage = defineAsyncComponent(() => import('./components/SettingsPage.vue'));
const RiverDashboard = defineAsyncComponent(() => import('./components/RiverDashboard.vue'));
const MessageViewerModal = defineAsyncComponent(
  () => import('./components/MessageViewerModal.vue')
);
const ConfirmationModal = defineAsyncComponent(() => import('./components/ConfirmationModal.vue'));
const KeyboardShortcutsModal = defineAsyncComponent(
  () => import('./components/KeyboardShortcutsModal.vue')
);
const AuthModal = defineAsyncComponent(() => import('./components/AuthModal.vue'));
const CreateRiverModal = defineAsyncComponent(() => import('./components/CreateRiverModal.vue'));
const CreditWarningBanner = defineAsyncComponent(
  () => import('./components/CreditWarningBanner.vue')
);

const {
  currentRiver,
  settings,
  selectedNodeId,
  allRivers,
  isLoading,
  saveError,
  subscription,
  createRiver,
  loadRiver,
  deleteRiver,
  renameRiver,
  refreshRivers,
  createUserNode,
  generateAIResponse,
  createBranchNode,
  deleteNode,
  updateNodePosition,
  updateNodePositionsBatch,
  getPathToNode,
  updateSettings,
  selectNode,
  clearState,
  initialize,
} = useRiverChat();

const analytics = usePostHog();
const tour = useOnboardingTour();

const modals = useModals();
const {
  showWelcome,
  showSettings,
  showRiverDashboard,
  showMessageViewer,
  showHelp,
  showChatModal,
  showAuth,
  showCreateRiver,
  showOnboarding,
} = modals;

const viewingMessage = ref<MessageNode | null>(null);
const isNewRootMode = ref(false);
const hasMultipleNodesSelected = ref(false);
const hasInitialized = ref(false);
const showMinimap = ref(true);
const graphCanvas = ref<InstanceType<typeof GraphCanvas> | null>(null);

const { toast, showToast } = useToast();

watch(saveError, (message) => {
  if (message) showToast(message, 'error');
});

const {
  panelWidth: chatPanelWidth,
  panelEl: chatPanel,
  startResize,
  restoreSavedWidth,
} = useResizablePanel();

const currentPath = computed(() => {
  if (!selectedNodeId.value) return [];
  return getPathToNode(selectedNodeId.value);
});

const totalMessageCount = computed(() => {
  if (!allRivers.value) return 0;
  return allRivers.value.reduce((sum, r) => sum + Object.keys(r.nodes).length, 0);
});

const authLifecycle = useAuthLifecycle({
  initialize,
  clearSelectedModels: () => {
    settings.value.selectedModelIds = [];
  },
  clearState,
  showToast,
});
const { currentUser, isAuthenticating, logout } = authLifecycle;

const messaging = useMessaging({
  currentRiver,
  currentPath,
  isNewRootMode,
  settings,
  availableModels: subscription.availableModels,
  createUserNode,
  createBranchNode,
  generateAIResponse,
  selectNode,
  analytics,
  showToast,
  onRequireRiver: () => {
    showCreateRiver.value = true;
  },
  onMessageSent: () => onboarding.recordMessageMilestones(),
  onResponsesSettled: () => onboarding.recordAIResponse(),
});
const {
  isSendingMessage,
  sendMessage,
  resend,
  branchFromSelection,
  regenerate,
  clearPendingMessage,
} = messaging;

const riverOps = useRiverOperations({
  allRivers,
  currentRiver,
  createRiver,
  loadRiver,
  renameRiver,
  deleteRiver,
  analytics,
  showToast,
  consumePendingMessage: messaging.consumePendingMessage,
  sendMessage,
});
const { isRiverOperationLoading } = riverOps;

const onboarding = useOnboardingFlow({
  analytics,
  tour,
  settings,
  updateSettings,
  currentUser,
  allRivers,
  currentRiver,
  createRiver,
  isNewRootMode,
  showWelcome,
  showOnboarding,
  availableModels: subscription.availableModels,
  sendMessage,
});
const { onboardingVariant, authPromptMessage, showAuthPrompt } = onboarding;

const confirmations = useNodeConfirmations({
  currentRiver,
  settings,
  availableModels: subscription.availableModels,
  deleteNode,
  createUserNode,
  selectNode,
  generateAIResponse,
  showToast,
  onBatchDeleteDone: () => {
    hasMultipleNodesSelected.value = false;
  },
});
const {
  deleteConfirmation,
  deleteBatchConfirmation,
  editConfirmation,
  requestDeleteBranch,
  requestDeleteBranchesBatch,
  requestEditResubmit,
  confirmDeleteBranch,
  confirmDeleteBranchesBatch,
  confirmEditResubmit,
} = confirmations;

const checkout = useCheckoutRedirect({
  analytics,
  showToast,
  refreshBalance: subscription.refreshBalance,
  refreshModels: subscription.refreshModels,
});

watch(
  currentRiver,
  (river) => {
    if (river) {
      document.title = `${river.name} - RiverChat`;
    } else {
      document.title = 'RiverChat - Branching AI Conversations | Chat with Multiple AI Models';
    }
  },
  { immediate: true }
);

watch(
  () => currentRiver.value,
  (river) => {
    if (river && currentUser.value) {
      analytics.setUserProperties({
        river_count: allRivers.value.length,
        active_river_node_count: Object.keys(river.nodes).length,
      });
    }
  },
  { deep: false }
);

onMounted(async () => {
  authLifecycle.restoreCachedUser();
  await authLifecycle.ensureSession();

  await initialize();
  hasInitialized.value = true;

  authLifecycle.listenForAuthChanges();

  restoreSavedWidth();

  onboarding.initFromSettings();
  onboarding.resolveVariant();
  await onboarding.startIfNewUser();

  checkout.handleRedirectParams();

  keyboardShortcuts.register();
});

function handleCreditWarningUpgrade(tier: 'pro' | 'max') {
  analytics.capture('upgrade_prompt_clicked', { source: 'credit_warning', target_tier: tier });
  subscription.upgradeToTier(tier);
}

async function handleAuthenticated() {
  showAuth.value = false;
  showToast('Signed in', 'success');
}

async function handleSaveSettings(newSettings: Settings) {
  await updateSettings(newSettings);
  showSettings.value = false;
  showToast('Settings saved', 'success');
}

async function handleShowRiverDashboard() {
  await refreshRivers(true);
  showRiverDashboard.value = true;
}

function handleNodeDoubleClick(node: MessageNode) {
  viewingMessage.value = node;
  showMessageViewer.value = true;
}

function handleBranchFrom(nodeId: string) {
  isNewRootMode.value = false;
  selectNode(nodeId);
  setTimeout(focusChatInput, 50);
}

async function handleCopyMessage(content: string) {
  if (await copyToClipboard(content)) {
    showToast('Copied', 'success');
  } else {
    showToast('Could not copy', 'error');
  }
}

function handleCreateRootNode() {
  selectNode(null);
  isNewRootMode.value = true;
}

function handlePaneClick() {
  isNewRootMode.value = false;
}

function handleSelectionChange(hasMultiple: boolean) {
  hasMultipleNodesSelected.value = hasMultiple;
}

async function handleChatModelChanged(modelIds: string[]) {
  await updateSettings({ selectedModelIds: modelIds }, true);
}

function handleCloseChatPanel() {
  selectNode(null);
  isNewRootMode.value = false;
}

function handlePopOutChat() {
  showChatModal.value = true;
}

function isAnyModalOpen(): boolean {
  return modals.isAnyOpen() || confirmations.isAnyConfirmationOpen();
}

const keyboardShortcuts = useKeyboardShortcuts({
  modals,
  deleteConfirmation,
  editConfirmation,
  deleteBatchConfirmation,
  currentRiver,
  selectedNodeId,
  isNewRootMode,
  isAnyModalOpen,
  selectNode,
  clearPendingMessage,
  createRootNode: handleCreateRootNode,
  branchFrom: handleBranchFrom,
  regenerate,
  editResubmit: requestEditResubmit,
  copyMessage: handleCopyMessage,
  deleteBranch: requestDeleteBranch,
  viewMessage: (node) => {
    viewingMessage.value = node;
    showMessageViewer.value = true;
  },
  toggleMinimap: handleToggleMinimap,
  zoomIn: handleZoomIn,
  zoomOut: handleZoomOut,
  zoomReset: handleZoomReset,
  selectAllNodes: handleSelectAllNodes,
  focusChatInput,
  showToast,
});

function focusChatInput() {
  const chatInput = document.querySelector<HTMLTextAreaElement>('textarea[data-chat-input]');
  chatInput?.focus();
}

function handleZoomIn() {
  graphCanvas.value?.zoomIn();
}

function handleZoomOut() {
  graphCanvas.value?.zoomOut();
}

function handleZoomReset() {
  graphCanvas.value?.fitView();
}

function handleToggleMinimap() {
  showMinimap.value = !showMinimap.value;
}

function handleSelectAllNodes() {
  if (currentRiver.value && graphCanvas.value) {
    const count = graphCanvas.value.selectAllNodes();
    showToast(`Selected ${count} messages`, 'info');
  }
}
</script>

<style>
.loading-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-background);
}

.loading-spinner {
  width: 24px;
  height: 24px;
  border: 2px solid var(--color-border-light);
  border-top-color: var(--color-text-secondary);
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

.resize-handle {
  position: absolute;
  left: -3px;
  top: 0;
  bottom: 0;
  width: 6px;
  cursor: col-resize;
  touch-action: none;
}

.resize-handle:hover,
.resize-handle:active {
  background: var(--color-border-strong);
}

body.resizing,
body.resizing * {
  user-select: none !important;
  cursor: col-resize !important;
}

@media (max-width: 768px) {
  .resize-handle {
    display: none;
  }
}
</style>
