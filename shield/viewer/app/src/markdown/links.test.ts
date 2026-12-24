import { expect, it } from "vitest";
import { docUrl, resolveLink } from "./links";

const FROM = "docs/shield/backlog-20260527/trd.md";
const HERE = "/doc/docs/shield/backlog-20260527";

const linkTable: [href: string, type: string, to: string][] = [
  ["#x", "anchor", "#x"],
  ["#r%C3%A9sum%C3%A9", "anchor", "#r%C3%A9sum%C3%A9"],
  ["prd.md", "document", `${HERE}/prd.md`],
  ["./prd.md#goals", "document", `${HERE}/prd.md#goals`],
  ["a%20b.md", "document", `${HERE}/a%20b.md`],
  ["100%.md", "document", `${HERE}/100%25.md`],
  ["../../lld/x.md#y", "document", "/doc/docs/lld/x.md#y"],
  ["reviews/", "document", `${HERE}/reviews`],
  ["../../../src/main.py", "document", "/doc/src/main.py"],
  ["prd.md?plain=1#goals", "document", `${HERE}/prd.md?plain=1#goals`],
  ["?line=4", "document", `${HERE}/trd.md?line=4`],
  ["./plan.json", "document", "/feature/backlog-20260527/plan"],
  ["../a%20%231/plan.json", "document", "/feature/a%20%231/plan"],
  ["img/shot%201.png", "image", "/files/docs/shield/backlog-20260527/img/shot%201.png"],
  ["../Flow.SVG", "image", "/files/docs/shield/Flow.SVG"],
  ["https://example.com/a?b=1#c", "external", "https://example.com/a?b=1#c"],
  ["HTTP://example.com", "external", "HTTP://example.com"],
  ["mailto:a@example.com", "external", "mailto:a@example.com"],
  // Other schemes, also when hidden from a simple check
  ...[
    "javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "java\tscript:alert(1)",
    "java\nscript:alert(1)", "\u0001javascript:alert(1)", "java\0script:alert(1)", "vbscript:x",
    "data:text/html,<script>alert(1)</script>", "data:image/png;base64,AAAA", "file:///etc/passwd",
    "ftp://example.com", "blob:x", "http:x",
  ].map((href): [string, string, string] => [href, "blocked", ""]),
  // Outside the project
  ...["/etc/x", "//example.com/x", "\\\\example.com\\x", "../../../../x.md", "%2e%2e/%2e%2e/../../x.md",
    "..%2F..%2F..%2F..%2Fetc%2Fx", ""].map((href): [string, string, string] => [href, "blocked", ""]),
];

it.each(linkTable)("resolves %j", (href, type, to) => {
  expect(resolveLink(FROM, href)).toEqual({ type, to });
});

it("resolves from a document in the project root", () => {
  expect(resolveLink("a.md", "b.md").to).toBe("/doc/b.md");
  expect(resolveLink("a.md", "../b.md").type).toBe("blocked");
  // There is no folder to name the feature.
  expect(resolveLink("a.md", "plan.json").to).toBe("/doc/plan.json");
});

it("builds addresses that survive any name", () => {
  expect(docUrl("docs/a b/100% #1?.md")).toBe("/doc/docs/a%20b/100%25%20%231%3F.md");
  expect(docUrl("a.md", "résumé")).toBe("/doc/a.md#r%C3%A9sum%C3%A9");
});
