/**
 * The JavaScript literal for a pattern and flags. When the pattern compiles, this is
 * the engine's own toString(), which escapes "/" only where needed, so an already
 * escaped pattern such as a\/b is not escaped twice.
 */
export function regexLiteral(pattern: string, flags: string): string {
  try {
    return new RegExp(pattern, flags).toString();
  } catch {
    return `/${pattern.replace(/\//g, "\\/")}/${flags}`;
  }
}
