import { useCallback, useEffect, useRef, useState } from "react";

import { useDisplacedDraft, type DisplacedDraftOptions } from "@/hooks/displaced-draft";

/** How long to wait after the last keystroke before writing to localStorage. */
const PERSIST_DELAY_MS = 300;

// The first edit may still be pending when another tab resets an already empty key.
const resetKey = (key: string) => `${key}:reset`;

/**
 * React state backed by localStorage, with the guarded semantics every tool
 * previously re-implemented by hand: SSR-safe reads, private-mode/quota-safe
 * writes, and hydration after mount so the first client render matches SSR.
 *
 * The state update is synchronous — callers keep a controlled input — but the
 * write is debounced. `localStorage.setItem` is synchronous and blocks the main
 * thread, and these tools call it on every keystroke against buffers that can
 * be megabytes (a pasted JSON document, a SQL script), so writing eagerly meant
 * serialising the whole buffer per character typed. A pending write is flushed
 * on unmount and on pagehide so nothing is lost by navigating away.
 *
 * String-focused by design — every current tool use case is a string. Callers
 * with structured data can JSON.stringify before storing.
 *
 * The fourth element, `load`, is for text arriving from a share link or a
 * launcher handoff: it sets the value like the setter but keeps the visitor's
 * saved draft so the tool can offer it back (see displaced-draft). Only
 * `clear` (the tool's Reset) forgets that draft; editing the value, even back
 * to `initialValue`, keeps it on offer. `options` names companion settings
 * restored with the text, or marks this value as such a companion.
 */
export function useStoredState(
  key: string,
  initialValue: string,
  options?: DisplacedDraftOptions
): [string, (value: string) => void, () => void, (incoming: string) => void] {
  const [value, setValue] = useState(initialValue);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ key: string; value: string; reset: string | null } | null>(null);
  const { load: keepIncoming, drop } = useDisplacedDraft(key, initialValue, (restored) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
    setValue(restored);
  }, options);

  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    try {
      if (window.localStorage.getItem(resetKey(next.key)) !== next.reset) return;
      window.localStorage.setItem(next.key, next.value);
    } catch {
      /* ignore (private mode / quota) */
    }
  }, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(key);
      if (stored != null) setValue(stored);
    } catch {
      /* ignore storage access errors (private mode, etc.) */
    }
  }, [key]);

  // A debounced write would otherwise be lost if the tab is closed or hidden
  // inside the delay window.
  useEffect(() => {
    const onHide = () => flush();
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [flush]);

  const update = useCallback(
    (next: string) => {
      setValue(next);
      let reset = null;
      try {
        reset = window.localStorage.getItem(resetKey(key));
      } catch {
        /* storage unavailable */
      }
      pending.current = { key, value: next, reset };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, PERSIST_DELAY_MS);
    },
    [key, flush]
  );

  const load = useCallback(
    (incoming: string) => {
      const current = pending.current?.key === key ? pending.current.value : undefined;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      pending.current = null;
      setValue(incoming);
      keepIncoming(incoming, current);
    },
    [key, keepIncoming]
  );

  const clear = useCallback(() => {
    setValue(initialValue);
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    pending.current = null;
    try {
      window.localStorage.removeItem(key);
      window.localStorage.setItem(resetKey(key), crypto.randomUUID());
    } catch {
      /* ignore */
    }
    drop();
  }, [initialValue, key, drop]);

  return [value, update, clear, load] as const;
}

export { useDebounced } from "./use-debounced";
