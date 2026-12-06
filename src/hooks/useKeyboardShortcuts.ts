import { useEffect } from 'react';
import { useRiverStore } from '../stores/river';
import { useUIStore, setUI, showToast, isAnyModalOpen } from '../stores/ui';
import {
  branchFrom,
  regenerate,
  requestEditResubmit,
  requestDeleteBranch,
  copyMessage,
  viewMessage,
  createRootNode,
  closeChatPanel,
  focusChatInput,
  clearPendingMessage,
} from '../app/actions';

function closeTopOverlay(): void {
  const ui = useUIStore.getState();
  const river = useRiverStore.getState();

  if (ui.deleteConfirmation.isOpen) setUI({ deleteConfirmation: { isOpen: false, nodeId: '' } });
  else if (ui.editConfirmation.isOpen)
    setUI({ editConfirmation: { isOpen: false, nodeId: '', content: '' } });
  else if (ui.deleteBatchConfirmation.isOpen)
    setUI({ deleteBatchConfirmation: { isOpen: false, nodeIds: [] } });
  else if (ui.showChatModal) setUI({ showChatModal: false });
  else if (ui.showMessageViewer) setUI({ showMessageViewer: false });
  else if (ui.showHelp) setUI({ showHelp: false });
  else if (ui.showRiverDashboard) setUI({ showRiverDashboard: false });
  else if (ui.showAuth) setUI({ showAuth: false });
  else if (ui.showCreateRiver) {
    setUI({ showCreateRiver: false });
    clearPendingMessage();
  } else if (ui.showOnboarding) setUI({ showOnboarding: false });
  else if (ui.showWelcome) setUI({ showWelcome: false });
  else if (ui.showSettings) setUI({ showSettings: false });
  else if (river.selectedNodeId || ui.isNewRootMode) closeChatPanel();
}

function handleKeydown(e: KeyboardEvent): void {
  const target = e.target as HTMLElement | null;
  const isTyping =
    target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || !!target?.isContentEditable;

  if (e.key === 'Escape') {
    closeTopOverlay();
    return;
  }

  if (isAnyModalOpen()) return;

  const mod = e.ctrlKey || e.metaKey;
  const river = useRiverStore.getState();
  const ui = useUIStore.getState();

  if (mod && e.key === '?') {
    e.preventDefault();
    setUI({ showHelp: true });
  }
  if (mod && (e.key === 'k' || e.key === 'n')) {
    e.preventDefault();
    setUI({ showRiverDashboard: true });
  }
  if (mod && e.key === ',') {
    e.preventDefault();
    setUI({ showSettings: true });
  }
  if (e.altKey && (e.key === 'r' || e.key === 'R' || e.code === 'KeyR')) {
    e.preventDefault();
    if (river.currentRiver) createRootNode();
  }
  if (mod && e.key === 'd') {
    e.preventDefault();
    closeChatPanel();
  }
  if (mod && e.key === ']') {
    e.preventDefault();
    if (river.selectedNodeId || ui.isNewRootMode) closeChatPanel();
  }
  if (mod && e.key === '[') {
    e.preventDefault();
    focusChatInput();
  }
  if (mod && e.key === 'm') {
    e.preventDefault();
    setUI({ showMinimap: !ui.showMinimap });
  }
  if (mod && (e.key === '+' || e.key === '=')) {
    e.preventDefault();
    ui.graphApi?.zoomIn();
  }
  if (mod && e.key === '-') {
    e.preventDefault();
    ui.graphApi?.zoomOut();
  }
  if (mod && e.key === '0') {
    e.preventDefault();
    ui.graphApi?.fitView();
  }
  if (mod && e.key === 'a' && !isTyping) {
    e.preventDefault();
    if (river.currentRiver && ui.graphApi) {
      showToast(`Selected ${ui.graphApi.selectAllNodes()} messages`, 'info');
    }
  }

  const nodeId = river.selectedNodeId;
  if (!nodeId || !river.currentRiver) return;
  const node = river.currentRiver.nodes[nodeId];

  if (mod && e.key === 'b') {
    e.preventDefault();
    branchFrom(nodeId);
  }
  if (mod && e.key === 'g') {
    e.preventDefault();
    if (node?.type === 'ai' && node.parentId) void regenerate(node.id);
    else showToast('Can only regenerate AI responses', 'error');
  }
  if (mod && e.key === 'e') {
    e.preventDefault();
    if (node?.type === 'user') requestEditResubmit(nodeId);
    else showToast('Can only edit user messages', 'error');
  }
  if (mod && e.key === 'c' && !isTyping) {
    if (!window.getSelection()?.toString() && node) {
      e.preventDefault();
      void copyMessage(node.content);
    }
  }
  if (mod && e.shiftKey && (e.key === 'V' || e.key === 'v') && !isTyping) {
    e.preventDefault();
    viewMessage(nodeId);
  }
  if (mod && (e.key === 'Delete' || e.key === 'Backspace') && !isTyping) {
    e.preventDefault();
    requestDeleteBranch(nodeId);
  }
}

export function useKeyboardShortcuts(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, [enabled]);
}
