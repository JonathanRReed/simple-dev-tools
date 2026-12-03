"use client";

import { useEffect, useRef } from "react";

import { handoffArrivedAt } from "@/lib/handoff";

const FIELDS =
  'textarea, input:not([type]), input[type="text"], input[type="search"], input[type="url"], .cm-content[contenteditable="true"]';

/** The handoff that already moved focus, so a page with several panels moves it once. */
let focusedFor: number | null = null;

/**
 * After the launcher or the command menu opens this tool with text, put the
 * caret in the field holding that text, so typing or pasting carries on. Only
 * with a fine pointer: on a phone, focusing a field would pop up the keyboard.
 * Plain navigation is left alone.
 */
export function HandoffFocus() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!window.matchMedia?.("(pointer: fine)").matches) return;
    // The tool reads the handoff in its own mount effect, which runs after this one.
    const timer = setTimeout(() => {
      const at = handoffArrivedAt();
      if (at === null || focusedFor === at) return;
      const active = document.activeElement;
      if (active && active !== document.body && active.id !== "main-content") return;
      const panel = marker.current?.closest("section");
      if (!panel) return;
      const fields = [...panel.querySelectorAll<HTMLElement>(FIELDS)].filter(
        (el) =>
          el.getClientRects().length > 0 &&
          !(el as HTMLInputElement).disabled &&
          !(el as HTMLInputElement).readOnly
      );
      const filled = fields.find((el) =>
        "value" in el ? (el as HTMLInputElement).value !== "" : (el.textContent ?? "") !== ""
      );
      const target = filled ?? fields[0];
      if (!target) return;
      focusedFor = at;
      target.focus({ preventScroll: true });
    }, 80);
    return () => clearTimeout(timer);
  }, []);

  return <span ref={marker} hidden />;
}
