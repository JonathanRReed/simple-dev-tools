import * as React from "react";

/**
 * One color per JWT part, reused by the decoded panels so the eye can follow
 * a segment from the token to what it decodes to. All three are syntax tokens,
 * which every theme solves for 4.5:1.
 */
const JWT_PART_COLOR = {
  header: "var(--code-function)",
  payload: "var(--code-keyword)",
  signature: "var(--code-string)",
} as const;

const PARTS = ["header", "payload", "signature"] as const;

function splitToken(token: string): string[] | null {
  const parts = token.trim().split(".");
  return parts.length === 3 ? parts : null;
}

/** A small colored dot that keys a panel title to its token segment. */
export function JwtPartDot({ part }: { part: keyof typeof JWT_PART_COLOR }) {
  return (
    <span
      aria-hidden="true"
      className="mr-2 inline-block size-2 rounded-full align-middle"
      style={{ backgroundColor: JWT_PART_COLOR[part] }}
    />
  );
}

/** The token itself with each segment in its part color. Text is unchanged. */
export function JwtToken({ token }: { token: string }) {
  const parts = splitToken(token);
  if (!parts) return <>{token}</>;
  return (
    <>
      {parts.map((segment, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <span style={{ color: "var(--code-punctuation)" }}>.</span> : null}
          <span style={{ color: JWT_PART_COLOR[PARTS[i]] }}>{segment}</span>
        </React.Fragment>
      ))}
    </>
  );
}

/** A legend under the token field: the three parts, their colors and sizes. */
export function JwtAnatomy({ token }: { token: string }) {
  const parts = splitToken(token);
  if (!parts) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Token parts">
      {parts.map((segment, i) => (
        <li key={PARTS[i]} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-2 w-3 rounded-[2px]"
            style={{ backgroundColor: JWT_PART_COLOR[PARTS[i]] }}
          />
          <span className="font-semibold text-foreground capitalize">{PARTS[i]}</span>
          <span className="readout">{segment.length === 0 ? "empty" : `${segment.length} chars`}</span>
        </li>
      ))}
    </ul>
  );
}
