"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";

import type { ToolShortcut } from "@/components/KeyboardShortcuts";
import ToolShell from "@/components/tool/ToolShell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResultPanel } from "@/components/ui/result-panel";
import { useHotkey } from "@/hooks/use-hotkey";
import { useStoredState } from "@/hooks/use-stored-state";
import { readShareParams } from "@/lib/share";
import { cn } from "@/lib/utils";
import {
  buildOutput,
  cellInput,
  extractQuery,
  firstMalformedRow,
  pairText,
  parseRows,
  tryDecode,
  type OutputMode,
  type QueryRow,
} from "@/lib/query-rows";

const STORAGE_KEY = "sdt:query:input";

const SAMPLE = "https://tools.example.com/search?q=hello+world&page=1&filters=active&filters=paid&tag=dev-tools";

const MODES: { id: OutputMode; label: string }[] = [
  { id: "query", label: "Query string" },
  { id: "url", label: "Full URL" },
  { id: "form", label: "Form body" },
];

type Row = QueryRow;

let fallbackIdCounter = 0;

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Counter-based fallback cannot collide within a session (unlike
  // Date.now(), which repeats for rows created in the same millisecond).
  fallbackIdCounter += 1;
  return `row-${fallbackIdCounter}`;
}

/** Recompute the visible input strings for a row after the display/spacing toggle changes. */
function refreshDisplay(row: Row, showDecoded: boolean, spacePlus: boolean): Row {
  return {
    ...row,
    keyInput: cellInput(row.key, row.keyRaw, showDecoded, spacePlus),
    valueInput: cellInput(row.value, row.valueRaw, showDecoded, spacePlus),
    keyError: false,
    valueError: false,
  };
}

export default function QueryClient() {
  const [input, setInput, clearInput, loadInput] = useStoredState(STORAGE_KEY, "");
  const [rows, setRows] = useState<Row[]>([]);
  const [baseUrl, setBaseUrl] = useState("");
  const [mode, setMode] = useState<OutputMode>("query");
  const [spacePlus, setSpacePlus] = useState(true);
  const [showDecoded, setShowDecoded] = useState(true);
  const baseId = useId();
  // When row edits write back to `input`, the input→rows parse effect must
  // skip one run so row identity (and input focus) is preserved.
  const skipParseRef = useRef(false);

  // URL hash share state takes precedence over localStorage (hydrated by useStoredState).
  useEffect(() => {
    const params = readShareParams({ oncePerArrival: true });
    if (!params) return;
    if (typeof params.q === "string") loadInput(params.q);
    if (
      typeof params.mode === "string" &&
      MODES.some((m) => m.id === params.mode)
    ) {
      setMode(params.mode as OutputMode);
    }
    if (typeof params.base === "string") setBaseUrl(params.base);
    if (params.sp === "0" || params.sp === "1") setSpacePlus(params.sp === "1");
    if (params.sd === "0" || params.sd === "1") setShowDecoded(params.sd === "1");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Parse the source input into rows and a base URL whenever the source changes.
  useEffect(() => {
    if (skipParseRef.current) {
      skipParseRef.current = false;
      return;
    }
    const { base, query } = extractQuery(input);
    setBaseUrl(base);
    setRows(parseRows(query, showDecoded, spacePlus, newId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  // When the display toggle or spacing changes, refresh the visible cell values.
  useEffect(() => {
    setRows((prev) => prev.map((row) => refreshDisplay(row, showDecoded, spacePlus)));
  }, [showDecoded, spacePlus]);

  /** Serialize rows back into the canonical source string. */
  const serializeRows = useCallback(
    (next: Row[], sp: boolean = spacePlus): string =>
      next
        .filter((row) => !(row.key === "" && row.value === "" && row.keyRaw === null))
        .map((row) => pairText(row, sp))
        .join("&"),
    [spacePlus]
  );

  /**
   * Switch the spacing convention and re-commit the source in it.
   *
   * refreshDisplay only rewrites the *displayed* cell strings, so previously a
   * toggle left `input` — the value behind Copy link and localStorage — in the
   * old encoding until the next cell edit. A link shared right after toggling
   * did not round-trip to what the sharer was looking at.
   */
  const handleSpacing = useCallback(
    (next: boolean) => {
      setSpacePlus(next);
      skipParseRef.current = true;
      setInput(serializeRows(rows, next));
    },
    [rows, serializeRows, setInput]
  );

  /** Apply a row-list change and mirror it into the persisted/shared source. */
  const commitRows = useCallback(
    (next: Row[]) => {
      setRows(next);
      skipParseRef.current = true;
      setInput(serializeRows(next));
    },
    [serializeRows, setInput]
  );

  const output = useMemo(() => buildOutput(rows, mode, baseUrl, spacePlus), [rows, mode, baseUrl, spacePlus]);

  const hasErrors = useMemo(
    () => rows.some((r) => r.keyError || r.valueError),
    [rows]
  );
  const malformedRow = useMemo(() => firstMalformedRow(rows), [rows]);

  const addRow = useCallback(() => {
    commitRows([
      ...rows,
      {
        id: newId(),
        key: "",
        value: "",
        keyInput: "",
        valueInput: "",
        keyError: false,
        valueError: false,
        keyRaw: null,
        valueRaw: null,
        hasValue: true,
      },
    ]);
  }, [commitRows, rows]);

  const removeRow = useCallback(
    (id: string) => {
      commitRows(rows.filter((row) => row.id !== id));
    },
    [commitRows, rows]
  );

  const updateKey = useCallback(
    (id: string, next: string) => {
      commitRows(
        rows.map((row) => {
          if (row.id !== id) return row;

          if (showDecoded) {
            return { ...row, key: next, keyInput: next, keyError: false, keyRaw: null };
          }

          const res = tryDecode(next, spacePlus);
          if (res.ok) {
            return { ...row, key: res.value, keyInput: next, keyError: false, keyRaw: null };
          }

          return { ...row, keyInput: next, keyError: true };
        })
      );
    },
    [commitRows, rows, showDecoded, spacePlus]
  );

  const updateValue = useCallback(
    (id: string, next: string) => {
      commitRows(
        rows.map((row) => {
          if (row.id !== id) return row;

          if (showDecoded) {
            return { ...row, value: next, valueInput: next, valueError: false, valueRaw: null, hasValue: true };
          }

          const res = tryDecode(next, spacePlus);
          if (res.ok) {
            return { ...row, value: res.value, valueInput: next, valueError: false, valueRaw: null, hasValue: true };
          }

          return { ...row, valueInput: next, valueError: true };
        })
      );
    },
    [commitRows, rows, showDecoded, spacePlus]
  );

  const handleSample = useCallback(() => {
    setInput(SAMPLE);
  }, [setInput]);

  const handleReset = useCallback(() => {
    clearInput();
    setMode("query");
    setSpacePlus(true);
    setShowDecoded(true);
    setBaseUrl("");
    setRows([]);
  }, [clearInput]);

  const shareParams = useCallback(() => {
    if (!input.trim() && !baseUrl.trim()) return null;
    return {
      q: input,
      mode,
      base: baseUrl,
      sp: spacePlus ? "1" : "0",
      sd: showDecoded ? "1" : "0",
    };
  }, [input, mode, baseUrl, spacePlus, showDecoded]);

  const shortcuts: ToolShortcut[] = useMemo(
    () => [
      { keys: "Alt Shift A", description: "Add a parameter row" },
      { keys: "Alt Shift S", description: "Load sample" },
      { keys: "Alt Shift R", description: "Reset" },
    ],
    []
  );

  useHotkey("alt+shift+a", addRow);
  useHotkey("alt+shift+s", handleSample);
  useHotkey("alt+shift+r", handleReset);

  const toolbar = (
    <>
      <Button type="button" variant="secondary" size="sm" onClick={handleSample}>
        <Sparkles className="size-4" aria-hidden="true" />
        Sample
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={handleReset}>
        <RotateCcw className="size-4" aria-hidden="true" />
        Reset
      </Button>
    </>
  );

  return (
    <ToolShell
      toolbar={toolbar}
      shareParams={shareParams}
      shortcuts={shortcuts}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <Field label="Source" htmlFor={`${baseId}-source`} className="min-w-0">
            <textarea
              id={`${baseId}-source`}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              spellCheck={false}
              placeholder="Paste a query string, full URL, or form body…"
              className="min-h-[120px] w-full resize-y border border-input bg-background px-3 py-2 font-mono text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none rounded-lg"
            />
          </Field>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Label id={`${baseId}-mode-label`} className="ui-label">
                Mode
              </Label>
              <div
                role="group"
                aria-labelledby={`${baseId}-mode-label`}
                className="flex flex-wrap gap-1"
              >
                {MODES.map((m) => (
                  <Button
                    key={m.id}
                    type="button"
                    size="sm"
                    variant={mode === m.id ? "default" : "outline"}
                    onClick={() => setMode(m.id)}
                    aria-pressed={mode === m.id}
                  >
                    {m.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Label id={`${baseId}-space-label`} className="ui-label">
                Spaces
              </Label>
              <div
                role="group"
                aria-labelledby={`${baseId}-space-label`}
                className="flex flex-wrap gap-1"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={spacePlus ? "default" : "outline"}
                  onClick={() => handleSpacing(true)}
                  aria-pressed={spacePlus}
                  aria-label="Encode spaces as +"
                >
                  +
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={!spacePlus ? "default" : "outline"}
                  onClick={() => handleSpacing(false)}
                  aria-pressed={!spacePlus}
                  aria-label="Encode spaces as %20"
                >
                  %20
                </Button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Label id={`${baseId}-decode-label`} className="ui-label">
                Values
              </Label>
              <div
                role="group"
                aria-labelledby={`${baseId}-decode-label`}
                className="flex flex-wrap gap-1"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={showDecoded ? "default" : "outline"}
                  onClick={() => setShowDecoded(true)}
                  aria-pressed={showDecoded}
                >
                  Decoded
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={!showDecoded ? "default" : "outline"}
                  onClick={() => setShowDecoded(false)}
                  aria-pressed={!showDecoded}
                >
                  Raw
                </Button>
              </div>
            </div>
          </div>

          {mode === "url" && (
            <Field
              label="Base URL"
              htmlFor={`${baseId}-base`}
              hint="Origin and path used when building the full URL."
              className="min-w-0"
            >
              <Input
                id={`${baseId}-base`}
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://example.com/path"
                spellCheck={false}
                className="font-mono"
              />
            </Field>
          )}

          <Field
            label="Parameters"
            action={
              <div className="flex items-center gap-2">
                <Badge variant="outline">{rows.length}</Badge>
                <Button type="button" variant="outline" size="sm" onClick={addRow}>
                  <Plus className="size-4" aria-hidden="true" />
                  Add row
                </Button>
              </div>
            }
            className="min-w-0"
          >
            <div className="border border-border rounded-lg">
              <table className="w-full border-collapse">
                <caption className="sr-only">Editable query parameters</caption>
                <thead>
                  <tr className="border-b border-border bg-secondary text-left">
                    <th scope="col" className="ui-label px-3 py-2 text-foreground">
                      Key
                    </th>
                    <th scope="col" className="ui-label px-3 py-2 text-foreground">
                      Value
                    </th>
                    <th scope="col" className="ui-label px-3 py-2">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => {
                    const keyId = `${baseId}-key-${row.id}`;
                    const valId = `${baseId}-val-${row.id}`;
                    return (
                      <tr
                        key={row.id}
                        className="border-b border-border last:border-b-0"
                      >
                        <td className="p-2">
                          <label htmlFor={keyId} className="sr-only">
                            Parameter {i + 1} key
                          </label>
                          <Input
                            id={keyId}
                            value={row.keyInput}
                            onChange={(e) => updateKey(row.id, e.target.value)}
                            placeholder="key"
                            spellCheck={false}
                            className={cn(
                              "font-mono text-sm",
                              (row.keyError || row.keyRaw !== null) && "border-destructive"
                            )}
                            aria-invalid={row.keyError || row.keyRaw !== null}
                          />
                        </td>
                        <td className="p-2">
                          <label htmlFor={valId} className="sr-only">
                            Parameter {i + 1} value
                          </label>
                          <Input
                            id={valId}
                            value={row.valueInput}
                            onChange={(e) => updateValue(row.id, e.target.value)}
                            placeholder="value"
                            spellCheck={false}
                            className={cn(
                              "font-mono text-sm",
                              (row.valueError || row.valueRaw !== null) && "border-destructive"
                            )}
                            aria-invalid={row.valueError || row.valueRaw !== null}
                          />
                        </td>
                        <td className="p-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove parameter ${i + 1}`}
                            onClick={() => removeRow(row.id)}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length === 0 && (
                <p className="px-3 py-4 text-sm font-mono text-muted-foreground">
                  Paste a query above to fill in rows, or add one yourself.
                </p>
              )}
            </div>
          </Field>

          {malformedRow !== -1 && (
            <Alert variant="warning">
              Row {malformedRow + 1} has a % that isn&apos;t a valid escape. Cells like that go to the
              output exactly as typed, so nothing gets encoded twice.
            </Alert>
          )}

          {hasErrors && (
            <Alert variant="warning">
              Some raw values could not be decoded. Output uses the last valid value for those fields.
            </Alert>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <ResultPanel
            title={`Output as ${(MODES.find((m) => m.id === mode)?.label ?? mode).toLowerCase()}`}
            copyValue={output}
            mono
          >
            {output ? (
              <output aria-live="polite" aria-atomic="true" className="block">
                {output}
              </output>
            ) : (
              <span className="text-sm text-muted-foreground">
                Add or paste parameters to build output.
              </span>
            )}
          </ResultPanel>
        </div>
      </div>
    </ToolShell>
  );
}
