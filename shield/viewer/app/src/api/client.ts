import { useEffect, useState } from "react";
import { useLiveVersion, useReportStale } from "./live";

const RETRY_MS = 5000;

export class ApiError extends Error {
  constructor(
    message: string,
    /** The HTTP status, or null if there was no answer at all. */
    readonly status: number | null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiResult<T> {
  data: T | undefined;
  /** Set when the latest fetch failed. `data` then still holds the last good answer. */
  error: ApiError | undefined;
  /** True until the first answer or error for this address. Not set by refetches. */
  loading: boolean;
}

/** True once there is something to show that will stay. After any error but a 404,
 * useApi tries again by itself. */
export const isAnswered = ({ data, error }: Pick<ApiResult<unknown>, "data" | "error">): boolean =>
  data !== undefined || error?.status === 404;

async function get(url: string, signal: AbortSignal): Promise<{ text: string; data: unknown }> {
  let response: Response, text: string;
  try {
    response = await fetch(url, { signal });
    text = await response.text();
  } catch {
    throw new ApiError("The viewer did not answer.", null);
  }
  if (!response.ok) {
    throw new ApiError(`The viewer answered with an error (${response.status}).`, response.status);
  }
  try {
    return { text, data: JSON.parse(text) };
  } catch {
    throw new ApiError("The viewer's answer could not be read.", response.status);
  }
}

interface Answer {
  url: string;
  text?: string;
  data?: unknown;
  error?: ApiError;
}

/** Fetches JSON, and again whenever files change or the connection returns. After
 * a failure it tries again by itself, and the viewer does not say it is live. A
 * 404 is an answer, not a failure: the file is gone until something changes. */
export function useApi<T>(url: string): ApiResult<T> {
  const version = useLiveVersion();
  const [attempt, setAttempt] = useState(0);
  const [latest, setLatest] = useState<Answer>({ url });

  useEffect(() => {
    const request = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    // A hidden tab waits: it refetches when it is shown and its stream reopens.
    const tryAgain = () => {
      if (!document.hidden) setAttempt((current) => current + 1);
    };
    const update = (next: (previous: Answer) => Answer) => {
      // Aborted once the address changed, a newer fetch began or the page closed.
      if (request.signal.aborted) return;
      setLatest((previous) => next(previous.url === url ? previous : { url }));
    };
    get(url, request.signal).then(
      ({ text, data }) => update((previous) =>
        // The same object when nothing changed, so effects and memos on it do not run again.
        ({ url, text, data: previous.text === text ? previous.data : data })),
      (error: ApiError) => {
        if (request.signal.aborted) return;
        update((previous) => ({ ...previous, error }));
        if (error.status !== 404) retry = setTimeout(tryAgain, RETRY_MS);
      },
    );
    return () => {
      request.abort();
      clearTimeout(retry);
    };
  }, [url, version, attempt]);

  const { text, data, error } = latest.url === url ? latest : ({ url } as Answer);
  useReportStale(text !== undefined && error !== undefined && error.status !== 404);
  return { data: data as T | undefined, error, loading: text === undefined && !error };
}
