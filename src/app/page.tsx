import { HardDrive, UserX, WifiOff } from 'lucide-react';

import JsonLd from '@/components/JsonLd';
import KeyRack from '@/components/home/KeyRack';
import PasteSlot from '@/components/home/PasteSlot';
import { PastedTextProvider } from '@/components/home/PastedText';
import { toolListJsonLd } from '@/lib/structured-data';

/** What makes this different from the ad-covered sites, said once and plainly. */
const PROMISES = [
  { icon: HardDrive, label: 'Runs in your browser' },
  { icon: UserX, label: 'No account' },
  { icon: WifiOff, label: 'Works offline once opened' },
] as const;

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 py-4 sm:py-8">
      <JsonLd data={toolListJsonLd} />
      <PastedTextProvider>
        <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="flex flex-col gap-5">
            <h1 className="font-display text-[2.4rem] text-balance text-foreground sm:text-5xl lg:text-[2.6rem] xl:text-[3.2rem]">
              Developer tools that stay in{' '}
              <span className="relative inline-block whitespace-nowrap">
                your browser.
                {/* A pencil stroke under the promise. Decorative, drawn once. */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 300 14"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute -bottom-[0.14em] left-0 h-[0.2em] w-[94%] overflow-visible text-primary"
                >
                  <path
                    d="M3 9.5C46 4.5 98 3 150 4.6c44 1.3 92 3.6 146 1.2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    pathLength={1}
                    className="hero-stroke"
                  />
                </svg>
              </span>
            </h1>
            <p className="max-w-[34rem] text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Paste a token, a payload, a cron line, or a color. It works out what you have and opens the
              right tool with your text already loaded.
            </p>
            {/* On a phone the paste slot below already says "Runs locally",
                and it is the thing to reach, so the list steps aside there. */}
            <ul className="hidden flex-wrap gap-x-5 gap-y-2 text-sm text-foreground sm:flex" aria-label="How it works">
              {PROMISES.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-2">
                  <Icon className="size-4 text-primary" aria-hidden="true" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
          <PasteSlot />
        </div>
        <KeyRack />
      </PastedTextProvider>
    </div>
  );
}
