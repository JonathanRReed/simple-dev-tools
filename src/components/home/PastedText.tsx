'use client';

import * as React from 'react';

type PastedText = { text: string; setText: (text: string) => void };

const PastedTextContext = React.createContext<PastedText | null>(null);

/**
 * What is in the home "Paste anything" slot right now, shared with the key
 * rack so the keys for what was recognised can light up. It lives only in
 * memory, like the slot's own state did.
 */
export function PastedTextProvider({ children }: { children: React.ReactNode }) {
  const [text, setText] = React.useState('');
  const value = React.useMemo(() => ({ text, setText }), [text]);
  return <PastedTextContext.Provider value={value}>{children}</PastedTextContext.Provider>;
}

export function usePastedText(): PastedText {
  const context = React.useContext(PastedTextContext);
  if (!context) throw new Error('usePastedText needs a PastedTextProvider');
  return context;
}
