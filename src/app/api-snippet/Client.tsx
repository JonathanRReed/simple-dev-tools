"use client";

import React, { useCallback, useEffect, useId, useMemo, useState } from "react";
import { Download, Plus, Trash2 } from "lucide-react";

import type { ToolShortcut } from "@/components/KeyboardShortcuts";
import ToolShell from "@/components/tool/ToolShell";
import { FileDrop } from "@/components/FileDrop";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { shareRequest } from "@/lib/share-request";
import { generateSnippets, type HeaderRow, type ParamRow } from "@/lib/api-snippet";
import { readShareParams } from "@/lib/share";
import { downloadFile } from "@/lib/download";
import { useHotkey } from "@/hooks/use-hotkey";
import { Highlighted } from "@/components/tool/Highlighted";

const httpMethods = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
];

let headerRowCounter = 0;
function newHeaderRow(key = "", value = ""): HeaderRow {
  headerRowCounter += 1;
  return { id: `hdr-${headerRowCounter}`, key, value };
}

let paramRowCounter = 0;
function newParamRow(key = "", value = ""): ParamRow {
  paramRowCounter += 1;
  return { id: `param-${paramRowCounter}`, key, value };
}

const SAMPLE_HEADERS: HeaderRow[] = [
  newHeaderRow("Accept", "application/json"),
  newHeaderRow("X-Client", "snippet-gen"),
];

const SAMPLE_PARAMS: ParamRow[] = [newParamRow("page", "2")];

const SNIPPET_FILENAMES: Record<"curl" | "python" | "js", string> = {
  curl: "request.sh",
  python: "request.py",
  js: "request.js",
};

/** Copy text to the clipboard with a non-secure-context fallback. */
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to execCommand */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

const SAMPLE_BODY = JSON.stringify(
  {
    name: "O'Brien",
    active: true,
    role: null,
    tags: ["alpha", "beta"],
  },
  null,
  2
);

export default function ApiSnippetClient() {
  const baseId = useId();
  const urlId = `${baseId}-url`;
  const methodId = `${baseId}-method`;
  const bodyId = `${baseId}-body`;
  const authId = `${baseId}-auth`;

  const [url, setUrl] = useState("");
  const [method, setMethod] = useState("GET");
  const [body, setBody] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [headers, setHeaders] = useState<HeaderRow[]>([]);
  const [params, setParams] = useState<ParamRow[]>([]);
  const [tab, setTab] = useState<"curl" | "python" | "js">("curl");
  const [regenToken, setRegenToken] = useState(0);

  // URL hash share state takes precedence over defaults.
  useEffect(() => {
    const params = readShareParams();
    if (!params) return;
    if (typeof params.url === "string" && params.url.trim()) setUrl(params.url);
    if (typeof params.method === "string" && httpMethods.includes(params.method)) setMethod(params.method);
    if (typeof params.body === "string") setBody(params.body);
    if (typeof params.auth === "string") setAuthToken(params.auth);
    if (typeof params.headers === "string") {
      try {
        const parsed: unknown = JSON.parse(params.headers);
        if (Array.isArray(parsed)) {
          const rows: HeaderRow[] = [];
          for (const item of parsed) {
            if (
              item &&
              typeof item === "object" &&
              typeof (item as { key?: unknown }).key === "string" &&
              typeof (item as { value?: unknown }).value === "string"
            ) {
              rows.push(newHeaderRow((item as { key: string }).key, (item as { value: string }).value));
            }
          }
          if (rows.length) setHeaders(rows);
        }
      } catch {
        // ignore malformed share
      }
    }
    if (typeof params.params === "string") {
      try {
        const parsed: unknown = JSON.parse(params.params);
        if (Array.isArray(parsed)) {
          const rows: ParamRow[] = [];
          for (const item of parsed) {
            if (
              item &&
              typeof item === "object" &&
              typeof (item as { key?: unknown }).key === "string" &&
              typeof (item as { value?: unknown }).value === "string"
            ) {
              rows.push(newParamRow((item as { key: string }).key, (item as { value: string }).value));
            }
          }
          if (rows.length) setParams(rows);
        }
      } catch {
        // ignore malformed share
      }
    }
  }, []);

  // regenToken is a manual trigger for the "regenerate" shortcut; it is not
  // consumed by the memo factory, so the exhaustive-deps warning is suppressed.
  const result = useMemo(
    () => generateSnippets(url, method, body, headers, authToken, params),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [url, method, body, headers, authToken, params, regenToken]
  );

  const parseError = result.ok ? null : result.error;
  const snippets = result.ok ? result.snippets : null;
  const bodyOmitted = result.ok ? result.bodyOmitted : false;
  const droppedHeaderRows = result.ok ? result.droppedHeaderRows : 0;
  const headerNotes = result.ok ? result.notes : [];
  const hasUrl = url.trim().length > 0;

  const handleSample = () => {
    setUrl("https://api.example.com/v1/users");
    setMethod("POST");
    setBody(SAMPLE_BODY);
    setAuthToken("sk_test_51H8xToken");
    setHeaders(SAMPLE_HEADERS.map((h) => ({ ...h })));
    setParams(SAMPLE_PARAMS.map((p) => ({ ...p })));
  };

  const handleReset = () => {
    setUrl("");
    setMethod("GET");
    setBody("");
    setAuthToken("");
    setHeaders([]);
    setParams([]);
  };

  const addHeader = () => setHeaders((rows) => [...rows, newHeaderRow()]);

  const removeHeader = (id: string) =>
    setHeaders((rows) => rows.filter((r) => r.id !== id));

  const updateHeader = (id: string, patch: Partial<Omit<HeaderRow, "id">>) =>
    setHeaders((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const addParam = () => setParams((rows) => [...rows, newParamRow()]);

  const removeParam = (id: string) =>
    setParams((rows) => rows.filter((r) => r.id !== id));

  const updateParam = (id: string, patch: Partial<Omit<ParamRow, "id">>) =>
    setParams((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const handleBodyFile = (text: string) => {
    setBody(text);
  };

  const shareParams = useCallback(() => shareRequest({ url, method, body, headers, params }), [url, method, body, headers, params]);

  const regenerateSnippets = useCallback(() => {
    setRegenToken((n) => n + 1);
    if (result.ok) {
      const text = result.snippets[tab];
      if (text) void copyToClipboard(text);
    }
  }, [result, tab]);

  const shortcuts: ToolShortcut[] = useMemo(
    () => [{ keys: "⌘ ↵", description: "Regenerate snippets" }],
    []
  );

  useHotkey(
    "mod+enter",
    (event) => {
      event.preventDefault();
      regenerateSnippets();
    },
    { allowInInput: true }
  );

  const toolbar = (
    <>
      <Button type="button" variant="outline" size="sm" onClick={handleSample}>
        Sample
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={handleReset}>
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
      <p className="mb-4 text-xs text-muted-foreground">Share links carry your request details. Common auth fields get stripped out, but check the URL, headers, and body before sending a link.</p>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[140px_minmax(0,1fr)]">
            <Field label="Method" htmlFor={methodId}>
              <select
                id={methodId}
                className="h-9 w-full px-3 text-sm font-mono"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                {httpMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Endpoint URL" htmlFor={urlId}>
              <Input
                id={urlId}
                type="text"
                inputMode="url"
                placeholder="https://api.example.com/v1/users"
                className="font-mono"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </Field>
          </div>

          <Field
            label="Query parameters"
            hint="Added to the endpoint URL. Keys and values get URL encoded, and blank names are skipped."
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addParam}
              >
                <Plus className="size-4" aria-hidden="true" />
                Add
              </Button>
            }
          >
            {params.length === 0 ? (
              <p className="font-mono text-xs text-muted-foreground">
                No query parameters.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {params.map((row, i) => (
                  <div key={row.id} className="flex items-center gap-2">
                    <Input
                      aria-label={`Parameter ${i + 1} name`}
                      placeholder="Key"
                      className="font-mono"
                      value={row.key}
                      onChange={(e) => updateParam(row.id, { key: e.target.value })}
                    />
                    <Input
                      aria-label={`Parameter ${i + 1} value`}
                      placeholder="Value"
                      className="font-mono"
                      value={row.value}
                      onChange={(e) =>
                        updateParam(row.id, { value: e.target.value })
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove parameter ${i + 1}`}
                      onClick={() => removeParam(row.id)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Field>

          <Field
            label="Headers"
            hint="Adds Content-Type: application/json automatically when there is a body and you didn't set one."
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addHeader}
              >
                <Plus className="size-4" aria-hidden="true" />
                Add
              </Button>
            }
          >
            {headers.length === 0 ? (
              <p className="font-mono text-xs text-muted-foreground">
                No custom headers.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {headers.map((row, i) => (
                  <div key={row.id} className="flex items-center gap-2">
                    <Input
                      aria-label={`Header ${i + 1} name`}
                      placeholder="Header"
                      className="font-mono"
                      value={row.key}
                      onChange={(e) => updateHeader(row.id, { key: e.target.value })}
                    />
                    <Input
                      aria-label={`Header ${i + 1} value`}
                      placeholder="Value"
                      className="font-mono"
                      value={row.value}
                      onChange={(e) =>
                        updateHeader(row.id, { value: e.target.value })
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove header ${i + 1}`}
                      onClick={() => removeHeader(row.id)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {droppedHeaderRows > 0 ? (
              <p className="text-xs text-muted-foreground">
                {droppedHeaderRows === 1
                  ? "1 row without a header name is ignored."
                  : `${droppedHeaderRows} rows without a header name are ignored.`}
              </p>
            ) : null}
            {headerNotes.map((note) => (
              <p key={note} className="text-xs text-muted-foreground">
                {note}
              </p>
            ))}
          </Field>

          <Field
            label="Bearer token"
            htmlFor={authId}
            hint="Adds an Authorization: Bearer <token> header to every snippet."
          >
            <Input
              id={authId}
              type="text"
              placeholder="optional access token"
              className="font-mono"
              value={authToken}
              onChange={(e) => setAuthToken(e.target.value)}
            />
          </Field>

          <Field
            label="Request body (JSON)"
            htmlFor={bodyId}
            hint={
              bodyOmitted
                ? `Body omitted from all snippets: ${method} requests cannot carry a body.`
                : "Optional for any method. Checked as JSON, then copied into every snippet byte for byte."
            }
            error={parseError ?? undefined}
          >
            <FileDrop
              onFileText={handleBodyFile}
              accept=".json,application/json"
              label="Import JSON"
              className="relative"
            >
              <textarea
                id={bodyId}
                className="min-h-[140px] w-full px-3 py-2 text-sm font-mono"
                placeholder={'{\n  "name": "value",\n  "active": true\n}'}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </FileDrop>
          </Field>
        </div>

        <div className="flex flex-col gap-4">
          {!hasUrl && !parseError ? (
            <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 well border-dashed p-6 text-center">
              <p className="font-mono text-sm text-muted-foreground">
                Enter an endpoint URL to generate snippets.
              </p>
              <Button type="button" variant="outline" size="sm" onClick={handleSample}>
                Load a sample request
              </Button>
            </div>
          ) : snippets ? (
            <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
              <TabsList>
                <TabsTrigger value="curl">cURL</TabsTrigger>
                <TabsTrigger value="python">Python</TabsTrigger>
                <TabsTrigger value="js">JS fetch</TabsTrigger>
              </TabsList>

              {(["curl", "python", "js"] as const).map((lang) => (
                <TabsContent key={lang} value={lang}>
                  <div className="well">
                    <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                      <span className="ui-label">
                        {lang === "curl"
                          ? "cURL"
                          : lang === "python"
                            ? "Python requests"
                            : "JavaScript fetch"}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            downloadFile(
                              snippets[lang],
                              SNIPPET_FILENAMES[lang],
                              "text/plain;charset=utf-8"
                            )
                          }
                        >
                          <Download className="size-4" aria-hidden="true" />
                          Download
                        </Button>
                        <CopyButton value={snippets[lang]} label="Copy" />
                      </div>
                    </div>
                    <pre className="overflow-auto p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words sm:text-sm">
                      <Highlighted
                        text={snippets[lang]}
                        language={lang === "curl" ? "shell" : lang === "python" ? "python" : "javascript"}
                      />
                    </pre>
                  </div>
                </TabsContent>
              ))}
            </Tabs>
          ) : (
            <p className="font-mono text-sm text-muted-foreground">
              {parseError
                ? "Fix the request body JSON above to generate snippets."
                : "Enter an endpoint URL to generate snippets."}
            </p>
          )}
        </div>
      </div>
    </ToolShell>
  );
}
