import type { ApiError } from "../api/client";

export function LoadFailed({ title, error }: { title: string; error: ApiError }) {
  return (
    <>
      <title>{`${title} - Shield`}</title>
      <h1>{title}</h1>
      <p>
        {error.message} If it has stopped, start it again with <code>/shield serve</code>.
        This page tries again every few seconds.
      </p>
    </>
  );
}

export const Loading = () => <><title>Shield</title><p className="muted">Loading…</p></>;
