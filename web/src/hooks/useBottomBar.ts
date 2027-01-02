import { useCallback, useRef, useSyncExternalStore } from "react";

// A bar pinned to the bottom of the viewport (like the editor save footer)
// reports its height here so viewport-anchored overlays can sit above it.
let bottomBarHeight = 0;
const listeners = new Set<() => void>();

function setBottomBarHeight(next: number) {
  const height = Math.max(0, Math.ceil(next));
  if (height === bottomBarHeight) return;
  bottomBarHeight = height;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useBottomBarHeight(): number {
  return useSyncExternalStore(
    subscribe,
    () => bottomBarHeight,
    () => 0,
  );
}

/**
 * Callback ref for the element that forms the bottom bar. Pass it to the bar's
 * `ref`; it stays registered while mounted and reports 0 on unmount.
 */
export function useBottomBarRef() {
  const observerRef = useRef<ResizeObserver | null>(null);

  return useCallback((element: HTMLElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;

    if (!element) {
      setBottomBarHeight(0);
      return;
    }

    const measure = () => setBottomBarHeight(element.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observerRef.current = observer;
  }, []);
}
