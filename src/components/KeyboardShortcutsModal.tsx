"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";

import { Button } from "@/components/ui/button";
import { formatKeys, useModKey } from "@/hooks/use-mod-key";
import type { ToolShortcut } from "@/components/KeyboardShortcuts";

export interface KeyboardShortcutsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shortcuts: ToolShortcut[];
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}

export default function KeyboardShortcutsModal({
  open,
  onOpenChange,
  shortcuts,
  triggerRef,
}: KeyboardShortcutsModalProps) {
  const mod = useModKey();
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[3px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
          }}
          className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-2xl border border-border bg-popover shadow-pop data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
        >
          <DialogPrimitive.Title className="border-b border-border px-4 py-3 text-sm font-semibold text-foreground">
            Keyboard shortcuts
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Keyboard shortcuts available in this tool.
          </DialogPrimitive.Description>
          <ul className="flex flex-col px-4 py-3">
            {shortcuts.map((shortcut) => (
              <li
                key={shortcut.keys}
                className="flex items-center justify-between gap-4 py-1.5 text-sm"
              >
                <span className="text-muted-foreground">{shortcut.description}</span>
                <kbd className="shrink-0 text-xs">
                  {formatKeys(shortcut.keys, mod)}
                </kbd>
              </li>
            ))}
            <li className="flex items-center justify-between gap-4 py-1.5 text-sm">
              <span className="text-muted-foreground">Open command palette</span>
              <kbd className="shrink-0 text-xs">
                {formatKeys("⌘ K", mod)}
              </kbd>
            </li>
          </ul>
          <div className="flex justify-end border-t border-border px-4 py-3">
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="secondary" size="sm">
                Close
              </Button>
            </DialogPrimitive.Close>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
