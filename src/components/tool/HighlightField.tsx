"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

type HighlightFieldProps = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "children"> & {
  value: string;
  /**
   * The decorated copy of `value` drawn behind the field. Its text content
   * must equal `value` exactly, or the two layers drift apart; when it cannot
   * be produced for the current value, return the plain string.
   */
  children: React.ReactNode;
  /** Classes for the wrapper, which sizes to the textarea. */
  wrapperClassName?: string;
};

/**
 * A native textarea with a decorated copy of its text drawn behind it. The
 * field's own glyphs are transparent, so what shows is the copy (in color, or
 * with marks), while typing, selection, IME, undo, and paste stay native and
 * the textarea remains the one control assistive tech sees.
 *
 * Both layers share font, padding, border width, wrapping, and a reserved
 * scrollbar gutter, so their lines break at the same places. The copy follows
 * the field's scroll position.
 */
export function HighlightField({
  value,
  children,
  className,
  wrapperClassName,
  onScroll,
  ...props
}: HighlightFieldProps) {
  const mirrorRef = React.useRef<HTMLDivElement>(null);
  const shared =
    "rounded-lg border px-3 py-2 font-mono text-sm whitespace-pre-wrap [overflow-wrap:anywhere] [scrollbar-gutter:stable]";
  return (
    <div className={cn("relative", wrapperClassName)}>
      {/* A div rather than a pre: this layer is decoration, and the page's
          real readouts are its pre elements. */}
      <div
        ref={mirrorRef}
        aria-hidden="true"
        className={cn(shared, "pointer-events-none absolute inset-0 m-0 overflow-hidden border-transparent bg-background text-foreground")}
      >
        {children}
        {/* A trailing newline in the field still gets its own line here. */}
        {"\n"}
      </div>
      <textarea
        {...props}
        value={value}
        onScroll={(event) => {
          if (mirrorRef.current) mirrorRef.current.scrollTop = event.currentTarget.scrollTop;
          onScroll?.(event);
        }}
        className={cn(
          "relative flex w-full border-input bg-transparent text-transparent caret-[var(--rp-text)] transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none",
          shared,
          className
        )}
      />
    </div>
  );
}
