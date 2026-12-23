import type { StatusShape } from "../shell/StepMarker";

// plan.json is written by hand and by agents, so it can hold anything. Everything
// here takes `unknown` and keeps only what can be shown.

export interface DesignRef {
  label: string;
  /** As written in the plan, relative to it. Not yet known to be safe. */
  href: string | undefined;
}

export interface Story {
  /** Unique in the plan, for React. To find a story again after the plan has
   * changed, use `remember` and `findOpened`. */
  key: string;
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
}

export interface Group {
  /** Null for stories that belong to no milestone of the plan. */
  id: string | null;
  name: string;
  outcome?: string;
  finished: number;
  total: number;
  stories: Story[];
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

function toStory(story: Fields, key: string): Story {
  return {
    key,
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
  };
}

/** The same stories the server counts: every object in every epic's list. */
function allStories(plan: Fields): { story: Story; milestone: string | undefined }[] {
  const raw = objects(plan.epics).flatMap((epic) => objects(epic.stories));
  const seen = new Map<string, number>();
  return raw.map((story) => {
    const kind = JSON.stringify([text(story.id) ?? null, text(story.name) ?? null]);
    seen.set(kind, (seen.get(kind) ?? 0) + 1);
    return { story: toStory(story, `${kind}${seen.get(kind)}`), milestone: text(story.milestone_id) };
  });
}

/** What is kept about an opened story, to find it again when the plan changes. */
export interface Opened {
  id: string | undefined;
  name: string;
  content: string;
  /** How many stories had this id and name, and which of those with this content it was. */
  namesakes: number;
  nth: number;
  /** No other story had this id. */
  onlyId: boolean;
}

// Not the status: that changes while the work goes on.
const contentOf = ({ description, tasks, criteria }: Story) =>
  JSON.stringify([description, tasks, criteria]);

const namesakesOf = ({ id, name }: Pick<Story, "id" | "name">, stories: Story[]) =>
  stories.filter((story) => story.id === id && story.name === name);

export function remember(story: Story, stories: Story[]): Opened {
  const namesakes = namesakesOf(story, stories);
  const content = contentOf(story);
  return {
    id: story.id,
    name: story.name,
    content,
    namesakes: namesakes.length,
    nth: namesakes.filter((one) => contentOf(one) === content).findIndex((one) => one.key === story.key),
    onlyId: story.id !== undefined && stories.filter((one) => one.id === story.id).length === 1,
  };
}

export function findOpened(opened: Opened, stories: Story[]): Story | undefined {
  const namesakes = namesakesOf(opened, stories);
  const same = namesakes.filter((story) => contentOf(story) === opened.content);
  if (same.length) return same[opened.nth] ?? same[0];
  // Rewritten: the same place among as many namesakes as before.
  if (namesakes.length) {
    return namesakes.length === opened.namesakes ? namesakes[opened.nth] : undefined;
  }
  // Renamed: only if the id was, and still is, one story's own.
  const withId = stories.filter((story) => story.id === opened.id);
  return opened.onlyId && withId.length === 1 ? withId[0] : undefined;
}

/** The plan's milestones in its order, then the stories that belong to none. */
export function groupByMilestone(plan: unknown): Group[] {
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
  for (const { story, milestone } of allStories(plan)) {
    const group = groups.get(milestone ?? "") ?? rest;
    group.stories.push(story);
    group.total += 1;
    if (statusInfo(story.status).shape === "done") group.finished += 1;
  }
  return [...groups.values(), ...(rest.total ? [rest] : [])];
}

export const milestoneTitle = ({ id, name }: Group): string =>
  id === null ? name : `${id} ${name}`.trim();
