import { SHORTCUTS, type ShortcutSection } from '../app/shortcuts';
import Dialog from './Dialog';
import './KeyboardShortcutsModal.css';

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

const MODIFIERS: Record<string, [mac: string, other: string]> = {
  mod: ['⌘', 'Ctrl'],
  alt: ['⌥', 'Alt'],
  shift: ['⇧', 'Shift'],
};

const displayKey = (key: string) => MODIFIERS[key]?.[isMac ? 0 : 1] ?? key;

const SECTIONS: ShortcutSection[] = ['General', 'Thread', 'Messages', 'Canvas'];

export default function KeyboardShortcutsModal({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Keyboard shortcuts" width={760} showClose onClose={onClose}>
      <div className="ks-grid">
        {SECTIONS.map((section) => (
          <section key={section}>
            <h3 className="ks-section-title">{section}</h3>
            <dl>
              {SHORTCUTS.filter((s) => s.section === section).map((shortcut) => (
                <div key={shortcut.label} className="ks-row">
                  <dt>{shortcut.label}</dt>
                  <dd className="flex gap-1">
                    {shortcut.display.map((key) => (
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
            Hold <kbd className="ks-kbd">{displayKey('mod')}</kbd> and click messages to select more
            than one. Drag with the right mouse button to select an area.
          </li>
          <li>Right-click a message to see all actions.</li>
          <li>Select text in a reply to branch from it.</li>
        </ul>
      </section>
    </Dialog>
  );
}
