export const NoFeature = ({ id }: { id: string }) => (
  <p>
    The viewer has no feature named <code>{id}</code>. Its folder may have been deleted or
    renamed. If it appears, this page will show it.
  </p>
);

export function NotFound({ path, feature }: { path?: string; feature?: string }) {
  const name = feature ?? path?.split("/").at(-1);
  const title = name ? `${name} was not found` : "Page not found";
  return (
    <>
      <title>{`${title} - Shield`}</title>
      <h1>{title}</h1>
      {feature !== undefined ? (
        <NoFeature id={feature} />
      ) : path ? (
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
