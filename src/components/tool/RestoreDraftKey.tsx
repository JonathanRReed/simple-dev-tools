"use client";

import { useEffect, useRef, useState } from "react";
import { History } from "lucide-react";

import { Button } from "@/components/ui/button";
import { restoreDisplacedDrafts, useDisplacedDraftCount } from "@/hooks/displaced-draft";

/**
 * One keycap on the faceplate, shown only while a share link or a pasted item
 * has replaced work the visitor had saved in this tool. Pressing it puts that
 * work back; the key then gives way to a short note saying so.
 */
export function RestoreDraftKey() {
  const offered = useDisplacedDraftCount();
  const [restored, setRestored] = useState(false);
  const note = useRef<HTMLSpanElement>(null);
  const hadFocus = useRef(false);

  // The key disappears when pressed; keep keyboard focus nearby instead of
  // dropping it to the page.
  useEffect(() => {
    if (restored && hadFocus.current) note.current?.focus({ preventScroll: true });
  }, [restored]);

  if (restored) {
    return (
      <span
        ref={note}
        tabIndex={-1}
        role="status"
        className="text-xs font-medium text-muted-foreground outline-none"
      >
        Earlier draft restored
      </span>
    );
  }
  if (offered === 0) return null;
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      title="Put back what you had saved here before this link or paste replaced it"
      onClick={(event) => {
        hadFocus.current = document.activeElement === event.currentTarget;
        restoreDisplacedDrafts();
        setRestored(true);
      }}
    >
      <History aria-hidden="true" />
      Restore earlier draft
    </Button>
  );
}
