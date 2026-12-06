import type { LLMModel } from '../types';
import { resolveModelIds, DEFAULT_MODEL_ID } from '../types';
import { useRiverStore, selectCurrentPath } from '../stores/river';
import { useSubscriptionStore } from '../stores/subscription';
import { useUIStore, setUI, showToast, tourSettings, TOUR_TIPS } from '../stores/ui';
import { analytics } from '../lib/analytics';
import { copyToClipboard } from '../lib/clipboard';
import { AuthService } from '../services/auth';
import { auth } from '../config/firebase';

const river = () => useRiverStore.getState();
const ui = () => useUIStore.getState();
const models = () => useSubscriptionStore.getState().availableModels;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

interface PendingMessage {
  content: string;
  models: LLMModel[];
  webSearchEnabled: boolean;
}

let pendingMessage: PendingMessage | null = null;

export function clearPendingMessage() {
  pendingMessage = null;
}

async function generateAll(
  userNodeId: string,
  list: LLMModel[],
  webSearchEnabled: boolean,
  fallback: string
) {
  const results = await Promise.allSettled(
    list.map((model) => river().generateAIResponse(userNodeId, model, webSearchEnabled))
  );
  const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failure) showToast(errorMessage(failure.reason, fallback), 'error');
}

async function withSending(fallback: string, task: () => Promise<void>) {
  setUI({ isSendingMessage: true });
  try {
    await task();
  } catch (error) {
    showToast(errorMessage(error, fallback), 'error');
  } finally {
    setUI({ isSendingMessage: false });
  }
}

export async function sendMessage(content: string, list: LLMModel[], webSearchEnabled: boolean) {
  if (!river().currentRiver) {
    pendingMessage = { content, models: list, webSearchEnabled };
    setUI({ showCreateRiver: true });
    return;
  }

  await withSending('Failed to send message', async () => {
    const path = selectCurrentPath(river());
    const parentId = ui().isNewRootMode ? null : (path[path.length - 1]?.id ?? null);
    setUI({ isNewRootMode: false });

    const userNode = river().createUserNode(content, parentId);
    river().selectNode(userNode.id);

    analytics.capture('message_sent', {
      model_count: list.length,
      is_root: parentId === null,
      web_search: webSearchEnabled,
    });
    recordMessageMilestones();

    await generateAll(userNode.id, list, webSearchEnabled, 'Failed to send message');
    setUI({ hasReceivedFirstAIResponse: true });
  });
}

export async function resend(userNodeId: string, list: LLMModel[], webSearchEnabled: boolean) {
  const node = river().currentRiver?.nodes[userNodeId];
  if (!node || node.type !== 'user') return;
  await withSending('Failed to resend message', () =>
    generateAll(userNodeId, list, webSearchEnabled, 'Failed to resend message')
  );
}

export async function branchFromSelection(
  nodeId: string,
  highlightedText: string,
  prompt: string,
  list: LLMModel[],
  webSearchEnabled: boolean
) {
  if (!river().currentRiver) return;
  await withSending('Failed to create branch', async () => {
    const branchNode = river().createBranchNode(nodeId, highlightedText, prompt);
    await generateAll(branchNode.id, list, webSearchEnabled, 'Failed to create branch');
  });
}

export async function regenerate(aiNodeId: string) {
  const aiNode = river().currentRiver?.nodes[aiNodeId];
  if (!aiNode?.parentId) return;

  const modelId = aiNode.model?.id || river().settings.lastUsedModelId || DEFAULT_MODEL_ID;
  const model = resolveModelIds([modelId], models())[0] ?? aiNode.model ?? models()[0];
  if (!model) {
    showToast('No models available', 'error');
    return;
  }

  try {
    await river().generateAIResponse(aiNode.parentId, model, false);
  } catch (error) {
    showToast(errorMessage(error, 'Failed to regenerate response'), 'error');
  }
}

export function selectedModelsOrDefault(): LLMModel[] {
  const settings = river().settings;
  const ids = settings.selectedModelIds?.length
    ? settings.selectedModelIds
    : [settings.lastUsedModelId || DEFAULT_MODEL_ID];
  const list = resolveModelIds(ids, models());
  if (list.length === 0 && models()[0]) list.push(models()[0]!);
  return list;
}

async function withRiverOperation(fallback: string, task: () => Promise<void>) {
  setUI({ isRiverOperationLoading: true });
  try {
    await task();
  } catch {
    showToast(fallback, 'error');
  } finally {
    setUI({ isRiverOperationLoading: false });
  }
}

export const riverOps = {
  create: (name: string) =>
    withRiverOperation('Failed to create river', async () => {
      const created = await river().createRiver(name);
      analytics.capture('river_created', { source: 'dashboard' });
      showToast(`Created "${created.name}"`, 'success');
    }),

  createFromModal: (name: string) => {
    const saved = pendingMessage;
    pendingMessage = null;
    return withRiverOperation('Failed to create river', async () => {
      const created = await river().createRiver(name);
      showToast(`Created "${created.name}"`, 'success');
      if (saved && river().currentRiver) {
        await sendMessage(saved.content, saved.models, saved.webSearchEnabled);
      }
    });
  },

  open: (riverId: string) =>
    withRiverOperation('Failed to load river', async () => {
      if (await river().loadRiver(riverId)) showToast('River loaded', 'success');
    }),

  rename: (riverId: string, newName: string) =>
    withRiverOperation('Failed to rename river', async () => {
      await river().renameRiver(riverId, newName);
      showToast('River renamed', 'success');
    }),

  remove: (riverId: string) =>
    withRiverOperation('Failed to delete river', async () => {
      const target = river().allRivers.find((r) => r.id === riverId);
      await river().deleteRiver(riverId);
      showToast(`Deleted "${target?.name}"`, 'success');
    }),
};

export function requestDeleteBranch(nodeId: string) {
  setUI({ deleteConfirmation: { isOpen: true, nodeId } });
}

export function requestDeleteBranchesBatch(nodeIds: string[]) {
  setUI({ deleteBatchConfirmation: { isOpen: true, nodeIds } });
}

export function requestEditResubmit(nodeId: string) {
  const node = river().currentRiver?.nodes[nodeId];
  if (!node) return;
  setUI({ editConfirmation: { isOpen: true, nodeId, content: node.content } });
}

export function confirmDeleteBranch() {
  const { nodeId } = ui().deleteConfirmation;
  setUI({ deleteConfirmation: { isOpen: false, nodeId: '' } });
  if (!nodeId) return;
  river().deleteNode(nodeId);
  showToast('Branch deleted', 'success');
}

export function confirmDeleteBranchesBatch() {
  const { nodeIds } = ui().deleteBatchConfirmation;
  const current = river().currentRiver;
  setUI({ deleteBatchConfirmation: { isOpen: false, nodeIds: [] }, hasMultipleNodesSelected: false });
  if (nodeIds.length === 0 || !current) return;

  const selected = new Set(nodeIds);
  const roots = nodeIds.filter((id) => {
    let parentId = current.nodes[id]?.parentId ?? null;
    if (!current.nodes[id]) return false;
    while (parentId) {
      if (selected.has(parentId)) return false;
      parentId = current.nodes[parentId]?.parentId ?? null;
    }
    return true;
  });
  for (const id of roots) river().deleteNode(id);
  showToast(`Deleted ${nodeIds.length} messages`, 'success');
}

export function confirmEditResubmit() {
  const { nodeId, content } = ui().editConfirmation;
  const newContent = content.trim();
  const original = river().currentRiver?.nodes[nodeId];
  if (!original || !newContent) return;

  setUI({ editConfirmation: { isOpen: false, nodeId: '', content: '' } });
  if (newContent === original.content) return;

  const list = selectedModelsOrDefault();
  if (list.length === 0) {
    showToast('No models available', 'error');
    return;
  }

  const edited = river().createUserNode(newContent, original.parentId);
  if (original.branchMetadata) {
    river().setBranchMetadata(edited.id, {
      ...original.branchMetadata,
      elaborationPrompt: newContent,
    });
  }
  river().selectNode(edited.id);
  void generateAll(edited.id, list, false, 'Failed to send message');
}

export function closeAllConfirmations() {
  setUI({
    deleteConfirmation: { isOpen: false, nodeId: '' },
    deleteBatchConfirmation: { isOpen: false, nodeIds: [] },
    editConfirmation: { isOpen: false, nodeId: '', content: '' },
  });
}

const ONBOARDING_VARIANTS = ['control', 'inline-chat', 'auto-river'];

function persistTourState() {
  void river().updateSettings({ ...river().settings, ...tourSettings() });
}

export const onboarding = {
  initFromSettings() {
    const settings = river().settings;
    setUI({
      dismissedTips: settings.dismissedTips ?? [],
      messageCount: settings.messageCount ?? 0,
      sessionCount: (settings.sessionCount ?? 0) + 1,
    });
    if (!settings.firstVisitTimestamp) {
      river().patchSettings({ firstVisitTimestamp: Date.now() });
    }
  },

  resolveVariant() {
    const variant = analytics.getFeatureFlag('onboarding-variant');
    setUI({
      onboardingVariant:
        typeof variant === 'string' && ONBOARDING_VARIANTS.includes(variant)
          ? variant
          : 'inline-chat',
    });
  },

  async startIfNewUser() {
    const user = ui().currentUser;
    if ((user && !user.isAnonymous) || river().allRivers.length !== 0) return;

    try {
      await river().createRiver('My First River');
      setUI({ isNewRootMode: true });
      analytics.capture('onboarding_river_auto_created');
    } catch (error) {
      console.error('[App] Failed to auto-create onboarding river:', error);
    }

    const current = river().currentRiver;
    if (current && Object.keys(current.nodes).length > 0) return;

    const variant = ui().onboardingVariant;
    analytics.capture('onboarding_variant_shown', { variant });
    if (variant === 'control') setUI({ showWelcome: true });
    else if (variant === 'inline-chat') setUI({ showOnboarding: true });
  },

  async handleFirstMessage(content: string) {
    setUI({ showOnboarding: false });
    analytics.capture('first_message_sent', { source: 'onboarding_modal' });

    if (!river().currentRiver) {
      await river().createRiver(content.slice(0, 30) + (content.length > 30 ? '...' : ''));
      setUI({ isNewRootMode: true });
    }

    const ids = river().settings.selectedModelIds.length
      ? river().settings.selectedModelIds
      : [DEFAULT_MODEL_ID];
    const list = resolveModelIds(ids, models());
    if (list.length > 0) await sendMessage(content, list, false);
  },

  dismissTip(tipId: string) {
    if (!ui().dismissedTips.includes(tipId)) {
      setUI({ dismissedTips: [...ui().dismissedTips, tipId] });
    }
    persistTourState();
  },

  dismissAllTips() {
    setUI({ dismissedTips: TOUR_TIPS.map((t) => t.id) });
    persistTourState();
  },
};

function recordMessageMilestones() {
  setUI({ messageCount: ui().messageCount + 1 });
  persistTourState();

  if (!ui().currentUser?.isAnonymous) return;
  const count = ui().messageCount;
  const rivers = river().allRivers.length;
  const firstVisit = river().settings.firstVisitTimestamp;

  if (count === 3) {
    setUI({
      authPromptMessage: 'Sign in to save your conversations across devices',
      showAuthPrompt: true,
    });
    analytics.capture('upgrade_prompt_shown', { source: 'auth_banner', trigger: 'third_message' });
  } else if (rivers >= 2 && count >= 5) {
    setUI({
      authPromptMessage: `You have ${rivers} conversations. Sign in to keep them safe.`,
      showAuthPrompt: true,
    });
    analytics.capture('upgrade_prompt_shown', {
      source: 'auth_banner',
      trigger: 'multiple_rivers',
    });
  } else if (firstVisit && Date.now() - firstVisit > 7 * 24 * 60 * 60 * 1000) {
    setUI({
      authPromptMessage: "You've been using RiverChat for a week. Sign in to sync your data.",
      showAuthPrompt: true,
    });
    analytics.capture('upgrade_prompt_shown', { source: 'auth_banner', trigger: 'seven_days' });
  }
}

export const authLifecycle = {
  restoreCachedUser() {
    const cached = AuthService.getCachedAuthState();
    if (cached) {
      setUI({
        currentUser: { uid: cached.uid, email: cached.email, displayName: cached.displayName },
      });
    }
  },

  async ensureSession() {
    await auth.authStateReady();
    if (!auth.currentUser) await AuthService.signInAnonymouslyIfNeeded();
  },

  listenForAuthChanges(): () => void {
    let isFirstAuthCheck = true;
    return AuthService.onAuthStateChanged(async (user) => {
      const previous = ui().currentUser;
      const wasLoggedIn = !!previous;
      const wasAnonymous = previous?.isAnonymous ?? false;
      setUI({ currentUser: user });

      if (user) {
        if (!isFirstAuthCheck && (!wasLoggedIn || (wasAnonymous && !user.isAnonymous))) {
          river().patchSettings({ selectedModelIds: [] });
          await river().initialize(true);
        }
      } else if (wasLoggedIn) {
        await river().initialize();
      }
      isFirstAuthCheck = false;
    });
  },

  async logout() {
    try {
      setUI({ isAuthenticating: true });
      await AuthService.logout();
      river().clearState();
      showToast('Signed out', 'success');
      setTimeout(() => window.location.reload(), 500);
    } catch (error) {
      console.error('Logout error:', error);
      showToast('Failed to sign out', 'error');
    } finally {
      setUI({ isAuthenticating: false });
    }
  },
};

export function handleCheckoutRedirect() {
  const params = new URLSearchParams(window.location.search);
  const subscription = useSubscriptionStore.getState();
  const checkout = params.get('checkout');
  const topup = params.get('topup');
  if (!checkout && !topup) return;

  if (checkout === 'success') {
    analytics.capture('checkout_completed');
    showToast('Subscription updated', 'success');
    void subscription.refreshBalance();
    void subscription.refreshModels();
  } else if (checkout === 'cancel') {
    analytics.capture('checkout_cancelled');
    showToast('Checkout cancelled', 'info');
  } else if (topup === 'success') {
    showToast('Credits added', 'success');
    void subscription.refreshBalance();
  } else if (topup === 'cancel') {
    showToast('Top-up cancelled', 'info');
  }
  window.history.replaceState({}, '', window.location.pathname);
}

export async function copyMessage(content: string) {
  if (await copyToClipboard(content)) showToast('Copied', 'success');
  else showToast('Could not copy', 'error');
}

export function createRootNode() {
  river().selectNode(null);
  setUI({ isNewRootMode: true });
}

export function closeChatPanel() {
  river().selectNode(null);
  setUI({ isNewRootMode: false });
}

export function focusChatInput() {
  document.querySelector<HTMLTextAreaElement>('textarea[data-chat-input]')?.focus();
}

export function branchFrom(nodeId: string) {
  setUI({ isNewRootMode: false });
  river().selectNode(nodeId);
  setTimeout(focusChatInput, 50);
}

export function viewMessage(nodeId: string) {
  const node = river().currentRiver?.nodes[nodeId];
  if (node) setUI({ viewingMessage: node, showMessageViewer: true });
}

export async function showRiverDashboard() {
  await river().refreshRivers(true);
  setUI({ showRiverDashboard: true });
}

export async function setChatModels(modelIds: string[]) {
  await river().updateSettings({ selectedModelIds: modelIds }, true);
}

export function upgradeFromCreditWarning(tier: 'pro' | 'max') {
  analytics.capture('upgrade_prompt_clicked', { source: 'credit_warning', target_tier: tier });
  void useSubscriptionStore.getState().upgradeToTier(tier);
}
