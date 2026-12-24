import { Link, useLocation } from "react-router-dom";
import type { Feature, Step, StepName } from "../api/types";
import { docUrl } from "../markdown/links";
import { encodePath, pathSegments } from "../paths";
import { latestRuns, runFiles, runUrl } from "./reviews";
import { STATE_WORDS, STEP_TITLES, StepMarker } from "./StepMarker";

export type Current = StepName | "designs" | "reviews" | null;

export const featureUrl = (feature: Feature): string => `/feature/${encodePath(feature.id)}`;

/** The plan page, or the plan itself where there is no plan.json to list stories
 * from. Undefined if the feature has no plan. */
export function planUrl(feature: Feature): string | undefined {
  if (feature.documents.some((doc) => doc.kind === "plan_json")) return `${featureUrl(feature)}/plan`;
  const path = feature.steps.find((step) => step.name === "plan")?.path;
  return path ? docUrl(path) : undefined;
}

function stepUrl(feature: Feature, { name, path }: Step): string | undefined {
  if (name === "plan" || name === "build") return planUrl(feature);
  return path ? docUrl(path) : undefined;
}

/** The part of the header that a feature's document belongs to. */
export function currentStep(feature: Feature, path: string): Current {
  const step = feature.steps.find((one) => one.path === path);
  if (step) return step.name;
  const kind = feature.documents.find((doc) => doc.path === path)?.kind;
  if (kind === "plan") return "plan";
  if (kind === "lld") return "designs";
  const reviews = Object.values(feature.reviews).flat();
  return reviews.some((run) => runFiles(run).some((doc) => doc.path === path)) ? "reviews" : null;
}

export function FeatureHeader({ feature, current }: { feature: Feature; current: Current }) {
  const here = pathSegments(useLocation().pathname).join("/");
  // "page" on the open page itself, "true" on the part that the page belongs to.
  const mark = (part: Current, to: string) =>
    current !== part ? undefined
    : pathSegments(to).join("/") === here ? "page" : "true";
  const designs = feature.documents.filter((doc) => doc.kind === "lld").length;
  const latest = latestRuns(feature);
  const reviews = latest.reduce((total, { runs }) => total + runs, 0);
  const designsUrl = `${featureUrl(feature)}#component-designs`;

  return (
    <header className="feature-header">
      <Link className="feature-title" to={featureUrl(feature)}>{feature.title}</Link>
      <div className="feature-nav">
        <nav aria-label={`Steps of ${feature.title}`}>
          <ol className="trail">
            {feature.steps.map((step) => {
              const to = stepUrl(feature, step);
              const content = (
                <>
                  <StepMarker state={step.state} />
                  <span className="step-name">{STEP_TITLES[step.name]}</span>
                  {" "}
                  <span className="sr-only">{STATE_WORDS[step.state]}</span>
                </>
              );
              return (
                <li key={step.name} className={current === step.name ? "current" : undefined}>
                  {to ? <Link to={to} aria-current={mark(step.name, to)}>{content}</Link>
                    : <span className="step-plain">{content}</span>}
                </li>
              );
            })}
          </ol>
        </nav>
        <div className="feature-links">
          {designs > 0 &&
            <Link to={designsUrl} aria-current={current === "designs" ? "true" : undefined}>
              Component designs ({designs})
            </Link>}
          {reviews > 0 &&
            <Link to={runUrl(latest[0].run)} aria-current={mark("reviews", runUrl(latest[0].run))}>
              Reviews ({reviews})
            </Link>}
        </div>
      </div>
    </header>
  );
}
