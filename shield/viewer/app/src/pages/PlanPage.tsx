import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useApi } from "../api/client";
import type { Feature, Index } from "../api/types";
import { docUrl, resolveLink } from "../markdown/links";
import { pathSegments } from "../paths";
import { FeatureHeader, featureUrl } from "../shell/FeatureHeader";
import { LoadFailed, Loading } from "../shell/LoadFailed";
import { Progress } from "../shell/Progress";
import { StepMarker } from "../shell/StepMarker";
import { useArrive } from "../shell/useArrive";
import { NotFound } from "./NotFound";
import { groupByMilestone, milestoneTitle, statusInfo, type DesignRef, type Story } from "./planModel";

/** The answer of /api/plan. */
export interface PlanAnswer {
  plan: unknown;
  error: string | null;
}

export const planAddress = (feature: Feature): string =>
  `/api/plan?feature=${encodeURIComponent(feature.id.toWellFormed())}`;

/** The plan's two views are two addresses, so these are links and not ARIA tabs. */
export function PlanTabs({ feature }: { feature: Feature }) {
  const here = useLocation().pathname;
  if (!feature.documents.some((doc) => doc.kind === "plan_json")) return null;
  const document = feature.documents.find((doc) => doc.kind === "plan" && doc.format === "md");
  const stories = `${featureUrl(feature)}/plan`;
  const [page, , view] = pathSegments(here);
  const isStories = page === "feature" && view === "plan";
  return (
    <nav className="plan-tabs" aria-label="Plan views">
      <Link to={stories} aria-current={isStories ? "page" : undefined}>Stories</Link>
      {document &&
        <Link to={docUrl(document.path)} aria-current={isStories ? undefined : "page"}>Document</Link>}
    </nav>
  );
}

function DesignLink({ planPath, design: { label, href } }: { planPath: string; design: DesignRef }) {
  const link = href ? resolveLink(planPath, href) : undefined;
  if (link?.type === "document") return <Link to={link.to}>{label}</Link>;
  // An image is served as a file, not as a page of this app.
  if (link?.type === "image") return <a href={link.to}>{label}</a>;
  if (link?.type === "external") {
    return <a href={link.to} target="_blank" rel="noopener noreferrer">{label}</a>;
  }
  return <span>{label}</span>;
}

function TextList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3>{title}</h3>
      <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
    </div>
  );
}

function StoryBox({ story, planPath, open, onToggle }: {
  story: Story; planPath: string; open: boolean; onToggle: (open: boolean) => void;
}) {
  const { word, shape } = statusInfo(story.status);
  const { priority } = story;
  return (
    <details className="story" open={open} onToggle={(event) => onToggle(event.currentTarget.open)}>
      <summary>
        <StepMarker state={shape} />
        <span className="story-name">{story.name}</span>
        <span className="story-status">{word}</span>
        <span className="story-priority">{priority && priority[0].toUpperCase() + priority.slice(1)}</span>
        <span className="story-id">{story.id}</span>
      </summary>
      <div className="story-body">
        {story.description && <p className="story-text">{story.description}</p>}
        <div className="story-lists">
          <TextList title="Tasks" items={story.tasks} />
          <TextList title="Acceptance criteria" items={story.criteria} />
        </div>
        {story.assignee && <p>Assignee: <span>{story.assignee}</span></p>}
        {story.designRefs.length > 0 && (
          <div>
            <h3>Design</h3>
            <ul className="design-refs">
              {story.designRefs.map((design, i) =>
                <li key={i}><DesignLink planPath={planPath} design={design} /></li>)}
            </ul>
          </div>
        )}
        {story.pmUrl &&
          <p><a href={story.pmUrl} target="_blank" rel="noopener noreferrer">Open in PM tool</a></p>}
      </div>
    </details>
  );
}

function Stories({ feature, planPath }: { feature: Feature; planPath: string }) {
  const { data, error } = useApi<PlanAnswer>(planAddress(feature));
  // Held here, so that a story stays open when it moves, or the file breaks for a moment.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  if (error?.status === 404) return <NotFound feature={feature.id} />;
  if (!data) {
    return error ? <LoadFailed title="The plan could not be loaded" error={error} /> : <Loading />;
  }
  if (data.plan === null) {
    return (
      <>
        <p className="attention">{data.error ?? "plan.json could not be read."}</p>
        <p>Fix <code>{planPath}</code> and this page updates by itself.</p>
      </>
    );
  }
  const groups = groupByMilestone(data.plan);
  const toggle = (key: string, isOpen: boolean) => setOpen((previous) => {
    if (previous.has(key) === isOpen) return previous;
    const next = new Set(previous);
    if (isOpen) next.add(key);
    else next.delete(key);
    return next;
  });
  return (
    <>
      {!groups.some((group) => group.total) && <p>This plan lists no stories.</p>}
      {groups.map((group) => (
        <section key={JSON.stringify(group.id)} className="milestone">
          <div className="milestone-head">
            <h2>{milestoneTitle(group)}</h2>
            {group.total > 0 &&
              <div className="milestone-progress"><Progress finished={group.finished} total={group.total} /></div>}
          </div>
          {group.outcome && <p className="muted">{group.outcome}</p>}
          {group.stories.map((story) => (
            <StoryBox key={story.key} story={story} planPath={planPath}
              open={open.has(story.key)} onToggle={(isOpen) => toggle(story.key, isOpen)} />
          ))}
        </section>
      ))}
    </>
  );
}

function Plan({ feature }: { feature: Feature }) {
  const planPath = feature.documents.find((doc) => doc.kind === "plan_json")?.path;
  useArrive();
  return (
    <>
      <title>{`${feature.title} plan - Shield`}</title>
      <FeatureHeader feature={feature} current="plan" />
      <div className="plan">
        <div className="page-head">
          <h1>Plan</h1>
          <PlanTabs feature={feature} />
        </div>
        {planPath ? <Stories feature={feature} planPath={planPath} />
          : <p>This feature has no plan.json, so there are no stories to list.</p>}
      </div>
    </>
  );
}

export function PlanPage({ index }: { index: Index }) {
  const id = pathSegments(useLocation().pathname)[1];
  const feature = index.features.find((one) => one.id === id);
  // Keyed, so that what is open in one feature's plan is not open in another's.
  return feature ? <Plan key={id} feature={feature} /> : <NotFound feature={id} />;
}
