'use client';

import * as React from 'react';

import { ToolTile, hueDotClass } from '@/components/ToolIcon';
import { useCommandMenu } from '@/components/CommandMenu';
import { Switch } from '@/components/ui/switch';
import { playKeyClick, useKeySounds } from '@/hooks/use-key-sounds';
import { useOpenTool } from '@/hooks/use-open-tool';
import { useRecentTools } from '@/hooks/use-recent-tools';
import { isTypingTarget, useSingleKeyShortcuts } from '@/hooks/use-single-key-shortcuts';
import { useDebounced } from '@/hooks/use-stored-state';
import { rackMatches } from '@/lib/rack-match';
import { getToolByKey, normalizeHref, toolCatalog, toolGroups } from '@/lib/site';
import { cn } from '@/lib/utils';

import { usePastedText } from './PastedText';

/** How long a key stays visibly pressed before the tool opens. */
const PRESS_MS = 130;

/**
 * The home rack: every tool as a keycap, laid out as the left-hand block of a
 * keyboard (1–5, Q–T, A–G). Pressing the matching key on a real keyboard
 * presses the cap on screen and opens the tool. Caps are grouped by family
 * hue, and a lit LED marks tools opened recently.
 *
 * While the paste slot holds something it recognises, the LEDs show that
 * instead: the keys for the matching tools light, with a primary edge, and
 * pressing one opens the tool with the text loaded. The two meanings never
 * show at once, and the legend says which one is on.
 */
export default function KeyRack() {
  const { recent, clearRecent, hydrated } = useRecentTools();
  const { open: paletteOpen } = useCommandMenu();
  const [shortcutsOn, setShortcutsOn] = useSingleKeyShortcuts();
  const [soundsOn, setSoundsOn] = useKeySounds();
  const soundSwitchId = React.useId();
  const [pressed, setPressed] = React.useState<string | null>(null);
  const switchId = React.useId();
  const matchId = React.useId();
  const openTool = useOpenTool();

  const recentSet = React.useMemo(() => new Set(recent), [recent]);

  // Keys light from the same debounced text as the slot's suggestion list, so
  // the two agree. Pressing a key reads the text as it is at that moment.
  const { text } = usePastedText();
  const settledText = useDebounced(text, 120);
  const lit = React.useMemo(() => rackMatches(settledText), [settledText]);
  const currentText = React.useRef(text);
  React.useEffect(() => {
    currentText.current = text;
  }, [text]);

  /** Open `href`, with the pasted text if the current text still lights its key. */
  const open = React.useCallback(
    (href: string) => {
      const match = rackMatches(currentText.current).get(normalizeHref(href));
      if (match) openTool(match.href, match.params);
      else window.location.assign(href);
    },
    [openTool]
  );

  React.useEffect(() => {
    if (!shortcutsOn) return;
    let timer: number | undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (paletteOpen || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
      if (event.key.length !== 1) return;
      const tool = getToolByKey(event.key);
      if (!tool) return;
      event.preventDefault();
      if (soundsOn) playKeyClick();
      setPressed(tool.href);
      timer = window.setTimeout(() => open(tool.href), PRESS_MS);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
    };
  }, [shortcutsOn, soundsOn, paletteOpen, open]);

  // Coming back with the browser's Back button restores this page from the
  // back/forward cache with the key still held down. Release it.
  React.useEffect(() => {
    const release = () => setPressed(null);
    window.addEventListener('pageshow', release);
    return () => window.removeEventListener('pageshow', release);
  }, []);

  const matching = lit.size > 0;
  const hasRecent = !matching && hydrated && recent.length > 0;

  return (
    <section aria-labelledby="rack-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <h2 id="rack-title" className="font-display text-xl text-foreground">
            All {toolCatalog.length} tools
          </h2>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Tool families">
            {toolGroups.map((group) => (
              <li key={group.title} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={cn('size-2 rounded-full', hueDotClass(group.hue))} />
                {group.title}
              </li>
            ))}
          </ul>
        </div>

        {/* The line is held open even when empty, so a legend appearing
            (recent tools after hydration, or a match) never pushes the keys.
            Both legends share one cell and only the active one is visible,
            so the slot is always as wide as the wider one and never wraps
            onto a new row when a key lights. */}
        <div className="flex min-h-5 flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span className="grid">
            <span className={cn('col-start-1 row-start-1 flex items-center gap-2', !matching && 'invisible')}>
              <span
                aria-hidden="true"
                className="flex size-4 items-center justify-center rounded-[4px] border border-primary bg-secondary"
              >
                <span className="led" />
              </span>
              Matches what you pasted
            </span>
            <span className={cn('col-start-1 row-start-1 flex items-center gap-2', !hasRecent && 'invisible')}>
              <span className="led" aria-hidden="true" />
              Opened recently
              <button
                type="button"
                onClick={clearRecent}
                className="rounded-sm font-semibold text-foreground underline decoration-[var(--line-strong)] underline-offset-4 hover:decoration-primary"
              >
                Clear
              </button>
            </span>
          </span>
          <span className="flex items-center gap-2">
            <label htmlFor={soundSwitchId}>Key sounds</label>
            <Switch id={soundSwitchId} checked={soundsOn} onCheckedChange={setSoundsOn} />
          </span>
          <span className="hidden items-center gap-2 [@media(hover:hover)]:flex">
            <label htmlFor={switchId}>Key shortcuts</label>
            <Switch id={switchId} checked={shortcutsOn} onCheckedChange={setShortcutsOn} />
          </span>
        </div>
      </div>

      <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
        {toolCatalog.map((tool, index) => {
          const match = lit.get(normalizeHref(tool.href));
          const isRecent = !matching && hydrated && recentSet.has(normalizeHref(tool.href));
          // The blurb is described, not named, so each key's name stays the
          // tool's title (and matches what the keyboard legend opens).
          const blurbId = `${matchId}-blurb-${index}`;
          const describedBy = match ? `${blurbId} ${matchId}-${index}` : blurbId;
          return (
            <li
              key={tool.href}
              className="motion-safe:animate-[key-seat_420ms_var(--ease-press)_both]"
              style={{ animationDelay: `${index * 22}ms` }}
            >
              <a
                href={tool.href}
                data-pressed={pressed === tool.href ? 'true' : undefined}
                data-lit={match ? 'true' : undefined}
                aria-describedby={describedBy}
                onPointerDown={soundsOn ? () => playKeyClick() : undefined}
                onClick={(event) => {
                  if (!match || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  open(tool.href);
                }}
                className="key key-tall flex h-full flex-col gap-3 rounded-xl p-3 text-left text-secondary-foreground sm:p-3.5"
              >
                <span className="flex items-start justify-between gap-2">
                  <ToolTile icon={tool.icon} hue={tool.hue} className="bg-background" />
                  <span className="flex items-center gap-2">
                    {match ? <span className="led" aria-hidden="true" /> : null}
                    {isRecent ? (
                      <span className="led" role="img" aria-label="Opened recently" />
                    ) : null}
                    {tool.legend && shortcutsOn ? (
                      <span
                        aria-hidden="true"
                        className="readout hidden text-xs font-semibold opacity-70 [@media(hover:hover)]:inline"
                      >
                        {tool.legend}
                      </span>
                    ) : null}
                  </span>
                </span>
                <span className="flex flex-col gap-1">
                  <span className="text-[0.95rem] font-semibold leading-tight">{tool.title}</span>
                  <span
                    id={blurbId}
                    aria-hidden="true"
                    className="hidden text-[0.8rem] leading-snug text-secondary-foreground sm:line-clamp-2"
                  >
                    {tool.description}
                  </span>
                </span>
              </a>
              {match ? (
                <span id={`${matchId}-${index}`} className="sr-only">
                  Matches what you pasted: {match.what}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
