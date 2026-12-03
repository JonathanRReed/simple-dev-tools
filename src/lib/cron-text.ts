import { CronExpressionParser } from "cron-parser";
import cronstrue from "cronstrue";

const OPTIONS = { use24HourTimeFormat: true } as const;
const UNRESTRICTED = new Set(["*", "?"]);

/** Indexes of the day-of-month, month and day-of-week fields for 5, 6 and 7 field expressions. */
function fieldIndexes(parts: string[]): { dom: number; month: number; dow: number } | null {
  if (parts.length === 5) return { dom: 2, month: 3, dow: 4 };
  if (parts.length === 6 || parts.length === 7) return { dom: 3, month: 4, dow: 5 };
  return null;
}

function withFields(parts: string[], replace: Record<number, string>): string {
  return parts.map((p, i) => replace[i] ?? p).join(" ");
}

/**
 * Whether one of the day fields lists every day (every-1 step, 1-31, 0-6). Cron then
 * runs every day, since a day matching either field is enough.
 */
function aDayFieldCoversEveryDay(expr: string): boolean {
  try {
    const { dayOfMonth, dayOfWeek } = CronExpressionParser.parse(expr).fields;
    const monthDays = new Set(dayOfMonth.values.filter((v) => typeof v === "number"));
    const weekDays = new Set(dayOfWeek.values.filter((v) => typeof v === "number").map((v) => Number(v) % 7));
    return monthDays.size === 31 || weekDays.size === 7;
  } catch {
    return false;
  }
}

/**
 * English description of a cron expression. When both day fields are restricted,
 * cron runs on days matching either one, so the description says "or" (cronstrue
 * says "and"), matching the run list.
 */
export function describeCron(expr: string): string {
  const text = cronstrue.toString(expr, OPTIONS);
  const parts = expr.trim().split(/\s+/);
  const idx = fieldIndexes(parts);
  if (!idx) return text;
  const { dom, month, dow } = idx;
  if (UNRESTRICTED.has(parts[dom]) || UNRESTRICTED.has(parts[dow])) return text;
  try {
    if (aDayFieldCoversEveryDay(expr)) return cronstrue.toString(withFields(parts, { [dom]: "*", [dow]: "*" }), OPTIONS);
    // Time + day-of-month + month/year, then the same without the day-of-month clause.
    const withoutDow = cronstrue.toString(withFields(parts, { [dow]: "*" }), OPTIONS);
    const neither = cronstrue.toString(withFields(parts, { [dom]: "*", [dow]: "*" }), OPTIONS);
    const timeOnly = cronstrue.toString(withFields(parts, { [dom]: "*", [month]: "*", [dow]: "*", 6: "*" }), OPTIONS);
    const dowAlone = cronstrue.toString(`0 0 * * ${parts[dow]}`, OPTIONS).replace(/^At 00:00, /, "").replace(/^only /, "");
    if (!withoutDow.startsWith(timeOnly) || !neither.startsWith(timeOnly)) return text.replace(", and on ", ", or on ");
    const tail = neither.slice(timeOnly.length);
    const domAndTail = withoutDow.slice(timeOnly.length);
    if (!domAndTail.endsWith(tail)) return text.replace(", and on ", ", or on ");
    const domClause = domAndTail.slice(0, domAndTail.length - tail.length);
    return `${timeOnly}${domClause}, or ${dowAlone}${tail}`;
  } catch {
    return text;
  }
}
