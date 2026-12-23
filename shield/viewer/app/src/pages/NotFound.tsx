export function NotFound({ path }: { path?: string }) {
  const title = path ? `${path.split("/").at(-1)} was not found` : "Page not found";
  return (
    <>
      <title>{`${title} - Shield`}</title>
      <h1>{title}</h1>
      {path ? (
        <p>
          The viewer has no document at <code>{path}</code>. It may have been deleted or renamed,
          or it is not a document the viewer shows. If it appears, this page will show it.
        </p>
      ) : (
        <p>The viewer has no page at this address.</p>
      )}
    </>
  );
}
