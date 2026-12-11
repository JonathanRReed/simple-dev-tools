"use client";

import * as React from "react";
import { Keyboard } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useLatch } from "@/hooks/use-latch";
import { deferComponent } from "@/lib/deferred-component";
import { whenIdle } from "@/lib/idle";

export interface ToolShortcut {
  /** Key combo as displayed, e.g. "⌘ ↵" or "Shift ↵". */
  keys: string;
  /** What the shortcut does, e.g. "Run query". */
  description: string;
}

export interface KeyboardShortcutsDialogProps {
  shortcuts: ToolShortcut[];
}

const shortcutsModal = deferComponent(() => import("@/components/KeyboardShortcutsModal"));

/**
 * Shortcut help dialog for a tool. Rendered by ToolShell when the tool
 * declares `shortcuts`; the tool itself binds the actual keys via useHotkey.
 * The Radix dialog chunk is deferred and warmed on idle so tool bundles stay
 * smaller without breaking offline usage.
 */
export function KeyboardShortcutsDialog({ shortcuts }: KeyboardShortcutsDialogProps) {
  const [open, setOpen] = React.useState(false);
  const requested = useLatch(open);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (open) void shortcutsModal.load();
  }, [open]);

  React.useEffect(() => whenIdle(() => void shortcutsModal.load()), []);

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        size="sm"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          void shortcutsModal.load();
          setOpen(true);
        }}
      >
        <Keyboard className="size-4" aria-hidden="true" />
        <span className="sr-only">Keyboard shortcuts</span>
      </Button>
      {requested ? (
        <shortcutsModal.Component
          open={open}
          onOpenChange={setOpen}
          shortcuts={shortcuts}
          triggerRef={triggerRef}
        />
      ) : null}
    </>
  );
}
