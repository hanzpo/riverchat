import { create } from 'zustand';
import type { User as FirebaseUser } from 'firebase/auth';
import type { MessageNode, Settings } from '../types';

export type ChatPanelUser = Pick<FirebaseUser, 'uid' | 'email' | 'displayName'> &
  Partial<Pick<FirebaseUser, 'isAnonymous'>>;

export type ToastType = 'info' | 'success' | 'error';

export const MODAL_KEYS = [
  'showWelcome',
  'showSettings',
  'showRiverDashboard',
  'showMessageViewer',
  'showHelp',
  'showChatModal',
  'showAuth',
  'showCreateRiver',
  'showOnboarding',
] as const;

export type ModalKey = (typeof MODAL_KEYS)[number];

export interface TourTip {
  id: string;
  message: string;
  trigger: 'first_ai_response' | 'third_message' | 'fifth_message' | 'second_session';
}

export const TOUR_TIPS: TourTip[] = [
  {
    id: 'click_node',
    message: 'Click any node in the graph to see the full conversation path.',
    trigger: 'first_ai_response',
  },
  {
    id: 'add_model',
    message: 'Add another model to compare responses side by side.',
    trigger: 'third_message',
  },
  {
    id: 'highlight_text',
    message: 'Highlight text in any AI response to branch the conversation.',
    trigger: 'fifth_message',
  },
  {
    id: 'new_root',
    message: 'Start a new thread in the same river to explore a different angle.',
    trigger: 'second_session',
  },
];

export interface GraphApi {
  zoomIn: () => void;
  zoomOut: () => void;
  fitView: () => void;
  selectAllNodes: () => number;
}

export interface UIState extends Record<ModalKey, boolean> {
  hasInitialized: boolean;
  currentUser: ChatPanelUser | null;
  isAuthenticating: boolean;

  toast: { visible: boolean; message: string; type: ToastType };

  isNewRootMode: boolean;
  hasMultipleNodesSelected: boolean;
  showMinimap: boolean;
  viewingMessage: MessageNode | null;
  isSendingMessage: boolean;
  isRiverOperationLoading: boolean;

  deleteConfirmation: { isOpen: boolean; nodeId: string };
  deleteBatchConfirmation: { isOpen: boolean; nodeIds: string[] };
  editConfirmation: { isOpen: boolean; nodeId: string; content: string };

  onboardingVariant: string;
  authPromptMessage: string;
  showAuthPrompt: boolean;

  dismissedTips: string[];
  messageCount: number;
  sessionCount: number;
  hasReceivedFirstAIResponse: boolean;

  graphApi: GraphApi | null;
}

export const useUIStore = create<UIState>()(() => ({
  showWelcome: false,
  showSettings: false,
  showRiverDashboard: false,
  showMessageViewer: false,
  showHelp: false,
  showChatModal: false,
  showAuth: false,
  showCreateRiver: false,
  showOnboarding: false,

  hasInitialized: false,
  currentUser: null,
  isAuthenticating: false,

  toast: { visible: false, message: '', type: 'info' },

  isNewRootMode: false,
  hasMultipleNodesSelected: false,
  showMinimap: true,
  viewingMessage: null,
  isSendingMessage: false,
  isRiverOperationLoading: false,

  deleteConfirmation: { isOpen: false, nodeId: '' },
  deleteBatchConfirmation: { isOpen: false, nodeIds: [] },
  editConfirmation: { isOpen: false, nodeId: '', content: '' },

  onboardingVariant: 'control',
  authPromptMessage: '',
  showAuthPrompt: false,

  dismissedTips: [],
  messageCount: 0,
  sessionCount: 0,
  hasReceivedFirstAIResponse: false,

  graphApi: null,
}));

export const setUI = useUIStore.setState;

let toastTimeout: ReturnType<typeof setTimeout> | null = null;

export function showToast(message: string, type: ToastType = 'info') {
  if (toastTimeout) clearTimeout(toastTimeout);
  setUI({ toast: { visible: true, message, type } });
  toastTimeout = setTimeout(() => {
    toastTimeout = null;
    setUI((s) => ({ toast: { ...s.toast, visible: false } }));
  }, 3000);
}

export function isAnyModalOpen(s: UIState = useUIStore.getState()): boolean {
  return (
    MODAL_KEYS.some((key) => s[key]) ||
    s.deleteConfirmation.isOpen ||
    s.deleteBatchConfirmation.isOpen ||
    s.editConfirmation.isOpen
  );
}

export function activeTip(
  s: Pick<
    UIState,
    'dismissedTips' | 'messageCount' | 'sessionCount' | 'hasReceivedFirstAIResponse'
  >
): TourTip | null {
  for (const tip of TOUR_TIPS) {
    if (s.dismissedTips.includes(tip.id)) continue;
    if (tip.trigger === 'first_ai_response' && s.hasReceivedFirstAIResponse) return tip;
    if (tip.trigger === 'third_message' && s.messageCount >= 3) return tip;
    if (tip.trigger === 'fifth_message' && s.messageCount >= 5) return tip;
    if (tip.trigger === 'second_session' && s.sessionCount >= 2) return tip;
  }
  return null;
}

export function tourSettings(s: UIState = useUIStore.getState()): Partial<Settings> {
  return {
    dismissedTips: s.dismissedTips,
    messageCount: s.messageCount,
    sessionCount: s.sessionCount,
  };
}
