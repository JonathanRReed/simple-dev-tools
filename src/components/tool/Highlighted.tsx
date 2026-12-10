import * as React from "react";

import { HIGHLIGHT_LIMIT, tokenize, type CodeLanguage, type TokenKind } from "@/lib/code-tokens";

/** Each run takes a syntax token, which every theme solves for 4.5:1. */
const COLOR: Record<TokenKind, string | undefined> = {
  key: "var(--code-tag)",
  string: "var(--code-string)",
  number: "var(--code-number)",
  literal: "var(--code-keyword)",
  keyword: "var(--code-keyword)",
  function: "var(--code-function)",
  comment: "var(--code-comment)",
  punctuation: "var(--code-punctuation)",
  plain: undefined,
};

/**
 * Text with syntax color. Rendered as text nodes (never HTML), and the text
 * content is exactly `text`, so copy, find, and screen readers see the same
 * characters as an uncolored readout.
 */
export function Highlighted({
  text,
  language,
  limit = HIGHLIGHT_LIMIT,
}: {
  text: string;
  language: CodeLanguage;
  /** Above this many characters the text renders plain. Fields being typed in pass a lower one. */
  limit?: number;
}) {
  const tokens = React.useMemo(
    () => (text.length > limit ? null : tokenize(text, language)),
    [text, language, limit]
  );
  if (!tokens) return <>{text}</>;
  return (
    <>
      {tokens.map((token, i) => {
        const color = COLOR[token.kind];
        return color ? (
          <span key={i} style={{ color }}>
            {token.text}
          </span>
        ) : (
          <React.Fragment key={i}>{token.text}</React.Fragment>
        );
      })}
    </>
  );
}
