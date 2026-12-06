import { useRiverStore } from '../stores/river';
import { useUIStore, setUI, openDialog } from '../stores/ui';
import {
  regenerate,
  requestEdit,
  requestDelete,
  copyMessage,
  viewMessage,
  startNewThread,
  closeThread,
  focusChatInput,
  closeTopLayer,
  selectedNodeId,
} from './actions';
import type { MessageNode } from '../types';

export type ShortcutSection = 'General' | 'Thread' | 'Messages' | 'Canvas';

interface Combo {
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
  keys: string[];
}

export interface Shortcut {
  section: ShortcutSection;
  label: string;
  display: string[];
  combo: Combo;
  allowWhileTyping?: boolean;
  run: (node: MessageNode | null) => boolean | void;
}

const graph = () => useUIStore.getState().graphApi;

export const SHORTCUTS: Shortcut[] = [
  {
    section: 'General',
    label: 'Show shortcuts',
    display: ['mod', '?'],
    combo: { mod: true, keys: ['?', '/'] },
    allowWhileTyping: true,
    run: () => openDialog({ kind: 'shortcuts' }),
  },
  {
    section: 'General',
    label: 'Open rivers',
    display: ['mod', 'K'],
    combo: { mod: true, keys: ['k'] },
    allowWhileTyping: true,
    run: () => openDialog({ kind: 'rivers' }),
  },
  {
    section: 'General',
    label: 'Open settings',
    display: ['mod', ','],
    combo: { mod: true, keys: [','] },
    allowWhileTyping: true,
    run: () => setUI({ page: 'settings' }),
  },
  {
    section: 'General',
    label: 'Close',
    display: ['Esc'],
    combo: { keys: ['escape'] },
    allowWhileTyping: true,
    run: closeTopLayer,
  },
  {
    section: 'Thread',
    label: 'New thread',
    display: ['alt', 'R'],
    combo: { alt: true, keys: ['r'] },
    allowWhileTyping: true,
    run: startNewThread,
  },
  {
    section: 'Thread',
    label: 'Focus message box',
    display: ['mod', '['],
    combo: { mod: true, keys: ['['] },
    allowWhileTyping: true,
    run: focusChatInput,
  },
  {
    section: 'Thread',
    label: 'Close thread',
    display: ['mod', ']'],
    combo: { mod: true, keys: [']'] },
    allowWhileTyping: true,
    run: closeThread,
  },
  {
    section: 'Messages',
    label: 'Regenerate reply',
    display: ['mod', 'G'],
    combo: { mod: true, keys: ['g'] },
    run: (node) => (node?.type === 'ai' ? void regenerate(node.id) : false),
  },
  {
    section: 'Messages',
    label: 'Edit and resend',
    display: ['mod', 'E'],
    combo: { mod: true, keys: ['e'] },
    run: (node) => (node?.type === 'user' ? requestEdit(node.id) : false),
  },
  {
    section: 'Messages',
    label: 'Copy message',
    display: ['mod', 'C'],
    combo: { mod: true, keys: ['c'] },
    run: (node) =>
      node && !window.getSelection()?.toString() ? void copyMessage(node.content) : false,
  },
  {
    section: 'Messages',
    label: 'Open full message',
    display: ['mod', 'shift', 'V'],
    combo: { mod: true, shift: true, keys: ['v'] },
    run: (node) => (node ? viewMessage(node.id) : false),
  },
  {
    section: 'Messages',
    label: 'Delete branch',
    display: ['mod', 'Delete'],
    combo: { mod: true, keys: ['delete', 'backspace'] },
    run: (node) => (node ? requestDelete([node.id]) : false),
  },
  {
    section: 'Canvas',
    label: 'Select all',
    display: ['mod', 'A'],
    combo: { mod: true, keys: ['a'] },
    run: () => graph()?.selectAll(),
  },
  {
    section: 'Canvas',
    label: 'Delete selected',
    display: ['Delete'],
    combo: { keys: ['delete', 'backspace'] },
    run: () => (graph()?.deleteSelected() ? undefined : false),
  },
  {
    section: 'Canvas',
    label: 'Zoom in',
    display: ['mod', '+'],
    combo: { mod: true, keys: ['=', '+'] },
    allowWhileTyping: true,
    run: () => graph()?.zoomIn(),
  },
  {
    section: 'Canvas',
    label: 'Zoom out',
    display: ['mod', '-'],
    combo: { mod: true, keys: ['-'] },
    allowWhileTyping: true,
    run: () => graph()?.zoomOut(),
  },
  {
    section: 'Canvas',
    label: 'Fit to screen',
    display: ['mod', '0'],
    combo: { mod: true, keys: ['0'] },
    allowWhileTyping: true,
    run: () => graph()?.fitView(),
  },
  {
    section: 'Canvas',
    label: 'Show or hide minimap',
    display: ['mod', 'M'],
    combo: { mod: true, keys: ['m'] },
    allowWhileTyping: true,
    run: () => setUI((s) => ({ showMinimap: !s.showMinimap })),
  },
];

function keyOf(e: KeyboardEvent): string {
  if (e.code.startsWith('Key')) return e.code.slice(3).toLowerCase();
  if (e.code.startsWith('Digit')) return e.code.slice(5);
  return e.key.toLowerCase();
}

function matches(e: KeyboardEvent, combo: Combo): boolean {
  if (!!combo.mod !== (e.ctrlKey || e.metaKey)) return false;
  if (!!combo.alt !== e.altKey) return false;
  if (combo.shift && !e.shiftKey) return false;
  const key = keyOf(e);
  return combo.keys.includes(key) || combo.keys.includes(e.key.toLowerCase());
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || !!el?.isContentEditable;
}

export function handleShortcut(e: KeyboardEvent) {
  const shortcut = SHORTCUTS.find((s) => matches(e, s.combo));
  if (!shortcut) return;
  if (!shortcut.allowWhileTyping && isTyping(e.target)) return;

  const { dialog, page } = useUIStore.getState();
  if (shortcut.run !== closeTopLayer && (dialog || page === 'settings')) return;

  const id = selectedNodeId();
  const node = id ? (useRiverStore.getState().currentRiver?.nodes[id] ?? null) : null;
  if (shortcut.run(node) === false) return;
  e.preventDefault();
}
