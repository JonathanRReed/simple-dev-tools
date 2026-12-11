import { CronExpressionParser } from "cron-parser";
import { describeCron } from "@/lib/cron-text";

export type CronEvaluation =
  | { ok: true; text: string; runs: string[]; localRuns: string[] }
  | { ok: false; error: string };

/**
 * Evaluate a cron expression using both cronstrue (human description) and
 * cron-parser (next 5 UTC + local occurrences). Bundled separately so the
 * IDs tab does not pay for the cron parser libraries until Cron is opened
 * (or warmed on idle for offline use).
 */
export function evaluateCron(cron: string): CronEvaluation {
  let descOk = false;
  let descText = "";
  let descError = "";
  try {
    descText = describeCron(cron);
    descOk = true;
  } catch (e) {
    // cronstrue throws a plain string (e.g. "Error: cron expression is empty"),
    // not an Error instance, so handle string throws and strip the prefix.
    descError =
      typeof e === "string"
        ? e.replace(/^Error:\s*/, "")
        : e instanceof Error
          ? e.message
          : "Invalid cron";
  }

  let runsOk = false;
  const runs: string[] = [];
  const localRuns: string[] = [];
  let runsError = "";
  try {
    // Interpret the schedule in UTC so the listed times match both the "(UTC)"
    // label and the timezone-agnostic description above.
    const it = CronExpressionParser.parse(cron, { tz: "UTC" });
    for (let i = 0; i < 5; i++) {
      const d = it.next().toDate();
      runs.push(d.toISOString().replace(".000Z", "Z"));
      localRuns.push(d.toLocaleString(undefined, { hour12: false }));
    }
    runsOk = true;
  } catch (e) {
    runsError = e instanceof Error ? e.message : "Invalid cron";
  }

  // Treat the expression as valid only when BOTH parsers agree so the panels
  // never contradict each other.
  if (descOk && runsOk) {
    return { ok: true, text: descText, runs, localRuns };
  }
  return { ok: false, error: !runsOk ? runsError : descError || "Invalid cron expression" };
}
