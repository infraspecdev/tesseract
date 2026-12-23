import { readFileSync } from "node:fs";
import license from "rollup-plugin-license";
import type { Plugin } from "vite";

const FILE = "THIRD_PARTY_LICENSES.txt";

/** These let anyone pass the code on, if the licence text goes with it. */
const ALLOWED = new Set([
  "MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "OFL-1.1", "0BSD", "Unlicense", "CC0-1.0",
]);

/** Others, each checked by hand. The licence must be exactly this one. */
const CHECKED: Record<string, { license: string; note?: string }> = {
  // Lays out one kind of Mermaid flowchart. The EPL allows passing on built code if
  // it says where the source is (section 3.1).
  elkjs: {
    license: "EPL-2.0",
    note: "The source code is available under the same licence from https://github.com/kieler/elkjs",
  },
};

/** For packages that are published without their licence text: the copyright line from
 * their repository. All of them are under the MIT licence. */
const COPYRIGHT: [RegExp, string][] = [
  [/^mermaid$/, "Copyright (c) 2014 - 2022 Knut Sveidqvist"],
  [/^micromark(-|$)/, "Copyright (c) 2020 Titus Wormer <tituswormer@gmail.com>"],
  [/^format$/, "Copyright 2010 - 2014 Sami Samhuri sami@samhuri.net"],
];

interface Package {
  name: string;
  version: string;
  license: string;
  text: string;
  notice: string;
}

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const mitText = (copyright: string) =>
  read("node_modules/react/LICENSE").replace(/^Copyright .*$/m, copyright);

/** Throws if the package may not be passed on, or its licence text is not known. */
function check(found: Package): Package {
  const { name, version } = found;
  const text = found.text.trim();
  // khroma, for one, names its licence only in the text.
  const id = (found.license || (/^(The )?MIT License/.test(text) ? "MIT" : "")).replace(/[()]/g, "");
  const isAllowed = id.split(" OR ").some((one) => ALLOWED.has(one)) || CHECKED[name]?.license === id;
  if (!isAllowed) {
    throw new Error(`${name} ${version} has the licence "${id}". Check that it allows passing the `
      + "code on, then add it to scripts/licenses.ts.");
  }
  const copyright = id === "MIT" ? COPYRIGHT.find(([names]) => names.test(name))?.[1] : undefined;
  if (!text && !copyright) {
    throw new Error(`${name} ${version} has no licence text. Add its copyright line to scripts/licenses.ts.`);
  }
  return { ...found, license: id, text: text || mitText(copyright!).trim() };
}

/** What the bundler does not report: fonts, and the few helpers Vite adds. */
function unreported(): Package[] {
  const { dependencies } = JSON.parse(read("package.json"));
  const fonts = Object.keys(dependencies).filter((name) => name.startsWith("@fontsource/"));
  return [...fonts, "vite"].map((name) => {
    const { version, license } = JSON.parse(read(`node_modules/${name}/package.json`));
    const text = read(`node_modules/${name}/${name === "vite" ? "LICENSE.md" : "LICENSE"}`);
    // The rest of Vite's file is about what is inside Vite itself.
    return { name, version, license, text: text.split("\n# Licenses of bundled dependencies")[0], notice: "" };
  });
}

const RULE = "-".repeat(80);

function describe({ name, version, license: id, text, notice }: Package): string {
  const parts = [`${name} ${version}\nLicence: ${id}`, CHECKED[name]?.note, text, notice.trim()];
  return parts.filter(Boolean).join("\n\n").replace(/\r\n?/g, "\n");
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Writes the licences of everything in the build next to it. The build fails if one
 * of them does not allow that. */
export function licenses(): Plugin[] {
  let packages: Package[] = [];
  return [
    license({
      thirdParty: {
        multipleVersions: true,
        output: (found) => {
          packages = found.map((one) => ({
            name: one.name!, version: one.version!, license: one.license ?? "",
            text: one.licenseText ?? "", notice: one.noticeText ?? "",
          }));
        },
      },
    }) as Plugin,
    {
      name: "write-licenses",
      generateBundle() {
        const all = [...packages, ...unreported()].map(check)
          // Not localeCompare, which can differ between machines.
          .sort((a, b) => compare(a.name, b.name) || compare(a.version, b.version));
        const source = ["The Shield viewer contains the following software.", ...all.map(describe)]
          .join(`\n\n${RULE}\n\n`);
        this.emitFile({ type: "asset", fileName: FILE, source: `${source}\n` });
      },
    },
  ];
}
