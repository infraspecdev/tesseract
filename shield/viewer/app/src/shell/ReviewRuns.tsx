import { useId, useState } from "react";
import { Link } from "react-router-dom";
import type { Feature, ReviewRun, ReviewType } from "../api/types";
import { docUrl } from "../markdown/links";
import { datedFirst, latestRuns, REVIEW_TITLES, runFiles, runName, runTarget } from "./reviews";

const capitalised = (title: string) => title.charAt(0).toUpperCase() + title.slice(1);

function Run({ run, path, onFollow }: { run: ReviewRun; path: string; onFollow: () => void }) {
  const current = runFiles(run).some((doc) => doc.path === path);
  const target = runTarget(run);
  const content = (
    <>
      <span className="run-name">{runName(run)}</span>
      <span className="run-verdict">{run.verdict ?? "No verdict"}</span>
    </>
  );
  const files = [
    ...(run.summary ? [{ name: "Summary", doc: run.summary }] : []),
    ...(run.enhanced ? [{ name: "Enhanced version", doc: run.enhanced }] : []),
    ...run.reports.map((doc) => ({ name: capitalised(doc.title), doc })),
  ];
  return (
    <li>
      {target ? (
        <Link className="run" to={docUrl(target.path)} onClick={onFollow}
          aria-current={current ? "true" : undefined}>
          {content}
        </Link>
      ) : (
        <span className="run" aria-current={current ? "true" : undefined}>{content}</span>
      )}
      {current && files.length > 0 && (
        <ul className="run-files" aria-label="Files of this run">
          {files.map(({ name, doc }) => (
            <li key={doc.path}>
              <Link to={docUrl(doc.path)} onClick={onFollow}
                aria-current={doc.path === path ? "page" : undefined}>
                {name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function RunsOfType({ type, runs, path, onFollow }: {
  type: ReviewType; runs: ReviewRun[]; path: string; onFollow: () => void;
}) {
  const headingId = useId();
  return (
    <div>
      <h2 id={headingId}>{REVIEW_TITLES[type]} reviews</h2>
      <ul aria-labelledby={headingId}>
        {datedFirst(runs).map((run) => <Run key={run.id} run={run} path={path} onFollow={onFollow} />)}
      </ul>
    </div>
  );
}

/** The feature's review runs, beside the open review document at path. On a narrow
 * screen they are behind a button. */
export function ReviewRuns({ feature, path }: { feature: Feature; path: string }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <nav className="review-runs" aria-label="Reviews">
      <button type="button" className="menu-button" aria-expanded={open} aria-controls={listId}
        onClick={() => setOpen(!open)}>
        Reviews
      </button>
      <div id={listId} className={open ? "run-groups open" : "run-groups"}>
        {latestRuns(feature).map(({ type }) => (
          <RunsOfType key={type} type={type} runs={feature.reviews[type]} path={path}
            onFollow={() => setOpen(false)} />
        ))}
      </div>
    </nav>
  );
}
