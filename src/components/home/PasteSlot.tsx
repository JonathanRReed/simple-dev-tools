'use client';

import * as React from 'react';
import { CornerDownLeft, X } from 'lucide-react';

import TrustBadge from '@/components/TrustBadge';
import { ToolTile } from '@/components/ToolIcon';
import { isTypingTarget } from '@/hooks/use-single-key-shortcuts';
import type { Detection, DetectionResult } from '@/lib/detect';
import { useOpenTool } from '@/hooks/use-open-tool';
import { canStashHandoff, type HandoffParams } from '@/lib/handoff';
import { getToolPage, toolCatalog, type ToolMeta } from '@/lib/site';
import { cn } from '@/lib/utils';

import { usePastedText } from './PastedText';

/** Small, obviously-fake samples so the slot can be tried without a clipboard. */
const SAMPLES = [
  {
    label: 'JWT',
    value:
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSBMb3ZlbGFjZSIsImlhdCI6MTUxNjIzOTAyMn0.3Gm0nX1d7m0x0Jv1qg6vWk7mJYQ9q2o3s9t0oXnq5cE',
  },
  { label: 'Time', value: '1700000000' },
  { label: 'Cron', value: '*/15 9-17 * * 1-5' },
  { label: 'Color', value: '#e1bb62' },
  { label: 'JSON', value: '{ "team": "Platform", "active": true, "members": 3 }' },
] as const;

type Row = {
  key: string;
  tool: ToolMeta;
  title: string;
  detail?: string;
  swatch?: string;
  href: string;
  /** Content handed to the tool. The handoff is only queued when the row is used. */
  params?: HandoffParams;
};

function rowsFromDetections(items: Detection[]): Row[] {
  const rows: Row[] = [];
  for (const item of items) {
    const tool = getToolPage(item.href);
    if (!tool) continue;
    rows.push({
      key: item.kind,
      tool,
      title: item.what,
      detail: item.detail,
      swatch: item.swatch,
      href: item.href,
      params: item.params,
    });
  }
  return rows;
}

function searchTools(query: string): ToolMeta[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2 || q.length > 40 || q.includes('\n')) return [];
  return toolCatalog
    .filter(
      (tool) =>
        tool.title.toLowerCase().includes(q) ||
        tool.family.toLowerCase().includes(q) ||
        tool.tags.some((tag) => tag.toLowerCase().includes(q))
    )
    .slice(0, 4);
}

/** Count visual rows needed for `text`, stopping once `max` is reached. */
function countRowsUpTo(text: string, min: number, max: number): number {
  let rows = 1;
  for (let i = text.indexOf('\n'); i !== -1 && rows < max; i = text.indexOf('\n', i + 1)) {
    rows++;
  }
  return rows < min ? min : rows;
}

/** Everything the slot can offer for `text`: detections, then tools, then general uses. */
function suggestFrom(text: string, found: DetectionResult): { rows: Row[]; isFallback: boolean } {
  if (found.matches.length > 0) return { rows: rowsFromDetections(found.matches), isFallback: false };
  const tools = searchTools(text);
  if (tools.length > 0) {
    return {
      rows: tools.map<Row>((tool) => ({
        key: `tool-${tool.href}`,
        tool,
        title: tool.title,
        detail: tool.family,
        href: tool.href,
      })),
      isFallback: false,
    };
  }
  return { rows: rowsFromDetections(found.fallbacks), isFallback: found.fallbacks.length > 0 };
}

/**
 * The slot at the top of the home page. Paste or type anything: it works out
 * what the content is (see lib/detect) and offers the tool that opens it,
 * with the content already loaded. Typing a tool's name finds the tool.
 *
 * Detection is local and synchronous once loaded. Opening a result hands the
 * content over through sessionStorage, so it never appears in a URL. The text
 * and detection result are shared with the key rack below, which lights the
 * keys for what was recognised.
 */
export default function PasteSlot() {
  const {
    text: value,
    setText: setValue,
    settledText: debounced,
    detection,
    detectorReady,
    ensureDetect,
    detectSync,
    detectAsync,
  } = usePastedText();
  const openTool = useOpenTool();
  // Checked after mount: the server render cannot know, and most browsers allow it.
  const [storageBlocked, setStorageBlocked] = React.useState(false);
  React.useEffect(() => setStorageBlocked(!canStashHandoff()), []);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const resultsId = React.useId();

  // The list on screen follows a debounced copy so typing stays cheap.
  const { rows, isFallback } = React.useMemo(
    () => suggestFrom(debounced, detection),
    [debounced, detection]
  );

  const hasValue = value.trim() !== '';
  const settled = debounced === value && (!hasValue || detectorReady);

  const openRow = React.useCallback(
    (row: Row) => openTool(row.href, row.params),
    [openTool]
  );

  // ⌘V anywhere on the page lands in the slot, so there is no need to aim.
  React.useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const text = event.clipboardData?.getData('text/plain');
      if (!text) return;
      event.preventDefault();
      setValue(text);
      inputRef.current?.focus();
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [setValue]);

  const lineCount = countRowsUpTo(value, 2, 8);

  return (
    <section className="panel min-w-0 p-3 sm:p-4" aria-labelledby="paste-slot-title">
      <div className="flex items-center justify-between gap-3 pb-2.5">
        <h2 id="paste-slot-title" className="text-base font-semibold text-foreground">
          Paste anything
        </h2>
        <TrustBadge />
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="relative">
          <textarea
            ref={inputRef}
            value={value}
            onFocus={ensureDetect}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                // Enter can arrive before the debounce settles ("regex" then
                // Enter, typed quickly), so answer for what is in the box now.
                if (settled) {
                  if (rows.length > 0) {
                    event.preventDefault();
                    openRow(rows[0]);
                  }
                  return;
                }
                const syncFound = detectSync(value);
                if (syncFound) {
                  const current = suggestFrom(value, syncFound).rows;
                  if (current.length > 0) {
                    event.preventDefault();
                    openRow(current[0]);
                  }
                  return;
                }
                if (hasValue) {
                  event.preventDefault();
                  void detectAsync(value).then((found) => {
                    const current = suggestFrom(value, found).rows;
                    if (current.length > 0) openRow(current[0]);
                  });
                }
              } else if (event.key === 'Escape' && hasValue) {
                event.preventDefault();
                setValue('');
              }
            }}
            rows={lineCount}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label="Paste content or type a tool name"
            aria-controls={resultsId}
            placeholder="Paste or search tools"
            className="block w-full resize-none px-3.5 py-3 pr-10 text-base leading-relaxed placeholder:font-sans placeholder:tracking-normal"
          />
          {hasValue ? (
            <button
              type="button"
              onClick={() => {
                setValue('');
                inputRef.current?.focus();
              }}
              aria-label="Clear"
              className="absolute right-2 top-2 flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-secondary-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div id={resultsId} role="group" aria-label="Suggestions" aria-live="polite" className="min-h-8">
          {!hasValue ? (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-sm text-muted-foreground">
              <span className="max-[360px]:sr-only">Try</span>
              {SAMPLES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setValue(sample.value);
                    inputRef.current?.focus();
                  }}
                  className="key min-h-8 flex-1 rounded-md px-1 text-xs font-semibold text-secondary-foreground sm:flex-none sm:px-3"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {settled ? 'No matches yet.' : ' '}
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {isFallback ? (
                <p className="text-sm text-muted-foreground">
                  That reads as plain text.
                </p>
              ) : null}
              <ul className="flex flex-col gap-1.5">
                {rows.map((row, index) => (
                  <li key={row.key}>
                    <button
                      type="button"
                      onClick={() => openRow(row)}
                      className={cn(
                        'group flex w-full items-center gap-3 rounded-lg border px-2.5 py-2 text-left transition-colors',
                        index === 0
                          ? 'border-[var(--line-strong)] bg-secondary/60 hover:bg-secondary'
                          : 'border-transparent hover:bg-secondary/60'
                      )}
                    >
                      <ToolTile icon={row.tool.icon} hue={row.tool.hue} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">{row.title}</span>
                          {row.swatch ? (
                            <span
                              aria-hidden="true"
                              className="size-3.5 shrink-0 rounded-sm border border-[var(--line-strong)]"
                              style={{ backgroundColor: row.swatch }}
                            />
                          ) : null}
                          {row.detail ? (
                            <span className="readout min-w-0 truncate text-xs text-muted-foreground">{row.detail}</span>
                          ) : null}
                        </span>
                        {row.title !== row.tool.title ? (
                          <span className="truncate text-xs text-muted-foreground">
                            Open in {row.tool.title}
                          </span>
                        ) : null}
                      </span>
                      {index === 0 ? (
                        <kbd className="hidden shrink-0 sm:inline-flex sm:items-center" aria-label="Press Enter">
                          <CornerDownLeft className="my-1 size-3" aria-hidden="true" />
                        </kbd>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
              {storageBlocked ? (
                <p className="text-xs text-muted-foreground">
                  This browser is blocking storage, so if the tool opens empty, paste your text there.
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
