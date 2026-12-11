"use client";

import { useEffect, useMemo, useState } from "react";
import CodeMirror, { EditorView, type Extension } from "@uiw/react-codemirror";
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { useTheme } from "next-themes";

import { isLightTheme, resolveAppThemeId } from "@/lib/themes";

/**
 * The shared code editor.
 *
 * Replaces `react-simple-code-editor` + Prism, which had no line numbers (both
 * the SQLite and Mermaid tools report line-referenced errors, with no lines on
 * screen to count), no bracket matching, no find/replace, an undo stack that
 * lost externally-set content, and a `dangerouslySetInnerHTML` highlight layer
 * that was an HTML injection sink when its highlighter had not loaded yet.
 *
 * Colours come from the contrast-checked --code-* variables, so highlighting
 * follows every theme and stays covered by theme-contrast.test.ts.
 */

const syntax = HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment], color: "var(--code-comment)", fontStyle: "italic" },
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword], color: "var(--code-keyword)" },
  { tag: [t.string, t.special(t.string), t.regexp], color: "var(--code-string)" },
  { tag: [t.number, t.bool, t.null, t.integer, t.float], color: "var(--code-number)" },
  { tag: [t.operator, t.compareOperator, t.logicOperator, t.arithmeticOperator], color: "var(--code-operator)" },
  { tag: [t.function(t.variableName), t.className, t.definition(t.variableName)], color: "var(--code-function)" },
  { tag: [t.tagName, t.propertyName, t.attributeName, t.typeName], color: "var(--code-tag)" },
  { tag: [t.punctuation, t.separator, t.bracket], color: "var(--code-punctuation)" },
  { tag: [t.invalid], color: "hsl(var(--destructive))" },
]);

/**
 * Mermaid has no CodeMirror grammar. This is a deliberately small tokenizer for
 * the parts that matter — it is still a strict improvement on what it replaces,
 * which pointed Prism's HTML grammar at Mermaid source and produced almost no
 * tokens at all.
 */
const mermaidLanguage = StreamLanguage.define<{ inString: boolean }>({
  startState: () => ({ inString: false }),
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match(/%%.*/)) return "comment";
    if (stream.match(/"(?:[^"\\]|\\.)*"?/)) return "string";
    if (
      stream.match(
        /\b(?:graph|flowchart|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|gitGraph|mindmap|timeline|quadrantChart|requirementDiagram|subgraph|end|participant|actor|note|loop|alt|else|opt|par|and|rect|activate|deactivate|class|click|style|linkStyle|classDef|direction|title|section|dateFormat|axisFormat)\b/
      )
    ) {
      return "keyword";
    }
    if (stream.match(/(?:-{1,3}[->.ox|]+|={1,3}[=>]|:{1,3}|<\|?--|--\|?>)/)) return "operator";
    if (stream.match(/\b\d+(?:\.\d+)?\b/)) return "number";
    if (stream.match(/\b(?:TB|TD|BT|RL|LR)\b/)) return "atom";
    stream.next();
    return null;
  },
});

export type CodeLanguage = "sql" | "mermaid" | "plain";

export interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language?: CodeLanguage;
  /** id applied to the editable element, so an external <Label> can point at it. */
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
  minHeight?: number;
  readOnly?: boolean;
}

export default function CodeEditor({
  value,
  onChange,
  language = "plain",
  id,
  ariaLabel,
  placeholder,
  minHeight = 240,
  readOnly = false,
}: CodeEditorProps) {
  const { theme, resolvedTheme } = useTheme();
  // Under "system", next-themes reports "light" or "dark" rather than a palette
  // id, so map through the same table the theme menu uses.
  const active = resolveAppThemeId(theme, resolvedTheme);
  // CodeMirror needs to know whether the surface is light for its own defaults.
  const isLight = isLightTheme(active);
  const [sqlExtension, setSqlExtension] = useState<Extension | null>(null);

  useEffect(() => {
    if (language !== "sql") return;
    let cancelled = false;
    // Keep the editor usable without syntax highlighting if the chunk is offline.
    void import("@codemirror/lang-sql")
      .then(({ sql, SQLite }) => {
        if (!cancelled) setSqlExtension(sql({ dialect: SQLite }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [language]);

  // Passed as the `theme` prop, not an extension: @uiw/react-codemirror applies
  // its own light theme by default, and an extension does not displace it —
  // which left the editor painting a white background under near-white text at
  // 1.12:1. The prop replaces it outright.
  const editorTheme = useMemo(
    () =>
      EditorView.theme(
        {
          "&": {
            backgroundColor: "transparent",
            color: "hsl(var(--foreground))",
            fontSize: "0.875rem",
          },
          "@media (max-width: 639px)": { "&": { fontSize: "1rem" } },
          ".cm-scroller": { backgroundColor: "transparent", lineHeight: "1.6" },
          ".cm-line": { padding: "0 10px" },
          ".cm-lineNumbers .cm-gutterElement": { minWidth: "2.5em", paddingRight: "0.65em" },
          "&.cm-focused": { outline: "none" },
          ".cm-content": {
            fontFamily: "var(--font-mono)",
            letterSpacing: "-0.012em",
            caretColor: "var(--rp-iris)",
            padding: "12px 0",
          },
          ".cm-gutters": {
            backgroundColor: "transparent",
            color: "var(--code-comment)",
            border: "none",
            borderRight: "1px solid var(--line)",
            fontFamily: "var(--font-mono)",
          },
          ".cm-activeLine": { backgroundColor: "hsl(var(--foreground) / 0.055)" },
          ".cm-activeLineGutter": {
            backgroundColor: "transparent",
            color: "hsl(var(--foreground))",
          },
          ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--rp-iris)" },
          "&.cm-focused .cm-matchingBracket": {
            backgroundColor: "hsl(var(--primary) / 0.25)",
            outline: "1px solid hsl(var(--primary))",
          },
          ".cm-selectionBackground, ::selection": {
            backgroundColor: "hsl(var(--primary) / 0.28)",
          },
          "&.cm-focused .cm-selectionBackground": {
            backgroundColor: "hsl(var(--primary) / 0.35)",
          },
          ".cm-panels": {
            backgroundColor: "hsl(var(--card))",
            color: "hsl(var(--foreground))",
            border: "1px solid var(--line)",
          },
          ".cm-searchMatch": { backgroundColor: "var(--code-number)", color: "hsl(var(--background))" },
          ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "var(--code-operator)" },
          ".cm-placeholder": { color: "hsl(var(--muted-foreground))" },
        },
        { dark: !isLight }
      ),
    [isLight]
  );

  const extensions = useMemo<Extension[]>(() => {
    const attributes: Record<string, string> = {};
    if (id) attributes.id = id;
    if (ariaLabel) attributes["aria-label"] = ariaLabel;
    const list: Extension[] = [
      syntaxHighlighting(syntax),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of(attributes),
    ];
    if (language === "sql" && sqlExtension) list.push(sqlExtension);
    if (language === "mermaid") list.push(mermaidLanguage);
    return list;
  }, [language, sqlExtension, id, ariaLabel]);

  return (
    <CodeMirror
      value={value}
      onChange={onChange}
      extensions={extensions}
      theme={editorTheme}
      readOnly={readOnly}
      placeholder={placeholder}
      minHeight={`${minHeight}px`}
      basicSetup={{
        lineNumbers: true,
        highlightActiveLine: true,
        highlightActiveLineGutter: true,
        bracketMatching: true,
        closeBrackets: true,
        history: true,
        searchKeymap: true,
        foldGutter: false,
        autocompletion: language === "sql",
        // Left off on purpose: binding Tab to indent traps keyboard users in
        // the editor (WCAG 2.1.2). Without it Tab moves focus, and Mod-] /
        // Mod-[ still indent and dedent.
        indentOnInput: true,
      }}
      className="w-full"
    />
  );
}
