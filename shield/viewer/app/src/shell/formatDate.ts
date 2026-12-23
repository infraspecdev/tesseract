const format = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

/** For example "27 May 2026" from "2026-05-27". Folder names can hold dates that
 * do not exist: those stay as they are. */
export function formatDate(date: string): string {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : format.format(parsed);
}
