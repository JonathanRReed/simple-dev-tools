import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

/**
 * Drafts displaced by a share link or a launcher handoff.
 *
 * Opening a link or a pasted item puts new text into a tool that may already
 * hold the visitor's own saved work. Rather than overwrite it, the saved value
 * moves to `<key>:previous` (one per field), and the tool's faceplate offers a
 * "Restore earlier draft" key until it is used or the tool is reset. A second
 * link opened before any edit keeps the original draft: `<key>:untouched`
 * holds a fingerprint of the incoming text, so while the stored value still
 * matches it, it is someone else's text and not the visitor's work.
 */

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const previousDraftKey = (key: string) => `${key}:previous`;
const untouchedKey = (key: string) => `${key}:untouched`;

/** Length plus a 32-bit FNV-1a hash: cheap, and enough to tell an edit apart. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length}:${(hash >>> 0).toString(36)}`;
}

/** The draft set aside, and whether it made it into storage (false when full). */
export type KeptDraft = { draft: string; stored: boolean };

/**
 * Put `incoming` under `key`, first setting aside the visitor's own saved value.
 * Returns the draft now on offer, or null when there is nothing to offer. If
 * storage is too full to keep a copy, the draft is left where it was (the
 * incoming text then lives only in the page until it is edited) and is still
 * offered for this visit.
 */
export function keepDisplacedDraft(
  storage: DraftStorage,
  key: string,
  incoming: string,
  initialValue: string,
  current: string | null = storage.getItem(key)
): KeptDraft | null {
  const untouched = current !== null && storage.getItem(untouchedKey(key)) === fingerprint(current);
  if (current !== null && current !== initialValue && current !== incoming && !untouched) {
    try {
      storage.setItem(previousDraftKey(key), current);
    } catch {
      return { draft: current, stored: false };
    }
  }
  const previous = storage.getItem(previousDraftKey(key));
  if (current !== incoming) {
    try {
      storage.setItem(key, incoming);
      storage.setItem(untouchedKey(key), fingerprint(incoming));
    } catch {
      /* ignore (private mode / quota); the page still shows the incoming text */
    }
  }
  return previous === null ? null : { draft: previous, stored: true };
}

/** Forget the set-aside draft (Reset). */
export function dropDisplacedDraft(storage: DraftStorage, key: string): void {
  storage.removeItem(previousDraftKey(key));
  storage.removeItem(untouchedKey(key));
}

/** Move the set-aside draft back under `key`. Returns it, or null if there is none. */
export function takeDisplacedDraft(storage: DraftStorage, key: string): string | null {
  const previous = storage.getItem(previousDraftKey(key));
  if (previous === null) return null;
  storage.setItem(key, previous);
  dropDisplacedDraft(storage, key);
  return previous;
}

/* ---------- page registry, read by the Restore key in ToolShell ---------- */

const restorers = new Map<string, () => void>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function offer(key: string, restore: () => void) {
  restorers.set(key, restore);
  notify();
}

function withdraw(key: string) {
  if (restorers.delete(key)) notify();
}

/** Put back every draft on offer on this page. */
export function restoreDisplacedDrafts(): void {
  // Each restore removes its own entry; a Map allows that while iterating.
  for (const restore of restorers.values()) restore();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** How many fields on this page have an earlier draft on offer. */
export function useDisplacedDraftCount(): number {
  return useSyncExternalStore(subscribe, () => restorers.size, () => 0);
}

function localStore(): DraftStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Keeps the draft for one stored field. `apply` shows a restored value in the
 * tool. Returns `load` (use instead of the plain setter for text arriving from
 * a link or handoff) and `drop` (call on Reset).
 */
export function useDisplacedDraft(
  key: string,
  initialValue: string,
  apply: (value: string) => void
) {
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  });

  const offerStored = useCallback(
    (memoryDraft?: string) => {
      offer(key, () => {
        const storage = localStore();
        let value: string | null = memoryDraft ?? null;
        try {
          if (storage) {
            if (memoryDraft !== undefined) {
              storage.setItem(key, memoryDraft);
              dropDisplacedDraft(storage, key);
            } else {
              value = takeDisplacedDraft(storage, key);
            }
          }
        } catch {
          /* ignore (private mode / quota); the page still gets the draft back */
        }
        withdraw(key);
        if (value !== null) applyRef.current(value);
      });
    },
    [key]
  );

  // A draft set aside on an earlier visit is still on offer.
  useEffect(() => {
    const storage = localStore();
    try {
      if (storage?.getItem(previousDraftKey(key)) != null) offerStored();
    } catch {
      /* ignore */
    }
    return () => withdraw(key);
  }, [key, offerStored]);

  /** Returns false when storage was full and the incoming text was not saved. */
  const load = useCallback(
    (incoming: string, current?: string | null): boolean => {
      const storage = localStore();
      if (!storage) return false;
      try {
        const kept = keepDisplacedDraft(storage, key, incoming, initialValue, current);
        if (kept) offerStored(kept.stored ? undefined : kept.draft);
        return kept?.stored !== false;
      } catch {
        return false;
      }
    },
    [key, initialValue, offerStored]
  );

  const drop = useCallback(() => {
    try {
      const storage = localStore();
      if (storage) dropDisplacedDraft(storage, key);
    } catch {
      /* ignore */
    }
    withdraw(key);
  }, [key]);

  return { load, drop };
}
