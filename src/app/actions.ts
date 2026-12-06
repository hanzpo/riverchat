import type { User } from 'firebase/auth';
import type { LLMModel, MessageNode } from '../types';
import { DEFAULT_MODEL, findModel, resolveModelIds } from '../config/models';
import { useRiverStore, selectCurrentPath, focusedNodeId } from '../stores/river';
import { useSubscriptionStore, type PaidTier } from '../stores/subscription';
import {
  useUIStore,
  setUI,
  showToast,
  openDialog,
  closeDialog,
  tourSettings,
  TOUR_TIPS,
  type ChatPanelUser,
} from '../stores/ui';
import { analytics } from '../lib/analytics';
import { copyToClipboard } from '../lib/clipboard';
import { AuthService } from '../services/auth';

const river = () => useRiverStore.getState();
const ui = () => useUIStore.getState();

const VISITED_KEY = 'riverchat:visited';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function toPanelUser(user: User | null): ChatPanelUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    isAnonymous: user.isAnonymous,
  };
}

function isFirstVisit(): boolean {
  if (localStorage.getItem(VISITED_KEY)) return false;
  return !Object.keys(localStorage).some((key) => key.startsWith('riverchat'));
}

let bootRun: Promise<void> | null = null;
let loadedUid: string | null = null;

export function boot(): Promise<void> {
  bootRun ??= (async () => {
    if (isFirstVisit()) openDialog({ kind: 'onboarding' });
    localStorage.setItem(VISITED_KEY, '1');

    const cached = AuthService.cachedUser();
    if (cached) setUI({ currentUser: cached });

    try {
      await AuthService.ensureAnonymousSession();
    } catch (error) {
      console.error('[App] Failed to start a session:', error);
    }
    const user = await AuthService.currentUser();
    loadedUid = user?.uid ?? null;
    setUI({ currentUser: toPanelUser(user) });
    void useSubscriptionStore.getState().refreshBalance();
    await river().initialize();
    startTour();
    setUI({ booted: true });
    listenForAuthChanges();
    handleCheckoutRedirect();
  })();
  return bootRun;
}

function listenForAuthChanges() {
  AuthService.onAuthStateChanged((user) => {
    setUI({ currentUser: toPanelUser(user) });
    if (!user) {
      void AuthService.ensureAnonymousSession();
      return;
    }
    if (user.uid === loadedUid) return;
    loadedUid = user.uid;
    void useSubscriptionStore.getState().refreshBalance();
    void river().initialize();
  });
}

export function selectedModels(): LLMModel[] {
  const list = resolveModelIds(river().settings.selectedModelIds);
  return list.length > 0 ? list : [DEFAULT_MODEL];
}

function replyModel(node: MessageNode): LLMModel {
  return findModel(node.model?.id) ?? selectedModels()[0]!;
}

function riverNameFrom(content: string): string {
  const line = content.trim().split('\n')[0]!;
  return line.length > 40 ? `${line.slice(0, 40).trimEnd()}…` : line;
}

async function generateAll(userNodeId: string, list: LLMModel[], webSearchEnabled: boolean) {
  const results = await Promise.allSettled(
    list.map((model) => river().generateAIResponse(userNodeId, model, webSearchEnabled))
  );
  const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failure) showToast(errorMessage(failure.reason, 'Could not get a reply'), 'error');
}

async function withSending(task: () => Promise<void>) {
  setUI({ isSendingMessage: true });
  try {
    await task();
  } catch (error) {
    showToast(errorMessage(error, 'Could not send the message'), 'error');
  } finally {
    setUI({ isSendingMessage: false });
  }
}

function ensureRiver(content: string) {
  if (river().currentRiver) return;
  river()
    .createRiver(riverNameFrom(content))
    .catch((error) => showToast(errorMessage(error, 'Could not save the river'), 'error'));
}

export async function sendMessage(content: string, list: LLMModel[], webSearchEnabled: boolean) {
  if (list.length === 0) return;
  await withSending(async () => {
    await boot();
    const focus = river().focus;
    ensureRiver(content);
    const tail = focus.kind === 'node' ? selectCurrentPath(river()).at(-1) : undefined;
    const userNode = river().createUserNode(content, tail?.id ?? null);
    river().selectNode(userNode.id);

    analytics.capture('message_sent', {
      model_count: list.length,
      is_root: !tail,
      web_search: webSearchEnabled,
    });
    recordMessageMilestones();

    await generateAll(userNode.id, list, webSearchEnabled);
    setUI({ hasReceivedFirstAIResponse: true });
  });
}

export async function resend(userNodeId: string, list: LLMModel[], webSearchEnabled: boolean) {
  const node = river().currentRiver?.nodes[userNodeId];
  if (!node || node.type !== 'user') return;
  await withSending(() => generateAll(userNodeId, list, webSearchEnabled));
}

export async function branchFromSelection(
  nodeId: string,
  highlightedText: string,
  prompt: string,
  list: LLMModel[],
  webSearchEnabled: boolean
) {
  await withSending(async () => {
    const branchNode = river().createBranchNode(nodeId, highlightedText, prompt);
    await generateAll(branchNode.id, list, webSearchEnabled);
  });
}

export async function regenerate(aiNodeId: string) {
  const aiNode = river().currentRiver?.nodes[aiNodeId];
  if (aiNode?.type !== 'ai' || !aiNode.parentId) return;
  await withSending(() => generateAll(aiNode.parentId!, [replyModel(aiNode)], false));
}

export function continueReply(aiNode: MessageNode) {
  void sendMessage('Continue', [replyModel(aiNode)], false);
}

export function setChatModels(modelIds: string[]) {
  if (modelIds.length > 0) river().updateSettings({ selectedModelIds: modelIds });
}

export function upgrade(tier: PaidTier, source: string) {
  analytics.capture('upgrade_prompt_clicked', { source, target_tier: tier });
  useSubscriptionStore
    .getState()
    .upgradeToTier(tier)
    .catch((error) => showToast(errorMessage(error, 'Could not start checkout'), 'error'));
}

async function withRiverOperation(fallback: string, task: () => Promise<void>) {
  setUI({ isRiverOperationLoading: true });
  try {
    await task();
  } catch (error) {
    showToast(errorMessage(error, fallback), 'error');
  } finally {
    setUI({ isRiverOperationLoading: false });
  }
}

export const riverOps = {
  create: (name: string) =>
    withRiverOperation('Could not create the river', async () => {
      const created = river().createRiver(name);
      closeDialog();
      startNewThread();
      await created;
    }),

  open: (riverId: string) =>
    withRiverOperation('Could not open the river', async () => {
      closeDialog();
      if (river().currentRiver?.id !== riverId) await river().loadRiver(riverId);
    }),

  rename: (riverId: string, newName: string) =>
    withRiverOperation('Could not rename the river', () => river().renameRiver(riverId, newName)),

  remove: (riverId: string) =>
    withRiverOperation('Could not delete the river', async () => {
      const wasCurrent = river().currentRiver?.id === riverId;
      await river().deleteRiver(riverId);
      const next = river().allRivers[0];
      if (wasCurrent && next) await river().loadRiver(next.id);
    }),
};

export function requestDelete(nodeIds: string[]) {
  if (nodeIds.length > 0) openDialog({ kind: 'delete', nodeIds });
}

export function requestEdit(nodeId: string) {
  if (river().currentRiver?.nodes[nodeId]?.type === 'user') openDialog({ kind: 'edit', nodeId });
}

export function viewMessage(nodeId: string) {
  if (river().currentRiver?.nodes[nodeId]) openDialog({ kind: 'message', nodeId });
}

export function deleteBranches(nodeIds: string[]) {
  const current = river().currentRiver;
  if (!current) return;
  const selected = new Set(nodeIds);
  const hasSelectedAncestor = (id: string) => {
    let parentId = current.nodes[id]?.parentId ?? null;
    while (parentId) {
      if (selected.has(parentId)) return true;
      parentId = current.nodes[parentId]?.parentId ?? null;
    }
    return false;
  };
  for (const id of nodeIds) {
    if (current.nodes[id] && !hasSelectedAncestor(id)) river().deleteNode(id);
  }
}

export function editAndResend(nodeId: string, content: string) {
  const newContent = content.trim();
  const original = river().currentRiver?.nodes[nodeId];
  if (!original || !newContent || newContent === original.content) return;

  const edited = river().createUserNode(newContent, original.parentId);
  if (original.branchMetadata) {
    river().setBranchMetadata(edited.id, {
      ...original.branchMetadata,
      elaborationPrompt: newContent,
    });
  }
  river().selectNode(edited.id);
  void withSending(() => generateAll(edited.id, selectedModels(), false));
}

function startTour() {
  const settings = river().settings;
  setUI({
    dismissedTips: settings.dismissedTips ?? [],
    messageCount: settings.messageCount ?? 0,
    sessionCount: (settings.sessionCount ?? 0) + 1,
  });
  river().updateSettings({
    ...tourSettings(),
    firstVisitTimestamp: settings.firstVisitTimestamp ?? Date.now(),
  });
}

export const onboarding = {
  sendFirstMessage(content: string) {
    closeDialog();
    analytics.capture('first_message_sent', { source: 'onboarding_modal' });
    void sendMessage(content, selectedModels(), false);
  },

  skip() {
    closeDialog();
    startNewThread();
  },

  dismissTip(tipId: string) {
    if (!ui().dismissedTips.includes(tipId)) {
      setUI({ dismissedTips: [...ui().dismissedTips, tipId] });
    }
    river().updateSettings(tourSettings());
  },

  dismissAllTips() {
    setUI({ dismissedTips: TOUR_TIPS.map((t) => t.id) });
    river().updateSettings(tourSettings());
  },
};

function recordMessageMilestones() {
  setUI({ messageCount: ui().messageCount + 1 });
  river().updateSettings(tourSettings());

  if (!ui().currentUser?.isAnonymous) return;
  const count = ui().messageCount;
  const rivers = river().allRivers.length;
  const firstVisit = river().settings.firstVisitTimestamp;

  const prompt =
    count === 3
      ? { trigger: 'third_message', message: 'Sign in to keep your conversations on every device' }
      : rivers >= 2 && count === 5
        ? { trigger: 'multiple_rivers', message: `Sign in to keep your ${rivers} rivers safe` }
        : firstVisit && Date.now() - firstVisit > WEEK_MS && !ui().authPrompt
          ? { trigger: 'seven_days', message: 'Sign in to sync your rivers' }
          : null;
  if (!prompt) return;
  setUI({ authPrompt: prompt.message });
  analytics.capture('upgrade_prompt_shown', { source: 'auth_banner', trigger: prompt.trigger });
}

export async function signInWithGoogle(useExistingAccount = false) {
  await AuthService.signInWithGoogle(useExistingAccount);
  setUI({ currentUser: toPanelUser((await AuthService.currentUser()) ?? null), authPrompt: null });
  closeDialog();
  showToast('Signed in', 'success');
}

export async function logout() {
  setUI({ signingOut: true });
  try {
    await AuthService.logout();
    river().clearState();
    window.location.reload();
  } catch (error) {
    console.error('Logout error:', error);
    showToast('Could not sign out', 'error');
    setUI({ signingOut: false });
  }
}

function handleCheckoutRedirect() {
  const params = new URLSearchParams(window.location.search);
  const checkout = params.get('checkout');
  const topup = params.get('topup');
  if (!checkout && !topup) return;

  if (checkout === 'success') {
    analytics.capture('checkout_completed');
    showToast('Plan updated', 'success');
  } else if (checkout === 'cancel') {
    analytics.capture('checkout_cancelled');
  } else if (topup === 'success') {
    showToast('Credits added', 'success');
  }
  window.history.replaceState({}, '', window.location.pathname);
}

export async function copyMessage(content: string) {
  if (await copyToClipboard(content)) showToast('Copied', 'success');
  else showToast('Could not copy', 'error');
}

export function startNewThread() {
  river().setFocus({ kind: 'new-thread' });
}

export function closeThread() {
  river().setFocus({ kind: 'none' });
  setUI({ threadLayout: 'panel' });
}

export function focusChatInput() {
  document.querySelector<HTMLTextAreaElement>('textarea[data-chat-input]')?.focus();
}

export function closeTopLayer() {
  const state = ui();
  if (state.dialog) closeDialog();
  else if (state.threadLayout === 'full') setUI({ threadLayout: 'panel' });
  else if (state.page === 'settings') setUI({ page: 'canvas' });
  else if (river().focus.kind !== 'none') closeThread();
}

export function selectedNodeId(): string | null {
  return focusedNodeId(river().focus);
}
