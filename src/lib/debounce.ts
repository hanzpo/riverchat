export function debounce<A extends unknown[]>(
  fn: (...args: A) => unknown,
  wait: number
): ((...args: A) => void) & { cancel: () => void } {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  const run = (...args: A) => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => {
      timeout = null;
      fn(...args);
    }, wait);
  };

  run.cancel = () => {
    if (timeout) clearTimeout(timeout);
    timeout = null;
  };

  return run;
}
