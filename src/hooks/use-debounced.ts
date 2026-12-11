"use client";

import { useEffect, useState } from "react";

/**
 * Debounce a rapidly-changing value. Kept separate from useStoredState so
 * callers that only need debouncing do not pull storage/draft logic into
 * their bundle.
 */
export function useDebounced<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
