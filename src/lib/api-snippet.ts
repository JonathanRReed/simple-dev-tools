/** Pure snippet generation for the API Snippet Generator (cURL, Python requests, JS fetch). */

export type HeaderRow = { id: string; key: string; value: string };

export type ParamRow = { id: string; key: string; value: string };

export type SnippetSet = {
  curl: string;
  python: string;
  js: string;
};

export type GenerateResult =
  | {
      ok: true;
      snippets: SnippetSet;
      bodyOmitted: boolean;
      droppedHeaderRows: number;
      /** Things about the headers the snippets could not carry as typed. */
      notes: string[];
    }
  | { ok: false; error: string };

/** Whether the HTTP method permits a request body. */
function methodAllowsBody(method: string): boolean {
  return method !== "GET" && method !== "HEAD";
}

/**
 * Append non-blank, encoded query-param pairs to the URL. Pairs without a key
 * are skipped. Any "#fragment" is split off before appending so params land in
 * the query string (not the fragment) and is re-appended afterward. Values are
 * encoded but NOT trimmed, so intentional whitespace survives.
 */
function buildEffectiveUrl(url: string, params: ParamRow[]): string {
  const pairs: string[] = [];
  for (const row of params) {
    const key = row.key.trim();
    if (!key) continue;
    pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(row.value)}`);
  }
  if (!pairs.length) return url;

  // Split off any fragment so new params go into the query string, never the
  // fragment (which the server never sees).
  const hashIndex = url.indexOf("#");
  const base = hashIndex === -1 ? url : url.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? "" : url.slice(hashIndex);

  // Strip a dangling "?"/"&" so we never emit "?&" or "&&".
  const trimmedBase = base.replace(/[?&]$/, "");
  const separator = trimmedBase.includes("?") ? "&" : "?";

  return `${trimmedBase}${separator}${pairs.join("&")}${fragment}`;
}

/** Escape a single-quoted shell string: close, escaped literal quote, reopen. */
function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

/** Build the effective header map from custom rows + auth + body defaults. */
function buildHeaderEntries(
  headers: HeaderRow[],
  authToken: string,
  hasBody: boolean
): { entries: Array<[string, string]>; droppedRows: number; notes: string[] } {
  const entries: Array<[string, string]> = [];
  const seen = new Set<string>();
  const repeated = new Set<string>();
  const notes: string[] = [];
  let droppedRows = 0;

  for (const row of headers) {
    const key = row.key.trim();
    if (!key) {
      // A blank/whitespace key with a real value is dropped; surface this.
      if (row.value.trim()) droppedRows += 1;
      continue;
    }
    const lower = key.toLowerCase();
    if (seen.has(lower)) {
      if (!repeated.has(lower)) {
        repeated.add(lower);
        const first = entries.find(([k]) => k.toLowerCase() === lower)?.[0] ?? key;
        notes.push(`${first} appears more than once. Only the first row is used, since requests and fetch keep one value per header name.`);
      }
      continue;
    }
    seen.add(lower);
    entries.push([key, row.value]);
    // fetch throws and requests' http.client refuses header values outside Latin-1.
    if (/[\u0100-\uffff]/.test(row.value)) {
      notes.push(`${key} has characters outside Latin-1, and fetch and requests refuse to send those in a header. Percent-encode the value or keep it to plain ASCII.`);
    }
  }

  if (authToken.trim() && !seen.has("authorization")) {
    seen.add("authorization");
    entries.push(["Authorization", `Bearer ${authToken.trim()}`]);
  }

  if (hasBody && !seen.has("content-type")) {
    seen.add("content-type");
    entries.push(["Content-Type", "application/json"]);
  }

  return { entries, droppedRows, notes };
}

function indentPython(obj: Record<string, string>): string {
  const lines = Object.entries(obj).map(
    ([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`
  );
  return lines.length ? `{\n${lines.join("\n")}\n}` : "{}";
}

function jsObjectLiteral(entries: Array<[string, string]>): string {
  if (!entries.length) return "{}";
  // A literal "__proto__": key would set the object's prototype instead of a
  // header, so that one name is written as a computed key.
  const lines = entries.map(
    ([k, v]) => `    ${k === "__proto__" ? `[${JSON.stringify(k)}]` : JSON.stringify(k)}: ${JSON.stringify(v)},`
  );
  return `{\n${lines.join("\n")}\n  }`;
}

export function generateSnippets(
  url: string,
  method: string,
  body: string,
  headers: HeaderRow[],
  authToken: string,
  params: ParamRow[]
): GenerateResult {
  // Trim once so a pasted URL with surrounding whitespace doesn't leak into
  // any of the three emitted snippets.
  const cleanUrl = url.trim();

  // Merge query params once so curl, python, and js all encode the same URL.
  // When it parses, use the URL as new URL() serializes it, so spaces and
  // non-ASCII are percent-encoded (curl sends the text as is).
  const mergedUrl = buildEffectiveUrl(cleanUrl, params);
  let effectiveUrl = mergedUrl;
  try {
    effectiveUrl = new URL(mergedUrl).href;
  } catch {
    /* not an absolute URL: leave it as typed */
  }

  const trimmedBody = body.trim();
  let hasBodyInput = false;

  if (trimmedBody) {
    try {
      // Validate what is sent. trim() also strips spaces JSON does not allow,
      // such as U+00A0, so it only decides whether the field is empty.
      JSON.parse(body);
      hasBodyInput = true;
    } catch {
      return {
        ok: false,
        error: "Request body is not valid JSON. Fix the JSON to generate snippets.",
      };
    }
  }

  // GET/HEAD cannot carry a body, so gate inclusion by method for ALL targets
  // (curl, python, js) so they emit the same request. A body typed for such a
  // method is dropped, and the auto Content-Type header is suppressed with it.
  const includeBody = hasBodyInput && methodAllowsBody(method);
  const bodyOmitted = hasBodyInput && !includeBody;

  // Preserve the original JSON bytes, outer whitespace included; parsing and
  // re-stringifying rounds large numbers. Trimming only decides emptiness.
  const canonicalJson = includeBody ? body : "";

  const { entries: headerEntries, droppedRows: droppedHeaderRows, notes } =
    buildHeaderEntries(headers, authToken, includeBody);
  const headerObj: Record<string, string> = Object.fromEntries(headerEntries);

  const methodLower = method.toLowerCase();

  // ---- curl ----
  // --globoff keeps [] and {} in the URL literal instead of a curl URL range.
  const curlParts = [`curl --globoff -X ${method} ${shellSingleQuote(effectiveUrl)}`];
  for (const [k, v] of headerEntries) {
    // curl drops a header written "Name:" with nothing after it; "Name;" sends it empty.
    curlParts.push(`  -H ${shellSingleQuote(/^[ \t]*$/.test(v) ? `${k};` : `${k}: ${v}`)}`);
  }
  if (includeBody) {
    curlParts.push(`  -d ${shellSingleQuote(canonicalJson)}`);
  }
  const curl = curlParts.join(" \\\n");

  // ---- python ----
  const pyLines = ["import requests", "", `url = ${JSON.stringify(effectiveUrl)}`];
  pyLines.push(`headers = ${indentPython(headerObj)}`);
  if (includeBody) {
    // JSON.stringify produces a double-quoted string literal whose escaping is
    // also valid Python, so this round-trips any content (incl. quotes/newlines)
    // without the delimiter-collision a raw triple-quoted string can hit.
    pyLines.push(`payload = ${JSON.stringify(canonicalJson)}`);
    pyLines.push(
      `response = requests.${methodLower}(url, data=payload.encode("utf-8"), headers=headers)`
    );
  } else {
    pyLines.push(`response = requests.${methodLower}(url, headers=headers)`);
  }
  pyLines.push("print(response.text)");
  const python = pyLines.join("\n");

  // ---- js fetch ----
  // fetch() throws if a body is supplied with GET/HEAD; the same method gate
  // (includeBody) keeps all three targets consistent.
  const jsLines = [`fetch(${JSON.stringify(effectiveUrl)}, {`, `  method: ${JSON.stringify(method)},`];
  if (headerEntries.length) {
    jsLines.push(`  headers: ${jsObjectLiteral(headerEntries)},`);
  }
  if (includeBody) {
    jsLines.push(`  body: ${JSON.stringify(canonicalJson)},`);
  } else if (bodyOmitted) {
    jsLines.push(`  // body omitted: ${method} requests cannot carry a body`);
  }
  jsLines.push("})");
  jsLines.push("  .then((res) => res.json())");
  jsLines.push("  .then(console.log);");
  const js = jsLines.join("\n");

  return {
    ok: true,
    snippets: { curl, python, js },
    bodyOmitted,
    droppedHeaderRows,
    notes,
  };
}

