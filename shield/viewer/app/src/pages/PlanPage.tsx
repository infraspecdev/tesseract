import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { isAnswered, useApi } from "../api/client";
import type { Feature, Index, PlanAnswer } from "../api/types";
import { docUrl, resolveLink } from "../markdown/links";
import { pathSegments } from "../paths";
import { FeatureHeader } from "../shell/FeatureHeader";
import { LoadFailedText, LoadingText } from "../shell/LoadFailed";
import { NoFeature, NotFound } from "../shell/NotFound";
import { planAddress, PlanTabs } from "../shell/PlanTabs";
import { Progress } from "../shell/Progress";
import { StepMarker } from "../shell/StepMarker";
import { useArrive } from "../shell/useArrive";
import {
  assignKeys, groupByMilestone, milestoneTitle, statusInfo, storiesOf,
  type DesignRef, type Keyed, type KeyedStory,
} from "./planModel";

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
  story: KeyedStory; planPath: string; open: boolean; onToggle: (open: boolean) => void;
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
        <svg className="story-chevron" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M4.5 2.5 8 6l-3.5 3.5" />
        </svg>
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

function Stories({ plan, stories, planPath, open, onToggle }: {
  plan: unknown; stories: KeyedStory[]; planPath: string;
  open: ReadonlySet<string>; onToggle: (key: string, isOpen: boolean) => void;
}) {
  const groups = groupByMilestone(plan, stories);
  return (
    <>
      {stories.length === 0 && <p>This plan lists no stories.</p>}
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
              open={open.has(story.key)} onToggle={(isOpen) => onToggle(story.key, isOpen)} />
          ))}
        </section>
      ))}
    </>
  );
}

/** Everything under the tabs. It has no title and no h1: the page has those. */
function PlanBody({ feature }: { feature: Feature }) {
  const planPath = feature.documents.find((doc) => doc.kind === "plan_json")?.path;
  const { data, error } = useApi<PlanAnswer>(planAddress(feature));
  useArrive({ isReady: isAnswered({ data, error }) });
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  // The stories of the last plan that could be read, kept while the file is
  // broken or gone, so that they come back as they were.
  const [last, setLast] = useState<Keyed & { plan: unknown }>({ plan: null, stories: [], used: 0 });
  // Set while rendering, which React allows for a component's own state.
  if (data && data.plan !== null && data.plan !== last.plan) {
    setLast({ plan: data.plan, ...assignKeys(last, storiesOf(data.plan)) });
  }

  if (!planPath) return <p>This feature has no plan.json, so there are no stories to list.</p>;
  if (error?.status === 404) return <NoFeature id={feature.id} />;
  if (!data) return error ? <LoadFailedText error={error} /> : <LoadingText />;
  if (data.plan === null) {
    return (
      <>
        <p className="attention">{data.error ?? "plan.json could not be read."}</p>
        <p>Fix <code>{planPath}</code> and this page updates by itself.</p>
      </>
    );
  }
  const toggle = (key: string, isOpen: boolean) => setOpen((previous) => {
    if (previous.has(key) === isOpen) return previous;
    const next = new Set(previous);
    if (isOpen) next.add(key);
    else next.delete(key);
    return next;
  });
  return (
    <Stories plan={last.plan} stories={last.stories} planPath={planPath} open={open} onToggle={toggle} />
  );
}

function Plan({ feature }: { feature: Feature }) {
  const file = feature.documents.find((doc) => doc.kind === "plan_json");
  return (
    <>
      <title>{`${feature.title} plan - Shield`}</title>
      <FeatureHeader feature={feature} current="plan" />
      <div className="plan">
        <div className="page-head">
          <h1>Plan</h1>
          <div className="plan-links">
            {file && <Link className="plan-file" to={docUrl(file.path)}>View plan.json</Link>}
            <PlanTabs feature={feature} />
          </div>
        </div>
        <PlanBody feature={feature} />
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
