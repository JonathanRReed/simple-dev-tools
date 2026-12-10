import { describe, expect, test } from "bun:test";

import { generateSnippets } from "@/lib/api-snippet";
import { tokenize, type CodeLanguage } from "@/lib/code-tokens";

const join = (text: string, language: CodeLanguage) => tokenize(text, language).map((t) => t.text).join("");
const runs = (text: string, language: CodeLanguage, kind: string) =>
  tokenize(text, language).filter((t) => t.kind === kind).map((t) => t.text);

describe("tokenize round-trips every character", () => {
  const snippets = generateSnippets(
    "https://api.example.com/v1/users?x=1#frag",
    "POST",
    '{"name":"Ada","n":3}',
    [{ key: "X-Id", value: "it's" }] as never,
    "tok",
    [] as never
  );
  if (!snippets.ok) throw new Error(snippets.error);
  const cases: [CodeLanguage, string][] = [
    ["json", '{\n  "a": 1,\n  "b": [true, null, "x"]\n}'],
    ["json", '{"big": 12345678901234567890123, "exact": 0.1000000000000000055511151231257827}'],
    ["json", 'not json at all: {"half": '],
    ["yaml", 'team: Platform\nmembers:\n  - name: "Ada: Lovelace"\n    active: true\n  - 3\n# note\nblock: |-\n  text\n'],
    ["shell", snippets.snippets.curl],
    ["python", snippets.snippets.python],
    ["javascript", snippets.snippets.js],
    ["javascript", "unterminated \"string"],
    ["python", ""],
    ["query", "https://x.test/a/b?q=hello%20world&tag=a+b;flag&=v#top"],
    ["query", "a=1&b=2\nc=%ZZ"],
    ["query", "https://x.test/no-query"],
  ];
  for (const [language, text] of cases) {
    test(`${language}: ${JSON.stringify(text.slice(0, 30))}`, () => {
      expect(join(text, language)).toBe(text);
    });
  }
});

describe("token kinds", () => {
  test("JSON tells keys from string values", () => {
    const text = '{"sub": "1234", "admin": false, "n": -1.5e3, "k" : 1}';
    expect(runs(text, "json", "key")).toEqual(['"sub"', '"admin"', '"n"', '"k"']);
    expect(runs(text, "json", "string")).toEqual(['"1234"']);
    expect(runs(text, "json", "literal")).toEqual(["false"]);
    expect(runs(text, "json", "number")).toEqual(["-1.5e3", "1"]);
  });

  test("YAML keys, scalars, and a quoted key containing a colon", () => {
    const text = 'name: Ada\n"a: b": 3\nok: true\n- item';
    expect(runs(text, "yaml", "key")).toEqual(["name", '"a: b"', "ok"]);
    expect(runs(text, "yaml", "number")).toEqual(["3"]);
    expect(runs(text, "yaml", "literal")).toEqual(["true"]);
    expect(runs(text, "yaml", "string")).toEqual(["Ada", "item"]);
  });

  test("query pairs, separators, escapes, and fragment", () => {
    const text = "https://x.test/p?q=a%20b&n=1#top";
    expect(runs(text, "query", "key")).toEqual(["q", "n"]);
    expect(runs(text, "query", "string")).toEqual(["a", "b", "1"]);
    expect(runs(text, "query", "number")).toEqual(["%20"]);
    expect(runs(text, "query", "comment")).toEqual(["https://x.test/p", "#top"]);
  });

  test("a # inside a quoted URL is not a comment", () => {
    expect(runs('url = "https://x.test/#a"', "python", "comment")).toEqual([]);
    expect(runs("curl 'https://x.test/#a' -H 'A: b'", "shell", "keyword")).toEqual(["-H"]);
  });
});
