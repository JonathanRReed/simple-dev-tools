'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Clock, LayoutGrid, Pin, PinOff } from 'lucide-react';

import {
  Sidebar as PrimitiveSidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  useSidebar,
} from '@/components/ui/sidebar';
import BrandMark from '@/components/BrandMark';
import { getToolIcon, hueTextClass } from '@/components/ToolIcon';
import { useQuickTools, useRecentTools } from '@/hooks/use-recent-tools';
import { getToolPage, normalizeHref, siteConfig, toolGroups, type ToolMeta } from '@/lib/site';
import { cn } from '@/lib/utils';

export function AppSidebarProvider({ children }: { children: React.ReactNode }) {
  // The launcher already lists every tool. Keep navigation one click away.
  const pathname = usePathname();
  return <SidebarProvider defaultOpen={pathname !== '/'}>{children}</SidebarProvider>;
}

const rowClass = cn(
  'h-11 rounded-md text-sm font-medium text-sidebar-foreground/85 md:h-8 transition-colors',
  'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
  'data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground'
);

const groupLabelClass = 'ui-label h-6 px-2 text-xs';

function ActiveBar() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-primary group-data-[collapsible=icon]:hidden"
    />
  );
}

export default function AppSidebar() {
  const pathname = usePathname();
  const { isMobile, open, setOpenMobile } = useSidebar();
  const { togglePin, isPinned } = useRecentTools();
  const { pinnedTools, recentTools } = useQuickTools();

  // Close the offcanvas sidebar after navigating on mobile so the destination
  // page isn't left hidden under the overlay.
  useEffect(() => {
    if (isMobile) setOpenMobile(false);
  }, [pathname, isMobile, setOpenMobile]);

  const isActive = (href: string) => {
    if (!pathname) return false;
    const h = normalizeHref(href);
    const p = normalizeHref(pathname);
    if (h === '/') return p === '/';
    return p === h || p.startsWith(`${h}/`);
  };

  // Pinned and Recent are shortcuts. The current page is marked once, in its
  // own family, so the sidebar never shows two "you are here" rows.
  const renderRow = (tool: ToolMeta, { pinnable, shortcut = false }: { pinnable: boolean; shortcut?: boolean }) => {
    const Icon = getToolIcon(tool.icon);
    const active = !shortcut && isActive(tool.href);
    const pinnedNow = isPinned(tool.href);
    return (
      <SidebarMenuItem key={tool.href}>
        {active ? <ActiveBar /> : null}
        <SidebarMenuButton
          href={tool.href}
          isActive={active}
          tooltip={tool.title}
          aria-current={active ? 'page' : undefined}
          className={cn(
            rowClass,
            'flex items-center gap-2.5 group-data-[collapsible=icon]:size-full group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0'
          )}
        >
          <Icon className={cn('size-4', hueTextClass(tool.hue))} />
          <span className="group-data-[collapsible=icon]:sr-only">{tool.title}</span>
        </SidebarMenuButton>
        {pinnable ? (
          <SidebarMenuAction
            onClick={() => togglePin(tool.href)}
            aria-label={pinnedNow ? `Unpin ${tool.title}` : `Pin ${tool.title}`}
            title={pinnedNow ? 'Unpin' : 'Pin'}
            className={cn(
              'text-sidebar-foreground/75 group-data-[collapsible=icon]:hidden',
              !pinnedNow &&
                'opacity-0 focus-visible:opacity-100 group-hover/menu-item:opacity-100 max-md:opacity-100'
            )}
          >
            {pinnedNow ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
          </SidebarMenuAction>
        ) : null}
      </SidebarMenuItem>
    );
  };

  const homeActive = isActive('/');
  if (homeActive && !isMobile && !open) return null;
  // Recent lists where you have been, so the page you are on is left out.
  const otherRecentTools = recentTools.filter((tool) => !isActive(tool.href));

  return (
    <PrimitiveSidebar collapsible="icon" className="border-sidebar-border bg-sidebar text-sidebar-foreground">
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-3 py-0 group-data-[collapsible=icon]:px-0">
        {/* A full document load reapplies the route-specific CSP. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/"
          aria-label={siteConfig.name}
          className="flex min-w-0 items-center gap-2.5 rounded-md group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:gap-0"
        >
          <BrandMark className="size-7" label="" />
          <span className="truncate font-display text-lg group-data-[collapsible=icon]:hidden">
            {siteConfig.shortName}
          </span>
        </a>
      </SidebarHeader>

      <SidebarContent className="px-2 group-data-[collapsible=icon]:px-1">
        <div className="h-full min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-1 group-data-[collapsible=icon]:pr-0">
          <SidebarGroup className="pb-0 pt-3 group-data-[collapsible=icon]:px-1">
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  {homeActive ? <ActiveBar /> : null}
                  <SidebarMenuButton
                    href="/"
                    isActive={homeActive}
                    tooltip="All tools"
                    aria-current={homeActive ? 'page' : undefined}
                    className={cn(
                      rowClass,
                      'flex items-center gap-2.5 group-data-[collapsible=icon]:size-full group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0'
                    )}
                  >
                    <LayoutGrid className="size-4" />
                    <span className="group-data-[collapsible=icon]:sr-only">All tools</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          {pinnedTools.length > 0 ? (
            <SidebarGroup className="pb-0 group-data-[collapsible=icon]:hidden">
              <SidebarGroupLabel className={groupLabelClass}>
                <Pin className="mr-1.5 !size-3" aria-hidden="true" /> Pinned
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>{pinnedTools.map((tool) => renderRow(tool, { pinnable: false, shortcut: true }))}</SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ) : null}

          {otherRecentTools.length > 0 ? (
            <SidebarGroup className="pb-0 group-data-[collapsible=icon]:hidden">
              <SidebarGroupLabel className={groupLabelClass}>
                <Clock className="mr-1.5 !size-3" aria-hidden="true" /> Recent
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>{otherRecentTools.map((tool) => renderRow(tool, { pinnable: false, shortcut: true }))}</SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ) : null}

          {toolGroups.map((group) => (
            <SidebarGroup key={group.title} className="pb-0 group-data-[collapsible=icon]:px-1 group-data-[collapsible=icon]:py-1">
              <SidebarGroupLabel className={groupLabelClass}>{group.title}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.tools.map((entry) => {
                    const tool = getToolPage(entry.href);
                    return tool ? renderRow(tool, { pinnable: true }) : null;
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
          <div className="h-3" />
        </div>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border px-4 py-3 group-data-[collapsible=icon]:hidden">
        <a
          href={siteConfig.provider.url}
          target="_blank"
          rel="noopener noreferrer"
          className="group/by inline-flex items-center gap-1 rounded-sm text-xs text-sidebar-foreground/70 transition-colors hover:text-sidebar-foreground"
        >
          <span>
            Built by <span className="font-semibold">{siteConfig.provider.name}</span>
          </span>
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </a>
      </SidebarFooter>
    </PrimitiveSidebar>
  );
}
