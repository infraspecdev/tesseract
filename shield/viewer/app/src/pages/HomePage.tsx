import { Link } from "react-router-dom";
import type { Feature, Index, Step } from "../api/types";
import { encodePath } from "../paths";
import { STEP_TITLES, StepMarker, stepLabel } from "../shell/StepMarker";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

function reviewCount(feature: Feature, step: Step): string | undefined {
  // The reviews of the code belong to the build step.
  const type = step.name === "build" ? "code" : step.name;
  const count = type === "prd" || type === "plan" || type === "code"
    ? feature.reviews[type].length : 0;
  return count === 0 ? undefined : count === 1 ? "1 review" : `${count} reviews`;
}

function StoryProgress({ feature }: { feature: Feature }) {
  const { stories, steps } = feature;
  if (!stories?.total) {
    const hasPlan = steps.some((step) => step.name === "plan" && step.state !== "none");
    return <span className="muted">{hasPlan ? "No stories listed" : "No plan yet"}</span>;
  }
  return (
    <>
      {stories.finished} of {stories.total}
      <div className="progress">
        <div style={{ width: `${(100 * stories.finished) / stories.total}%` }} />
      </div>
      {stories.inReview > 0 && <div className="note">{stories.inReview} in review</div>}
    </>
  );
}

function FeatureRow({ feature }: { feature: Feature }) {
  return (
    <tr>
      <th scope="row">
        <Link to={`/feature/${encodePath(feature.id)}`}>{feature.title}</Link>
        {feature.started &&
          <div className="started">Started {dateFormat.format(new Date(feature.started))}</div>}
      </th>
      {feature.steps.map((step) => (
        <td key={step.name} className="step">
          <StepMarker state={step.state} label={stepLabel(step)} />
          <div className="note">{reviewCount(feature, step)}</div>
        </td>
      ))}
      <td className="stories"><StoryProgress feature={feature} /></td>
    </tr>
  );
}

export function HomePage({ index }: { index: Index }) {
  return (
    <>
      <title>All features - Shield</title>
      <h1 id="all-features">All features</h1>
      {index.features.length === 0 ? (
        <p>
          No features yet. Run <code>/research</code> or <code>/prd</code> in Claude Code to start
          one, and it will appear here.
        </p>
      ) : (
        // Focusable, so that it can be scrolled with the keyboard.
        <div className="scroll-box" role="region" aria-labelledby="all-features" tabIndex={0}>
          <table className="features">
            <thead>
              <tr>
                <th scope="col">Feature</th>
                {Object.entries(STEP_TITLES).map(([name, title]) => (
                  <th key={name} scope="col" className="step">{title}</th>
                ))}
                <th scope="col" className="stories">Stories finished</th>
              </tr>
            </thead>
            <tbody>
              {index.features.map((feature) => <FeatureRow key={feature.id} feature={feature} />)}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
