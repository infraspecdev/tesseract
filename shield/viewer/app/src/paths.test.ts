import { expect, it } from "vitest";
import { makeFeature, makeIndex } from "./test/fakes";
import { encodePath, featureOf, pathSegments } from "./paths";

it("encodes each segment and keeps the slashes", () => {
  expect(encodePath("docs/a b/100% #1?.md")).toBe("docs/a%20b/100%25%20%231%3F.md");
  expect(encodePath("é/日本.md")).toBe("%C3%A9/%E6%97%A5%E6%9C%AC.md");
});

it("does not throw on a file name that is not valid Unicode", () => {
  expect(encodePath("docs/\udcff.md")).toBe("docs/%EF%BF%BD.md");
});

it("reads back what it encoded", () => {
  for (const path of ["docs/a b/100% #1?.md", "docs/50%2F50 é+;&.md", "docs/%zz.md"]) {
    expect(pathSegments(`/doc/${encodePath(path)}`)).toEqual(["doc", ...path.split("/")]);
  }
});

it("reads an address with a stray percent sign as it is", () => {
  expect(pathSegments("/doc/100%.md")).toEqual(["doc", "100%.md"]);
});

it("finds the feature a document belongs to", () => {
  const [short, long] = [makeFeature({ id: "auth" }), makeFeature({ id: "auth-v2" })];
  const index = makeIndex({ features: [short, long] });
  expect(featureOf(index, "docs/shield/auth-v2/prd.md")).toBe(long);
  expect(featureOf(index, "docs/shield/note.md")).toBeUndefined();
  expect(featureOf({ ...index, docsDir: "." }, "auth/reviews/x.md")).toBe(short);
});
