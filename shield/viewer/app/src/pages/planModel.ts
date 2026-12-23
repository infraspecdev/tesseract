import type { StatusShape } from "../shell/StepMarker";

// plan.json is written by hand and by agents, so it can hold anything. Everything
// here takes `unknown` and keeps only what can be shown.

export interface DesignRef {
  label: string;
  /** As written in the plan, relative to it. Not yet known to be safe. */
  href: string | undefined;
}

export interface Story {
  id: string | undefined;
  name: string;
  /** Exactly as written: the server compares it that way. */
  status: string | undefined;
  priority: string | undefined;
  description: string | undefined;
  tasks: string[];
  criteria: string[];
  assignee: string | undefined;
  designRefs: DesignRef[];
  /** An http or https address. */
  pmUrl: string | undefined;
  /** The id of the milestone it names, which the plan need not have. */
  milestone: string | undefined;
}

export interface Group<S extends Story = Story> {
  /** Null for stories that belong to no milestone of the plan. */
  id: string | null;
  name: string;
  outcome?: string;
  finished: number;
  total: number;
  stories: S[];
}

// A Map, because a status can be any string, "constructor" included.
const STATUSES = new Map<string, { word: string; shape: StatusShape }>([
  ["ready", { word: "Ready", shape: "none" }],
  ["in-progress", { word: "In progress", shape: "started" }],
  ["in-review", { word: "In review", shape: "review" }],
  // The server counts these two as finished, in catalog.py.
  ["done", { word: "Finished", shape: "done" }],
  ["completed", { word: "Finished", shape: "done" }],
  ["blocked", { word: "Blocked", shape: "blocked" }],
]);

export const statusInfo = (status: string | undefined): { word: string; shape: StatusShape } =>
  STATUSES.get(status ?? "") ?? { word: status?.trim() || "No status", shape: "unknown" };

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const objects = (value: unknown): Fields[] => (Array.isArray(value) ? value.filter(isObject) : []);

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value.trim() || undefined
  : typeof value === "number" ? String(value) : undefined;

/** A list of texts. A single text counts as a list of one. */
const texts = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).flatMap((item) => text(item) ?? []);

function webAddress(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function designRef(ref: Fields): DesignRef | [] {
  const href = typeof ref.anchor_url === "string" ? text(ref.anchor_url) : undefined;
  const label = text(ref.label) ?? href;
  return label ? { label, href } : [];
}

function toStory(story: Fields): Story {
  return {
    id: text(story.id),
    name: text(story.name) ?? "Untitled story",
    status: typeof story.status === "number" ? String(story.status)
      : typeof story.status === "string" ? story.status : undefined,
    priority: text(story.priority),
    description: text(story.description),
    tasks: texts(story.tasks),
    criteria: texts(story.acceptance_criteria),
    assignee: text(story.assignee),
    designRefs: objects(story.design_refs).flatMap(designRef),
    pmUrl: webAddress(story.pm_url),
    milestone: text(story.milestone_id),
  };
}

/** The same stories the server counts, in the plan's order: every object in
 * every epic's list. */
export const storiesOf = (plan: unknown): Story[] =>
  isObject(plan) ? objects(plan.epics).flatMap((epic) => objects(epic.stories)).map(toStory) : [];

export type KeyedStory = Story & {
  /** Stays with the story while the plan changes around it. */
  key: string;
};

export interface Keyed {
  stories: KeyedStory[];
  /** How many keys have been given out, so that none is ever given twice. */
  used: number;
}

// Not the status: that changes while the work goes on.
const contentOf = ({ description, tasks, criteria }: Story) => [description, tasks, criteria];

/** What has to be equal for two versions of a story to be taken as one, the
 * surest first. Undefined: this story cannot be told that way. */
const MATCHES: ((story: Story) => string | undefined)[] = [
  (story) => JSON.stringify([story.id ?? null, story.name, contentOf(story)]),
  (story) => JSON.stringify([story.id ?? null, story.name]),
  (story) => story.id, // renamed
];

/** Gives each story of the changed plan the key of the story it was before, one
 * to one, and a new key to the others. */
export function assignKeys(previous: Keyed, next: Story[]): Keyed {
  const keys = new Array<string | undefined>(next.length);
  let left = previous.stories;
  for (const match of MATCHES) {
    const waiting = new Map<string, KeyedStory[]>();
    for (const story of left) {
      const by = match(story);
      if (by === undefined) continue;
      const same = waiting.get(by);
      if (same) same.push(story);
      else waiting.set(by, [story]);
    }
    const taken = new Set<string>();
    next.forEach((story, i) => {
      const by = match(story);
      if (keys[i] !== undefined || by === undefined) return;
      keys[i] = waiting.get(by)?.shift()?.key;
      if (keys[i] !== undefined) taken.add(keys[i]);
    });
    left = left.filter((story) => !taken.has(story.key));
  }
  let used = previous.used;
  const stories = next.map((story, i) => ({ ...story, key: keys[i] ?? String(used++) }));
  return { stories, used };
}

/** The plan's milestones in its order, then the stories that belong to none.
 * `stories` are the plan's own, for callers that have added to them. */
export function groupByMilestone(plan: unknown): Group[];
export function groupByMilestone<S extends Story>(plan: unknown, stories: S[]): Group<S>[];
export function groupByMilestone(plan: unknown, stories = storiesOf(plan)): Group[] {
  if (!isObject(plan)) return [];
  const groups = new Map<string, Group>();
  for (const milestone of objects(plan.milestones)) {
    const id = text(milestone.id);
    if (!id || groups.has(id)) continue; // no story could be told to belong to it
    groups.set(id, {
      id, name: text(milestone.name) ?? "", outcome: text(milestone.outcome),
      finished: 0, total: 0, stories: [],
    });
  }
  const rest: Group = { id: null, name: "No milestone", finished: 0, total: 0, stories: [] };
  for (const story of stories) {
    const group = groups.get(story.milestone ?? "") ?? rest;
    group.stories.push(story);
    group.total += 1;
    if (statusInfo(story.status).shape === "done") group.finished += 1;
  }
  return [...groups.values(), ...(rest.total ? [rest] : [])];
}

export const milestoneTitle = ({ id, name }: Group): string =>
  id === null ? name : `${id} ${name}`.trim();
