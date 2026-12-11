import * as React from "react";

import { HIGHLIGHT_LIMIT, tokenize, type CodeLanguage, type TokenKind } from "@/lib/code-tokens";

/** Each run takes a syntax token, which every theme solves for 4.5:1. */
const STYLE: Record<TokenKind, React.CSSProperties | undefined> = {
  key: { color: "var(--code-tag)" },
  string: { color: "var(--code-string)" },
  number: { color: "var(--code-number)" },
  literal: { color: "var(--code-keyword)" },
  keyword: { color: "var(--code-keyword)" },
  function: { color: "var(--code-function)" },
  comment: { color: "var(--code-comment)" },
  punctuation: { color: "var(--code-punctuation)" },
  plain: undefined,
};

/**
 * Text with syntax color. Rendered as text nodes (never HTML), and the text
 * content is exactly `text`, so copy, find, and screen readers see the same
 * characters as an uncolored readout.
 */
export const Highlighted = React.memo(function Highlighted({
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
        const style = STYLE[token.kind];
        return style ? (
          <span key={i} style={style}>
            {token.text}
          </span>
        ) : (
          <React.Fragment key={i}>{token.text}</React.Fragment>
        );
      })}
    </>
  );
});
