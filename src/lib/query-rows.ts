/** Pure parsing and building for the Querystring editor. */

export type QueryRow = {
  id: string;
  key: string;
  value: string;
  keyInput: string;
  valueInput: string;
  keyError: boolean;
  valueError: boolean;
  /** Source text of a key or value that has a malformed % escape. It is output as typed. */
  keyRaw: string | null;
  valueRaw: string | null;
  /** False for a key with no "=", which stays valueless on output. */
  hasValue: boolean;
};

export type OutputMode = "query" | "url" | "form";

/** Encode a decoded value for application/x-www-form-urlencoded output. */
export function encodeForm(value: string, spacePlus: boolean): string {
  const encoded = encodeURIComponent(value);
  return spacePlus ? encoded.replace(/%20/g, "+") : encoded;
}

/** Try to decode a raw, encoded cell value back to its decoded form. */
export function tryDecode(raw: string, spacePlus: boolean): { ok: true; value: string } | { ok: false } {
  const prepared = spacePlus ? raw.replace(/\+/g, " ") : raw;
  try {
    return { ok: true, value: decodeURIComponent(prepared) };
  } catch {
    return { ok: false };
  }
}

/**
 * Decode a query/form cell: '+' is a space, then each run of %XX escapes is decoded.
 * A run that is not valid UTF-8, or a % without two hex digits, stays as typed, so one
 * bad escape does not change the rest of the cell. `malformed` says whether that happened.
 */
export function decodeForm(value: string): { text: string; malformed: boolean } {
  const spaced = value.replace(/\+/g, " ");
  try {
    return { text: decodeURIComponent(spaced), malformed: false };
  } catch {
    const text = spaced.replace(/(?:%[0-9A-Fa-f]{2})+/g, (run) => {
      try {
        return decodeURIComponent(run);
      } catch {
        return run;
      }
    });
    return { text, malformed: true };
  }
}

/** Extract the query string and base URL from a pasted query, URL, or form body. */
export function extractQuery(input: string): { base: string; query: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { base: "", query: "" };
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      // Everything before the query and fragment. For mailto: and other schemes
      // without an origin, url.origin is the string "null", so it is not used.
      const base = url.href.split(/[?#]/)[0];
      const query = url.search.startsWith("?") ? url.search.slice(1) : url.search;
      return { base, query };
    } catch {
      // fall through to raw query parsing
    }
  }

  if (trimmed.startsWith("?")) {
    return { base: "", query: trimmed.slice(1) };
  }

  return { base: "", query: trimmed };
}

/** Text shown in a cell's input for the current display mode. */
export function cellInput(decoded: string, raw: string | null, showDecoded: boolean, spacePlus: boolean): string {
  if (showDecoded) return decoded;
  return raw ?? encodeForm(decoded, spacePlus);
}

/** Parse a raw query string into decoded rows, preserving duplicates and order. */
export function parseRows(query: string, showDecoded: boolean, spacePlus: boolean, newId: () => string): QueryRow[] {
  const normalized = query.replace(/\r?\n/g, "&").trim();
  const segments = normalized.split("&").filter((s) => s.length > 0);

  return segments.map((seg) => {
    const eq = seg.indexOf("=");
    const rawKey = eq === -1 ? seg : seg.slice(0, eq);
    const rawValue = eq === -1 ? "" : seg.slice(eq + 1);
    const key = decodeForm(rawKey);
    const value = decodeForm(rawValue);
    const keyRaw = key.malformed ? rawKey : null;
    const valueRaw = value.malformed ? rawValue : null;

    return {
      id: newId(),
      key: key.text,
      value: value.text,
      keyInput: cellInput(key.text, keyRaw, showDecoded, spacePlus),
      valueInput: cellInput(value.text, valueRaw, showDecoded, spacePlus),
      keyError: false,
      valueError: false,
      keyRaw,
      valueRaw,
      hasValue: eq !== -1,
    };
  });
}

/** One key=value pair as output text. Malformed cells go out as typed. */
export function pairText(row: QueryRow, spacePlus: boolean): string {
  const key = row.keyRaw ?? encodeForm(row.key, spacePlus);
  if (!row.hasValue && row.value === "") return key;
  return `${key}=${row.valueRaw ?? encodeForm(row.value, spacePlus)}`;
}

/** Build the re-encoded output from the current rows and options. */
export function buildOutput(rows: QueryRow[], mode: OutputMode, baseUrl: string, spacePlus: boolean): string {
  const pairs = rows.map((row) => pairText(row, spacePlus)).join("&");

  if (!pairs) {
    return "";
  }

  if (mode === "url") {
    const base = baseUrl.trim().replace(/[?#].*$/, "");
    return base ? `${base}?${pairs}` : `?${pairs}`;
  }

  return pairs;
}

/** Index of the first row with a malformed escape, or -1. */
export function firstMalformedRow(rows: QueryRow[]): number {
  return rows.findIndex((row) => row.keyRaw !== null || row.valueRaw !== null);
}
