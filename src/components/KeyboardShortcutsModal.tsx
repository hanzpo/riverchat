import { useRef } from 'react';
import { X } from '@phosphor-icons/react';
import { useModalA11y } from '../hooks/useModalA11y';
import './KeyboardShortcutsModal.css';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose?: () => void;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

const MODIFIER_LABELS: Record<string, [mac: string, other: string]> = {
  mod: ['⌘', 'Ctrl'],
  alt: ['⌥', 'Alt'],
  shift: ['⇧', 'Shift'],
};

function displayKey(key: string): string {
  const labels = MODIFIER_LABELS[key];
  if (!labels) return key;
  return isMac ? labels[0] : labels[1];
}

const SECTIONS: Array<{ title: string; items: Array<{ label: string; keys: string[] }> }> = [
  {
    title: 'General',
    items: [
      { label: 'Show shortcuts', keys: ['mod', '?'] },
      { label: 'Open settings', keys: ['mod', ','] },
      { label: 'Open rivers', keys: ['mod', 'K'] },
      { label: 'New river', keys: ['mod', 'N'] },
      { label: 'Close dialog or panel', keys: ['Esc'] },
    ],
  },
  {
    title: 'Chat',
    items: [
      { label: 'Send message', keys: ['mod', 'Enter'] },
      { label: 'Focus chat input', keys: ['mod', '['] },
      { label: 'Close chat panel', keys: ['mod', ']'] },
    ],
  },
  {
    title: 'Nodes',
    items: [
      { label: 'Branch from node', keys: ['mod', 'B'] },
      { label: 'Regenerate response', keys: ['mod', 'G'] },
      { label: 'Edit and resend', keys: ['mod', 'E'] },
      { label: 'Copy message', keys: ['mod', 'C'] },
      { label: 'View full message', keys: ['mod', 'shift', 'V'] },
      { label: 'Delete branch', keys: ['mod', 'Delete'] },
      { label: 'New root node', keys: ['alt', 'R'] },
      { label: 'Deselect node', keys: ['mod', 'D'] },
    ],
  },
  {
    title: 'Canvas',
    items: [
      { label: 'Select all nodes', keys: ['mod', 'A'] },
      { label: 'Delete selected nodes', keys: ['Delete'] },
      { label: 'Zoom in', keys: ['mod', '+'] },
      { label: 'Zoom out', keys: ['mod', '-'] },
      { label: 'Reset zoom', keys: ['mod', '0'] },
      { label: 'Toggle minimap', keys: ['mod', 'M'] },
    ],
  },
];

export default function KeyboardShortcutsModal(props: KeyboardShortcutsModalProps) {
  if (!props.isOpen) return null;
  return <KeyboardShortcutsDialog {...props} />;
}

function KeyboardShortcutsDialog({ onClose }: KeyboardShortcutsModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useModalA11y(true, modalRef);

  return (
    <div
      className="modal-backdrop z-[200]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        className="modal-content w-[760px] p-6 flex flex-col"
      >
        <div className="flex items-center justify-between mb-5">
          <h2 id="shortcuts-modal-title" className="text-base font-semibold">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            className="icon-btn -mr-1.5"
            aria-label="Close"
            onClick={() => onClose?.()}
          >
            <X size={16} />
          </button>
        </div>

        <div className="ks-grid">
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h3 className="ks-section-title">{section.title}</h3>
              <dl>
                {section.items.map((item) => (
                  <div key={item.label} className="ks-row">
                    <dt>{item.label}</dt>
                    <dd className="flex gap-1">
                      {item.keys.map((key) => (
                        <kbd key={key} className="ks-kbd">
                          {displayKey(key)}
                        </kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>

        <section className="mt-6">
          <h3 className="ks-section-title">Tips</h3>
          <ul className="ks-tips">
            <li>
              Hold <kbd className="ks-kbd">{displayKey('mod')}</kbd> and click nodes to select more
              than one.
            </li>
            <li>Right-click a node to see all actions.</li>
            <li>Select text in a message to start a branch from it.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
