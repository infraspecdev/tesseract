// What a search finds by name. The index the app already has holds every name.

import type { DocRef, Index } from "../api/types";
import { docUrl } from "../markdown/links";
import { featureUrl, planUrl } from "../shell/FeatureHeader";
import { REVIEW_TITLES, runFiles, runName } from "../shell/reviews";
import { matches } from "./searchMatch";

export interface Name {
  to: string;
  name: string;
  /** Where it is, and its file or folder name. */
  about: string;
}

const fileName = (path: string) => path.split("/").at(-1)!;

/** Features by title or folder, then files by title or file name: those of the
 * features, the design docs, and the other files. Each file once. */
export function findNames(index: Index, query: string): Name[] {
  const found = new Map<string, Name>();
  const add = (to: string, name: string, about: string, also: string) => {
    if (!found.has(to) && (matches(name, query) || matches(also, query))) {
      found.set(to, { to, name, about });
    }
  };
  const addFile = (where: string, { path, title }: DocRef, to = docUrl(path)) =>
    add(to, title, `${where}, ${fileName(path)}`, fileName(path));

  for (const feature of index.features) {
    add(featureUrl(feature), feature.title, `Feature, ${feature.id}`, feature.id);
  }
  for (const feature of index.features) {
    for (const doc of feature.documents) {
      addFile(feature.title, doc, doc.kind === "plan_json" ? planUrl(feature) : undefined);
    }
    for (const doc of feature.other) addFile(feature.title, doc);
    for (const [type, runs] of Object.entries(feature.reviews)) {
      for (const run of runs) {
        const where = `${feature.title}, ${REVIEW_TITLES[type as keyof typeof REVIEW_TITLES]} review ${runName(run)}`;
        for (const doc of runFiles(run)) addFile(where, doc);
      }
    }
  }
  for (const doc of index.designDocs) addFile("Design docs", doc);
  for (const doc of index.other) addFile("Other files", doc);
  return [...found.values()];
}
