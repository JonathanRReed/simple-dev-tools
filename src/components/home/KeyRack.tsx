'use client';

import * as React from 'react';

import { getToolIcon, hueTextClass, hueDotClass } from '@/components/ToolIcon';
import { useCommandMenu } from '@/components/CommandMenu';
import { Switch } from '@/components/ui/switch';
import { playKeyClick, useKeySounds } from '@/hooks/use-key-sounds';
import { useOpenTool } from '@/hooks/use-open-tool';
import { useRecentTools } from '@/hooks/use-recent-tools';
import { isTypingTarget, useSingleKeyShortcuts } from '@/hooks/use-single-key-shortcuts';
import { rackMatchesFromDetections } from '@/lib/rack-lit';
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

  // Keys light from the same debounced detection as the slot's suggestion list,
  // so the two agree without running the detector twice. Pressing a key reads
  // the text as it is at that moment.
  const { text, detection, detectSync, detectAsync } = usePastedText();
  const lit = React.useMemo(() => rackMatchesFromDetections(detection.matches), [detection.matches]);
  const currentText = React.useRef(text);
  React.useEffect(() => {
    currentText.current = text;
  }, [text]);

  /** Open `href`, with the pasted text if the current text still lights its key. */
  const open = React.useCallback(
    (href: string) => {
      const value = currentText.current;
      const syncFound = detectSync(value);
      if (syncFound) {
        const match = rackMatchesFromDetections(syncFound.matches).get(normalizeHref(href));
        if (match) openTool(match.href, match.params);
        else window.location.assign(href);
        return;
      }
      void detectAsync(value).then((found) => {
        const match = rackMatchesFromDetections(found.matches).get(normalizeHref(href));
        if (match) openTool(match.href, match.params);
        else window.location.assign(href);
      });
    },
    [detectAsync, detectSync, openTool]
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
    <section aria-labelledby="rack-title" className="panel p-2.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 pb-3 sm:pb-4">
        <h2 id="rack-title" className="font-display text-xl sm:text-2xl">
          All {toolCatalog.length} tools
        </h2>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.8125rem] text-muted-foreground">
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

      <ul className="rack grid grid-cols-2 gap-x-2 gap-y-3 rounded-xl p-2 pb-3 sm:grid-cols-3 sm:gap-x-3 sm:gap-y-4 sm:p-3 sm:pb-4 lg:grid-cols-5">
        {toolCatalog.map((tool, index) => {
          const Icon = getToolIcon(tool.icon);
          const match = lit.get(normalizeHref(tool.href));
          const isRecent = !matching && hydrated && recentSet.has(normalizeHref(tool.href));
          // The blurb is described, not named, so each key's name stays the
          // tool's title (and matches what the keyboard legend opens).
          const blurbId = `${matchId}-blurb-${index}`;
          const describedBy = match ? `${blurbId} ${matchId}-${index}` : blurbId;
          return (
            <li
              key={tool.href}
              className="min-w-0 motion-safe:animate-[key-seat_260ms_var(--ease-press)_both]"
              style={{ animationDelay: `${index * 12}ms` }}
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
                title={tool.description}
                aria-keyshortcuts={shortcutsOn && tool.legend ? tool.legend : undefined}
                className={cn(
                  'key key-tall flex h-full min-h-22 flex-col justify-between gap-2 rounded-lg p-2.5 text-left sm:min-h-27 sm:gap-3 sm:rounded-xl sm:p-3.5',
                  hueTextClass(tool.hue)
                )}
              >
                <span className="flex items-start justify-between gap-2">
                  <Icon className="size-6 sm:size-8" strokeWidth={1.8} aria-hidden="true" />
                  <span className="flex items-center gap-2">
                    {match ? <span className="led" aria-hidden="true" /> : null}
                    {isRecent ? (
                      <span className="led" role="img" aria-label="Opened recently" />
                    ) : null}
                    {tool.legend && shortcutsOn ? (
                      <span
                        aria-hidden="true"
                        className="readout hidden text-base font-semibold text-foreground [@media(hover:hover)]:inline"
                      >
                        {tool.legend}
                      </span>
                    ) : null}
                  </span>
                </span>
                <span className="text-sm font-semibold leading-tight text-balance text-foreground [overflow-wrap:anywhere] sm:text-[0.95rem]">
                  {tool.title}
                </span>
                <span id={blurbId} aria-hidden="true" className="sr-only">
                  {tool.description}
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
      <div className={cn(
        'flex flex-wrap items-center justify-between gap-3 px-1 pt-3 text-xs text-muted-foreground sm:min-h-8',
        !matching && !hasRecent && 'max-sm:hidden'
      )}>
        <ul className="hidden flex-wrap gap-x-4 gap-y-1 sm:flex" aria-label="Tool families">
          {toolGroups.map((group) => (
            <li key={group.title} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={cn('size-2 rounded-full', hueDotClass(group.hue))} />
              {group.title}
            </li>
          ))}
        </ul>
        {matching ? (
          <span className="flex items-center gap-2">
            <span className="led" aria-hidden="true" />
            Matches what you pasted
          </span>
        ) : hasRecent ? (
          <span className="flex items-center gap-2">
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
        ) : null}
      </div>
    </section>
  );
}
