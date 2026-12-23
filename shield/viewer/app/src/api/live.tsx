import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * - connecting: the stream is not open yet, on loading or when a hidden tab returns
 * - live: the stream is open and what is on screen is up to date
 * - stale: something on screen is old, because fetching it again failed
 * - lost: the connection failed
 */
export type LiveStatus = "connecting" | "live" | "stale" | "lost";

const RETRY_MS = 2000;

interface Live {
  status: LiveStatus;
  version: number;
  /** Says that something on screen is old. Returns how to take that back. */
  reportStale: () => () => void;
}

const LiveContext = createContext<Live>({
  status: "connecting", version: 0, reportStale: () => () => {},
});

/** Listens for file changes while the tab is visible. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<"connecting" | "live" | "lost">("connecting");
  const [version, setVersion] = useState(0);
  const [staleCount, setStaleCount] = useState(0);

  const reportStale = useCallback(() => {
    setStaleCount((count) => count + 1);
    return () => setStaleCount((count) => count - 1);
  }, []);

  useEffect(() => {
    let stream: EventSource | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const refetch = () => setVersion((current) => current + 1);

    const disconnect = () => {
      clearTimeout(retry);
      stream?.close();
      stream = undefined;
    };
    const connect = () => {
      disconnect();
      stream = new EventSource("/api/events");
      stream.onopen = () => {
        setConnection("live");
        refetch(); // Changes made before the stream opened were not reported.
      };
      stream.addEventListener("change", refetch);
      // Reconnecting here, because browsers give up after some kinds of error.
      stream.onerror = () => {
        disconnect();
        setConnection("lost");
        retry = setTimeout(connect, RETRY_MS);
      };
    };
    // Browsers allow about six connections per host, and a stream holds one. A
    // hidden tab lets go of its stream, so many open tabs do not block each other.
    const followVisibility = () => {
      if (document.hidden) {
        disconnect();
        // Set now, so that a returning tab never shows that it is live too early.
        setConnection((current) => current === "live" ? "connecting" : current);
      } else {
        connect();
      }
    };

    followVisibility();
    document.addEventListener("visibilitychange", followVisibility);
    return () => {
      document.removeEventListener("visibilitychange", followVisibility);
      disconnect();
    };
  }, []);

  const status = connection !== "lost" && staleCount > 0 ? "stale" : connection;
  return <LiveContext value={{ status, version, reportStale }}>{children}</LiveContext>;
}

export const useLiveStatus = (): LiveStatus => useContext(LiveContext).status;

export const useIsLive = (): boolean => useLiveStatus() === "live";

/** While isStale, the viewer does not say it is live. */
export function useReportStale(isStale: boolean): void {
  const { reportStale } = useContext(LiveContext);
  useEffect(() => (isStale ? reportStale() : undefined), [isStale, reportStale]);
}

/** Goes up whenever what is on screen may be out of date. */
export const useLiveVersion = (): number => useContext(LiveContext).version;
