/**
 * Display-only tokenizers for syntax color. They split text the app already
 * produced (serialized JSON and YAML, generated request snippets) into runs.
 * They never parse or rewrite values, so the runs always join back to exactly
 * the input, and anything unrecognized falls through as a plain run.
 */
export type TokenKind =
  | "key"
  | "string"
  | "number"
  | "literal"
  | "keyword"
  | "function"
  | "comment"
  | "punctuation"
  | "plain";

export type Token = { kind: TokenKind; text: string };

export type CodeLanguage = "json" | "yaml" | "shell" | "python" | "javascript" | "query";

/** Past this size, coloring costs more than it helps; callers render plain text. */
export const HIGHLIGHT_LIMIT = 200_000;

type Rule = { re: RegExp; kind: TokenKind | ((match: RegExpExecArray) => Token[]) };

function makeTokens(): { out: Token[]; push: (kind: TokenKind, text: string) => void } {
  const out: Token[] = [];
  const push = (kind: TokenKind, text: string) => {
    if (!text) return;
    const prev = out[out.length - 1];
    if (prev && prev.kind === kind) prev.text += text;
    else out.push({ kind, text });
  };
  return { out, push };
}

/** Runs sticky rules left to right; a position no rule claims is one plain character. */
function scan(text: string, rules: Rule[]): Token[] {
  const { out, push } = makeTokens();
  let i = 0;
  outer: while (i < text.length) {
    for (const rule of rules) {
      rule.re.lastIndex = i;
      const m = rule.re.exec(text);
      if (m && m[0].length > 0) {
        if (typeof rule.kind === "function") {
          for (const t of rule.kind(m)) push(t.kind, t.text);
        } else {
          push(rule.kind, m[0]);
        }
        i += m[0].length;
        continue outer;
      }
    }
    push("plain", text[i]);
    i += 1;
  }
  return out;
}

const DQ = String.raw`"(?:[^"\\\n]|\\.)*"`;
const SQ = String.raw`'(?:[^'\\\n]|\\.)*'`;
const NUMBER = String.raw`-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b`;

const JSON_RULES: Rule[] = [
  {
    re: new RegExp(`(${DQ})(\\s*)(:)`, "y"),
    kind: (m) => [
      { kind: "key", text: m[1] },
      { kind: "plain", text: m[2] },
      { kind: "punctuation", text: m[3] },
    ],
  },
  { re: new RegExp(DQ, "y"), kind: "string" },
  { re: new RegExp(NUMBER, "y"), kind: "number" },
  { re: /\b(?:true|false|null)\b/y, kind: "literal" },
  { re: /[{}[\],:]/y, kind: "punctuation" },
  { re: /[A-Za-z_]\w*/y, kind: "plain" },
];

/** YAML as the `yaml` package emits it: one construct per line. */
function tokenizeYaml(text: string): Token[] {
  const { out, push } = makeTokens();
  const lines = text.split(/(\n)/);
  for (const line of lines) {
    if (line === "\n") {
      push("plain", line);
      continue;
    }
    const comment = /^(\s*)(#.*)$/.exec(line);
    if (comment) {
      push("plain", comment[1]);
      push("comment", comment[2]);
      continue;
    }
    let rest = line;
    const lead = /^(\s*)((?:-\s+)*)/.exec(rest)!;
    push("plain", lead[1]);
    push("punctuation", lead[2]);
    rest = rest.slice(lead[0].length);
    const key = new RegExp(`^(${DQ}|${SQ}|[^\\s"'#][^:#\\n]*?)(:)(?=\\s|$)`).exec(rest);
    if (key) {
      push("key", key[1]);
      push("punctuation", key[2]);
      rest = rest.slice(key[0].length);
    }
    const ws = /^\s*/.exec(rest)![0];
    push("plain", ws);
    const value = rest.slice(ws.length);
    if (!value) continue;
    if (/^(?:true|false|null|~)$/.test(value)) push("literal", value);
    else if (new RegExp(`^${NUMBER}$`).test(value) || /^[-+]?\.(?:inf|nan)$/i.test(value)) push("number", value);
    else if (/^[|>][-+]?\d*$/.test(value) || /^[[\]{}]+$/.test(value)) push("punctuation", value);
    else push("string", value);
  }
  return out;
}

const SHELL_RULES: Rule[] = [
  { re: /^curl\b/my, kind: "function" },
  { re: /'[^']*'/y, kind: "string" },
  { re: new RegExp(DQ, "y"), kind: "string" },
  { re: /(?<=\s)--?[A-Za-z][\w-]*/y, kind: "keyword" },
  { re: /\\(?=\n)/y, kind: "punctuation" },
  { re: /\\./y, kind: "plain" },
  { re: /[A-Za-z_][\w.-]*/y, kind: "plain" },
];

function codeRules(keywords: string, literals: string, comment: RegExp): Rule[] {
  return [
    { re: comment, kind: "comment" },
    { re: new RegExp(DQ, "y"), kind: "string" },
    { re: new RegExp(SQ, "y"), kind: "string" },
    { re: /`(?:[^`\\]|\\.)*`/y, kind: "string" },
    { re: new RegExp(`\\b(?:${keywords})\\b`, "y"), kind: "keyword" },
    { re: new RegExp(`\\b(?:${literals})\\b`, "y"), kind: "literal" },
    { re: new RegExp(NUMBER, "y"), kind: "number" },
    { re: /[A-Za-z_$][\w$]*(?=\()/y, kind: "function" },
    { re: /[A-Za-z_$][\w$]*/y, kind: "plain" },
    { re: /=>|[{}()[\],:;.=]/y, kind: "punctuation" },
  ];
}

const PYTHON_RULES = codeRules(
  "import|from|as|def|return|if|else|elif|for|in|with|try|except|raise|lambda|not|and|or|is",
  "True|False|None",
  /#[^\n]*/y
);
const JS_RULES = codeRules(
  "const|let|var|await|async|function|return|if|else|new|import|from|export|try|catch|throw|typeof|of|in",
  "true|false|null|undefined",
  /\/\/[^\n]*/y
);

/**
 * A URL, query string, or form body: the part before `?` is dimmed, then each
 * pair is key, `=`, value, with `&`/`;` separators, percent escapes picked out,
 * and any `#fragment` dimmed again.
 */
function tokenizeQuery(text: string): Token[] {
  const { out, push } = makeTokens();
  const pushPart = (kind: TokenKind, part: string) => {
    for (const piece of part.split(/(%[0-9A-Fa-f]{2}|\+)/)) {
      if (!piece) continue;
      push(/^%[0-9A-Fa-f]{2}$|^\+$/.test(piece) ? "number" : kind, piece);
    }
  };
  let body = text;
  let fragment = "";
  const hash = body.indexOf("#");
  if (hash !== -1) {
    fragment = body.slice(hash);
    body = body.slice(0, hash);
  }
  const q = body.indexOf("?");
  if (q !== -1) {
    push("comment", body.slice(0, q));
    push("punctuation", "?");
    body = body.slice(q + 1);
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(body)) {
    push("comment", body);
    body = "";
  }
  for (const piece of body.split(/([&;\n])/)) {
    if (piece === "&" || piece === ";" || piece === "\n") {
      push("punctuation", piece);
      continue;
    }
    const eq = piece.indexOf("=");
    if (eq === -1) {
      pushPart("key", piece);
    } else {
      pushPart("key", piece.slice(0, eq));
      push("punctuation", "=");
      pushPart("string", piece.slice(eq + 1));
    }
  }
  push("comment", fragment);
  return out;
}

export function tokenize(text: string, language: CodeLanguage): Token[] {
  switch (language) {
    case "json":
      return scan(text, JSON_RULES);
    case "yaml":
      return tokenizeYaml(text);
    case "shell":
      return scan(text, SHELL_RULES);
    case "python":
      return scan(text, PYTHON_RULES);
    case "javascript":
      return scan(text, JS_RULES);
    case "query":
      return tokenizeQuery(text);
  }
}
