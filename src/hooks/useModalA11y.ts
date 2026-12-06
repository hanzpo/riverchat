import { useLayoutEffect, type RefObject } from 'react';

export function useModalA11y(modalRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => {
      const el = modalRef.current;
      if (el && !el.contains(document.activeElement)) el.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [modalRef]);
}
