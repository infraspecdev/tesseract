import type { Step, StepName, StepState } from "../api/types";

export const STEP_TITLES: Record<StepName, string> = {
  research: "Research", prd: "PRD", trd: "TRD", plan: "Plan", build: "Build",
};
const STATE_WORDS: Record<StepState, string> = {
  done: "done", started: "started", none: "not started",
};

/** For example "PRD done". */
export const stepLabel = (step: Step): string =>
  `${STEP_TITLES[step.name]} ${STATE_WORDS[step.state]}`;

const SHAPES: Record<StepState, React.ReactNode> = {
  done: (
    <>
      <circle className="marker-full" cx="12" cy="12" r="12" />
      <path className="marker-tick" d="M8.5 12.5 11 15l4.5-6" />
    </>
  ),
  started: (
    <>
      <circle className="marker-ring" cx="12" cy="12" r="11" />
      <path className="marker-full" d="M12 1a11 11 0 0 0 0 22z" />
    </>
  ),
  none: <circle className="marker-empty" cx="12" cy="12" r="5" />,
};

/** Each state has its own shape, so it does not depend on colour. */
export function StepMarker({ state, label }: { state: StepState; label: string }) {
  return (
    <svg className="step-marker" role="img" aria-label={label} viewBox="0 0 24 24">
      {SHAPES[state]}
    </svg>
  );
}
