import { useLiveStatus } from "../api/live";

export function NotLiveBanner() {
  const lost = useLiveStatus() === "lost";
  // The status region is always there: screen readers announce only what is added to one.
  return (
    <div role="status" className="not-live">
      {lost && <p>Not live. The viewer has stopped, so this page may be out of date.</p>}
    </div>
  );
}
