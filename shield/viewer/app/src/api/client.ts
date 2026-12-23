import { useEffect, useState } from "react";
import { useLiveVersion } from "./live";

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

/** Fetches JSON, and again whenever files change or the connection returns. */
export function useApi<T>(url: string): ApiResult<T> {
  const version = useLiveVersion();
  const [latest, setLatest] = useState<Answer>({ url });

  useEffect(() => {
    const request = new AbortController();
    const update = (next: (previous: Answer) => Answer) => {
      // Aborted once the address changed, a newer fetch began or the page closed.
      if (request.signal.aborted) return;
      setLatest((previous) => next(previous.url === url ? previous : { url }));
    };
    get(url, request.signal).then(
      ({ text, data }) => update((previous) =>
        // The same object when nothing changed, so pages do not render again.
        ({ url, text, data: previous.text === text ? previous.data : data })),
      (error: ApiError) => update((previous) => ({ ...previous, error })),
    );
    return () => request.abort();
  }, [url, version]);

  const { text, data, error } = latest.url === url ? latest : ({ url } as Answer);
  return { data: data as T | undefined, error, loading: text === undefined && !error };
}
