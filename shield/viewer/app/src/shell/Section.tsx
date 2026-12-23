import { useId, type ReactNode } from "react";

/** A part of a page, named by its heading. */
export function Section({ id, title, className, children }: {
  id?: string; title: string; className?: string; children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section id={id} className={className} aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      {children}
    </section>
  );
}
