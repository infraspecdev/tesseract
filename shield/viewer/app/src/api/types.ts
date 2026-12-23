// The JSON the server sends. Built in server/catalog.py.

export type DocKind =
  | "research" | "prd" | "trd" | "architecture" | "plan" | "plan_json" | "lld" | "review" | "other";

export interface DocRef {
  /** POSIX path from the project root. */
  path: string;
  title: string;
  kind: DocKind;
  format: "md" | "html" | "json";
}

/** The answer of /api/document. */
export interface DocumentText extends DocRef {
  text: string;
}

export type StepName = "research" | "prd" | "trd" | "plan" | "build";
export type StepState = "done" | "started" | "none";

export interface Step {
  name: StepName;
  state: StepState;
  path: string | null;
}

export interface Stories {
  total: number;
  finished: number;
  inReview: number;
  inProgress: number;
  blocked: number;
}

export interface ReviewRun {
  id: string;
  /** YYYY-MM-DD, or null for numbered runs from older projects. */
  date: string | null;
  run: number;
  verdict: string | null;
  summary: DocRef | null;
  enhanced: DocRef | null;
  reports: DocRef[];
  other: DocRef[];
}

export type ReviewType = "prd" | "plan" | "code";

export interface Feature {
  id: string;
  title: string;
  /** YYYY-MM-DD, or null when the folder name has no date. */
  started: string | null;
  /** Always all five, in order. */
  steps: Step[];
  documents: DocRef[];
  other: DocRef[];
  /** Newest first. */
  reviews: Record<ReviewType, ReviewRun[]>;
  stories: Stories | null;
}

/** The answer of /api/plan. */
export interface PlanAnswer {
  plan: unknown;
  error: string | null;
}

export interface Index {
  docsDir: string;
  features: Feature[];
  designDocs: DocRef[];
  other: DocRef[];
}

export interface SearchResult {
  path: string;
  title: string;
  /** The feature's id, or null for design docs and other files. */
  feature: string | null;
  /** Counted from 1. */
  line: number;
  text: string;
}

/** The answer of /api/search. Built in server/search.py. */
export interface SearchAnswer {
  results: SearchResult[];
  /** By path: how many further lines match in a document, after the five in results. */
  more: Record<string, number>;
  truncated: boolean;
}
