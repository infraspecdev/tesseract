import { useRef } from "react";
import { useLocation } from "react-router-dom";
import { isAnswered, useApi } from "../api/client";
import type { DocRef, Feature, Index, PlanAnswer } from "../api/types";
import { docUrl } from "../markdown/links";
import { pathSegments } from "../paths";
import { count } from "../shell/count";
import { FeatureHeader, planUrl } from "../shell/FeatureHeader";
import { Progress } from "../shell/Progress";
import { NotFound } from "../shell/NotFound";
import { planAddress } from "../shell/PlanTabs";
import { latestRuns, REVIEW_TITLES, runName, runUrl } from "../shell/reviews";
import { Rows } from "../shell/Rows";
import { Section } from "../shell/Section";
import { useArrive } from "../shell/useArrive";
import { groupByMilestone, milestoneTitle, type Group } from "./planModel";

const DESIGNS = "component-designs";
function documentRows(feature: Feature, groups: Group[]) {
  const hasStories = feature.documents.some((doc) => doc.kind === "plan_json");
  const fileName = ({ path }: DocRef) => path.split("/").at(-1)!;
  const stories = groups.reduce((total, group) => total + group.total, 0);
  const milestones = groups.filter((group) => group.id !== null).length;
  return feature.documents.flatMap((doc) => {
    if (doc.kind === "lld") return [];
    if (doc.kind === "plan_json") {
      return {
        to: planUrl(feature)!, name: "Plan",
        about: stories === 0 ? "Stories"
          : count(stories, "story", "stories")
            + (milestones ? ` in ${count(milestones, "milestone")}` : ""),
      };
    }
    // plan.md is the Document tab of the plan page.
    if (doc.kind === "plan" && doc.format === "md" && hasStories) return [];
    return { to: docUrl(doc.path), name: doc.title, about: fileName(doc) };
  });
}

function reviewRows(feature: Feature) {
  return latestRuns(feature).map(({ type, run, runs }) => {
    const earlier = runs > 1 ? `. ${count(runs - 1, "earlier run")}` : "";
    return {
      to: runUrl(run), name: `${REVIEW_TITLES[type]}, ${runName(run)}`,
      about: (run.verdict ?? "No verdict") + earlier,
    };
  });
}

function Overview({ feature }: { feature: Feature }) {
  const planPath = feature.documents.find((doc) => doc.kind === "plan_json")?.path;
  const { data, error } = useApi<PlanAnswer>(planAddress(feature));
  const groups = groupByMilestone(data?.plan);
  const { hash } = useLocation();
  const page = useRef<HTMLDivElement>(null);
  useArrive({
    root: page,
    isReady: isAnswered({ data, error }),
    find: (root) => (hash === `#${DESIGNS}`
      ? root.querySelector<HTMLElement>(`#${DESIGNS}`) ?? undefined : undefined),
  });

  const documents = documentRows(feature, groups);
  const designs = feature.documents.filter((doc) => doc.kind === "lld");
  const reviews = reviewRows(feature);
  const hasMilestones = groups.some((group) => group.id !== null);
  const planProblem = planPath && (data?.error ?? error?.message);
  const folder = planPath?.slice(0, planPath.lastIndexOf("/") + 1);

  return (
    <div ref={page}>
      <title>{`${feature.title} overview - Shield`}</title>
      <FeatureHeader feature={feature} current={null} />
      <h1>Overview</h1>
      <div className="columns">
        <div className="column-main">
          <Section title="Documents">
            {documents.length ? <Rows rows={documents} /> : <p className="muted">No documents yet.</p>}
          </Section>
          {designs.length > 0 && (
            <Section id={DESIGNS} title="Component designs">
              <Rows rows={designs.map((doc) => ({
                to: docUrl(doc.path), name: doc.title, about: doc.path.split("/").at(-1)!,
              }))} />
            </Section>
          )}
        </div>
        {(hasMilestones || planProblem) && (
          <Section title="Milestones" className="column-side">
            {planProblem && <p className="attention">{planProblem}</p>}
            {hasMilestones && groups.map((group) => (
              <div key={JSON.stringify(group.id)} className="milestone-summary">
                <div className="milestone-name">{milestoneTitle(group)}</div>
                {group.total ? <Progress finished={group.finished} total={group.total} />
                  : <span className="muted">No stories</span>}
              </div>
            ))}
          </Section>
        )}
      </div>
      {reviews.length > 0 && <Section title="Latest reviews"><Rows rows={reviews} /></Section>}
      {feature.other.length > 0 && (
        <Section title="Other files">
          <Rows rows={feature.other.map((doc) => ({
            to: docUrl(doc.path), name: doc.title,
            about: folder && doc.path.startsWith(folder) ? doc.path.slice(folder.length) : doc.path,
          }))} />
        </Section>
      )}
    </div>
  );
}

export function FeaturePage({ index }: { index: Index }) {
  const id = pathSegments(useLocation().pathname)[1];
  const feature = index.features.find((one) => one.id === id);
  return feature ? <Overview key={id} feature={feature} /> : <NotFound feature={id} />;
}
