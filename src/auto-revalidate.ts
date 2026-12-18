import { useEffect, useRef } from "cordisx/react";

export const DEFAULT_AUTO_REVALIDATE_INTERVAL_MS = 12_000;

export interface AutoRevalidateOptions {
  readonly enabled: boolean;
  readonly intervalMs?: number;
  readonly onRevalidate: () => void;
  readonly revalidateOnMount?: boolean;
}

export interface AutoRevalidateEnvironment {
  readonly addWindowListener: (type: "focus", listener: () => void) => () => void;
  readonly addDocumentListener: (type: "visibilitychange", listener: () => void) => () => void;
  readonly isVisible: () => boolean;
  readonly setInterval: (callback: () => void, ms: number) => ReturnType<typeof setInterval>;
  readonly clearInterval: (id: ReturnType<typeof setInterval>) => void;
}

function defaultEnvironment(): AutoRevalidateEnvironment | undefined {
  if (typeof window === "undefined" || typeof document === "undefined") return undefined;
  return {
    addWindowListener(type, listener) {
      window.addEventListener(type, listener);
      return () => window.removeEventListener(type, listener);
    },
    addDocumentListener(type, listener) {
      document.addEventListener(type, listener);
      return () => document.removeEventListener(type, listener);
    },
    isVisible: () => document.visibilityState !== "hidden",
    setInterval: (callback, ms) => globalThis.setInterval(callback, ms),
    clearInterval: id => globalThis.clearInterval(id),
  };
}

/**
 * SWR-style automatic revalidation lifecycle:
 * - optional immediate run on start
 * - revalidates on window focus and visibilitychange when visible
 * - polls gently on an interval while visible, pausing whenever hidden
 */
export function startAutoRevalidation(
  options: AutoRevalidateOptions,
  env: AutoRevalidateEnvironment | undefined = defaultEnvironment(),
): () => void {
  if (!options.enabled) return () => {};
  const intervalMs = options.intervalMs ?? DEFAULT_AUTO_REVALIDATE_INTERVAL_MS;
  let disposed = false;

  const trigger = () => {
    if (disposed) return;
    if (env && !env.isVisible()) return;
    options.onRevalidate();
  };

  if (options.revalidateOnMount) {
    options.onRevalidate();
  }

  if (!env) {
    return () => {
      disposed = true;
    };
  }

  let timer: ReturnType<typeof setInterval> | undefined;
  const startPolling = () => {
    if (disposed || timer !== undefined || intervalMs <= 0) return;
    timer = env.setInterval(() => {
      trigger();
    }, intervalMs);
  };
  const stopPolling = () => {
    if (timer === undefined) return;
    env.clearInterval(timer);
    timer = undefined;
  };

  if (env.isVisible()) startPolling();

  const removeFocus = env.addWindowListener("focus", () => {
    trigger();
  });
  const removeVisibility = env.addDocumentListener("visibilitychange", () => {
    if (env.isVisible()) {
      trigger();
      startPolling();
    } else {
      stopPolling();
    }
  });

  return () => {
    disposed = true;
    stopPolling();
    removeFocus();
    removeVisibility();
  };
}

/** React hook wrapper around startAutoRevalidation that always calls the latest callback. */
export function useAutoRevalidate(
  enabled: boolean,
  onRevalidate: () => void,
  options: { readonly intervalMs?: number; readonly revalidateOnMount?: boolean } = {},
): void {
  const latest = useRef(onRevalidate);
  latest.current = onRevalidate;
  const intervalMs = options.intervalMs ?? DEFAULT_AUTO_REVALIDATE_INTERVAL_MS;
  const revalidateOnMount = options.revalidateOnMount ?? false;

  useEffect(() => {
    if (!enabled) return;
    return startAutoRevalidation({
      enabled,
      intervalMs,
      revalidateOnMount,
      onRevalidate: () => latest.current(),
    });
  }, [enabled, intervalMs, revalidateOnMount]);
}
