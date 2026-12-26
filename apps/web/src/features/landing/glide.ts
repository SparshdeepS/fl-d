/**
 * Native smooth scrolling covers any distance in under a second, too fast to
 * follow the descent. This paces the trip and yields to the visitor's own input.
 */
export function glideTo(root: HTMLElement, top: number) {
  const from = root.scrollTop;
  const distance = Math.min(Math.max(0, top), root.scrollHeight - root.clientHeight) - from;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    root.scrollTop = from + distance;
    return;
  }
  const duration = Math.min(3200, 700 + 900 * Math.abs(distance) / root.clientHeight);
  const input = new AbortController();
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
    root.addEventListener(type, () => input.abort(), { signal: input.signal, passive: true });
  let start: number | undefined;
  const step = (now: number) => {
    if (input.signal.aborted || !root.isConnected) return;
    start ??= now;
    const t = Math.min(1, (now - start) / duration);
    root.scrollTop = from + distance * (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2);
    if (t < 1) requestAnimationFrame(step);
    else input.abort();
  };
  requestAnimationFrame(step);
}
