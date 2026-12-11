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
  let plainStart = -1;
  const flushPlain = (end: number) => {
    if (plainStart !== -1) {
      push("plain", text.slice(plainStart, end));
      plainStart = -1;
    }
  };
  outer: while (i < text.length) {
    for (const rule of rules) {
      rule.re.lastIndex = i;
      const m = rule.re.exec(text);
      if (m && m[0].length > 0) {
        flushPlain(i);
        if (typeof rule.kind === "function") {
          for (const t of rule.kind(m)) push(t.kind, t.text);
        } else {
          push(rule.kind, m[0]);
        }
        i += m[0].length;
        continue outer;
      }
    }
    if (plainStart === -1) plainStart = i;
    i += 1;
  }
  flushPlain(text.length);
  return out;
}

const DQ = String.raw`"(?:[^"\\\n]|\\.)*"`;
const SQ = String.raw`'(?:[^'\\\n]|\\.)*'`;
const NUMBER = String.raw`-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b`;
const NUMBER_STICKY = new RegExp(NUMBER, "y");

function isWs(code: number): boolean {
  return code === 32 || code === 10 || code === 13 || code === 9 || code === 12 || code === 11;
}

function isIdentStart(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isIdentChar(code: number): boolean {
  return isIdentStart(code) || (code >= 48 && code <= 57);
}

/** Fast character-switched JSON tokenizer matching the original JSON_RULES output. */
function tokenizeJson(text: string): Token[] {
  const { out, push } = makeTokens();
  const len = text.length;
  let i = 0;
  let plainStart = -1;
  const flushPlain = (end: number) => {
    if (plainStart !== -1) {
      push("plain", text.slice(plainStart, end));
      plainStart = -1;
    }
  };

  while (i < len) {
    const code = text.charCodeAt(i);

    if (isWs(code)) {
      if (plainStart === -1) plainStart = i;
      i++;
      while (i < len && isWs(text.charCodeAt(i))) i++;
      continue;
    }

    if (code === 34 /* " */) {
      let j = i + 1;
      let closed = false;
      while (j < len) {
        const ch = text.charCodeAt(j);
        if (ch === 10 /* \n */) break;
        if (ch === 92 /* \ */) {
          j += 2;
          continue;
        }
        if (ch === 34 /* " */) {
          closed = true;
          j++;
          break;
        }
        j++;
      }
      if (closed) {
        flushPlain(i);
        let k = j;
        while (k < len && isWs(text.charCodeAt(k))) k++;
        if (k < len && text.charCodeAt(k) === 58 /* : */) {
          push("key", text.slice(i, j));
          if (k > j) push("plain", text.slice(j, k));
          push("punctuation", ":");
          i = k + 1;
        } else {
          push("string", text.slice(i, j));
          i = j;
        }
        continue;
      }
      if (plainStart === -1) plainStart = i;
      i++;
      continue;
    }

    if (
      code === 123 /* { */ ||
      code === 125 /* } */ ||
      code === 91 /* [ */ ||
      code === 93 /* ] */ ||
      code === 44 /* , */ ||
      code === 58 /* : */
    ) {
      flushPlain(i);
      push("punctuation", text[i]);
      i++;
      continue;
    }

    if (code === 45 /* - */ || (code >= 48 && code <= 57)) {
      NUMBER_STICKY.lastIndex = i;
      const m = NUMBER_STICKY.exec(text);
      if (m) {
        flushPlain(i);
        push("number", m[0]);
        i += m[0].length;
        continue;
      }
    }

    if (isIdentStart(code)) {
      let j = i + 1;
      while (j < len && isIdentChar(text.charCodeAt(j))) j++;
      const word = text.slice(i, j);
      if (word === "true" || word === "false" || word === "null") {
        flushPlain(i);
        push("literal", word);
      } else {
        if (plainStart === -1) plainStart = i;
      }
      i = j;
      continue;
    }

    if (plainStart === -1) plainStart = i;
    i++;
  }

  flushPlain(len);
  return out;
}

const YAML_COMMENT_RE = /^(\s*)(#.*)$/;
const YAML_LEAD_RE = /^(\s*)((?:-\s+)*)/;
const YAML_KEY_RE = new RegExp(`^(${DQ}|${SQ}|[^\\s"'#][^:#\\n]*?)(:)(?=\\s|$)`);
const YAML_WS_RE = /^\s*/;
const YAML_LITERAL_RE = /^(?:true|false|null|~)$/;
const YAML_NUMBER_RE = new RegExp(`^${NUMBER}$`);
const YAML_INF_NAN_RE = /^[-+]?\.(?:inf|nan)$/i;
const YAML_PUNCT_RE = /^[|>][-+]?\d*$|^[[\]{}]+$/;

/** YAML as the `yaml` package emits it: one construct per line. */
function tokenizeYaml(text: string): Token[] {
  const { out, push } = makeTokens();
  let start = 0;
  const len = text.length;
  while (start <= len) {
    const nl = text.indexOf("\n", start);
    const end = nl === -1 ? len : nl;
    const line = text.slice(start, end);

    if (line.length > 0) {
      const comment = YAML_COMMENT_RE.exec(line);
      if (comment) {
        push("plain", comment[1]);
        push("comment", comment[2]);
      } else {
        let rest = line;
        const lead = YAML_LEAD_RE.exec(rest)!;
        push("plain", lead[1]);
        push("punctuation", lead[2]);
        rest = rest.slice(lead[0].length);
        const key = YAML_KEY_RE.exec(rest);
        if (key) {
          push("key", key[1]);
          push("punctuation", key[2]);
          rest = rest.slice(key[0].length);
        }
        const ws = YAML_WS_RE.exec(rest)![0];
        push("plain", ws);
        const value = rest.slice(ws.length);
        if (value) {
          if (YAML_LITERAL_RE.test(value)) push("literal", value);
          else if (YAML_NUMBER_RE.test(value) || YAML_INF_NAN_RE.test(value)) push("number", value);
          else if (YAML_PUNCT_RE.test(value)) push("punctuation", value);
          else push("string", value);
        }
      }
    }

    if (nl === -1) break;
    push("plain", "\n");
    start = nl + 1;
  }
  return out;
}

const SHELL_RULES: Rule[] = [
  { re: /\s+/y, kind: "plain" },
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
    { re: /\s+/y, kind: "plain" },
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
      return tokenizeJson(text);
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
