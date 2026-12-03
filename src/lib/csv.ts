import { isRepresentable } from "./exact-number";

/**
 * RFC 4180-ish CSV parsing/serialization, extracted from the JSON Workbench
 * so it can be unit-tested and reused. Handles quoted fields, commas and
 * newlines inside quotes, `""` escaped quotes, and \r\n / \n / \r endings.
 */

type CsvScan = {
  rows: string[][];
  /** True for a row that came from an empty line (no characters, no quotes). */
  blank: boolean[];
  /** Index in the text of a quote that never closed, or -1. */
  openQuote: number;
};

/**
 * Scan CSV text into rows of string cells. A trailing newline does not produce a final empty row,
 * but a quoted empty field (`""`) does, so a record holding one empty value survives.
 * Performance: uses slice ranges for contiguous character runs instead of char-by-char string concatenation.
 */
function scanCsv(text: string): CsvScan {
  const rows: string[][] = [];
  const blank: boolean[] = [];
  let row: string[] = [];
  let field = "";
  let hasEscapedQuotes = false;
  let inQuotes = false;
  let rowQuoted = false;
  let quoteStart = -1;
  let fieldStart = 0;
  let i = 0;
  const n = text.length;

  const pushField = () => {
    if (!hasEscapedQuotes && field === "") {
      row.push(text.slice(fieldStart, i));
    } else {
      if (fieldStart < i) {
        field += text.slice(fieldStart, i);
      }
      row.push(field);
      field = "";
      hasEscapedQuotes = false;
    }
  };

  const pushRow = () => {
    pushField();
    rows.push(row);
    blank.push(!rowQuoted && row.length === 1 && row[0] === "");
    row = [];
    rowQuoted = false;
  };

  while (i < n) {
    const code = text.charCodeAt(i);

    if (inQuotes) {
      if (code === 34 /* " */) {
        if (i + 1 < n && text.charCodeAt(i + 1) === 34) {
          field += text.slice(fieldStart, i) + '"';
          hasEscapedQuotes = true;
          i += 2;
          fieldStart = i;
          continue;
        }
        field += text.slice(fieldStart, i);
        inQuotes = false;
        i += 1;
        fieldStart = i;
        continue;
      }
      i += 1;
      continue;
    }

    if (code === 34 /* " */) {
      field += text.slice(fieldStart, i);
      inQuotes = true;
      rowQuoted = true;
      quoteStart = i;
      i += 1;
      fieldStart = i;
      continue;
    }
    if (code === 44 /* , */) {
      pushField();
      i += 1;
      fieldStart = i;
      continue;
    }
    if (code === 13 /* \r */) {
      // treat \r\n (and a lone \r) as one row terminator
      pushRow();
      if (i + 1 < n && text.charCodeAt(i + 1) === 10) i += 2;
      else i += 1;
      fieldStart = i;
      continue;
    }
    if (code === 10 /* \n */) {
      pushRow();
      i += 1;
      fieldStart = i;
      continue;
    }
    i += 1;
  }

  // flush trailing field/row unless the input ended exactly on a terminator
  if (fieldStart < n || field.length > 0 || row.length > 0 || hasEscapedQuotes || rowQuoted) {
    pushRow();
  }
  return { rows, blank, openQuote: inQuotes ? quoteStart : -1 };
}

/** Parse CSV text into a 2D array of string cells. Lenient: an unclosed quote runs to the end. */
export function parseCsvGrid(text: string): string[][] {
  return scanCsv(text).rows;
}

const NUMERIC_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

/** Marks a numeric-looking cell kept as text because a JS number would change its value. */
const INEXACT = Symbol("inexact");
const ESCAPE_RE = /[",\r\n]/;
const QUOTE_RE = /"/g;

/** Coerce a raw CSV string cell to a JS value: numbers, booleans, null, else string.
 *  A number that JavaScript cannot hold exactly stays a string, so it is never rounded. */
export function coerceCsvValue(raw: string): unknown {
  const value = coerceCell(raw);
  return value === INEXACT ? raw : value;
}

function coerceCell(raw: string): unknown {
  if (raw === "") return "";
  const len = raw.length;
  if (len === 4 || len === 5) {
    const lower = raw.toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
    if (lower === "null") return null;
  }

  // Fast first-character check before regex: JSON numbers start with '0'..'9' or '-'
  const code = raw.charCodeAt(0);
  if ((code >= 48 && code <= 57) || code === 45) {
    if (NUMERIC_RE.test(raw)) {
      const num = Number(raw);
      if (Number.isFinite(num)) {
        // Up to 15 digits with no exponent always round-trips; longer ones are checked.
        // A number whose value a JavaScript number keeps (1e16 included) converts;
        // only one it would change stays text.
        if (len <= 15 && !/[eE]/.test(raw)) return num;
        return isRepresentable(raw) ? num : INEXACT;
      }
    }
  }
  return raw;
}

export type CsvParseResult = { rows: Record<string, unknown>[]; warnings: string[] };

/** Line number (1-based) of a character index, counting \r\n, \n and \r as one break each. */
function lineOf(text: string, index: number): number {
  return text.slice(0, index).split(/\r\n|\r|\n/).length;
}

/** Give each name a unique key, reserving names already in use so a suffix never lands on one. */
function uniqueKeys(names: string[]): { keys: string[]; repeated: string | null } {
  const used = new Set(names);
  const seen = new Set<string>();
  let repeated: string | null = null;
  const keys = names.map((name) => {
    if (!seen.has(name)) {
      seen.add(name);
      return name;
    }
    repeated ??= name;
    let n = 2;
    while (used.has(`${name}_${n}`)) n++;
    const key = `${name}_${n}`;
    used.add(key);
    return key;
  });
  return { keys, repeated };
}

/** Set a key as an own data property, so a column named `__proto__` is kept. */
function setOwn(obj: Record<string, unknown>, key: string, value: unknown) {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
}

/**
 * Parse CSV into objects keyed by the header, and say what had to be adjusted.
 * Throws when a quoted field never closes. Rows wider than the header keep their extra
 * cells under column_N keys, so no cell is dropped.
 */
export function parseCsvWithReport(text: string): CsvParseResult {
  const { rows: grid, blank, openQuote } = scanCsv(text);
  if (openQuote !== -1) {
    throw new Error(`The quote that opens on line ${lineOf(text, openQuote)} never closes. Add the closing quote, or remove the stray one.`);
  }
  if (grid.length === 0) return { rows: [], warnings: [] };
  const header = grid[0];
  const numCols = header.length;
  let width = numCols;
  for (let r = 1; r < grid.length; r++) if (!blank[r] && grid[r].length > width) width = grid[r].length;

  const names: string[] = [];
  for (let c = 0; c < width; c++) names.push((c < numCols && header[c]) || `column_${c + 1}`);
  // Literal header names win; generated column_N names step aside when they collide.
  const literal = header.filter(Boolean);
  const { keys: literalKeys, repeated } = uniqueKeys(literal);
  const used = new Set(literalKeys);
  const keys: string[] = [];
  let li = 0;
  for (let c = 0; c < width; c++) {
    if (c < numCols && header[c]) { keys.push(literalKeys[li++]); continue; }
    let key = names[c];
    let n = 2;
    while (used.has(key)) key = `${names[c]}_${n++}`;
    used.add(key);
    keys.push(key);
  }

  const warnings: string[] = [];
  if (repeated !== null) {
    warnings.push(`The header repeats "${repeated}". Repeated names get a number, like ${repeated}_2, so no column is lost.`);
  }
  let ragged = -1;
  let raggedCount = 0;
  let inexactRow = -1;
  let inexactValue = "";
  let inexactCount = 0;
  const out: Record<string, unknown>[] = [];
  for (let r = 1; r < grid.length; r++) {
    // skip fully blank rows (a stray empty line), but keep a quoted empty record
    if (blank[r]) continue;
    const cells = grid[r];
    if (cells.length !== numCols && ragged === -1) { ragged = r; raggedCount = cells.length; }
    const obj: Record<string, unknown> = {};
    const span = Math.max(numCols, cells.length);
    for (let c = 0; c < span; c++) {
      let value: unknown = "";
      if (c < cells.length) {
        value = coerceCell(cells[c]);
        if (value === INEXACT) {
          if (inexactRow === -1) { inexactRow = r; inexactValue = cells[c]; }
          inexactCount++;
          value = cells[c];
        }
      }
      setOwn(obj, keys[c], value);
    }
    out.push(obj);
  }
  if (ragged !== -1) {
    warnings.push(`Row ${ragged + 1} has ${raggedCount} field${raggedCount === 1 ? "" : "s"} but the header has ${numCols}. Extra fields are kept as column_N and missing ones are left empty. Rows count from the header as row 1.`);
  }
  if (inexactCount > 0) {
    warnings.push(`Kept ${inexactCount === 1 ? "1 number" : `${inexactCount} numbers`} as text because JavaScript would round ${inexactCount === 1 ? "it" : "them"}. The first is ${inexactValue} on row ${inexactRow + 1}.`);
  }
  return { rows: out, warnings };
}

export function parseCsv(text: string): Record<string, unknown>[] {
  return parseCsvWithReport(text).rows;
}

function escapeCsvCell(value: string): string {
  if (ESCAPE_RE.test(value)) {
    return `"${value.replace(QUOTE_RE, '""')}"`;
  }
  return value;
}

/** Render a JS value as a single CSV cell. Objects/arrays are JSON-stringified. */
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Convert an array of objects to CSV. Header = union of keys in first-seen
 * order. Throws a friendly error when the value isn't an array of objects.
 * Performance: pre-formats rows using index loops to avoid nested .map()
 * allocations and array spread copying.
 */
export function toCsv(value: unknown): string {
  if (!Array.isArray(value)) {
    throw new Error("CSV output needs an array of objects at the top level.");
  }
  if (value.length === 0) return "";
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const row of value) {
    if (row === null || typeof row !== "object" || Array.isArray(row)) {
      throw new Error("CSV output needs every item to be an object (not a primitive or array).");
    }
    for (const k of Object.keys(row as Record<string, unknown>)) {
      if (!seen.has(k)) {
        seen.add(k);
        keys.push(k);
      }
    }
  }
  const numKeys = keys.length;
  // With no columns, row[keys[0]] would be row[undefined] and could read an
  // inherited "undefined" property. Emit the empty header plus one blank line per row.
  if (numKeys === 0) return "\n".repeat(value.length);
  const lines: string[] = [keys.map(escapeCsvCell).join(",")];

  for (let i = 0; i < value.length; i++) {
    const row = value[i] as Record<string, unknown>;
    let line = escapeCsvCell(csvCell(row[keys[0]]));
    for (let j = 1; j < numKeys; j++) {
      line += "," + escapeCsvCell(csvCell(row[keys[j]]));
    }
    lines.push(line);
  }
  return lines.join("\n");
}
