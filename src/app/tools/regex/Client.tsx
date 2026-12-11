"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { readShareParams } from "@/lib/share";
import { regexLiteral as toRegexLiteral } from "@/lib/regex-literal";
import { useRegexEvaluation, type MatchInfo } from "@/hooks/use-regex-evaluation";
import { RotateCcw } from "lucide-react";

import ToolShell from "@/components/tool/ToolShell";
import { HighlightField } from "@/components/tool/HighlightField";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { ShareButton } from "@/components/ui/share-button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { ResultPanel } from "@/components/ui/result-panel";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const FLAG_LIST = [
  { key: "g", label: "g" },
  { key: "i", label: "i" },
  { key: "m", label: "m" },
  { key: "s", label: "s" },
  { key: "u", label: "u" },
  { key: "v", label: "v" },
  { key: "y", label: "y" },
] as const;

type FlagsState = Record<(typeof FLAG_LIST)[number]["key"], boolean>;

const DEFAULT_TEXT = `The quick brown fox jumps over the lazy dog.\nTHE QUICK BROWN FOX. fox-123.`;
const DEFAULT_PATTERN = "fox";

const SAMPLES: { label: string; pattern: string; flags?: string; test: string; replace?: string }[] = [
  {
    label: "Email",
    pattern: String.raw`[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}`,
    flags: "gi",
    test: "Contact us: hello@example.com or support@foo.co.uk",
  },
  {
    label: "UUID v4",
    pattern: String.raw`[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}`,
    flags: "gi",
    test: "ids: 123e4567-e89b-12d3-a456-426614174000 abcdef00-0000-4000-8000-000000000000",
  },
  {
    label: "URL (basic)",
    pattern: String.raw`https?:\/\/[\w.-]+(?:\:[0-9]+)?(?:\/[\w\-.~:/?#[\]@!$&'()*+,;=%]*)?`,
    flags: "gi",
    test: "See https://example.com and http://localhost:3000/test?q=1",
  },
  {
    label: "IPv4",
    pattern: String.raw`\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b`,
    flags: "g",
    test: "Valid: 192.168.0.1, 8.8.8.8; Invalid: 999.1.1.1",
  },
  {
    label: "Hex Color",
    pattern: String.raw`#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b`,
    flags: "g",
    test: "Colors: #fff, #1e293b, #GGG",
  },
  {
    label: "Date (named groups)",
    pattern: String.raw`(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})`,
    flags: "g",
    test: "Releases: 2024-01-15 and 2025-12-31.",
    replace: "$<day>/$<month>/$<year>",
  },
];

function buildFlags(state: FlagsState): string {
  return FLAG_LIST.map(f => (state[f.key] ? f.key : "")).join("");
}

export default function RegexLab() {
  return (
    <React.Suspense fallback={<div className="p-8 text-muted-foreground">Loading...</div>}>
      <RegexLabInner />
    </React.Suspense>
  );
}

function safeRegExp(pattern: string, flags: string): { re: RegExp | null; error: string | null } {
  if (pattern.length > 10000) return { re: null, error: "Use at most 10,000 characters in the pattern." };
  try {
    return { re: new RegExp(pattern, flags), error: null };
  } catch (e: any) {
    return { re: null, error: e?.message || "Invalid pattern" };
  }
}

function parseFlags(str: string): FlagsState {
  const base: FlagsState = { g: false, i: false, m: false, s: false, u: false, v: false, y: false };
  (str ?? "").split("").forEach((k) => {
    if ((base as any)[k] !== undefined) (base as any)[k] = true;
  });
  return base;
}

interface Segment {
  text: string;
  matched: boolean;
}

function formatMatchesText(matches: MatchInfo[]): string {
  return matches
    .map((m) => {
      const parts: string[] = [`[${m.index}] ${m.match}`];
      m.groups.forEach((g, j) => parts.push(`  $${j + 1}: ${g ?? "<empty>"}`));
      Object.entries(m.named).forEach(([k, v]) => parts.push(`  $<${k}>: ${v ?? "<empty>"}`));
      return parts.join("\n");
    })
    .join("\n");
}

function VirtualMatchesTable({ matches }: { matches: MatchInfo[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: matches.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 33,
    overscan: 16,
  });
  const virtualRows = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0;
  const paddingBottom =
    virtualRows.length > 0 ? totalSize - virtualRows[virtualRows.length - 1].end : 0;

  return (
    <div ref={scrollRef} className="max-h-[420px] overflow-auto">
      <table className="w-full table-fixed font-mono text-sm text-foreground">
        <thead className="sticky top-0 z-10 bg-background">
          <tr className="border-b border-border">
            <th className="w-20 px-2 py-1 text-left">
              <Label>Index</Label>
            </th>
            <th className="px-2 py-1 text-left">
              <Label>Match</Label>
            </th>
            <th className="px-2 py-1 text-left">
              <Label>Groups</Label>
            </th>
          </tr>
        </thead>
        <tbody>
          {paddingTop > 0 ? (
            <tr aria-hidden="true">
              <td aria-hidden="true" colSpan={3} style={{ height: paddingTop }}>&nbsp;</td>
            </tr>
          ) : null}
          {virtualRows.map((virtualRow) => {
            const m = matches[virtualRow.index];
            const namedEntries = Object.entries(m.named);
            const hasGroups = m.groups.length > 0 || namedEntries.length > 0;
            return (
              <tr
                key={virtualRow.key}
                data-index={virtualRow.index}
                ref={virtualizer.measureElement}
                className="border-b border-border/50 align-top"
              >
                <td className="px-2 py-1">{m.index}</td>
                <td className="px-2 py-1 whitespace-pre-wrap break-words">
                  {m.length > 0 ? (
                    m.match
                  ) : (
                    <span className="text-muted-foreground">&lt;empty&gt;</span>
                  )}
                </td>
                <td className="px-2 py-1">
                  {hasGroups ? (
                    <ul className="space-y-0.5">
                      {m.groups.map((g, j) => (
                        <li key={`n-${j}`} className="break-words">
                          <span className="text-muted-foreground">${j + 1}:</span>{" "}
                          {g ?? <span className="text-muted-foreground">&lt;empty&gt;</span>}
                        </li>
                      ))}
                      {namedEntries.map(([name, val]) => (
                        <li key={`name-${name}`} className="break-words">
                          <span className="text-rp-iris">$&lt;{name}&gt;:</span>{" "}
                          {val ?? <span className="text-muted-foreground">&lt;empty&gt;</span>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-muted-foreground">(none)</span>
                  )}
                </td>
              </tr>
            );
          })}
          {paddingBottom > 0 ? (
            <tr aria-hidden="true">
              <td aria-hidden="true" colSpan={3} style={{ height: paddingBottom }}>&nbsp;</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function VirtualSplitTable({ parts }: { parts: (string | undefined)[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: parts.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 33,
    overscan: 16,
  });
  const virtualRows = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0;
  const paddingBottom =
    virtualRows.length > 0 ? totalSize - virtualRows[virtualRows.length - 1].end : 0;

  return (
    <div ref={scrollRef} className="max-h-[420px] overflow-auto">
      <table className="w-full table-fixed font-mono text-sm text-foreground">
        <thead className="sticky top-0 z-10 bg-background">
          <tr className="border-b border-border">
            <th className="w-20 px-2 py-1 text-left">
              <Label>#</Label>
            </th>
            <th className="px-2 py-1 text-left">
              <Label>Part</Label>
            </th>
          </tr>
        </thead>
        <tbody>
          {paddingTop > 0 ? (
            <tr aria-hidden="true">
              <td aria-hidden="true" colSpan={2} style={{ height: paddingTop }}>&nbsp;</td>
            </tr>
          ) : null}
          {virtualRows.map((virtualRow) => {
            const i = virtualRow.index;
            const part = parts[i];
            return (
              <tr
                key={virtualRow.key}
                data-index={i}
                ref={virtualizer.measureElement}
                className="border-b border-border/50 align-top"
              >
                <td className="px-2 py-1 text-muted-foreground">{i}</td>
                <td className="px-2 py-1 whitespace-pre-wrap break-words">
                  {part === undefined ? (
                    <span className="text-muted-foreground">&lt;undefined&gt;</span>
                  ) : part === "" ? (
                    <span className="text-muted-foreground">&lt;empty&gt;</span>
                  ) : (
                    part
                  )}
                </td>
              </tr>
            );
          })}
          {paddingBottom > 0 ? (
            <tr aria-hidden="true">
              <td aria-hidden="true" colSpan={2} style={{ height: paddingBottom }}>&nbsp;</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function RegexLabInner() {
  const [pattern, setPattern] = useState<string>(DEFAULT_PATTERN);
  const [text, setText] = useState<string>(DEFAULT_TEXT);
  const [replacement, setReplacement] = useState<string>("$&");
  const [flags, setFlags] = useState<FlagsState>({ g: true, i: false, m: false, s: false, u: false, v: false, y: false });
  const [sampleValue, setSampleValue] = useState("");

  const flagsStr = useMemo(() => buildFlags(flags), [flags]);
  const { re, error: syntaxError } = useMemo(() => safeRegExp(pattern, flagsStr), [pattern, flagsStr]);

  const evaluation = useRegexEvaluation(pattern, flagsStr, text, replacement);
  const error = syntaxError ?? evaluation.error;

  // Effective regex literal /pattern/flags, as the engine prints it, so Copy gives a literal that evaluates to the same regex
  const regexLiteral = useMemo(() => toRegexLiteral(pattern, flagsStr), [pattern, flagsStr]);

  // Read old links, but create only fragment links: query strings reach the host.
  useEffect(() => {
    const shared = readShareParams();
    const sp = new URLSearchParams(shared ?? window.location.search);
    const qp = sp.get("p");
    const qf = sp.get("f");
    const qt = sp.get("t");
    const qr = sp.get("r");
    if (qp !== null && qp !== pattern) setPattern(qp);
    if (qf !== null) {
      const nextFlags = parseFlags(qf);
      const same = buildFlags(nextFlags) === buildFlags(flags);
      if (!same) setFlags(nextFlags);
    }
    if (qt !== null && qt !== text) setText(qt);
    if (qr !== null && qr !== replacement) setReplacement(qr);
    const legacy = new URL(window.location.href);
    for (const name of ["p", "f", "t", "r"]) legacy.searchParams.delete(name);
    if (legacy.search !== window.location.search) window.history.replaceState(window.history.state, "", legacy.pathname + legacy.search + legacy.hash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const matchesResult = evaluation;
  const matches = evaluation.list;
  const replaced = evaluation.replaced;
  const split = evaluation.split;

  const segments = useMemo<Segment[]>(() => {
    if (!re || matches.length === 0) return [{ text, matched: false }];
    const segs: Segment[] = [];
    let cursor = 0;
    for (const m of matches) {
      if (m.index > cursor) {
        segs.push({ text: text.slice(cursor, m.index), matched: false });
      }
      // For zero-length matches there is nothing to highlight; skip the span.
      if (m.length > 0) {
        segs.push({ text: text.slice(m.index, m.index + m.length), matched: true });
      }
      cursor = Math.max(cursor, m.index + m.length);
    }
    if (cursor < text.length) {
      segs.push({ text: text.slice(cursor), matched: false });
    }
    return segs;
  }, [re, matches, text]);

  const captureGroups = evaluation.captureGroups;

  // How many replacements String.replace would perform: every match when the
  // g flag is set, otherwise the first match only (1 if anything matched).
  const replaceCount = useMemo<number>(() => {
    if (!re || (matches.length === 0 && !matchesResult.truncated)) return 0;
    return re.global ? matches.length + (matchesResult.truncated ? 1 : 0) : 1;
  }, [re, matches.length, matchesResult.truncated]);

  const applySample = (s: (typeof SAMPLES)[number]) => {
    setPattern(s.pattern);
    setText(s.test);
    setReplacement(s.replace ?? "$&");
    setFlags(parseFlags(s.flags ?? ""));
  };

  const handleReset = () => {
    setPattern(DEFAULT_PATTERN);
    setText(DEFAULT_TEXT);
    setReplacement("$&");
    setFlags({ g: true, i: false, m: false, s: false, u: false, v: false, y: false });
    setSampleValue("");
  };

  const resultUnavailable = Boolean(error) || evaluation.pending;
  const displayedMatchCount = matches.length + (matchesResult.truncated ? 1 : 0);
  const matchCountLabel = error ? "Not evaluated" : evaluation.pending ? "Checking…" : `${matchesResult.truncated ? "At least " : ""}${displayedMatchCount} ${displayedMatchCount === 1 ? "match" : "matches"}`;

  const toolbar = (
    <>
      <select
        aria-label="Load sample pattern"
        value={sampleValue}
        onChange={(e) => {
          const s = SAMPLES.find((x) => x.label === e.target.value);
          if (s) applySample(s);
          // Reset so the same sample can be re-selected.
          setSampleValue("");
        }}
        className="h-8 w-32 border border-input bg-background px-2 text-sm sm:w-auto text-foreground focus-visible:border-ring focus-visible:outline-none rounded-lg"
      >
        <option value="" disabled>
          Load sample…
        </option>
        {SAMPLES.map((s) => (
          <option key={s.label} value={s.label}>
            {s.label}
          </option>
        ))}
      </select>
      <ShareButton getParams={() => ({ p: pattern, f: flagsStr, t: text, r: replacement })} />
      <Button type="button" variant="outline" size="sm" onClick={handleReset}>
        <RotateCcw className="size-4" aria-hidden="true" />
        <span>Reset</span>
      </Button>
    </>
  );

  return (
    <ToolShell toolbar={toolbar} contentClassName="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Field
          label="Pattern"
          htmlFor="regex-pattern"
          action={
            <div className="flex flex-wrap items-center gap-1.5">
              {FLAG_LIST.map(({ key, label }) => (
                <label
                  key={key}
                  className="flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-md border border-border px-1.5 font-mono text-sm text-muted-foreground has-[:checked]:border-primary has-[:checked]:bg-secondary has-[:checked]:text-foreground sm:min-h-8"
                >
                  <input
                    type="checkbox"
                    className="accent-[var(--rp-iris)]"
                    checked={flags[key]}
                    onChange={(e) => setFlags((f) => ({ ...f, [key]: e.target.checked }))}
                  />
                  {label}
                </label>
              ))}
            </div>
          }
        >
          <Input
            id="regex-pattern"
            className="font-mono"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            placeholder="Enter regex pattern (without / /)"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          />
        </Field>

        <div className="flex flex-wrap items-center gap-2">
          <span className="sr-only">Effective pattern</span>
          <code className="well min-w-0 break-all px-2 py-0.5 font-mono text-sm text-foreground">
            {regexLiteral}
          </code>
          <Badge variant={matches.length ? "default" : "outline"}>{matchCountLabel}</Badge>
          <span className="flex items-center gap-1.5">
            <span className="ui-label">Groups</span>
            <span className="font-mono text-sm text-foreground">{resultUnavailable ? "—" : captureGroups}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="ui-label">Replacements</span>
            <span className="font-mono text-sm text-foreground">{resultUnavailable ? "—" : `${replaceCount}${matchesResult.truncated ? "+" : ""}`}</span>
          </span>
        </div>

        {error ? <Alert variant="error">{error}</Alert> : null}
      </div>

      {evaluation.pending && <p role="status" className="text-sm text-muted-foreground">Checking pattern…</p>}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Field label="Test String" htmlFor="regex-test">
          {/* Matches are marked right in the field. While a new result is
              pending the marks step aside rather than sit on stale offsets. */}
          <HighlightField
            id="regex-test"
            className="min-h-[160px]"
            value={text}
            plain={matches.length > 1000}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          >
            {error || evaluation.pending || matches.length > 1000
              ? text
              : segments.map((seg, i) =>
                  seg.matched ? (
                    <mark key={i} className="rounded-[2px] bg-rp-gold/30 text-inherit shadow-[0_0_0_1px_color-mix(in_oklab,var(--rp-gold)_60%,transparent)]">
                      {seg.text}
                    </mark>
                  ) : (
                    <React.Fragment key={i}>{seg.text}</React.Fragment>
                  )
                )}
          </HighlightField>
        </Field>
        <Field
          label="Replacement"
          htmlFor="regex-replacement"
          hint="Use $&, $1, $<name> etc."
        >
          <Input
            id="regex-replacement"
            className="font-mono"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            placeholder="$&, $1, $<name> etc."
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          />
        </Field>
      </div>

      <Tabs defaultValue="highlight">
        <TabsList>
          <TabsTrigger value="highlight">Highlight</TabsTrigger>
          <TabsTrigger value="matches">Matches</TabsTrigger>
          <TabsTrigger value="replace">Replace</TabsTrigger>
          <TabsTrigger value="split">Split</TabsTrigger>
        </TabsList>

        <TabsContent value="highlight">
          <ResultPanel title="Highlighted Test String" scroll>
            {error ? (
              <Alert variant="error" announce={false}>{error}</Alert>
            ) : (
              <pre className="whitespace-pre-wrap break-words font-mono text-sm leading-6 text-foreground">
                {segments.map((seg, i) =>
                  seg.matched ? (
                    <span
                      key={i}
                      className="bg-rp-gold/30 text-foreground ring-1 ring-rp-gold/60"
                    >
                      {seg.text}
                    </span>
                  ) : (
                    <span key={i}>{seg.text}</span>
                  )
                )}
              </pre>
            )}
          </ResultPanel>
        </TabsContent>

        <TabsContent value="matches">
          <ResultPanel
            title={matchCountLabel}
            copyValue={matches.length > 0 ? () => formatMatchesText(matches) : ""}
          >
            {error ? (
              <Alert variant="error" announce={false}>{error}</Alert>
            ) : evaluation.pending ? (
              <p role="status">Checking pattern…</p>
            ) : matches.length === 0 ? (
              <p className="font-mono text-sm text-muted-foreground">{matchesResult.truncated ? "Matches found, but their capture data exceeds the display limit. Use smaller input or fewer captures." : "No matches."}</p>
            ) : (
              <div className="flex flex-col gap-2">
                {matchesResult.truncated ? (
                  <Alert variant="warning">
                    Showing {matches.length.toLocaleString()} matches; additional matches were omitted to keep the result within display limits.
                  </Alert>
                ) : null}
                <VirtualMatchesTable matches={matches} />
              </div>
            )}
          </ResultPanel>
        </TabsContent>

        <TabsContent value="replace">
          <ResultPanel
            title="Replace Preview"
            actions={
              <span className="ui-label hidden sm:inline">{regexLiteral}</span>
            }
            copyValue={replaced.value ?? ""}
            scroll
          >
            {replaced.error ? (
              // The pattern error is already announced above the tabs.
              <Alert variant="error" announce={replaced.error !== error}>{replaced.error}</Alert>
            ) : replaced.value === "" ? (
              <p className="font-mono text-sm italic text-muted-foreground">(empty result)</p>
            ) : (
              <pre className="whitespace-pre-wrap break-words font-mono text-sm text-foreground">
                {replaced.value}
              </pre>
            )}
          </ResultPanel>
        </TabsContent>

        <TabsContent value="split">
          <ResultPanel
            title={
              split.parts
                ? `${split.parts.length} ${split.parts.length === 1 ? "part" : "parts"}`
                : "Split"
            }
            actions={
              <span className="ui-label hidden sm:inline">{regexLiteral}</span>
            }
            copyValue={split.parts ? () => JSON.stringify(split.parts, null, 2) : ""}
          >
            {split.error ? (
              <Alert variant="error" announce={split.error !== error}>{split.error}</Alert>
            ) : !split.parts ? (
              <p className="font-mono text-sm text-muted-foreground">No result.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {split.truncated ? (
                  <Alert variant="warning">
                    Split output is limited to 5,000 parts from the first 50,000 input characters. Additional input or parts were omitted.
                  </Alert>
                ) : null}
                <VirtualSplitTable parts={split.parts} />
              </div>
            )}
          </ResultPanel>
        </TabsContent>
      </Tabs>

      <div className="well p-4">
        <details>
          <summary className="cursor-pointer text-xs font-semibold text-foreground">
            Regex Cheat Sheet
          </summary>
          <div className="mt-3 grid grid-cols-1 gap-3 text-sm text-foreground md:grid-cols-2">
            <div>
              <div className="ui-label mb-1">Basics</div>
              <ul className="list-disc space-y-0.5 pl-5">
                <li><code>.</code> any char (except newline unless <code>s</code>)</li>
                <li><code>^</code> start, <code>$</code> end</li>
                <li><code>\d</code> digit, <code>\w</code> word, <code>\s</code> space</li>
                <li><code>\b</code> word boundary</li>
              </ul>
            </div>
            <div>
              <div className="ui-label mb-1">Quantifiers</div>
              <ul className="list-disc space-y-0.5 pl-5">
                <li><code>*</code> 0+, <code>+</code> 1+, <code>?</code> 0/1, <code>{`{n}`}</code>, <code>{`{n,}`}</code>, <code>{`{n,m}`}</code></li>
                <li>Lazy: append <code>?</code> e.g. <code>.*?</code></li>
              </ul>
            </div>
            <div>
              <div className="ui-label mb-1">Groups &amp; Alternation</div>
              <ul className="list-disc space-y-0.5 pl-5">
                <li><code>(...)</code> capture, <code>(?:...)</code> non-capture</li>
                <li><code>(?&lt;name&gt;...)</code> named capture, backref <code>\k&lt;name&gt;</code></li>
                <li><code>a|b</code> alternation</li>
              </ul>
            </div>
            <div>
              <div className="ui-label mb-1">Flags</div>
              <ul className="list-disc space-y-0.5 pl-5">
                <li><code>g</code> global, <code>i</code> ignoreCase, <code>m</code> multiline</li>
                <li><code>s</code> dotAll, <code>u</code> unicode, <code>v</code> unicodeSets, <code>y</code> sticky</li>
              </ul>
            </div>
          </div>
        </details>
      </div>

      <div className="text-xs text-muted-foreground">
        <p>
          Useful links:{" "}
          <a className="text-rp-iris hover:text-rp-rose" href="https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/RegExp" target="_blank" rel="noreferrer noopener">MDN RegExp</a>{" - "}
          <a className="text-rp-iris hover:text-rp-rose" href="https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/replace" target="_blank" rel="noreferrer noopener">MDN String.replace</a>{" - "}
          <a className="text-rp-iris hover:text-rp-rose" href="https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions" target="_blank" rel="noreferrer noopener">MDN Guide</a>
        </p>
      </div>
    </ToolShell>
  );
}
