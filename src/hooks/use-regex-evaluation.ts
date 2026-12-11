'use client';
import { useEffect, useRef, useState } from 'react';

export interface MatchInfo {
  match: string;
  index: number;
  length: number;
  groups: (string | null)[];
  named: Record<string, string | null>;
}
interface Evaluation {
  list: MatchInfo[];
  captureGroups: number;
  truncated: boolean;
  error: string | null;
  pending: boolean;
  replaced: { value: string | null; error: string | null };
  split: { parts: string[] | null; error: string | null; truncated: boolean };
}
const empty = (error: string | null = null, pending = false): Evaluation => ({
  list: [], captureGroups: 0, truncated: false, error, pending,
  replaced: { value: null, error }, split: { parts: null, error, truncated: false },
});

export function useRegexEvaluation(pattern: string, flags: string, text: string, replacement: string) {
  const [result, setResult] = useState<Evaluation>(() => empty(null, true));
  const workerRef = useRef<Worker | null>(null);
  const busyRef = useRef(false);
  const runIdRef = useRef(0);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
      busyRef.current = false;
    };
  }, []);

  useEffect(() => {
    const runId = ++runIdRef.current;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    setResult(empty(null, true));

    const start = setTimeout(() => {
      if (runId !== runIdRef.current) return;
      try {
        // Reuse the warm worker when idle; terminate and replace if an earlier
        // run is still executing (e.g. catastrophic backtracking).
        if (busyRef.current && workerRef.current) {
          workerRef.current.terminate();
          workerRef.current = null;
          busyRef.current = false;
        }
        const worker = workerRef.current ?? new Worker('/regex-worker.js');
        workerRef.current = worker;
        busyRef.current = true;

        const finish = (next: Evaluation, killWorker: boolean) => {
          clearTimeout(timeout);
          if (killWorker) {
            worker.terminate();
            if (workerRef.current === worker) workerRef.current = null;
          }
          if (runId !== runIdRef.current) return;
          busyRef.current = false;
          setResult(next);
        };

        worker.onmessage = ({ data }) => finish(data.error ? empty(data.error) : { ...data, pending: false }, false);
        worker.onerror = () => finish(empty('Pattern worker could not run. Reload the page and try again.'), true);
        timeout = setTimeout(
          () => finish(empty('Pattern took too long. Simplify it or use a shorter test string.'), true),
          1500
        );
        // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker messages do not take a target origin.
        worker.postMessage({ pattern, flags, text, replacement });
      } catch {
        busyRef.current = false;
        setResult(empty('Pattern worker could not run. Reload the page and try again.'));
      }
    }, 150);

    return () => {
      clearTimeout(start);
      clearTimeout(timeout);
      if (busyRef.current && workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
        busyRef.current = false;
      }
    };
  }, [pattern, flags, text, replacement]);

  return result;
}
