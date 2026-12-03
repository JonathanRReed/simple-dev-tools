"use client";

import { useEffect, useMemo, useState } from "react";
import { RotateCcw, Sparkles, AlignLeft, Minimize2, ArrowDownAZ } from "lucide-react";
import { guardDepth, parseWorkbenchSource, serializeWorkbench, sortKeysDeep } from "@/lib/workbench";

import ToolShell from "@/components/tool/ToolShell";
import { FileDrop } from "@/components/FileDrop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/ui/copy-button";
import { ResultPanel } from "@/components/ui/result-panel";
import { NO_VALUE, resolvePath } from "@/lib/json-path";
import { readShareParams } from "@/lib/share";
import { downloadFile } from "@/lib/download";
import { useHotkey } from "@/hooks/use-hotkey";
import { useDebounced, useStoredState } from "@/hooks/use-stored-state";

type Format = "json" | "yaml" | "csv";

const STORAGE_KEY = "sdt:json:source";
const SOURCE_FORMAT_KEY = "sdt:json:source-format";
// The source format is restored with the source it describes.
const SOURCE_COMPANIONS = { [SOURCE_FORMAT_KEY]: "json" };
const SOURCE_FORMAT_OPTIONS = { companion: true };
const TARGET_FORMAT_KEY = "sdt:json:target-format";

function isFormat(value: string): value is Format {
  return value === "json" || value === "yaml" || value === "csv";
}

const SAMPLE = `{
  "team": "Platform",
  "active": true,
  "members": [
    { "name": "Ada Lovelace", "role": "lead", "age": 36 },
    { "name": "Alan Turing", "role": "ic", "age": 41 },
    { "name": "Grace Hopper", "role": "ic", "age": 85 }
  ],
  "meta": { "region": "us-west", "weird key": 7 }
}`;

/* ------------------------------------------------------------------ */
/* Transforms                                                          */
/* ------------------------------------------------------------------ */

function topLevelType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

/**
 * Depth of the deepest nested container.
 *
 * Deliberately iterative. A recursive walk overflows the call stack at around
 * 12,000 levels of nesting — and JSON.parse accepts documents that deep, so
 * `[`x12000 parsed fine and then threw RangeError here. This runs inside a
 * render-time memo with no try/catch around it, so that error unmounted the
 * whole tool rather than showing a parse error.
 * Performance: uses parallel stack arrays and for..in loops to avoid Object.values
 * allocations and object wrapper allocations on every child node during traversal.
 */
function maxDepth(value: unknown): number {
  if (value === null || typeof value !== "object") return 0;
  let max = 0;
  const nodeStack: unknown[] = [value];
  const depthStack: number[] = [0];

  while (nodeStack.length > 0) {
    const node = nodeStack.pop();
    const depth = depthStack.pop()!;
    const isArray = Array.isArray(node);
    if (!isArray && (node === null || typeof node !== "object")) continue;
    const next = depth + 1;
    if (next > max) max = next;

    if (isArray) {
      const arr = node as unknown[];
      for (let i = 0; i < arr.length; i++) {
        nodeStack.push(arr[i]);
        depthStack.push(next);
      }
    } else {
      const obj = node as Record<string, unknown>;
      for (const key in obj) {
        if (Object.hasOwn(obj, key)) {
          nodeStack.push(obj[key]);
          depthStack.push(next);
        }
      }
    }
  }
  return max;
}

/** key count (objects) or length (arrays) at the top level. */
function topLevelCount(value: unknown): number | null {
  if (Array.isArray(value)) return value.length;
  if (value !== null && typeof value === "object") {
    let count = 0;
    for (const key in value as Record<string, unknown>) {
      if (Object.hasOwn(value as Record<string, unknown>, key)) {
        count++;
      }
    }
    return count;
  }
  return null;
}

function byteSize(text: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  // Fallback rough estimate.
  return text.length;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function serialize(value: unknown, format: Format, verb?: string): string {
  return serializeWorkbench(value, format, verb);
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function JsonClient() {
  const [source, setSource, clearSource, loadSource] = useStoredState(STORAGE_KEY, "", { companions: SOURCE_COMPANIONS });
  const [storedSourceFormat, setSourceFormat, clearSourceFormat, loadSourceFormat] = useStoredState(SOURCE_FORMAT_KEY, "json", SOURCE_FORMAT_OPTIONS);
  const [storedTargetFormat, setTargetFormat, clearTargetFormat] = useStoredState(TARGET_FORMAT_KEY, "yaml");
  const sourceFormat: Format = isFormat(storedSourceFormat) ? storedSourceFormat : "json";
  const targetFormat: Format = isFormat(storedTargetFormat) ? storedTargetFormat : "yaml";
  const [query, setQuery] = useState("");

  // URL hash share state takes precedence over localStorage (hydrated by useStoredState).
  useEffect(() => {
    const params = readShareParams({ oncePerArrival: true });
    if (!params) return;
    // The source first: it sets aside the saved source together with its format.
    if (typeof params.src === "string") loadSource(params.src);
    if (typeof params.sf === "string" && isFormat(params.sf)) {
      loadSourceFormat(params.sf);
    }
    if (typeof params.tf === "string" && isFormat(params.tf)) {
      setTargetFormat(params.tf);
    }
    if (typeof params.q === "string") setQuery(params.q);
  }, [loadSource, loadSourceFormat, setTargetFormat]);

  // Parsing, converting and measuring all run off a debounced copy. Each of
  // them walks the whole document, and they previously ran synchronously on
  // every keystroke — so a large pasted document was re-parsed and
  // re-serialised per character typed. Diff already worked this way.
  const debouncedSource = useDebounced(source, 250);

  const isEmpty = debouncedSource.trim() === "";

  // Parse the source into { value } or { error }. Empty source is treated as a
  // benign "no value yet" state (error: null, value: null) — the UI guards on
  // isEmpty separately, so this never renders as a real error.

  const parsed = useMemo<{ value: unknown; error: string | null; warnings: string[] }>(() => {
    if (debouncedSource.trim() === "") {
      return { value: null, error: null, warnings: [] };
    }
    try {
      const { value, warnings } = parseWorkbenchSource(debouncedSource, sourceFormat);
      return { value, error: null, warnings };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { value: null, error: msg, warnings: [] };
    }
  }, [debouncedSource, sourceFormat]);

  // A Format, Minify or Sort keys press that could not finish says why here.
  // It is tied to the source it was about, so editing the source clears it.
  const [actionFailure, setActionFailure] = useState<{ source: string; message: string } | null>(null);
  const actionError = actionFailure && actionFailure.source === source ? actionFailure.message : null;
  const setActionError = (message: string | null) => setActionFailure(message === null ? null : { source, message });

  const isValid = !isEmpty && parsed.error === null;

  // Stats
  const stats = useMemo(() => {
    // Treat a whitespace-only ("empty") source as 0 B so the stats line agrees
    // with the "empty" badge.
    const size = isEmpty ? 0 : byteSize(debouncedSource);
    if (!isValid) {
      return { size, type: null as string | null, count: null as number | null, depth: 0 };
    }
    const value = parsed.value;
    return {
      size,
      type: topLevelType(value),
      count: topLevelCount(value),
      depth: maxDepth(value),
    };
  }, [debouncedSource, isEmpty, isValid, parsed]);

  // Converted output for target format. error is null/"" when there's nothing
  // to report; a non-empty string is a real conversion error (e.g. CSV needs an
  // array of objects).
  const output = useMemo<{ text: string; error: string | null }>(() => {
    if (!isValid) return { text: "", error: null };
    try {
      return { text: serialize(parsed.value, targetFormat), error: null };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { text: "", error: msg };
    }
  }, [isValid, parsed, targetFormat]);

  // Path query result.
  const queryResult = useMemo<
    { kind: "idle" } | { kind: "missing" } | { kind: "value"; text: string } | { kind: "error"; message: string }
  >(() => {
    if (query.trim() === "") return { kind: "idle" };
    if (!isValid) return { kind: "error", message: "Source is not valid; fix it to query." };
    try {
      const resolved = resolvePath(parsed.value, query.trim());
      if (resolved === NO_VALUE) return { kind: "missing" };
      let text: string;
      try {
        text = JSON.stringify(resolved, null, 2);
      } catch {
        text = String(resolved);
      }
      if (text === undefined) text = "undefined";
      return { kind: "value", text };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { kind: "error", message: msg };
    }
  }, [query, isValid, parsed]);

  /* ----- Actions (operate on the source textarea) ----- */

  const applyToSource = (transform: (value: unknown) => unknown, format: Format, verb: string) => {
    if (!isValid) return;
    try {
      const next = serialize(guardDepth(verb, () => transform(parsed.value)), format, verb);
      setSource(next);
      setSourceFormat(format);
      setActionError(null);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleFormat = () => applyToSource((v) => v, "json", "format");

  useHotkey(
    "mod+enter",
    (event) => {
      if (isValid) {
        handleFormat();
        event.preventDefault();
      }
    },
    { allowInInput: true }
  );

  const handleSortKeys = () => applyToSource((v) => sortKeysDeep(v), sourceFormat === "csv" ? "json" : sourceFormat, "sort");

  const handleMinify = () => {
    if (!isValid) return;
    try {
      setSource(guardDepth("minify", () => JSON.stringify(parsed.value)));
      setSourceFormat("json");
      setActionError(null);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSample = () => {
    setSource(SAMPLE);
    setSourceFormat("json");
  };

  const handleReset = () => {
    clearSource();
    clearSourceFormat();
    clearTargetFormat();
    setQuery("");
  };

  const downloadOutput = () => {
    if (!output.text) return;
    const ext = targetFormat;
    const mime =
      targetFormat === "json"
        ? "application/json"
        : targetFormat === "yaml"
          ? "text/yaml;charset=utf-8"
          : "text/csv;charset=utf-8";
    downloadFile(output.text, `workbench.${ext}`, mime);
  };

  const handleFileText = (text: string, file: File) => {
    setSource(text);
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext === "yaml" || ext === "yml") setSourceFormat("yaml");
    else if (ext === "csv") setSourceFormat("csv");
    else setSourceFormat("json");
  };

  const shareParams = () => {
    if (!source.trim()) return null;
    return {
      src: source,
      sf: sourceFormat,
      tf: targetFormat,
      q: query,
    };
  };

  const toolbar = (
    <>
      <Button variant="secondary" size="sm" onClick={handleSample}>
        <Sparkles aria-hidden="true" />
        Sample
      </Button>
      <Button variant="outline" size="sm" onClick={handleReset}>
        <RotateCcw aria-hidden="true" />
        Reset
      </Button>
    </>
  );

  const formats: { id: Format; label: string }[] = [
    { id: "json", label: "JSON" },
    { id: "yaml", label: "YAML" },
    { id: "csv", label: "CSV" },
  ];

  const shortcuts = [{ keys: "⌘ ↵", description: "Format JSON" }];

  return (
    <ToolShell
      toolbar={toolbar}
      shareParams={shareParams}
      shortcuts={shortcuts}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
        {/* ---------------- Source column ---------------- */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label id="src-fmt-label">Source format</Label>
            <div role="group" aria-labelledby="src-fmt-label" className="flex flex-wrap items-center gap-1">
              {formats.map((f) => (
                <Button
                  key={f.id}
                  size="sm"
                  variant={sourceFormat === f.id ? "default" : "outline"}
                  onClick={() => setSourceFormat(f.id)}
                  aria-pressed={sourceFormat === f.id}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          </div>

          <Field label="Source" htmlFor="json-source" className="min-w-0">
            <FileDrop
              onFileText={handleFileText}
              accept=".json,.yaml,.yml,.csv,text/csv"
              label="Import file"
              className="relative"
            >
              <textarea
                id="json-source"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                spellCheck={false}
                placeholder={`Paste ${sourceFormat.toUpperCase()} here…`}
                className="min-h-[280px] w-full resize-y border border-input bg-background px-3 py-2 font-mono text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none rounded-lg"
              />
            </FileDrop>
          </Field>

          {isEmpty ? (
            <Alert variant="info">Paste some {sourceFormat.toUpperCase()} to get started.</Alert>
          ) : isValid ? (
            <Alert variant="success">
              Valid {sourceFormat.toUpperCase()}.
            </Alert>
          ) : (
            <Alert variant="error">{parsed.error || "Could not parse the source."}</Alert>
          )}
          {isValid && parsed.warnings.map((warning) => (
            <Alert key={warning} variant="warning">{warning}</Alert>
          ))}

          {/* Action row */}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={handleFormat} disabled={!isValid}>
              <AlignLeft aria-hidden="true" />
              Format
            </Button>
            <Button size="sm" variant="outline" onClick={handleMinify} disabled={!isValid}>
              <Minimize2 aria-hidden="true" />
              Minify
            </Button>
            <Button size="sm" variant="outline" onClick={handleSortKeys} disabled={!isValid}>
              <ArrowDownAZ aria-hidden="true" />
              Sort keys
            </Button>
          </div>
          {actionError ? <Alert variant="error">{actionError}</Alert> : null}

          {/* Stats line */}
          <div className="flex flex-wrap items-center gap-2 well px-3 py-2 font-mono text-xs text-muted-foreground">
            <Badge variant={isValid ? "default" : isEmpty ? "outline" : "destructive"}>
              {isEmpty ? "Empty" : isValid ? "Valid" : "Invalid"}
            </Badge>
            {isValid ? (
              <>
                <span>type: {stats.type}</span>
                {stats.count !== null ? (
                  <span>
                    {stats.type === "array" ? "len" : "keys"}: {stats.count}
                  </span>
                ) : null}
                <span>depth: {stats.depth}</span>
              </>
            ) : null}
            <span>size: {formatBytes(stats.size)}</span>
          </div>
        </div>

        {/* ---------------- Output column ---------------- */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label id="tgt-fmt-label">Target format</Label>
            <div role="group" aria-labelledby="tgt-fmt-label" className="flex flex-wrap items-center gap-1">
              {formats.map((f) => (
                <Button
                  key={f.id}
                  size="sm"
                  variant={targetFormat === f.id ? "default" : "outline"}
                  onClick={() => setTargetFormat(f.id)}
                  aria-pressed={targetFormat === f.id}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          </div>

          <ResultPanel
            title={`${targetFormat.toUpperCase()} output`}
            scroll
            actions={
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={downloadOutput}
                  disabled={!output.text}
                >
                  Download .{targetFormat}
                </Button>
                <CopyButton value={() => output.text} label="Copy" disabled={!output.text} />
              </>
            }
          >
            {!isValid ? (
              <span className="text-sm text-muted-foreground">
                {isEmpty ? "Output appears here once the source is valid." : "Fix the source to see output."}
              </span>
            ) : output.error ? (
              <Alert variant="warning">{output.error}</Alert>
            ) : output.text === "" ? (
              <span className="text-sm text-muted-foreground">
                {targetFormat === "csv" ? "No rows to render as CSV." : "Empty output."}
              </span>
            ) : (
              <pre className="whitespace-pre-wrap break-words font-mono text-sm text-foreground">
                {output.text}
              </pre>
            )}
          </ResultPanel>

          {/* Path query */}
          <Field
            label="Path query"
            htmlFor="json-path"
            hint={
              stats.type === "array"
                ? `e.g. [0].name or ["weird key"]`
                : stats.type === "object"
                  ? `e.g. members[0].name or ["weird key"]`
                  : isValid
                    ? `(scalar: no path)`
                    : `e.g. members[0].name or ["weird key"]`
            }
            className="min-w-0"
          >
            <Input
              id="json-path"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="a.b[0].c"
              spellCheck={false}
              className="font-mono"
            />
          </Field>

          <ResultPanel
            title="Resolved value"
            copyValue={queryResult.kind === "value" ? queryResult.text : ""}
          >
            {queryResult.kind === "idle" ? (
              <span className="text-sm text-muted-foreground">
                Enter a path to resolve it against the parsed value.
              </span>
            ) : queryResult.kind === "missing" ? (
              <span className="text-sm text-muted-foreground italic">No value at path.</span>
            ) : queryResult.kind === "error" ? (
              <Alert variant="error">{queryResult.message}</Alert>
            ) : (
              <pre className="whitespace-pre-wrap break-words font-mono text-sm text-foreground">
                {queryResult.text}
              </pre>
            )}
          </ResultPanel>
        </div>
      </div>
    </ToolShell>
  );
}
