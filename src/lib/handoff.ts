/**
 * One-shot handoff between pages of this site.
 *
 * The "paste anything" slot sends content to a tool without putting it in a
 * URL at all: the state waits in sessionStorage, tagged with the destination
 * route, and the destination removes it the moment it reads it. Nothing
 * reaches the address bar, the browser history, or a server. A tool picks it
 * up through `readShareParams` (lib/share), in the same vocabulary as its
 * share links.
 *
 * If the browser blocks sessionStorage, the state waits in this module's
 * memory instead, and the caller navigates client-side so the module survives
 * the trip (see `handoffIsInMemory`). It is never written into the URL.
 *
 * This module is deliberately dependency-free. It is loaded on every page by
 * the command palette, so it must not pull in the share-link compressor.
 */

export type HandoffParams = Record<string, string>;

const HANDOFF_KEY = "sdt:handoff";
/** A handoff older than this is stale (the navigation never happened). */
const HANDOFF_MAX_AGE_MS = 60_000;

const routeKey = (path: string) => (path === "/" ? "/" : path.replace(/\/$/, ""));

type PendingHandoff = { route: string; params: HandoffParams; at: number };

/** A handoff queued while sessionStorage was blocked. Read once, like the stored one. */
let pendingInMemory: PendingHandoff | null = null;

/** Queue `params` for the tool at `href`. Returns false if storage is unavailable. */
export function stashHandoff(href: string, params: HandoffParams): boolean {
  try {
    window.sessionStorage.setItem(
      HANDOFF_KEY,
      JSON.stringify({ route: routeKey(href), params, at: Date.now() })
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * The handoff is removed from storage on first read, but React's development
 * Strict Mode runs mount effects twice, several hooks may read during one
 * mount, and the focus helper asks a moment later. The last read is therefore
 * remembered for a moment, for this route and this arrival only, so those
 * repeat reads agree with the first. Leaving the page ends the arrival: a
 * pushed or traversed history entry, or the page unloading, forgets it, so
 * coming back to the tool without pasting again opens it empty.
 */
type TakenHandoff = PendingHandoff & { arrival: string };
let lastTaken: TakenHandoff | null = null;
const REPEAT_READ_WINDOW_MS = 3_000;

/** Bumped whenever the visitor moves to another history entry or leaves. */
let departures = 0;
const watched = new WeakSet<object>();

type NavigationWindow = {
  history?: { length?: number };
  addEventListener?: (type: string, listener: () => void) => void;
  navigation?: { addEventListener?: (type: string, listener: (event: { navigationType?: string }) => void) => void };
};

function watchDepartures(): void {
  const win = window as unknown as NavigationWindow;
  if (watched.has(win)) return;
  watched.add(win);
  const depart = () => {
    departures++;
    lastTaken = null;
  };
  win.addEventListener?.("popstate", depart);
  win.addEventListener?.("pagehide", depart);
  // Next.js rewrites the current entry while a page settles; only a new or traversed entry is a departure.
  win.navigation?.addEventListener?.("navigate", (event) => {
    if (event.navigationType !== "replace") depart();
  });
}

/** Which arrival on this route the page is in: a link click pushes an entry, Back fires popstate. */
function arrival(): string {
  const length = (window as unknown as NavigationWindow).history?.length ?? 0;
  return `${departures}:${length}`;
}

function rememberedHandoff(here: string): TakenHandoff | null {
  if (!lastTaken) return null;
  if (lastTaken.route !== here || lastTaken.arrival !== arrival() || Date.now() - lastTaken.at >= REPEAT_READ_WINDOW_MS) {
    lastTaken = null;
    return null;
  }
  return lastTaken;
}

function takeMemoryHandoff(here: string): HandoffParams | null {
  const pending = pendingInMemory;
  pendingInMemory = null;
  if (!pending || pending.route !== here) return null;
  return Date.now() - pending.at > HANDOFF_MAX_AGE_MS ? null : pending.params;
}

function takeStoredHandoff(here: string): HandoffParams | null {
  let raw: string | null;
  try {
    raw = window.sessionStorage.getItem(HANDOFF_KEY);
    if (raw === null) return null;
    window.sessionStorage.removeItem(HANDOFF_KEY);
  } catch {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object") return null;
    const { route, params, at } = parsed as { route?: unknown; params?: unknown; at?: unknown };
    if (route !== here) return null;
    if (typeof at !== "number" || Date.now() - at > HANDOFF_MAX_AGE_MS) return null;
    if (params === null || typeof params !== "object") return null;
    const out: HandoffParams = {};
    for (const [key, value] of Object.entries(params as Record<string, unknown>)) {
      if (typeof value === "string") out[key] = value;
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

/**
 * Read a pending handoff addressed to this page, ignoring the URL. Tools that
 * deliberately have no share links because their input is a secret (tokens,
 * text to hash) call this directly; everything else goes through
 * `readShareParams`.
 */
export function readHandoff(): HandoffParams | null {
  if (typeof window === "undefined") return null;
  const here = routeKey(window.location.pathname);
  const stored = takeStoredHandoff(here);
  const inMemory = takeMemoryHandoff(here);
  const fresh = stored ?? inMemory;
  if (fresh) {
    watchDepartures();
    lastTaken = { route: here, params: fresh, at: Date.now(), arrival: arrival() };
    return fresh;
  }
  return rememberedHandoff(here)?.params ?? null;
}

/**
 * When the handoff this page just read was queued, or null if it did not open
 * from one. Lets the page move focus to the text that arrived.
 */
export function handoffArrivedAt(): number | null {
  if (typeof window === "undefined") return null;
  return rememberedHandoff(routeKey(window.location.pathname))?.at ?? null;
}

/**
 * Where to send the browser so the tool at `href` opens with `params`. The
 * answer is always the bare route: the content never goes into the URL, so it
 * cannot land in the address bar or the history. It waits in sessionStorage,
 * or in memory when storage is blocked. In that case `handoffIsInMemory()` is
 * true and the caller must navigate client-side; after a full page load the
 * tool opens empty.
 */
export function handoffUrl(href: string, params: HandoffParams): string {
  if (stashHandoff(href, params)) {
    pendingInMemory = null;
  } else {
    pendingInMemory = { route: routeKey(href), params, at: Date.now() };
  }
  return href;
}

/** True while a handoff waits in memory because sessionStorage was blocked. */
export function handoffIsInMemory(): boolean {
  return pendingInMemory !== null;
}

const PROBE_KEY = "sdt:handoff-probe";

/** Whether this browser lets the handoff use sessionStorage at all. */
export function canStashHandoff(): boolean {
  try {
    window.sessionStorage.setItem(PROBE_KEY, "1");
    window.sessionStorage.removeItem(PROBE_KEY);
    return true;
  } catch {
    return false;
  }
}
