'use client';

import * as React from 'react';

import { useDebounced } from '@/hooks/use-debounced';
import type { DetectionResult } from '@/lib/detect';
import { whenIdle } from '@/lib/idle';

type DetectFn = (input: string) => DetectionResult;

const EMPTY_DETECTION: DetectionResult = { matches: [], fallbacks: [] };

let cachedDetect: DetectFn | null = null;
let detectPromise: Promise<DetectFn> | null = null;
const detectListeners = new Set<() => void>();

function loadDetect(): Promise<DetectFn> {
  if (cachedDetect) return Promise.resolve(cachedDetect);
  detectPromise ??= import('@/lib/detect').then(
    (mod) => {
      cachedDetect = mod.detect;
      for (const notify of detectListeners) notify();
      return mod.detect;
    },
    (error) => {
      detectPromise = null;
      throw error;
    }
  );
  return detectPromise;
}

function subscribeDetect(notify: () => void) {
  detectListeners.add(notify);
  return () => {
    detectListeners.delete(notify);
  };
}

function useDetectorLoaded(): boolean {
  return React.useSyncExternalStore(
    subscribeDetect,
    () => cachedDetect !== null,
    () => false
  );
}

type PastedText = {
  text: string;
  setText: (text: string) => void;
  settledText: string;
  detection: DetectionResult;
  detectorReady: boolean;
  ensureDetect: () => void;
  detectSync: (input: string) => DetectionResult | null;
  detectAsync: (input: string) => Promise<DetectionResult>;
};

const PastedTextContext = React.createContext<PastedText | null>(null);

/**
 * What is in the home "Paste anything" slot right now, shared with the key
 * rack so the keys for what was recognised can light up. It lives only in
 * memory, like the slot's own state did.
 *
 * The content detector is loaded lazily (and warmed when idle so offline visits
 * keep it cached) and runs once per debounced input instead of separately in
 * both PasteSlot and KeyRack.
 */
export function PastedTextProvider({ children }: { children: React.ReactNode }) {
  const [text, setText] = React.useState('');
  const settledText = useDebounced(text, 120);
  const detectorReady = useDetectorLoaded();

  const ensureDetect = React.useCallback(() => {
    void loadDetect().catch(() => {});
  }, []);

  React.useEffect(() => whenIdle(ensureDetect), [ensureDetect]);

  React.useEffect(() => {
    if (text.trim() !== '') ensureDetect();
  }, [text, ensureDetect]);

  const detection = React.useMemo<DetectionResult>(() => {
    if (!detectorReady || !cachedDetect || settledText.trim() === '') return EMPTY_DETECTION;
    return cachedDetect(settledText);
  }, [detectorReady, settledText]);

  const detectSync = React.useCallback((input: string): DetectionResult | null => {
    if (input.trim() === '') return EMPTY_DETECTION;
    return cachedDetect ? cachedDetect(input) : null;
  }, []);

  const detectAsync = React.useCallback(async (input: string): Promise<DetectionResult> => {
    if (input.trim() === '') return EMPTY_DETECTION;
    try {
      const fn = await loadDetect();
      return fn(input);
    } catch {
      return EMPTY_DETECTION;
    }
  }, []);

  const value = React.useMemo<PastedText>(
    () => ({
      text,
      setText,
      settledText,
      detection,
      detectorReady,
      ensureDetect,
      detectSync,
      detectAsync,
    }),
    [text, settledText, detection, detectorReady, ensureDetect, detectSync, detectAsync]
  );
  return <PastedTextContext.Provider value={value}>{children}</PastedTextContext.Provider>;
}

export function usePastedText(): PastedText {
  const context = React.useContext(PastedTextContext);
  if (!context) throw new Error('usePastedText needs a PastedTextProvider');
  return context;
}
