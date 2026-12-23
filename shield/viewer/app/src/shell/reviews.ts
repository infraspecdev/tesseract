import type { DocRef, Feature, ReviewRun, ReviewType } from "../api/types";
import { docUrl } from "../markdown/links";
import { formatDate } from "./formatDate";

export const REVIEW_TITLES: Record<ReviewType, string> = { prd: "PRD", plan: "Plan", code: "Code" };

// Ties between dated runs go to the later stage of the work.
const REVIEW_TYPES: ReviewType[] = ["code", "plan", "prd"];

/** The server's order, but runs with a date before runs without one. */
export const datedFirst = (runs: ReviewRun[]): ReviewRun[] =>
  [...runs.filter((run) => run.date !== null), ...runs.filter((run) => run.date === null)];

/** The newest run of each type that has one, newest first. Types with no dated run
 * come last. */
export const latestRuns = (feature: Feature): { type: ReviewType; run: ReviewRun; runs: number }[] =>
  REVIEW_TYPES
    .flatMap((type) => {
      const runs = feature.reviews[type];
      const [run] = datedFirst(runs);
      return run ? [{ type, run, runs: runs.length }] : [];
    })
    .sort((a, b) => (b.run.date ?? "").localeCompare(a.run.date ?? ""));

/** For example "29 May 2026, run 2". A run with no date goes by its folder name. */
export const runName = ({ id, date, run }: ReviewRun): string =>
  date === null ? id : formatDate(date) + (run > 1 ? `, run ${run}` : "");

export const runFiles = ({ summary, enhanced, reports, other }: ReviewRun): DocRef[] =>
  [summary, enhanced, ...reports, ...other].filter((doc) => doc !== null);

/** The document a run opens at, if it has one of its own to open at. */
export const runTarget = ({ summary, enhanced, reports }: ReviewRun): DocRef | undefined =>
  summary ?? reports[0] ?? enhanced ?? undefined;

/** The address of the run's main document. Every run has at least one file. */
export const runUrl = (run: ReviewRun): string => docUrl((runTarget(run) ?? run.other[0]).path);
