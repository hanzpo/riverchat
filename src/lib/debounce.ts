export function debounce<A extends unknown[]>(
  fn: (...args: A) => unknown,
  wait: number
): ((...args: A) => void) & { cancel: () => void; flush: () => Promise<void> } {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let pendingArgs: A | null = null;

  const cancel = () => {
    if (timeout) clearTimeout(timeout);
    timeout = null;
    pendingArgs = null;
  };

  const flush = async () => {
    const args = pendingArgs;
    cancel();
    if (args) await fn(...args);
  };

  const run = (...args: A) => {
    if (timeout) clearTimeout(timeout);
    pendingArgs = args;
    timeout = setTimeout(() => void flush(), wait);
  };

  return Object.assign(run, { cancel, flush });
}
