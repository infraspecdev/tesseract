import { Link, useLocation } from "react-router-dom";
import type { Feature } from "../api/types";
import { docUrl } from "../markdown/links";
import { pathSegments } from "../paths";
import { featureUrl } from "./FeatureHeader";

export const planAddress = (feature: Feature): string =>
  `/api/plan?feature=${encodeURIComponent(feature.id.toWellFormed())}`;

/** The plan's two views are two addresses, so these are links and not ARIA tabs. */
export function PlanTabs({ feature }: { feature: Feature }) {
  const [page, , view] = pathSegments(useLocation().pathname);
  if (!feature.documents.some((doc) => doc.kind === "plan_json")) return null;
  const document = feature.documents.find((doc) => doc.kind === "plan" && doc.format === "md");
  const isStories = page === "feature" && view === "plan";
  return (
    <nav className="plan-tabs" aria-label="Plan views">
      <Link to={`${featureUrl(feature)}/plan`} aria-current={isStories ? "page" : undefined}>Stories</Link>
      {document &&
        <Link to={docUrl(document.path)} aria-current={isStories ? undefined : "page"}>Document</Link>}
    </nav>
  );
}
