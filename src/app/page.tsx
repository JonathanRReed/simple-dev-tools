import { UserX, WifiOff } from 'lucide-react';

import JsonLd from '@/components/JsonLd';
import KeyRack from '@/components/home/KeyRack';
import PasteSlot from '@/components/home/PasteSlot';
import { PastedTextProvider } from '@/components/home/PastedText';
import { toolListJsonLd } from '@/lib/structured-data';

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 pt-1 sm:gap-8 sm:pt-4 lg:[@media(max-height:820px)]:gap-5 lg:[@media(max-height:820px)]:pt-0">
      <JsonLd data={toolListJsonLd} />
      <PastedTextProvider>
        <div className="grid items-center gap-4 lg:grid-cols-[1fr_1.1fr] lg:gap-10">
          <div className="flex min-w-0 flex-col gap-5">
            <h1 className="font-display text-[clamp(2rem,9vw,3.65rem)] text-balance lg:text-[clamp(2.75rem,4.4vw,3.65rem)]">
              Developer tools in your browser.
            </h1>
            <ul className="hidden flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground sm:flex">
              <li className="flex items-center gap-2">
                <UserX className="size-4 text-primary" aria-hidden="true" />
                No account
              </li>
              <li className="flex items-center gap-2">
                <WifiOff className="size-4 text-primary" aria-hidden="true" />
                Works offline once opened
              </li>
            </ul>
          </div>
          <PasteSlot />
        </div>
        <KeyRack />
      </PastedTextProvider>
    </div>
  );
}
