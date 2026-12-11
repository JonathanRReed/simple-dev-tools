"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  exactValidationStatus,
  findInexactJsonNumbers,
  formatJsonExact,
  formatYamlExact,
  parseJsonExact,
  parseYamlExact,
  supportsExactJson,
  toAjvInput,
  withExactMultipleOf,
  yamlToJsonExact,
} from "@/lib/exact-number";
import { AlignLeft, Download, RotateCcw, Sparkles, Wand2 } from "lucide-react";

import OpenApiDocs from "@/components/tool/OpenApiDocs";
import {
  generateTypesFromJsonSchema,
  generateTypesFromOpenAPI,
  generateZodFromJsonSchema,
  generateZodFromOpenAPI,
  isLikelyJsonSchema,
} from "@/lib/schema-types";
import ToolShell from "@/components/tool/ToolShell";
import { FileDrop } from "@/components/FileDrop";
import { assertAcyclic } from "@/lib/acyclic";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { ResultPanel } from "@/components/ui/result-panel";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { readShareParams } from "@/lib/share";
import { downloadFile } from "@/lib/download";
import { useHotkey } from "@/hooks/use-hotkey";
import { useDebounced } from "@/hooks/use-stored-state";

type AjvInstance = import("ajv").default;

const SAMPLE_SOURCE = `openapi: 3.0.3\ninfo:\n  title: Sample API\n  version: 1.0.0\npaths:\n  /hello:\n    get:\n      responses:\n        '200':\n          description: OK\n`;
const SAMPLE_SCHEMA = '{"type":"object","properties":{"name":{"type":"string"}},"required":["name"]}';
const SAMPLE_DATA = '{"name":"Alice"}';

const SCHEMA_FIELD_IDS = {
  importUrl: "schema-import-url",
  source: "schema-source",
  validateSchema: "schema-validate-schema",
  validateData: "schema-validate-data",
  typesSchema: "schema-types-schema",
} as const;

function parseInput(source: string, format: "json" | "yaml") {
  // Treat an empty source as "nothing parsed" rather than a successful parse.
  if (!source.trim()) {
    return { value: null, error: null, isOpenAPI: false, empty: true };
  }
  try {
    let value: any;
    if (format === "json") {
      value = parseJsonExact(source);
    } else {
      value = parseYamlExact(source);
    }
    assertAcyclic(value);
    // YAML/JSON can legitimately parse to null/undefined — that is not a useful spec.
    if (value === null || value === undefined) {
      return { value: null, error: null, isOpenAPI: false, empty: true };
    }
    const isOpenAPI = !!(
      value &&
      // Accept both the quoted string form (`swagger: "2.0"`) and the unquoted
      // numeric form (`swagger: 2.0`, which YAML/JSON parses to the number 2).
      (typeof (value as any).openapi === "string" || String((value as any).swagger) === "2.0")
    );
    return { value, error: null, isOpenAPI, empty: false };
  } catch (e: any) {
    return { value: null, error: e?.message || "Failed to parse", isOpenAPI: false, empty: false };
  }
}

// Build a short, human-readable detail string from an Ajv error's `params`
// (the structured info Ajv attaches per keyword). Purely presentational — it
// supplements instancePath + message. Returns "" when there's nothing useful.
function ajvErrorDetail(err: any): string {
  const params = err?.params;
  if (!params || typeof params !== "object") return "";
  if (Array.isArray(params.allowedValues)) {
    const allowed = params.allowedValues
      .map((v: any) => (typeof v === "string" ? `"${v}"` : String(v)))
      .join(" | ");
    return ` (allowed: ${allowed})`;
  }
  if (typeof params.missingProperty === "string") {
    return ` (missing: ${params.missingProperty})`;
  }
  if (typeof params.additionalProperty === "string") {
    return ` (unexpected: ${params.additionalProperty})`;
  }
  if (params.type != null) {
    const type = Array.isArray(params.type) ? params.type.join(" | ") : String(params.type);
    return ` (type: ${type})`;
  }
  return "";
}

// Detect the JSON Schema dialect from a schema's `$schema` URI so we can pick a
// matching Ajv class (the default Ajv only understands draft-07).
function detectDialect(schema: any): "2020" | "2019" | "draft07" {
  const id = schema && typeof schema === "object" && typeof schema.$schema === "string" ? schema.$schema : "";
  if (id.includes("2020-12")) return "2020";
  if (id.includes("2019-09")) return "2019";
  return "draft07";
}

// Build a FRESH Ajv instance for the given dialect on every validation run.
// A fresh instance avoids the "schema with key/id already exists" error that a
// memoized instance throws when an $id-bearing schema is recompiled after an
// edit, and it sidesteps draft-07-only limitations for 2019-09 / 2020-12 specs.
async function createAjv(
  dialect: "2020" | "2019" | "draft07",
  dataTexts: ReadonlyMap<string, string>
): Promise<AjvInstance> {
  const { default: addFormatsFn } = await import("ajv-formats");
  let instance: AjvInstance;
  if (dialect === "2020") {
    const { default: Ajv2020 } = await import("ajv/dist/2020");
    instance = new Ajv2020({ allErrors: true, strict: false });
  } else if (dialect === "2019") {
    const { default: Ajv2019 } = await import("ajv/dist/2019");
    instance = new Ajv2019({ allErrors: true, strict: false });
  } else {
    const { default: AjvCtor } = await import("ajv");
    instance = new AjvCtor({ allErrors: true, strict: false });
  }
  // Check multipleOf in exact decimal arithmetic: Ajv's own check divides
  // binary floats, so 0.3 against 0.1 failed. A number JavaScript prints
  // differently (2^63) is read from the digits it was written with.
  withExactMultipleOf(instance, dataTexts);
  // Register format keywords (date-time, email, uri, …) so they resolve instead
  // of being reported as unknown keywords.
  addFormatsFn(instance as any);
  return instance;
}


export default function SchemaStudioClient() {
  const [tab, setTab] = useState<"source" | "docs" | "validate" | "types">("source");
  const [format, setFormat] = useState<"json" | "yaml">("yaml");
  const [source, setSource] = useState<string>(SAMPLE_SOURCE);
  const [importUrl, setImportUrl] = useState<string>("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [typesMode, setTypesMode] = useState<"ts" | "zod">("ts");
  const [typesOutput, setTypesOutput] = useState<string>("");
  const [typesError, setTypesError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  // Debounce while typing, but use the latest edit as soon as the user leaves Source.
  const debouncedSource = useDebounced(source, source.length > 4096 ? 200 : 0);
  const currentSource = tab === "source" ? debouncedSource : source;
  const parsed = useMemo(() => parseInput(currentSource, format), [currentSource, format]);

  // Single shared JSON-Schema source, used by BOTH the Validate tab and the
  // JSON-Schema -> Types route (previously two competing inputs).
  const [schemaText, setSchemaText] = useState<string>(SAMPLE_SCHEMA);
  const [dataText, setDataText] = useState<string>(SAMPLE_DATA);
  const [validatorError, setValidatorError] = useState<string | null>(null);
  const [validateResult, setValidateResult] = useState<{ ok: boolean; errors: any[] | null; undecidable?: string | null } | null>(null);
  const [validating, setValidating] = useState(false);
  const validationGeneration = useRef(0);
  const [validatedInputs, setValidatedInputs] = useState<{ schema: string; data: string } | null>(null);
  const validationUpToDate =
    validatedInputs !== null &&
    validatedInputs.schema === schemaText &&
    validatedInputs.data === dataText;

  // URL hash share state takes precedence over initial state.
  useEffect(() => {
    const params = readShareParams();
    if (!params) return;
    if (typeof params.src === "string") setSource(params.src);
    if (typeof params.fmt === "string" && ["json", "yaml"].includes(params.fmt)) {
      setFormat(params.fmt as "json" | "yaml");
    }
    if (typeof params.tab === "string" && ["source", "docs", "validate", "types"].includes(params.tab)) {
      setTab(params.tab as typeof tab);
    }
    if (typeof params.schema === "string") setSchemaText(params.schema);
    if (typeof params.data === "string") setDataText(params.data);
  }, []);

  const validationInputs = useMemo(() => ({ schema: schemaText, data: dataText }), [schemaText, dataText]);
  const debouncedInputs = useDebounced(validationInputs, 300);

  const validateInputs = useCallback(
    async (
      schemaStr: string,
      dataStr: string
    ): Promise<{ ok: boolean; errors: any[] | null; undecidable?: string | null }> => {
      let schema: any;
      try {
        schema = parseJsonExact(schemaStr);
      } catch (error: any) {
        throw new Error(`Schema is not valid JSON: ${error?.message || "parse error"}`, { cause: error });
      }
      let data: any;
      try {
        data = parseJsonExact(dataStr);
      } catch (error: any) {
        throw new Error(`Data is not valid JSON: ${error?.message || "parse error"}`, { cause: error });
      }
      try {
        const status = exactValidationStatus(schema, data);
        if (!status.exact) {
          return { ok: false, errors: null, undecidable: status.reason };
        }
        const schemaForAjv = toAjvInput(schema).value;
        const { value: dataForAjv, texts: dataTexts } = toAjvInput(data);
        // Pick an Ajv class that matches the schema's declared dialect, and use a
        // fresh instance per run so recompiling an $id-bearing schema never throws.
        const validator = await createAjv(detectDialect(schemaForAjv), dataTexts);
        const compiled = validator.compile(schemaForAjv as object);
        const valid = compiled(dataForAjv);
        return { ok: !!valid, errors: compiled.errors || null, undecidable: null };
      } catch (error: any) {
        throw new Error(error?.message || "Failed to compile schema.", { cause: error });
      }
    },
    []
  );

  // With either input empty there is nothing to validate; clear stale state and
  // let the render's "Provide both a schema and data" hint show.
  useEffect(() => {
    if (tab !== "validate") return;
    if (!schemaText.trim() || !dataText.trim()) {
      setValidatorError(null);
      setValidateResult(null);
      setValidating(false);
    }
  }, [tab, schemaText, dataText]);

  useEffect(() => {
    if (tab !== "validate") return;
    if (!debouncedInputs.schema.trim() || !debouncedInputs.data.trim()) {
      setValidatorError(null);
      setValidateResult(null);
      setValidating(false);
      return;
    }

    let cancelled = false;
    const generation = ++validationGeneration.current;
    setValidating(true);
    validateInputs(debouncedInputs.schema, debouncedInputs.data)
      .then((result) => {
        if (cancelled || generation !== validationGeneration.current) return;
        setValidatorError(null);
        setValidateResult(result);
      })
      .catch((error: any) => {
        if (cancelled || generation !== validationGeneration.current) return;
        setValidatorError(error?.message || "Failed to validate");
        setValidateResult(null);
      })
      .finally(() => {
        if (!cancelled && generation === validationGeneration.current) {
          setValidatedInputs({ schema: debouncedInputs.schema, data: debouncedInputs.data });
          setValidating(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [tab, debouncedInputs, validateInputs]);

  const handleValidate = useCallback(
    async (event?: KeyboardEvent) => {
      event?.preventDefault();
      const generation = ++validationGeneration.current;
      setTab("validate");
      if (!schemaText.trim() || !dataText.trim()) {
        setValidatorError(null);
        setValidateResult(null);
        setValidating(false);
        return;
      }
      setValidating(true);
      setValidatorError(null);
      setValidateResult(null);
      try {
        const result = await validateInputs(schemaText, dataText);
        if (generation !== validationGeneration.current) return;
        setValidatorError(null);
        setValidateResult(result);
      } catch (error: any) {
        if (generation !== validationGeneration.current) return;
        setValidatorError(error?.message || "Failed to validate");
        setValidateResult(null);
      } finally {
        if (generation === validationGeneration.current) {
          setValidatedInputs({ schema: schemaText, data: dataText });
          setValidating(false);
        }
      }
    },
    [schemaText, dataText, validateInputs]
  );

  useHotkey("mod+enter", handleValidate, { allowInInput: true });


  const handleGenerateTypes = useCallback(() => {
    setTypesError(null);
    setGenerating(true);
    try {
      // OpenAPI route now honors the TS/Zod toggle too.
      if (parsed.isOpenAPI && parsed.value) {
        const code =
          typesMode === "ts"
            ? generateTypesFromOpenAPI(parsed.value)
            : generateZodFromOpenAPI(parsed.value);
        setTypesOutput(code);
        return;
      }
      const text = schemaText?.trim();
      if (!text) throw new Error("Enter a JSON Schema before generating types.");
      const schema: any = parseJsonExact(text);
      if (!isLikelyJsonSchema(schema)) {
        throw new Error("Provided input is not a valid-looking JSON Schema");
      }
      const code =
        typesMode === "ts"
          ? generateTypesFromJsonSchema(schema, "Root")
          : generateZodFromJsonSchema(schema, "Root");
      setTypesOutput(code);
    } catch (e: any) {
      setTypesError(e?.message || "Failed to generate types");
      setTypesOutput("");
    } finally {
      setGenerating(false);
    }
  }, [
    parsed.isOpenAPI,
    parsed.value,
    schemaText,
    typesMode,
  ]);

  // When the TS/Zod toggle changes, the already-generated output is stale for the
  // newly-selected mode (its label and Download filename would no longer match the
  // code shown). Regenerate it so the box, label and filename stay consistent.
  // (Skip the very first render so we don't auto-generate before the user asks.)
  const didMountTypesMode = useRef(false);
  useEffect(() => {
    if (!didMountTypesMode.current) {
      didMountTypesMode.current = true;
      return;
    }
    if (typesOutput) handleGenerateTypes();
    // We intentionally key only on typesMode: this should fire when the user
    // toggles the output mode, not on every output edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typesMode]);

  const handleDownloadTypes = useCallback(() => {
    // Both TS and Zod outputs are TypeScript source; name the file accordingly.
    const filename = typesMode === "zod" ? "schema.zod.ts" : "types.ts";
    downloadFile(typesOutput || "", filename, "text/typescript");
  }, [typesOutput, typesMode]);

  const detectFormat = useCallback((text: string): "json" | "yaml" => {
    const t = (text || "").trim();
    if (t.startsWith("{") || t.startsWith("[")) return "json";
    return "yaml";
  }, []);

  const handleImport = useCallback(async () => {
    if (!importUrl) return;
    setImporting(true);
    setImportError(null);
    try {
      const res = await fetch(importUrl);
      // An opaque response (mode "no-cors" or some CORS failures) has type
      // "opaque" / status 0 and an unreadable body.
      if (res.type === "opaque" || res.status === 0) {
        throw new Error(
          "The server returned an opaque response (blocked by CORS). The remote host must allow cross-origin requests for in-browser import to work."
        );
      }
      if (!res.ok) throw new Error(`Request failed with HTTP ${res.status} ${res.statusText}`.trim());
      const ct = res.headers.get("content-type") || "";
      const text = await res.text();
      const fmt: "json" | "yaml" = ct.includes("json") ? "json" : detectFormat(text);
      setFormat(fmt);
      setSource(text);
    } catch (e: any) {
      // Network-level CORS failures usually surface as a TypeError "Failed to fetch".
      const raw = e?.message || "Failed to import";
      const message = /failed to fetch|networkerror|load failed/i.test(raw)
        ? "Failed to fetch. The request was blocked, likely CORS, or the URL is unreachable. The remote host must send Access-Control-Allow-Origin for in-browser import."
        : raw;
      setImportError(message);
    } finally {
      setImporting(false);
    }
  }, [importUrl, detectFormat]);

  const handleDownloadSource = useCallback(() => {
    const ext = format === "json" ? "json" : "yaml";
    downloadFile(source, `schema.${ext}`, format === "json" ? "application/json" : "text/yaml");
  }, [source, format]);

  // Pretty-print the Source editor in-place. JSON via JSON.parse/stringify,
  // YAML via formatYamlExact. On failure we leave the text untouched and let the
  // existing parsed.error Alert (driven by parseInput) surface the problem.
  const handleFormatSource = useCallback(() => {
    const text = source;
    if (!text.trim()) return;
    try {
      if (format === "json") {
        if (!supportsExactJson) {
          const risky = findInexactJsonNumbers(text);
          if (risky.length) {
            throw new Error(
              `Cannot format exactly: ${risky.join(", ")} exceed JavaScript precision and this browser lacks JSON.rawJSON.`
            );
          }
          setSource(JSON.stringify(JSON.parse(text), null, 2));
        } else {
          setSource(formatJsonExact(text));
        }
      } else {
        setSource(formatYamlExact(text));
      }
    } catch (e: any) {
      // Re-set the (invalid) source so the parsed.error Alert reflects current
      // input; surface the exactness/fallback message when present.
      setSource(text);
      if (e?.message) setImportError(e.message);
    }
  }, [source, format]);

  // Pretty-print the Validate-tab JSON Schema editor (always JSON). On failure,
  // surface the message through the existing validatorError -> Alert path.
  const handleFormatSchema = useCallback(() => {
    const text = schemaText;
    if (!text.trim()) return;
    try {
      if (!supportsExactJson) {
        const risky = findInexactJsonNumbers(text);
        if (risky.length) {
          throw new Error(
            `Cannot format exactly: ${risky.join(", ")} exceed JavaScript precision and this browser lacks JSON.rawJSON.`
          );
        }
        setSchemaText(JSON.stringify(JSON.parse(text), null, 2));
      } else {
        setSchemaText(formatJsonExact(text));
      }
      setValidatorError(null);
    } catch (e: any) {
      setValidatorError(e?.message || "Invalid JSON. Cannot format.");
    }
  }, [schemaText]);

  const handleReset = useCallback(() => {
    setSource("");
    setImportUrl("");
    setImportError(null);
    setSchemaText("");
    setDataText("");
    setTypesOutput("");
    setTypesError(null);
    setValidateResult(null);
  }, []);

  const handleLoadSample = useCallback(() => {
    setSource(SAMPLE_SOURCE);
    setFormat("yaml");
    setSchemaText(SAMPLE_SCHEMA);
    setDataText(SAMPLE_DATA);
    setImportError(null);
    setTypesError(null);
  }, []);

  const handleFileText = (text: string, file: File) => {
    setSource(text);
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext === "json") setFormat("json");
    else if (ext === "yaml" || ext === "yml") setFormat("yaml");
  };

  const shareParams = () => {
    const params: Record<string, string> = {};
    if (source.trim()) params.src = source;
    if (schemaText.trim()) params.schema = schemaText;
    if (dataText.trim()) params.data = dataText;
    if (Object.keys(params).length === 0) return null;
    params.fmt = format;
    params.tab = tab;
    return params;
  };

  const ids = SCHEMA_FIELD_IDS;

  const parsedStatus = parsed.error
    ? null
    : parsed.empty
      ? null
      : parsed.value;

  const shortcuts = [{ keys: "⌘ ↵", description: "Validate data" }];

  return (
    <ToolShell
      toolbar={
        <>
          <Button type="button" variant="secondary" size="sm" onClick={handleLoadSample}>
            <Sparkles className="size-4" aria-hidden="true" />
            Sample
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={handleReset}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Reset
          </Button>
        </>
      }
      shareParams={shareParams}
      shortcuts={shortcuts}
    >
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="source">Source</TabsTrigger>
          <TabsTrigger value="docs">Docs</TabsTrigger>
          <TabsTrigger value="validate">Validate</TabsTrigger>
          <TabsTrigger value="types">Types</TabsTrigger>
        </TabsList>

        <TabsContent value="source">
          <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-[100px_minmax(0,1fr)]">
            <Field label="Format" className="md:pt-1">
              <div className="flex gap-4 lg:flex-col lg:gap-2">
                <label className="flex items-center gap-2 font-mono text-sm">
                  <input
                    type="radio"
                    name="schema-format"
                    checked={format === "yaml"}
                    onChange={() => setFormat("yaml")}
                  />
                  YAML
                </label>
                <label className="flex items-center gap-2 font-mono text-sm">
                  <input
                    type="radio"
                    name="schema-format"
                    checked={format === "json"}
                    onChange={() => setFormat("json")}
                  />
                  JSON
                </label>
              </div>
            </Field>

            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-end gap-2">
                <Field
                  label="Import from URL"
                  htmlFor={ids.importUrl}
                  className="min-w-0 flex-1 basis-72"
                  hint="Import fetches the spec from the remote server."
                >
                  <div className="flex items-center gap-2">
                    <Input
                      id={ids.importUrl}
                      className="min-w-0 font-mono"
                      placeholder="https://example.com/openapi.yaml"
                      value={importUrl}
                      onChange={(e) => setImportUrl(e.target.value)}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={handleImport}
                      disabled={!importUrl || importing}
                    >
                      {importing ? "Importing…" : "Import"}
                    </Button>
                  </div>
                </Field>
                <div className="flex flex-wrap items-center gap-2 sm:ml-auto sm:self-center">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleFormatSource}
                    disabled={!source.trim()}
                  >
                    <AlignLeft className="size-4" aria-hidden="true" />
                    Format
                  </Button>
                  <CopyButton value={() => source} label="Copy" />
                  <Button type="button" variant="outline" size="sm" onClick={handleDownloadSource}>
                    <Download className="size-4" aria-hidden="true" />
                    Download
                  </Button>
                </div>
              </div>

              {importError && <Alert variant="error">{importError}</Alert>}

              <FileDrop
                field={{ label: "Schema or OpenAPI source", htmlFor: ids.source }}
                onFileText={handleFileText}
                accept=".json,.yaml,.yml,text/yaml,application/json"
                label="Import spec"
              >
                <textarea
                  id={ids.source}
                  className="min-h-[280px] w-full px-4 py-3 font-mono text-sm"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  placeholder={format === "yaml" ? "Paste YAML or OpenAPI here…" : "Paste JSON or OpenAPI here…"}
                />
              </FileDrop>

              {!parsed.error && !parsed.empty && !parsed.isOpenAPI && (typeof parsed.value === "object" || typeof parsed.value === "boolean") && (
                <Button type="button" variant="secondary" onClick={() => {
                  try {
                    if (format === "yaml") {
                      setSchemaText(yamlToJsonExact(source));
                    } else if (!supportsExactJson) {
                      const risky = findInexactJsonNumbers(source);
                      if (risky.length) {
                        throw new Error(
                          `Cannot convert exactly: ${risky.join(", ")} exceed JavaScript precision and this browser lacks JSON.rawJSON.`
                        );
                      }
                      setSchemaText(JSON.stringify(JSON.parse(source), null, 2));
                    } else {
                      setSchemaText(formatJsonExact(source));
                    }
                    setImportError(null);
                    setTypesOutput("");
                    setTab("types");
                  } catch (e: any) {
                    setImportError(e?.message || "Failed to convert source to JSON Schema");
                  }
                }}>Use source as JSON Schema</Button>
              )}

              {parsed.error ? (
                <Alert variant="error">Parse error: {parsed.error}</Alert>
              ) : parsed.empty ? (
                <Alert variant="info">Nothing parsed yet. Paste a spec or load the sample.</Alert>
              ) : (
                <Alert variant="success">
                  Parsed successfully{parsed.isOpenAPI ? ". OpenAPI detected" : ""}.
                </Alert>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="docs">
          <div className="w-full">
            {!parsedStatus ? (
              <Alert variant="info">Nothing parsed yet. Paste a spec on the Source tab.</Alert>
            ) : !parsed.isOpenAPI ? (
              <Alert variant="warning">
                Not an OpenAPI spec. Add a top-level <code className="font-mono">openapi</code> (3.x) or{" "}
                <code className="font-mono">swagger: 2.0</code> key.
              </Alert>
            ) : (
              <ResultPanel title="API documentation" bodyClassName="p-0">
                <div className="max-h-[640px] overflow-auto">
                  <OpenApiDocs spec={parsed.value} />
                </div>
              </ResultPanel>
            )}
          </div>
        </TabsContent>

        <TabsContent value="validate">
          <div className="grid w-full grid-cols-1 gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-end">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleFormatSchema}
                  disabled={!schemaText.trim()}
                >
                  <AlignLeft className="size-4" aria-hidden="true" />
                  Format
                </Button>
              </div>
              <Field label="JSON Schema" htmlFor={ids.validateSchema}>
                <textarea
                  id={ids.validateSchema}
                  className="min-h-[220px] w-full px-4 py-3 font-mono text-sm"
                  value={schemaText}
                  onChange={(e) => setSchemaText(e.target.value)}
                  placeholder="Paste a JSON Schema…"
                />
              </Field>
            </div>
            <div className="flex flex-col gap-3">
              <Field label="Data" htmlFor={ids.validateData}>
                <textarea
                  id={ids.validateData}
                  className="min-h-[220px] w-full px-4 py-3 font-mono text-sm"
                  value={dataText}
                  onChange={(e) => setDataText(e.target.value)}
                  placeholder="Paste JSON data to validate…"
                />
              </Field>
              <ResultPanel title="Result">
                {schemaText.trim() && dataText.trim() && (!validationUpToDate || validating) ? (
                  <p className="text-sm text-muted-foreground">Validating…</p>
                ) : validatorError ? (
                  <Alert variant="error">{validatorError}</Alert>
                ) : !schemaText.trim() || !dataText.trim() ? (
                  <p className="text-sm text-muted-foreground">
                    Provide both a schema and data to validate.
                  </p>
                ) : validating || !validateResult ? (
                  <p className="text-sm text-muted-foreground">Validating…</p>
                ) : validateResult.undecidable ? (
                  <Alert variant="warning">Cannot validate exactly: {validateResult.undecidable}</Alert>
                ) : validateResult.ok ? (
                  <Alert variant="success">Valid. Data conforms to the schema.</Alert>
                ) : (
                  <div className="flex flex-col gap-2">
                    <Alert variant="error">Invalid. Data does not conform to the schema.</Alert>
                    <ul className="list-disc space-y-1 pl-5 font-mono text-xs text-muted-foreground">
                      {(validateResult.errors || []).map((err: any, i: number) => {
                        const detail = ajvErrorDetail(err);
                        return (
                          <li key={i}>
                            {err.instancePath ? `${err.instancePath} ` : ""}
                            {err.message}
                            {detail && (
                              <span className="text-muted-foreground/70">{detail}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </ResultPanel>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="types">
          <div className="flex w-full flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant={parsed.isOpenAPI ? "default" : "outline"}>
                {parsed.isOpenAPI ? "OpenAPI source" : "JSON Schema source"}
              </Badge>
              <span className="ui-label">Output</span>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 font-mono text-sm">
                  <input
                    type="radio"
                    name="schema-types-mode"
                    checked={typesMode === "ts"}
                    onChange={() => setTypesMode("ts")}
                  />
                  TS types
                </label>
                <label className="flex items-center gap-2 font-mono text-sm">
                  <input
                    type="radio"
                    name="schema-types-mode"
                    checked={typesMode === "zod"}
                    onChange={() => setTypesMode("zod")}
                  />
                  Zod schema
                </label>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <Button type="button" onClick={handleGenerateTypes} disabled={generating}>
                  <Wand2 className="size-4" aria-hidden="true" />
                  {generating ? "Generating…" : "Generate"}
                </Button>
                <CopyButton value={() => typesOutput} disabled={!typesOutput} />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadTypes}
                  disabled={!typesOutput}
                >
                  <Download className="size-4" aria-hidden="true" />
                  Download
                </Button>
              </div>
            </div>

            {parsed.isOpenAPI ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">
                  Generating {typesMode === "ts" ? "TypeScript interfaces" : "Zod schemas"} from the
                  OpenAPI source on the Source tab.
                </p>
                {typesError && <Alert variant="error">{typesError}</Alert>}
                <Label htmlFor={ids.typesSchema}>
                  {typesMode === "ts" ? "TypeScript" : "Zod"} output
                </Label>
                <textarea
                  id={ids.typesSchema}
                  className="min-h-[320px] w-full px-4 py-3 font-mono text-sm"
                  value={typesOutput}
                  onChange={(e) => setTypesOutput(e.target.value)}
                  placeholder={`Generated ${typesMode === "ts" ? "TypeScript" : "Zod"} will appear here…`}
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field
                  label="JSON Schema"
                  htmlFor={ids.typesSchema}
                  hint="Shared with the Validate tab. To use the Source editor instead, choose Use source as JSON Schema there."
                  error={typesError ?? undefined}
                >
                  <textarea
                    id={ids.typesSchema}
                    className="min-h-[280px] w-full px-4 py-3 font-mono text-sm"
                    value={schemaText}
                    onChange={(e) => setSchemaText(e.target.value)}
                    placeholder="Paste JSON Schema here…"
                  />
                </Field>
                <Field label={`${typesMode === "ts" ? "TypeScript" : "Zod"} output`}>
                  <textarea
                    aria-label={`${typesMode === "ts" ? "TypeScript" : "Zod"} output`}
                    className="min-h-[280px] w-full px-4 py-3 font-mono text-sm"
                    value={typesOutput}
                    onChange={(e) => setTypesOutput(e.target.value)}
                    placeholder="Generated code will appear here…"
                  />
                </Field>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </ToolShell>
  );
}
