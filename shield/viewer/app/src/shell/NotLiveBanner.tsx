import { useLiveStatus } from "../api/live";

export function NotLiveBanner() {
  const status = useLiveStatus();
  // The status region is always there: screen readers announce only what is added to one.
  return (
    <div role="status" className="not-live">
      {status === "lost" &&
        <p>Not live. The viewer has stopped, so this page may be out of date.</p>}
      {status === "stale" &&
        <p>The latest docs could not be loaded, so this page may be out of date. Trying again.</p>}
    </div>
  );
}
