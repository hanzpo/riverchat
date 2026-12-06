import { useEffect } from 'react';
import { handleShortcut } from '../app/shortcuts';

export function useKeyboardShortcuts() {
  useEffect(() => {
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);
}
