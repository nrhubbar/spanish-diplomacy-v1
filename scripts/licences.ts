import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";

/** One library the game ships, as the Credits screen lists it. */
export interface ShippedLicence {
  readonly name: string;
  readonly version: string;
  readonly licence: string;
  readonly author?: string;
  readonly text?: string;
}

export const licencesFile = "software-licences.json";

/** The game's own package: not a credit. */
const ownPackage = "spanish-diplomacy";

/** `.../node_modules/@scope/pkg/x.js` is `.../node_modules/@scope/pkg`; a module outside node_modules has no package. */
export function packageRootOf(moduleId: string): string | undefined {
  const marker = "/node_modules/";
  const at = moduleId.lastIndexOf(marker);
  if (at < 0) return undefined;
  const parts = moduleId
    .slice(at + marker.length)
    .split("?")[0]
    ?.split("/");
  const name = parts?.[0]?.startsWith("@") === true ? parts.slice(0, 2) : parts?.slice(0, 1);
  if (name === undefined || name.length === 0 || name.some((part) => part === "")) return undefined;
  return moduleId.slice(0, at + marker.length) + name.join("/");
}

/** The ways a package spells its licence file: LICENSE, license.md, Licence.txt, COPYING... */
const licenceFileNames: readonly string[] = ["license", "licence", "copying"].flatMap((base) =>
  [base, base.toUpperCase(), base.charAt(0).toUpperCase() + base.slice(1)].flatMap((spelled) =>
    ["", ".md", ".txt"].map((ending) => spelled + ending)
  )
);

/** A NOTICE file (Apache-2.0 asks that it travels with the code). */
const noticeFileNames: readonly string[] = ["NOTICE", "NOTICE.md", "NOTICE.txt", "Notice", "notice"];

function authorOf(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "name" in value && typeof value.name === "string")
    return value.name;
  return undefined;
}

/** The roots of a package's own `dependencies`, found beside it or in the `node_modules` it stands in. */
function dependencyRoots(root: string, read: (path: string) => string | undefined): readonly string[] {
  const raw = read(join(root, "package.json"));
  if (raw === undefined) return [];
  let names: string[];
  try {
    names = Object.keys((JSON.parse(raw) as { dependencies?: Record<string, string> }).dependencies ?? {});
  } catch {
    return [];
  }
  const marker = "/node_modules/";
  const outer = root.includes(marker) ? root.slice(0, root.lastIndexOf(marker) + marker.length - 1) : undefined;
  return names.flatMap((name) =>
    [join(root, "node_modules", name), ...(outer === undefined ? [] : [join(outer, name)])]
      .filter((candidate) => read(join(candidate, "package.json")) !== undefined)
      .slice(0, 1)
  );
}

/**
 * Every shipped package and what it depends on, so a library bundled inside another's file (rrweb inside
 * `@rrweb/record`) is credited too.
 */
export function withDependencies(
  roots: Iterable<string>,
  read: (path: string) => string | undefined
): readonly string[] {
  const seen = new Set<string>();
  const queue = [...roots];
  for (let root = queue.shift(); root !== undefined; root = queue.shift()) {
    if (seen.has(root)) continue;
    seen.add(root);
    queue.push(...dependencyRoots(root, read));
  }
  return [...seen];
}

/** What each package root's `package.json` says, and its licence file's text. De-duplicated by name and version, sorted by name. */
export function collectLicences(
  roots: Iterable<string>,
  read: (path: string) => string | undefined
): readonly ShippedLicence[] {
  const found = new Map<string, ShippedLicence>();
  for (const root of roots) {
    const raw = read(join(root, "package.json"));
    if (raw === undefined) continue;
    let manifest: Record<string, unknown>;
    try {
      manifest = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      continue;
    }
    const { name, version, license } = manifest;
    if (typeof name !== "string" || typeof version !== "string" || name === ownPackage) continue;
    const key = `${name}@${version}`;
    if (found.has(key)) continue;
    const author = authorOf(manifest["author"]);
    const licenceText = licenceFileNames.map((file) => read(join(root, file))).find((body) => body !== undefined);
    const notice = noticeFileNames.map((file) => read(join(root, file))).find((body) => body !== undefined);
    const text =
      licenceText === undefined ? notice : notice === undefined ? licenceText : `${licenceText}\n\nNOTICE\n\n${notice}`;
    found.set(key, {
      name,
      version,
      licence: typeof license === "string" ? license : "UNKNOWN",
      ...(author === undefined ? {} : { author }),
      ...(text === undefined ? {} : { text })
    });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

const permission =
  'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';

const isc =
  'Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.';

const bsdConditions =
  "Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:\n\n1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.\n\n2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.";
const bsdThird =
  "\n\n3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.";
const bsdWarranty =
  '\n\nTHIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.';

/** The standard wording of the permissive licences, for packages that ship no licence file. Apache-2.0 is long and always copied from a package that carries it. */
const standardTexts: Readonly<Record<string, (holder: string) => string>> = {
  "0BSD": (holder) =>
    `Copyright (c) ${holder}\n\n${isc.replace(", provided that the above copyright notice and this permission notice appear in all copies", "")}`,
  "BSD-2-Clause": (holder) => `Copyright (c) ${holder}\n\n${bsdConditions}${bsdWarranty}`,
  "BSD-3-Clause": (holder) => `Copyright (c) ${holder}\n\n${bsdConditions}${bsdThird}${bsdWarranty}`,
  ISC: (holder) => `Copyright (c) ${holder}\n\n${isc}`,
  MIT: (holder) => `Copyright (c) ${holder}\n\n${permission}`
};

/**
 * Gives every package a licence text. A package that shipped none gets the standard wording of its
 * licence, under its author's name (or "the <name> contributors"); Apache-2.0 gets the text another
 * Apache package carries. A package left without text is for the caller to warn about.
 */
export function withLicenceTexts(entries: readonly ShippedLicence[]): readonly ShippedLicence[] {
  const apache = entries.find(
    (entry) => entry.licence === "Apache-2.0" && entry.text !== undefined && entry.text.includes("Apache License")
  )?.text;
  return entries.map((entry) => {
    if (entry.text !== undefined) return entry;
    const holder = entry.author ?? `the ${entry.name} contributors`;
    const standard = standardTexts[entry.licence];
    if (standard !== undefined) return { ...entry, text: standard(holder) };
    if (entry.licence === "Apache-2.0" && apache !== undefined)
      return { ...entry, text: `Copyright ${holder}\n\n${apache}` };
    return entry;
  });
}

/** The packages that still have no text or no licence name: shipping them unlabelled needs a person's eye. */
export function unlicensed(entries: readonly ShippedLicence[]): readonly string[] {
  return entries
    .filter((entry) => entry.text === undefined || entry.licence === "UNKNOWN")
    .map((entry) => `${entry.name}@${entry.version}`);
}

function readIfThere(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

/**
 * Writes `software-licences.json` beside the built page: every package that went into the bundle, with its
 * licence. The Credits screen fetches it when Software opens. The dev server answers the same path from
 * the project's `dependencies`, so Credits works there too.
 */
export function licencePlugin(): Plugin {
  return {
    name: "spanish-diplomacy-licences",
    generateBundle(_options, bundle) {
      let ids = Object.values(bundle).flatMap((item) => (item.type === "chunk" ? item.moduleIds : []));
      if (ids.length === 0) {
        this.warn("The bundle lists no module ids; reading them from the module graph.");
        ids = [...this.getModuleIds()];
      }
      const roots = withDependencies(new Set(ids.flatMap((id) => packageRootOf(id) ?? [])), readIfThere);
      const list = withLicenceTexts(collectLicences(roots, readIfThere));
      for (const name of unlicensed(list)) this.warn(`${name} ships without a licence text or name.`);
      this.emitFile({ type: "asset", fileName: licencesFile, source: JSON.stringify(list) });
    },
    configureServer(server) {
      server.middlewares.use(`/${licencesFile}`, (_request, response) => {
        const project = JSON.parse(readFileSync(resolve("package.json"), "utf8")) as {
          readonly dependencies?: Record<string, string>;
        };
        const roots = Object.keys(project.dependencies ?? {}).map((name) => resolve("node_modules", name));
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify(withLicenceTexts(collectLicences(roots, readIfThere))));
      });
    }
  };
}
