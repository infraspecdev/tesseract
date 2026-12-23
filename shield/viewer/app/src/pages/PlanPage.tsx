import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useApi } from "../api/client";
import type { Feature, Index, PlanAnswer } from "../api/types";
import { resolveLink } from "../markdown/links";
import { pathSegments } from "../paths";
import { FeatureHeader } from "../shell/FeatureHeader";
import { LoadFailedText, LoadingText } from "../shell/LoadFailed";
import { NoFeature, NotFound } from "../shell/NotFound";
import { planAddress, PlanTabs } from "../shell/PlanTabs";
import { Progress } from "../shell/Progress";
import { StepMarker } from "../shell/StepMarker";
import { useArrive } from "../shell/useArrive";
import {
  findOpened, groupByMilestone, milestoneTitle, remember, statusInfo,
  type DesignRef, type Opened, type Story,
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

function Stories({ plan, planPath, opened, setOpened }: {
  plan: unknown; planPath: string; opened: Opened[]; setOpened: (opened: Opened[]) => void;
}) {
  const groups = groupByMilestone(plan);
  const stories = groups.flatMap((group) => group.stories);
  const found = opened.map((mark) => findOpened(mark, stories));
  const open = new Set(found.map((story) => story?.key));

  // Kept up to date while the story is there, so that one renamed or rewritten
  // is still known at the next change.
  const current = opened.map((mark, i) => (found[i] ? remember(found[i], stories) : mark));
  if (JSON.stringify(current) !== JSON.stringify(opened)) setOpened(current);

  const toggle = (story: Story, isOpen: boolean) => {
    if (open.has(story.key) === isOpen) return;
    setOpened(isOpen ? [...opened, remember(story, stories)]
      : opened.filter((_, i) => found[i]?.key !== story.key));
  };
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
              open={open.has(story.key)} onToggle={(isOpen) => toggle(story, isOpen)} />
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
  // Held here, so that a story stays open when it moves, or the file breaks for a moment.
  const [opened, setOpened] = useState<Opened[]>([]);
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
  return <Stories plan={data.plan} planPath={planPath} opened={opened} setOpened={setOpened} />;
}

function Plan({ feature }: { feature: Feature }) {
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
