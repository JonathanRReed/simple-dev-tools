"use client";

import * as React from "react";
import { Upload } from "lucide-react";

import { Field, type FieldProps } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export interface FileDropProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "onDrop" | "children"> {
  onFileText: (text: string, file: File) => void;
  /** Restrict accepted files (e.g. ".json,.yaml,.yml,text/csv"). */
  accept?: string;
  /** Accessible label for the drop zone and its import control. */
  label?: string;
  /** The import button shares the label row so it never covers editor text. */
  field?: Pick<FieldProps, "label" | "htmlFor" | "hint" | "error" | "action">;
  /**
   * Skip reading the file as text and hand the consumer an empty string with
   * the File. For consumers that only want the File itself (the hash tool
   * reads it as an ArrayBuffer), reading it as text first is a wasted full
   * copy into a JS string — and for a large binary that copy is what runs the
   * tab out of memory, before the real read even starts.
   */
  skipTextRead?: boolean;
  /** Reject files larger than this. Ignored when `skipTextRead` is set. */
  maxBytes?: number;
  children: React.ReactNode;
}

/** Text imports are pasted into an editor, so a modest ceiling is plenty. */
const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Wraps tool input areas with drag-and-drop file import. Reads the dropped
 * file as text and hands it to the tool. Keyboard users get a real, focusable
 * Import button (which forwards to the hidden file input); drag state and
 * read errors are announced via a polite live region.
 */
const FileDrop = React.forwardRef<HTMLDivElement, FileDropProps>(
  (
    {
      onFileText,
      accept,
      label = "Import file",
      field,
      skipTextRead = false,
      maxBytes = DEFAULT_MAX_BYTES,
      className,
      children,
      ...props
    },
    ref
  ) => {
    const [dragging, setDragging] = React.useState(false);
    const [readError, setReadError] = React.useState<string | null>(null);
    const depth = React.useRef(0);
    const inputRef = React.useRef<HTMLInputElement>(null);
    const inputId = React.useId();

    const readAndEmit = React.useCallback(
      async (file: File) => {
        if (skipTextRead) {
          setReadError(null);
          onFileText("", file);
          return;
        }
        if (file.size > maxBytes) {
          setReadError(
            `That file is ${formatBytes(file.size)}, and the limit is ${formatBytes(maxBytes)}.`
          );
          return;
        }
        try {
          const text = await file.text();
          setReadError(null);
          onFileText(text, file);
        } catch {
          setReadError("Could not read that file");
        }
      },
      [onFileText, skipTextRead, maxBytes]
    );

    const onDragEnter = (event: React.DragEvent) => {
      event.preventDefault();
      depth.current += 1;
      setDragging(true);
    };
    const onDragLeave = (event: React.DragEvent) => {
      event.preventDefault();
      depth.current -= 1;
      if (depth.current <= 0) {
        depth.current = 0;
        setDragging(false);
      }
    };
    const onDragOver = (event: React.DragEvent) => event.preventDefault();
    const onDrop = (event: React.DragEvent) => {
      event.preventDefault();
      depth.current = 0;
      setDragging(false);
      const file = event.dataTransfer.files?.[0];
      if (file) void readAndEmit(file);
    };

    const importButton = (
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-2 text-xs font-semibold text-foreground hover:border-input hover:bg-secondary sm:min-h-8"
      >
        <Upload className="size-3.5" aria-hidden="true" />
        {label}
      </button>
    );

    const editor = (
      <div
        ref={ref}
        className={cn("relative min-w-0 [&>textarea]:block", className)}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
        {...props}
      >
        {children}
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={accept}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void readAndEmit(file);
            event.target.value = "";
          }}
        />
        {dragging || readError ? (
          <div
            className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-rp-iris bg-background/85"
            role="status"
            aria-live="polite"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Upload className="size-4" aria-hidden="true" />
              {dragging ? "Drop file to import" : readError}
            </span>
          </div>
        ) : null}
      </div>
    );

    return field ? (
      <Field {...field} className="min-w-0" action={<>{field.action}{importButton}</>}>
        {editor}
      </Field>
    ) : (
      <div className="flex flex-col items-stretch gap-2">
        {editor}
        <div className="self-center">{importButton}</div>
      </div>
    );
  }
);
FileDrop.displayName = "FileDrop";

export { FileDrop };
