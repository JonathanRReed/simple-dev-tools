"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Download, RotateCcw } from "lucide-react";

import type { ToolShortcut } from "@/components/KeyboardShortcuts";
import ToolShell from "@/components/tool/ToolShell";
import { readShareParams } from "@/lib/share";
import { downloadFile } from "@/lib/download";
import { whenIdle } from "@/lib/idle";
import { countCodePointsAndUtf8Bytes, utf8ByteLength } from "@/lib/text-metrics";
import { useDebounced } from "@/hooks/use-debounced";
import { useHotkey } from "@/hooks/use-hotkey";
import {
  toBase64,
  fromBase64,
  toBase64Url,
  fromBase64Url,
} from "@/lib/base64";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { ResultPanel } from "@/components/ui/result-panel";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";

import { QR_DEFAULT, QR_MAX, QR_MIN, clampQrSize, qrCapacityText, qrFit, qrSizeNote } from "@/lib/qr";
import { describeBadPercent, describeUnencodable } from "@/lib/percent";

const QR_MARGIN_MIN = 0;
const QR_MARGIN_MAX = 8;
const QR_MARGIN_DEFAULT = 2;

function clampQrMargin(raw: string): number {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return QR_MARGIN_DEFAULT;
  return Math.min(QR_MARGIN_MAX, Math.max(QR_MARGIN_MIN, n));
}

function asHttpUrl(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol === "http:" || u.protocol === "https:") return u.href;
  } catch {
    /* not a URL */
  }
  return null;
}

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

type QrCodeModule = typeof import("qrcode");
let qrModulePromise: Promise<QrCodeModule["default"]> | null = null;
function loadQrCode(): Promise<QrCodeModule["default"]> {
  qrModulePromise ??= import("qrcode").then(
    (mod) => mod.default,
    (err) => {
      qrModulePromise = null;
      throw err;
    }
  );
  return qrModulePromise;
}

function counts(s: string): string {
  // Count Unicode code points (not UTF-16 code units) so emoji / astral
  // characters count as one "char".
  const { chars, bytes } = countCodePointsAndUtf8Bytes(s);
  return `${chars.toLocaleString()} chars, ${bytes.toLocaleString()} bytes`;
}

type EncodeMode = "encode" | "decode";

const READONLY_TEXTAREA =
  "w-full min-h-[160px] resize-y bg-background/60 px-4 py-3 font-mono text-sm text-foreground";

function computeUrl(input: string, mode: EncodeMode): { value: string; error: string } {
  try {
    return { value: mode === "encode" ? encodeURIComponent(input) : decodeURIComponent(input), error: "" };
  } catch {
    return { value: "", error: mode === "encode" ? describeUnencodable(input) : describeBadPercent(input) };
  }
}

function computeBase64(input: string, mode: EncodeMode, urlSafe: boolean): { value: string; error: string } {
  try {
    if (mode === "encode") {
      const encoded = toBase64(input);
      return { value: urlSafe ? toBase64Url(encoded) : encoded, error: "" };
    }
    return { value: fromBase64(urlSafe ? fromBase64Url(input) : input), error: "" };
  } catch (error) {
    return {
      value: "",
      error:
        error instanceof TypeError
          ? "Valid Base64, but the decoded bytes are not UTF-8 text."
          : error instanceof Error
            ? error.message
            : "Invalid Base64",
    };
  }
}

const LARGE_ENCODE_THRESHOLD = 10_000;

export default function EncodeQR() {
  const [tab, setTab] = useState<"url" | "base64" | "qr">("url");

  const [urlInput, setUrlInput] = useState<string>(
    "https://example.com/?q=hello world&x=1+2"
  );
  const [urlMode, setUrlMode] = useState<EncodeMode>("encode");
  const debouncedUrlInput = useDebounced(urlInput, urlInput.length > LARGE_ENCODE_THRESHOLD ? 150 : 0);
  const urlResult = useMemo(() => computeUrl(debouncedUrlInput, urlMode), [debouncedUrlInput, urlMode]);
  const urlOutput = urlResult.value;
  const urlError = urlResult.error;
  const urlInputCounts = useMemo(() => counts(debouncedUrlInput), [debouncedUrlInput]);
  const urlOutputCounts = useMemo(() => counts(urlOutput), [urlOutput]);
  function resetUrl() { setUrlInput(""); }
  function swapUrl() {
    const next = debouncedUrlInput === urlInput ? urlOutput : computeUrl(urlInput, urlMode).value;
    if (!next) return;
    setUrlInput(next);
    // After a swap the natural next step is the inverse direction.
    setUrlMode((m) => (m === "encode" ? "decode" : "encode"));
  }

  const [b64Input, setB64Input] = useState<string>("Hello, world");
  const [b64Mode, setB64Mode] = useState<EncodeMode>("encode");
  const [b64UrlSafe, setB64UrlSafe] = useState<boolean>(false);
  const debouncedB64Input = useDebounced(b64Input, b64Input.length > LARGE_ENCODE_THRESHOLD ? 150 : 0);
  const b64Result = useMemo(
    () => computeBase64(debouncedB64Input, b64Mode, b64UrlSafe),
    [debouncedB64Input, b64Mode, b64UrlSafe]
  );
  const b64Output = b64Result.value;
  const b64Error = b64Result.error;
  const b64InputCounts = useMemo(() => counts(debouncedB64Input), [debouncedB64Input]);
  const b64OutputCounts = useMemo(() => counts(b64Output), [b64Output]);
  function resetB64() { setB64Input(""); }
  function swapB64() {
    const next =
      debouncedB64Input === b64Input ? b64Output : computeBase64(b64Input, b64Mode, b64UrlSafe).value;
    if (!next) return;
    setB64Input(next);
    setB64Mode((m) => (m === "encode" ? "decode" : "encode"));
  }

  const [qrText, setQrText] = useState<string>("https://example.com");
  // Kept as a string so the field allows free typing (e.g. clearing to retype
  // "512"); the effective size is clamped only at generation / on blur.
  const [qrSizeInput, setQrSizeInput] = useState<string>(String(QR_DEFAULT));
  const [qrEcc, setQrEcc] = useState<"L" | "M" | "Q" | "H">("M");
  const [qrFormat, setQrFormat] = useState<"png" | "svg">("png");
  // Quiet-zone margin (modules of whitespace around the symbol).
  const [qrMargin, setQrMargin] = useState<number>(QR_MARGIN_DEFAULT);
  const [rawQrPngDataUrl, setQrPngDataUrl] = useState<string>("");
  const [rawQrSvg, setQrSvg] = useState<string>("");
  const [qrError, setQrError] = useState<string>("");
  const qrKey = JSON.stringify([qrText, qrSizeInput, qrEcc, qrFormat, qrMargin]);
  const [completedQrKey, setCompletedQrKey] = useState<string | null>(null);
  const qrPngDataUrl = completedQrKey === qrKey ? rawQrPngDataUrl : "";
  const qrSvg = completedQrKey === qrKey ? rawQrSvg : "";


  // URL hash share state takes precedence over defaults.
  useEffect(() => {
    const params = readShareParams();
    if (!params) return;
    if (
      params.tab === "url" ||
      params.tab === "base64" ||
      params.tab === "qr"
    ) {
      setTab(params.tab as typeof tab);
    }
    if (typeof params.u === "string") setUrlInput(params.u);
    if (params.um === "encode" || params.um === "decode") setUrlMode(params.um);
    if (typeof params.b === "string") setB64Input(params.b);
    if (params.bm === "encode" || params.bm === "decode") setB64Mode(params.bm);
    if (params.bu === "0" || params.bu === "1") setB64UrlSafe(params.bu === "1");
    if (typeof params.q === "string") setQrText(params.q);
    if (typeof params.qs === "string") setQrSizeInput(params.qs);
    if (params.qe === "L" || params.qe === "M" || params.qe === "Q" || params.qe === "H") setQrEcc(params.qe);
    if (params.qf === "png" || params.qf === "svg") setQrFormat(params.qf);
    if (typeof params.qm === "string") setQrMargin(clampQrMargin(params.qm));
  }, []);

  // Monotonic token: each generateQR call claims the next id, and only the
  // latest call is allowed to commit results, so overlapping async runs can't
  // resolve out of order and leave a stale preview.
  const qrGenRef = useRef(0);

  // Capacity accounting: the encoder decides what fits, so digits-only text
  // longer than the byte-mode limit is not refused.
  const qrBytes = useMemo(() => utf8ByteLength(qrText), [qrText]);
  const qrFitResult = useMemo(() => qrFit(qrText, qrBytes, qrEcc), [qrText, qrBytes, qrEcc]);
  const qrOverCapacity = !qrFitResult.fits;
  const qrCapacityHint = qrCapacityText(qrBytes, qrEcc, qrFitResult);

  const qrUrl = useMemo(() => asHttpUrl(qrText), [qrText]);

  // Warm the QR encoder chunk when idle so offline visits to the QR tab work.
  useEffect(() => whenIdle(() => { void loadQrCode().catch(() => {}); }), []);

  const generateQR = useCallback(async () => {
    const gen = ++qrGenRef.current;
    // Empty/whitespace guard: the library throws a raw error otherwise.
    if (qrText.trim() === "") {
      setQrPngDataUrl("");
      setQrSvg("");
      setQrError("Enter some text or a URL to generate a QR code.");
      return;
    }
    // The field already says why it does not fit.
    if (qrOverCapacity) {
      setQrPngDataUrl("");
      setQrSvg("");
      setQrError("");
      return;
    }
    const size = clampQrSize(qrSizeInput);
    try {
      setQrError("");
      const QRCode = await loadQrCode();
      if (gen !== qrGenRef.current) return;
      if (qrFormat === "png") {
        const url = await QRCode.toDataURL(qrText, {
          errorCorrectionLevel: qrEcc,
          width: size,
          margin: qrMargin,
        });
        if (gen !== qrGenRef.current) return;
        setCompletedQrKey(qrKey);
        setQrPngDataUrl(url);
        setQrSvg("");
      } else {
        const svg = await QRCode.toString(qrText, {
          errorCorrectionLevel: qrEcc,
          type: "svg",
          width: size,
          margin: qrMargin,
        } as any);
        if (gen !== qrGenRef.current) return;
        setCompletedQrKey(qrKey);
        setQrSvg(svg);
        setQrPngDataUrl("");
      }
    } catch (e: any) {
      if (gen !== qrGenRef.current) return;
      setQrPngDataUrl("");
      setQrSvg("");
      setQrError(e?.message || "QR generation error");
    }
  }, [qrText, qrSizeInput, qrEcc, qrFormat, qrMargin, qrKey, qrOverCapacity]);

  // Debounced auto-generation only while the QR tab is active, so URL/Base64
  // visits skip downloading and rasterizing an invisible QR code.
  useEffect(() => {
    if (tab !== "qr") return;
    const id = setTimeout(() => {
      void generateQR();
    }, 300);
    return () => { clearTimeout(id); qrGenRef.current += 1; };
  }, [tab, generateQR]);

  function resetQr() {
    setQrText("");
    setQrPngDataUrl("");
    setQrSvg("");
    setQrError("");
    setQrMargin(QR_MARGIN_DEFAULT);
  }

  function downloadPng() {
    if (!qrPngDataUrl) return;
    void fetch(qrPngDataUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`Could not read the PNG (${res.status}).`);
        return res.blob();
      })
      .then((blob) => downloadFile(blob, "qr.png"))
      .catch((e: unknown) => setQrError(e instanceof Error ? e.message : "PNG download failed."));
  }

  function downloadSvg() {
    if (!qrSvg) return;
    downloadFile(qrSvg, "qr.svg", "image/svg+xml");
  }

  async function copyCurrentQr(): Promise<boolean> {
    const text = qrFormat === "png" ? qrPngDataUrl : qrSvg;
    if (!text) return false;
    return copyToClipboard(text);
  }

  const shareParams = useCallback(() => {
    const params: Record<string, string> = { tab };
    // The whole input goes in; the share writer says when it is too large.
    const add = (key: string, value: string) => {
      if (value) params[key] = value;
    };
    if (tab === "url") {
      add("u", urlInput);
      params.um = urlMode;
    } else if (tab === "base64") {
      add("b", b64Input);
      params.bm = b64Mode;
      params.bu = b64UrlSafe ? "1" : "0";
    } else {
      add("q", qrText);
      add("qs", qrSizeInput);
      params.qe = qrEcc;
      params.qf = qrFormat;
      params.qm = String(qrMargin);
    }
    // If only the tab survived and the essential input is empty, nothing to share.
    if (Object.keys(params).length <= 1) {
      const inputEmpty =
        tab === "url" ? !urlInput.trim() : tab === "base64" ? !b64Input.trim() : !qrText.trim();
      if (inputEmpty) return null;
    }
    return params;
  }, [
    tab,
    urlInput,
    urlMode,
    b64Input,
    b64Mode,
    b64UrlSafe,
    qrText,
    qrSizeInput,
    qrEcc,
    qrFormat,
    qrMargin,
  ]);

  const shortcuts: ToolShortcut[] = useMemo(
    () =>
      tab === "qr"
        ? [{ keys: "⌘ ↵", description: "Generate or copy QR" }]
        : [],
    [tab]
  );

  useHotkey(
    "mod+enter",
    (event) => {
      if (tab === "qr") {
        event.preventDefault();
        if (qrPngDataUrl || qrSvg) {
          void copyCurrentQr();
        } else {
          void generateQR();
        }
      }
    },
    { allowInInput: true }
  );

  return (
    <ToolShell shareParams={shareParams} shortcuts={shortcuts}>
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="url">URL</TabsTrigger>
          <TabsTrigger value="base64">Base64</TabsTrigger>
          <TabsTrigger value="qr">QR</TabsTrigger>
        </TabsList>

        <TabsContent value="url">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="flex border border-border rounded-lg">
              <Button
                type="button"
                size="sm"
                variant={urlMode === "encode" ? "default" : "ghost"}
                className=""
                aria-pressed={urlMode === "encode"}
                onClick={() => setUrlMode("encode")}
              >
                Encode
              </Button>
              <Button
                type="button"
                size="sm"
                variant={urlMode === "decode" ? "default" : "ghost"}
                className="border-l border-border"
                aria-pressed={urlMode === "decode"}
                onClick={() => setUrlMode("decode")}
              >
                Decode
              </Button>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={swapUrl} disabled={!urlOutput}>
              <ArrowLeftRight aria-hidden="true" /> Swap
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={resetUrl}>
              <RotateCcw aria-hidden="true" /> Reset
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Field
              label="Input"
              htmlFor="url-input"
              hint={urlInputCounts}
            >
              <textarea
                id="url-input"
                className="w-full min-h-[160px] resize-y px-4 py-3 font-mono text-sm"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Text or URL to encode/decode"
              />
            </Field>

            <div className="flex flex-col gap-1.5">
              <ResultPanel
                title="Output"
                copyValue={
                  urlOutput || urlInput
                    ? () => (debouncedUrlInput === urlInput ? urlOutput : computeUrl(urlInput, urlMode).value)
                    : ""
                }
                bodyClassName="p-0"
              >
                <Label htmlFor="url-output" className="sr-only">
                  URL output
                </Label>
                <textarea
                  id="url-output"
                  readOnly
                  className={READONLY_TEXTAREA + " border-0"}
                  value={urlOutput}
                  placeholder="Result appears here"
                />
              </ResultPanel>
              <p className="text-xs text-muted-foreground">{urlOutputCounts}</p>
            </div>
          </div>

          {urlError && (
            <Alert variant="error" className="mt-4">
              {urlError}
            </Alert>
          )}
        </TabsContent>

        <TabsContent value="base64">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="flex border border-border rounded-lg">
              <Button
                type="button"
                size="sm"
                variant={b64Mode === "encode" ? "default" : "ghost"}
                className=""
                aria-pressed={b64Mode === "encode"}
                onClick={() => setB64Mode("encode")}
              >
                Encode
              </Button>
              <Button
                type="button"
                size="sm"
                variant={b64Mode === "decode" ? "default" : "ghost"}
                className="border-l border-border"
                aria-pressed={b64Mode === "decode"}
                onClick={() => setB64Mode("decode")}
              >
                Decode
              </Button>
            </div>
            <label className="flex items-center gap-2 border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground rounded-lg">
              <input
                type="checkbox"
                checked={b64UrlSafe}
                onChange={(e) => setB64UrlSafe(e.target.checked)}
              />
              URL-safe
            </label>
            <Button type="button" size="sm" variant="outline" onClick={swapB64} disabled={!b64Output}>
              <ArrowLeftRight aria-hidden="true" /> Swap
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={resetB64}>
              <RotateCcw aria-hidden="true" /> Reset
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Field label="Input" htmlFor="b64-input" hint={b64InputCounts}>
              <textarea
                id="b64-input"
                className="w-full min-h-[160px] resize-y px-4 py-3 font-mono text-sm"
                value={b64Input}
                onChange={(e) => setB64Input(e.target.value)}
                placeholder="Text to encode or Base64 to decode"
              />
            </Field>

            <div className="flex flex-col gap-1.5">
              <ResultPanel
                title="Output"
                copyValue={
                  b64Output || b64Input
                    ? () =>
                        debouncedB64Input === b64Input
                          ? b64Output
                          : computeBase64(b64Input, b64Mode, b64UrlSafe).value
                    : ""
                }
                bodyClassName="p-0"
              >
                <Label htmlFor="b64-output" className="sr-only">
                  Base64 output
                </Label>
                <textarea
                  id="b64-output"
                  readOnly
                  className={READONLY_TEXTAREA + " border-0"}
                  value={b64Output}
                  placeholder="Result appears here"
                />
              </ResultPanel>
              <p className="text-xs text-muted-foreground">{b64OutputCounts}</p>
            </div>
          </div>

          {b64Error && (
            <Alert variant="error" className="mt-4">
              {b64Error}
            </Alert>
          )}
        </TabsContent>

        <TabsContent value="qr">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.55fr)_minmax(0,0.45fr)]">
            <div className="flex flex-col gap-4">
              <Field
                label="Text"
                htmlFor="qr-text"
                hint={qrOverCapacity ? undefined : qrCapacityHint}
                error={qrOverCapacity ? qrCapacityHint : undefined}
              >
                <textarea
                  id="qr-text"
                  className="w-full min-h-[120px] resize-y px-4 py-3 font-mono text-sm"
                  value={qrText}
                  onChange={(e) => setQrText(e.target.value)}
                  placeholder="Text or URL to encode into a QR code"
                />
              </Field>

              <div className="grid grid-cols-2 gap-4">
                <Field label="Size (px)" htmlFor="qr-size" hint={qrSizeNote(qrSizeInput)}>
                  <Input
                    id="qr-size"
                    type="number"
                    min={QR_MIN}
                    max={QR_MAX}
                    value={qrSizeInput}
                    onChange={(e) => setQrSizeInput(e.target.value)}
                    onBlur={(e) => setQrSizeInput(String(clampQrSize(e.target.value)))}
                  />
                </Field>

                <Field
                  label="Quiet zone"
                  htmlFor="qr-margin"
                  hint={`${QR_MARGIN_MIN}–${QR_MARGIN_MAX} modules`}
                >
                  <Input
                    id="qr-margin"
                    type="number"
                    min={QR_MARGIN_MIN}
                    max={QR_MARGIN_MAX}
                    value={qrMargin}
                    onChange={(e) => setQrMargin(clampQrMargin(e.target.value))}
                  />
                </Field>

                <Field label="Error correction" htmlFor="qr-ecc">
                  <select
                    id="qr-ecc"
                    className="h-9 w-full px-3 py-1 font-mono text-sm"
                    value={qrEcc}
                    onChange={(e) => setQrEcc(e.target.value as typeof qrEcc)}
                  >
                    <option value="L">L (7%)</option>
                    <option value="M">M (15%)</option>
                    <option value="Q">Q (25%)</option>
                    <option value="H">H (30%)</option>
                  </select>
                </Field>

                <Field label="Format" htmlFor="qr-format">
                  <select
                    id="qr-format"
                    className="h-9 w-full px-3 py-1 font-mono text-sm"
                    value={qrFormat}
                    onChange={(e) => setQrFormat(e.target.value as typeof qrFormat)}
                  >
                    <option value="png">PNG</option>
                    <option value="svg">SVG</option>
                  </select>
                </Field>

                <div className="flex items-end gap-2">
                  {qrFormat === "png" ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      onClick={downloadPng}
                      disabled={!qrPngDataUrl}
                    >
                      <Download aria-hidden="true" /> PNG
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      onClick={downloadSvg}
                      disabled={!qrSvg}
                    >
                      <Download aria-hidden="true" /> SVG
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="icon" aria-label="Reset" onClick={resetQr}>
                    <RotateCcw aria-hidden="true" />
                  </Button>
                </div>
              </div>

              {qrError && <Alert variant="error">{qrError}</Alert>}
            </div>

            <ResultPanel title="Preview" bodyClassName="p-0">
              <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 bg-background/60 p-4">
                {qrFormat === "png" && qrPngDataUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qrPngDataUrl} alt="Generated QR code" className="max-w-full" />
                )}
                {qrFormat === "svg" && qrSvg && (
                  <div
                    className="max-w-full"
                    role="img"
                    aria-label="Generated QR code"
                    dangerouslySetInnerHTML={{ __html: qrSvg }}
                  />
                )}
                {!qrPngDataUrl && !qrSvg && !qrError && (
                  <p className="text-xs text-muted-foreground">
                    QR preview appears here
                  </p>
                )}
                {qrUrl && (qrPngDataUrl || qrSvg) && (
                  <a
                    href={qrUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={qrUrl}
                    className={buttonVariants({ variant: "link", size: "sm" })}
                  >
                    Open ↗
                  </a>
                )}
              </div>
            </ResultPanel>
          </div>
        </TabsContent>
      </Tabs>
    </ToolShell>
  );
}
