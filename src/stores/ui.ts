import { create } from 'zustand';
import type { User as FirebaseUser } from 'firebase/auth';
import type { Settings } from '../types';

export type ChatPanelUser = Pick<FirebaseUser, 'uid' | 'email' | 'displayName'> &
  Partial<Pick<FirebaseUser, 'isAnonymous'>>;

export type ToastType = 'info' | 'success' | 'error';

export type Dialog =
  | { kind: 'onboarding' }
  | { kind: 'rivers' }
  | { kind: 'shortcuts' }
  | { kind: 'auth' }
  | { kind: 'message'; nodeId: string }
  | { kind: 'delete'; nodeIds: string[] }
  | { kind: 'edit'; nodeId: string };

export type Page = 'canvas' | 'settings';

export type ThreadLayout = 'panel' | 'full';

export interface TourTip {
  id: string;
  message: string;
  isDue: (s: TourProgress) => boolean;
}

interface TourProgress {
  messageCount: number;
  sessionCount: number;
  hasReceivedFirstAIResponse: boolean;
}

export const TOUR_TIPS: TourTip[] = [
  {
    id: 'click_node',
    message: 'Click any message in the graph to see its whole thread.',
    isDue: (s) => s.hasReceivedFirstAIResponse,
  },
  {
    id: 'add_model',
    message: 'Add another model to compare answers side by side.',
    isDue: (s) => s.messageCount >= 3,
  },
  {
    id: 'highlight_text',
    message: 'Select text in a reply to branch from it.',
    isDue: (s) => s.messageCount >= 5,
  },
  {
    id: 'new_root',
    message: 'Start a new thread in the same river to try a different angle.',
    isDue: (s) => s.sessionCount >= 2,
  },
];

export interface GraphApi {
  zoomIn: () => void;
  zoomOut: () => void;
  fitView: () => void;
  selectAll: () => void;
  deleteSelected: () => boolean;
}

export interface UIState extends TourProgress {
  booted: boolean;
  page: Page;
  dialog: Dialog | null;
  threadLayout: ThreadLayout;
  currentUser: ChatPanelUser | null;
  signingOut: boolean;
  toast: { message: string; type: ToastType } | null;
  authPrompt: string | null;
  hasMultipleNodesSelected: boolean;
  showMinimap: boolean;
  isSendingMessage: boolean;
  isRiverOperationLoading: boolean;
  dismissedTips: string[];
  graphApi: GraphApi | null;
}

export const useUIStore = create<UIState>()(() => ({
  booted: false,
  page: 'canvas',
  dialog: null,
  threadLayout: 'panel',
  currentUser: null,
  signingOut: false,
  toast: null,
  authPrompt: null,
  hasMultipleNodesSelected: false,
  showMinimap: true,
  isSendingMessage: false,
  isRiverOperationLoading: false,
  dismissedTips: [],
  messageCount: 0,
  sessionCount: 0,
  hasReceivedFirstAIResponse: false,
  graphApi: null,
}));

export const setUI = useUIStore.setState;

export const openDialog = (dialog: Dialog) => setUI({ dialog });
export const closeDialog = () => setUI({ dialog: null });

let toastTimeout: ReturnType<typeof setTimeout> | null = null;

export function showToast(message: string, type: ToastType = 'info') {
  if (toastTimeout) clearTimeout(toastTimeout);
  setUI({ toast: { message, type } });
  toastTimeout = setTimeout(() => {
    toastTimeout = null;
    setUI({ toast: null });
  }, 3000);
}

export function activeTip(s: UIState): TourTip | null {
  return TOUR_TIPS.find((tip) => !s.dismissedTips.includes(tip.id) && tip.isDue(s)) ?? null;
}

export function tourSettings(s: UIState = useUIStore.getState()): Partial<Settings> {
  return {
    dismissedTips: s.dismissedTips,
    messageCount: s.messageCount,
    sessionCount: s.sessionCount,
  };
}
