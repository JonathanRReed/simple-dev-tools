"use client";

import { usePathname } from "next/navigation";
import { Search } from "lucide-react";

import BrandMark from "@/components/BrandMark";
import ThemeToggle from "@/components/ThemeToggle";
import { useCommandMenu } from "@/components/CommandMenu";
import { useModKey } from "@/hooks/use-mod-key";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { normalizeHref, siteConfig, toolPages, trustPages } from "@/lib/site";

function activePageTitle(pathname: string): string | null {
  if (!pathname) return null;
  const key = normalizeHref(pathname);
  if (key === "/") return null;
  const all = [...toolPages, ...trustPages];
  const match = all.find((p) => key === normalizeHref(p.href) || key.startsWith(`${normalizeHref(p.href)}/`));
  return match?.title ?? null;
}

export default function AppHeader() {
  const pathname = usePathname();
  const activeTitle = activePageTitle(pathname);
  const { open } = useSidebar();
  const showBrand = pathname === "/" && !open;
  const { setOpen } = useCommandMenu();
  const mod = useModKey();

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-bench/95 px-2 backdrop-blur-md sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
        <SidebarTrigger className="size-9 shrink-0" />
        {showBrand ? (
          <span className="flex min-w-0 items-center gap-2">
            <BrandMark className="size-7" label="" />
            <span className="truncate text-sm font-semibold min-[380px]:font-display min-[380px]:text-lg sm:text-xl">{siteConfig.name}</span>
          </span>
        ) : (
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
            {/* A full document load reapplies the route-specific CSP. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              className="shrink-0 rounded-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              All tools
            </a>
            {activeTitle ? (
              <>
                <span className="text-[var(--line-strong)]" aria-hidden="true">
                  /
                </span>
                <span className="truncate font-semibold text-foreground" aria-current="page">
                  {activeTitle}
                </span>
              </>
            ) : null}
          </nav>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="well inline-flex h-10 items-center gap-2 rounded-md px-2.5 sm:h-9 text-sm text-muted-foreground transition-colors hover:text-foreground sm:w-56"
          aria-keyshortcuts="Meta+K Control+K"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          {/* The visible words are the name; on phones they stay for screen readers only. */}
          <span className="sr-only sm:not-sr-only sm:flex-1 sm:text-left">Search or paste</span>{" "}
          <kbd className="hidden sm:inline-block">{mod === "⌘" ? "⌘K" : "Ctrl K"}</kbd>
        </button>
        <ThemeToggle />
      </div>
    </header>
  );
}
