import type { SqliteLimit, SqliteResultSet } from "./sqlite-executor";

/** Encode bytes as base64 so BLOBs export round-trippably instead of being dropped. */
function blobToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return typeof btoa === "function" ? btoa(binary) : "";
}

/** Plain-text version of a cell, used for CSV export. BLOBs export as a base64 string. */
export function cellToText(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Uint8Array) return blobToBase64(cell);
  if (typeof cell === "bigint") return cell.toString();
  return String(cell);
}

/** JSON text for one cell. A 64-bit integer is written as its exact decimal digits. */
function cellToJsonText(cell: unknown): string {
  if (cell === null || cell === undefined) return "null";
  if (cell instanceof Uint8Array) return JSON.stringify(blobToBase64(cell));
  if (typeof cell === "bigint") return cell.toString();
  return JSON.stringify(cell) ?? "null";
}

function escapeCsv(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function resultsToCsv(results: SqliteResultSet[]): string {
  return results
    .map((r) => {
      const header = r.columns.map(escapeCsv).join(",");
      const rows = r.values.map((row) => row.map((c) => escapeCsv(cellToText(c))).join(","));
      return [header, ...rows].join("\n");
    })
    .join("\n\n");
}

/** Disambiguate duplicate column names (e.g. SELECT * across a join) so that
 *  building row objects never drops a column's value. Names already in the
 *  result are reserved, so a suffix never lands on another real column. */
export function dedupeColumns(columns: string[]): string[] {
  const used = new Set(columns);
  const seen = new Set<string>();
  return columns.map((col) => {
    if (!seen.has(col)) {
      seen.add(col);
      return col;
    }
    let n = 2;
    while (used.has(`${col}_${n}`)) n++;
    const name = `${col}_${n}`;
    used.add(name);
    return name;
  });
}

/** Same layout as JSON.stringify(value, null, 2), written by hand so every
 *  column is an own key (even `__proto__`) and big integers stay exact. */
function rowsToJson(keys: string[], values: unknown[][], indent: string): string {
  if (values.length === 0) return "[]";
  const inner = `${indent}  `;
  const field = `${inner}  `;
  const rows = values.map((row) => {
    if (keys.length === 0) return `${inner}{}`;
    const fields = keys.map((key, i) => `${field}${JSON.stringify(key)}: ${cellToJsonText(row[i])}`);
    return `${inner}{\n${fields.join(",\n")}\n${inner}}`;
  });
  return `[\n${rows.join(",\n")}\n${indent}]`;
}

export function resultsToJson(results: SqliteResultSet[]): string {
  // Flatten when there's a single result set for a cleaner export.
  if (results.length === 1) return rowsToJson(dedupeColumns(results[0].columns), results[0].values, "");
  if (results.length === 0) return "[]";
  const sets = results.map((r) => `  ${rowsToJson(dedupeColumns(r.columns), r.values, "  ")}`);
  return `[\n${sets.join(",\n")}\n]`;
}

/** Warning shown when the worker stopped a run early. */
export function sqliteLimitMessage(limit: SqliteLimit | undefined): string {
  if (limit === "results") return "Stopped at the 20 result set limit. The statements after that didn't run.";
  if (limit === "bytes") return "Stopped at the 4 MB result limit. Only the rows shown here get exported, and the statements after this one didn't run.";
  return "Stopped at the 10,000 row limit. Only the rows shown here get exported, and the statements after this one didn't run.";
}
