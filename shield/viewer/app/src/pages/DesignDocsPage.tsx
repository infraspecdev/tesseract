import type { Index } from "../api/types";
import { docUrl } from "../markdown/links";
import { Rows } from "../shell/Rows";
import { useArrive } from "../shell/useArrive";

export function DesignDocsPage({ index }: { index: Index }) {
  useArrive();
  return (
    <div className="listing">
      <title>Design docs - Shield</title>
      <h1>Design docs</h1>
      {index.designDocs.length === 0 ? (
        <p>
          No design docs yet. <code>/lld</code> and <code>/implement</code> write them to{" "}
          <code>docs/lld</code>.
        </p>
      ) : (
        <Rows rows={index.designDocs.map(({ path, title }) => ({
          to: docUrl(path), name: title, about: path,
        }))} />
      )}
    </div>
  );
}
