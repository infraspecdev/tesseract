import { Link } from "react-router-dom";

/** A list of links, each with a few words about it. */
export function Rows({ rows }: { rows: { to: string; name: string; about: string }[] }) {
  return (
    <ul className="rows">
      {rows.map(({ to, name, about }) => (
        <li key={name + to}>
          <Link to={to}>{name}</Link>
          <span>{about}</span>
        </li>
      ))}
    </ul>
  );
}
