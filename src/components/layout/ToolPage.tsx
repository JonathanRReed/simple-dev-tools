import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

type ToolPageProps = {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
};

export default function ToolPage({ children, className, contentClassName }: ToolPageProps) {
  return (
    <div className={cn('w-full sm:py-2', className)}>
      <div
        className={cn(
          'w-full max-w-none max-sm:space-y-4',
          contentClassName
        )}
      >
        {children}
      </div>
    </div>
  );
}
