import './globals.css';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';

import AppHeader from '@/components/AppHeader';
import { CommandMenuProvider } from '@/components/CommandMenu';
import Footer from '@/components/Footer';
import JsonLd from '@/components/JsonLd';
import AppSidebar, { AppSidebarProvider } from '@/components/Sidebar';
import { BackToTop } from '@/components/layout/BackToTop';
import {
  NavigationProgressBar,
  NavigationProgressProvider,
} from '@/components/layout/NavigationProgress';
import { LinkWarmer } from '@/components/layout/LinkWarmer';
import { RouteFocus } from '@/components/layout/RouteFocus';
import { ThemeProvider } from '@/components/theme-provider';
import { RecentToolsProvider } from '@/hooks/use-recent-tools';
import ServiceWorkerRegistration from '@/components/ServiceWorkerRegistration';
import { SidebarInset } from '@/components/ui/sidebar';
import { siteConfig } from '@/lib/site';
import { siteOpenGraph, siteTwitter } from '@/lib/social';
import { siteJsonLd } from '@/lib/structured-data';

// Self-hosted (vendored) fonts — no build-time network fetch, so the static
// export builds reliably in any CI sandbox (e.g. Cloudflare Pages) and the
// fonts are served same-origin (satisfies the strict font-src 'self' CSP).
// globals.css maps these variables onto --font-sans, --font-mono and the
// `font-display` utility. See src/app/fonts/README.md for where each came from.
const fontArchivo = localFont({
  src: './fonts/archivo-latin-variable.woff2',
  variable: '--font-archivo',
  display: 'swap',
  weight: '100 900',
});

// Headings use one static cut (expanded width, weight 800) rather than the
// two-axis variable file, which is six times the size. Only the non-default
// themes use it, so it is fetched when one of them renders a heading rather
// than preloaded on every first visit.
const fontArchivoDisplay = localFont({
  src: './fonts/archivo-display-latin-800.woff2',
  variable: '--font-archivo-display',
  display: 'swap',
  weight: '800',
  preload: false,
});

// The serif display voice of the Clay and Kiln themes (the defaults). One
// static weight, subset to the characters headings use (see fonts/README.md).
// `optional`: it is preloaded and nearly always arrives before first paint; on
// a slow first visit the metric-matched fallback stays for that page instead
// of swapping late, which would shift the layout and re-time the LCP.
const fontNewsreader = localFont({
  src: './fonts/newsreader-latin-500.woff2',
  variable: '--font-newsreader',
  display: 'optional',
  weight: '500',
  fallback: ['Georgia', 'Times New Roman', 'serif'],
  adjustFontFallback: 'Times New Roman',
});

// The default metric-adjusted fallback is a proportional face, which would
// reflow every digest and table when the real font arrives. Fall back to the
// system monospace instead, so only the letterforms change.
const fontAtkinsonMono = localFont({
  src: './fonts/atkinson-hyperlegible-mono-latin-variable.woff2',
  variable: '--font-atkinson-mono',
  display: 'swap',
  weight: '200 800',
  adjustFontFallback: false,
  fallback: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} | Developer tools by ${siteConfig.author.name}`,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  keywords: [...siteConfig.keywords],
  authors: [{ name: siteConfig.author.name, url: siteConfig.author.url }],
  creator: siteConfig.author.name,
  publisher: siteConfig.provider.name,
  alternates: {
    canonical: '/',
  },
  openGraph: { ...siteOpenGraph, url: '/' },
  twitter: siteTwitter,
  icons: {
    icon: [
      { url: '/simple_dev_tools_logo_assets/favicon.ico', sizes: 'any' },
      { url: '/simple_dev_tools_logo_assets/icon.svg', type: 'image/svg+xml' },
      { url: '/simple_dev_tools_logo_assets/favicon-32x32.png', type: 'image/png', sizes: '32x32' },
      { url: '/simple_dev_tools_logo_assets/favicon-16x16.png', type: 'image/png', sizes: '16x16' },
    ],
    apple: [{ url: '/simple_dev_tools_logo_assets/apple-touch-icon.png', type: 'image/png', sizes: '180x180' }],
    shortcut: '/simple_dev_tools_logo_assets/favicon.ico',
  },
  manifest: '/simple_dev_tools_logo_assets/site.webmanifest',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Matches the default dark and light benches (Kiln and Clay).
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#1a1918' },
    { media: '(prefers-color-scheme: light)', color: '#f0eee6' },
  ],
  colorScheme: 'dark light',
};

// Cross-document view transitions are opted into from here instead of from the
// stylesheet, because the opt-in has to be conditional. A page that was loaded
// before the service worker took control (a first visit) has its next
// navigation's transition aborted by Chromium, which reports an uncaught
// InvalidStateError that page code cannot intercept. A page loaded under the
// worker never does. So only those pages opt in: a first visit navigates
// without the cross-fade, and everything after it gets one. It runs in <head>
// so the rule exists before the incoming page first renders.
const viewTransitionOptIn =
  "if(navigator.serviceWorker&&navigator.serviceWorker.controller){var s=document.createElement('style');" +
  "s.textContent='@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}';" +
  "document.head.appendChild(s)}";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${fontArchivo.variable} ${fontArchivoDisplay.variable} ${fontNewsreader.variable} ${fontAtkinsonMono.variable}`}
    >
      <head>
        <JsonLd data={siteJsonLd} />
        <script dangerouslySetInnerHTML={{ __html: viewTransitionOptIn }} />
      </head>
      <body className="bg-background text-foreground font-sans antialiased">
        <ServiceWorkerRegistration />
        <ThemeProvider>
          <NavigationProgressProvider>
            <NavigationProgressBar />
            <RecentToolsProvider>
              <AppSidebarProvider>
                <CommandMenuProvider>
                  <a
                    href="#main-content"
                    className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:border focus:border-input focus:bg-popover focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-foreground focus:shadow-pop"
                  >
                    Skip to content
                  </a>
                  <div className="bench flex w-full min-w-0">
                    <AppSidebar />
                    <SidebarInset id="main-content" tabIndex={-1} className="flex min-w-0 flex-1 flex-col bg-transparent">
                      <AppHeader />
                      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
                        <div className="flex-1 px-4 py-5 sm:px-6 lg:px-8">{children}</div>
                        <Footer />
                      </div>
                      <RouteFocus />
                      <LinkWarmer />
                      <BackToTop />
                    </SidebarInset>
                  </div>
                </CommandMenuProvider>
              </AppSidebarProvider>
            </RecentToolsProvider>
          </NavigationProgressProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
