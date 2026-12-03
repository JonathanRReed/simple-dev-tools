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
 *
 * A field can name companions: settings that belong to its text, such as the
 * timestamp unit or the JSON source format. When the text is set aside, each
 * companion's value at that moment is set aside with it (its default when
 * nothing was stored), and Restore puts them back together. A tool loads the
 * text before its companions, so the capture sees the values from before the
 * link. Only the explicit Restore key and the tool's Reset forget a kept draft.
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
  current: string | null = storage.getItem(key),
  companions: Record<string, string> = {}
): KeptDraft | null {
  const untouched = current !== null && storage.getItem(untouchedKey(key)) === fingerprint(current);
  if (current !== null && current !== initialValue && current !== incoming && !untouched) {
    try {
      // Companions first: they are small, and they must describe this draft.
      for (const [companion, fallback] of Object.entries(companions)) {
        storage.setItem(previousDraftKey(companion), storage.getItem(companion) ?? fallback);
      }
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

/** Forget the set-aside draft and its companions (Reset). */
export function dropDisplacedDraft(storage: DraftStorage, key: string, companionKeys: string[] = []): void {
  storage.removeItem(previousDraftKey(key));
  storage.removeItem(untouchedKey(key));
  for (const companion of companionKeys) storage.removeItem(previousDraftKey(companion));
}

/** Move each companion's set-aside value back under its key. Returns what came back. */
export function takeCompanionDrafts(storage: DraftStorage, companionKeys: string[]): Record<string, string> {
  const back: Record<string, string> = {};
  for (const companion of companionKeys) {
    const previous = storage.getItem(previousDraftKey(companion));
    if (previous === null) continue;
    storage.setItem(companion, previous);
    storage.removeItem(previousDraftKey(companion));
    back[companion] = previous;
  }
  return back;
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

/** How each mounted field shows a value put back by Restore, by storage key. */
const appliers = new Map<string, (value: string) => void>();

export type DisplacedDraftOptions = {
  /** Settings restored with this field's text: storage key to default value. */
  companions?: Record<string, string>;
  /** This field is another field's companion: it keeps no draft of its own. */
  companion?: boolean;
};

/**
 * Keeps the draft for one stored field. `apply` shows a restored value in the
 * tool. Returns `load` (use instead of the plain setter for text arriving from
 * a link or handoff) and `drop` (call on Reset).
 */
export function useDisplacedDraft(
  key: string,
  initialValue: string,
  apply: (value: string) => void,
  options: DisplacedDraftOptions = {}
) {
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  });
  const { companion = false } = options;
  // A stable string so the callbacks below do not change on every render.
  const companionsJson = JSON.stringify(options.companions ?? {});

  useEffect(() => {
    const show = (value: string) => applyRef.current(value);
    appliers.set(key, show);
    return () => {
      if (appliers.get(key) === show) appliers.delete(key);
    };
  }, [key]);

  const offerStored = useCallback(
    (memoryDraft?: string) => {
      const companionKeys = Object.keys(JSON.parse(companionsJson) as Record<string, string>);
      offer(key, () => {
        const storage = localStore();
        let value: string | null = memoryDraft ?? null;
        let companionValues: Record<string, string> = {};
        try {
          if (storage) {
            if (memoryDraft !== undefined) {
              storage.setItem(key, memoryDraft);
            } else {
              value = takeDisplacedDraft(storage, key);
            }
            companionValues = takeCompanionDrafts(storage, companionKeys);
            dropDisplacedDraft(storage, key, companionKeys);
          }
        } catch {
          /* ignore (private mode / quota); the page still gets the draft back */
        }
        withdraw(key);
        if (value !== null) applyRef.current(value);
        for (const [companionKey, companionValue] of Object.entries(companionValues)) {
          appliers.get(companionKey)?.(companionValue);
        }
      });
    },
    [key, companionsJson]
  );

  // A draft set aside on an earlier visit is still on offer. A companion's
  // set-aside value comes back with its field, so it is not offered alone.
  useEffect(() => {
    if (companion) return;
    const storage = localStore();
    try {
      if (storage?.getItem(previousDraftKey(key)) != null) offerStored();
    } catch {
      /* ignore */
    }
    return () => withdraw(key);
  }, [key, companion, offerStored]);

  /** Returns false when storage was full and the incoming text was not saved. */
  const load = useCallback(
    (incoming: string, current?: string | null): boolean => {
      const storage = localStore();
      if (!storage) return false;
      try {
        if (companion) {
          storage.setItem(key, incoming);
          return true;
        }
        const companions = JSON.parse(companionsJson) as Record<string, string>;
        const kept = keepDisplacedDraft(storage, key, incoming, initialValue, current, companions);
        if (kept) offerStored(kept.stored ? undefined : kept.draft);
        return kept?.stored !== false;
      } catch {
        return false;
      }
    },
    [key, initialValue, companion, companionsJson, offerStored]
  );

  const drop = useCallback(() => {
    try {
      const storage = localStore();
      const companionKeys = Object.keys(JSON.parse(companionsJson) as Record<string, string>);
      if (storage) dropDisplacedDraft(storage, key, companionKeys);
    } catch {
      /* ignore */
    }
    withdraw(key);
  }, [key, companionsJson]);

  return { load, drop };
}
