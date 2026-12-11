"use client";

import * as React from "react";

import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";

export interface ResultPanelProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title?: React.ReactNode;
  /** When provided, a CopyButton is shown in the header. */
  copyValue?: string | (() => string);
  /** Extra header actions (rendered before the copy button). */
  actions?: React.ReactNode;
  scroll?: boolean;
  mono?: boolean;
  bodyClassName?: string;
}

const ResultPanel = React.forwardRef<HTMLDivElement, ResultPanelProps>(
  (
    { title, copyValue, actions, scroll, mono, className, bodyClassName, children, ...props },
    ref
  ) => {
    const hasHeader = title != null || copyValue != null || actions != null;
    const copyLabel = typeof title === "string" ? `Copy ${title}` : "Copy to clipboard";
    const empty = copyValue == null
      ? false
      : (typeof copyValue === "string" ? copyValue.length === 0 : false);
    return (
      <div
        ref={ref}
        className={cn("well min-w-0 overflow-hidden", className)}
        {...props}
      >
        {hasHeader ? (
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border bg-card/60 px-3 py-1.5">
            <span className="text-[0.8125rem] font-semibold text-foreground [overflow-wrap:anywhere]">{title}</span>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 pb-0.5">
              {actions}
              {copyValue != null ? (
                <CopyButton
                  value={copyValue}
                  disabled={empty}
                  variant="ghost"
                  aria-label={copyLabel}
                  title={copyLabel}
                  className="size-9 sm:size-8"
                />
              ) : null}
            </div>
          </div>
        ) : null}
        <div
          className={cn(
            "p-3",
            scroll && "max-h-[420px] overflow-auto",
            mono && "whitespace-pre-wrap break-words font-mono text-sm",
            bodyClassName
          )}
        >
          {children}
        </div>
      </div>
    );
  }
);
ResultPanel.displayName = "ResultPanel";

export { ResultPanel };
