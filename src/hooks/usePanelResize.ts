import { useState, type MouseEvent as ReactMouseEvent } from 'react';

const STORAGE_KEY = 'chatPanelWidth';
const MIN_WIDTH = 300;
const MAX_WIDTH = 800;
const DEFAULT_WIDTH = 400;

const clamp = (width: number) => Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, width));

function savedWidth(): number {
  const parsed = Number(sessionStorage.getItem(STORAGE_KEY));
  return parsed ? clamp(parsed) : DEFAULT_WIDTH;
}

export function usePanelResize() {
  const [width, setWidth] = useState(savedWidth);

  function startResize(event: ReactMouseEvent) {
    event.preventDefault();
    if (window.innerWidth <= 768) return;
    document.body.classList.add('resizing');
    let latest = width;

    const onMove = (move: MouseEvent) => {
      latest = clamp(window.innerWidth - move.clientX);
      setWidth(latest);
    };
    const stop = () => {
      document.body.classList.remove('resizing');
      sessionStorage.setItem(STORAGE_KEY, String(latest));
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', stop);
      window.removeEventListener('blur', stop);
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', stop);
    window.addEventListener('blur', stop);
  }

  return { width, startResize };
}
