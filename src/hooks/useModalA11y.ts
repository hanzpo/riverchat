import { useLayoutEffect, useRef, type RefObject } from 'react';

export function useModalA11y(isOpen: boolean, modalRef: RefObject<HTMLElement | null>) {
  const previouslyFocused = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const active = document.activeElement;
    previouslyFocused.current = active instanceof HTMLElement ? active : null;

    const frame = requestAnimationFrame(() => {
      const el = modalRef.current;
      if (el && !el.contains(document.activeElement)) el.focus();
    });

    return () => {
      cancelAnimationFrame(frame);
      const previous = previouslyFocused.current;
      previouslyFocused.current = null;
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [isOpen, modalRef]);
}
