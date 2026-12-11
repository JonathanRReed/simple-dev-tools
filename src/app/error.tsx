'use client';

import { useEffect } from 'react';
import { Home, RotateCcw } from 'lucide-react';

import PageHeader from '@/components/layout/PageHeader';
import ToolPage from '@/components/layout/ToolPage';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface the error in the console for debugging; nothing is sent anywhere.
    console.error(error);
  }, [error]);

  return (
    <ToolPage contentClassName="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Something went wrong">
        <p>
          Something broke in this tool. Nothing left your browser and your input is still here, so
          you can try again or jump back to all tools.
        </p>
      </PageHeader>

      <div className="well border-destructive/60 p-4">
        <p className="font-mono text-sm text-muted-foreground">
          {error.message || 'Unknown error.'}
          {error.digest ? <span className="block text-xs text-muted-foreground/70">Digest: {error.digest}</span> : null}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => reset()} className="gap-2">
          <RotateCcw className="size-4" aria-hidden="true" />
          Try again
        </Button>
        {/* A full document load reapplies the route-specific CSP. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}>
          <Home className="size-4" aria-hidden="true" />
          Back to all tools
        </a>
      </div>
    </ToolPage>
  );
}
