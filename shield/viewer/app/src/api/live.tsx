import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/** "lost" means the connection failed. "connecting" is only before the first answer. */
export type LiveStatus = "connecting" | "live" | "lost";

const RETRY_MS = 2000;

const LiveContext = createContext<{ status: LiveStatus; version: number }>({
  status: "connecting", version: 0,
});

/** Listens for file changes while the tab is visible. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let stream: EventSource | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let mayHaveMissedChanges = false;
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
        setStatus("live");
        if (mayHaveMissedChanges) refetch();
        mayHaveMissedChanges = false;
      };
      stream.addEventListener("change", refetch);
      // Reconnecting here, because browsers give up after some kinds of error.
      stream.onerror = () => {
        disconnect();
        mayHaveMissedChanges = true;
        setStatus("lost");
        retry = setTimeout(connect, RETRY_MS);
      };
    };
    // Browsers allow about six connections per host, and a stream holds one. A
    // hidden tab lets go of its stream, so many open tabs do not block each other.
    const followVisibility = () => {
      if (document.hidden) {
        disconnect();
        mayHaveMissedChanges = true;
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

  return <LiveContext value={{ status, version }}>{children}</LiveContext>;
}

export const useLiveStatus = (): LiveStatus => useContext(LiveContext).status;

export const useIsLive = (): boolean => useLiveStatus() === "live";

/** Goes up whenever what is on screen may be out of date. */
export const useLiveVersion = (): number => useContext(LiveContext).version;
