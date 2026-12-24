import type { ApiError } from "../api/client";

export const LoadFailedText = ({ error }: { error: ApiError }) => (
  <p>
    {error.message} If it has stopped, start it again with <code>/shield serve</code>.
    This page tries again every few seconds.
  </p>
);

export function LoadFailed({ title, error }: { title: string; error: ApiError }) {
  return (
    <>
      <title>{`${title} - Shield`}</title>
      <h1>{title}</h1>
      <LoadFailedText error={error} />
    </>
  );
}

export const LoadingText = () => <p className="muted">Loading…</p>;

export const Loading = () => <><title>Shield</title><LoadingText /></>;
