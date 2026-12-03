"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { handoffIsInMemory, handoffUrl, type HandoffParams } from "@/lib/handoff";

/**
 * Open a tool, optionally with content handed over (see lib/handoff).
 *
 * Normally this is a full page load, like every other link on the site. When
 * the browser blocks sessionStorage the content can only wait in memory, so
 * the trip is made client-side to keep that memory alive.
 */
export function useOpenTool(): (href: string, params?: HandoffParams) => void {
  const router = useRouter();
  return React.useCallback(
    (href: string, params?: HandoffParams) => {
      const url = params ? handoffUrl(href, params) : href;
      if (params && handoffIsInMemory()) router.push(url);
      else window.location.assign(url);
    },
    [router]
  );
}
