// Builds the Milestone 4 Revision 4 question page (review tooling, not game code).
//   node build.mjs [out.html]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mockups } from "./mockups.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? join(here, "m4r4-questions.html");
const read = (file) => readFileSync(join(here, file), "utf8");
const questions = JSON.parse(read("questions.json"));

let html = read("content.html").replace(/\{\{mock:(\w+)\}\}/g, (_, key) => {
  if (!mockups[key]) throw new Error(`no mockup ${key}`);
  return mockups[key];
}).replace(/\{\{HEADING\}\}/g, "Units");
const parts = [...html.matchAll(/<!--\s*section:([\w-]+)\s*-->/g)];
const toc = ["<ol>"];
let content = "";
parts.forEach((part, index) => {
  const key = part[1];
  const body = html.slice(part.index + part[0].length, index + 1 < parts.length ? parts[index + 1].index : html.length).trim();
  const heading = (body.match(/<h[12]>(.+?)<\/h[12]>/) || [])[1];
  if (heading) toc.push(`<li><a href="#${key}"><span>${heading}</span><span class="count"${questions.some((q) => q.idea === key) ? ` data-toc-idea="${key}"` : ""}></span></a></li>`);
  content += `<section class="sheet${key === "intro" ? " masthead-sheet masthead" : ""}" id="${key}">\n${body}\n</section>\n`;
});
toc.push("</ol>");
for (const q of questions) if (!content.includes(`data-idea="${q.idea}"`)) throw new Error(`no section for ${q.idea}`);

let page = readFileSync(join(here, "..", "milestone-3-ideation", "tools", "template.html"), "utf8");
const swap = (from, to) => { if (!page.includes(from)) throw new Error(`template changed: ${from.slice(0, 40)}`); page = page.replace(from, () => to); };
swap("<title>Milestone 3 Ideation</title>", "<title>Milestone 4 Revision 4 Questions</title>");
swap('var KEY = "m3-ideation-answers-v1";', 'var KEY = "m4r4-questions-v1";');
swap('["# Milestone 3 ideation answers", ""]', '["# Milestone 4 Revision 4 answers", ""]');
swap("lg.appendChild(head); fs.appendChild(lg);", 'lg.appendChild(head); if (q.context) lg.appendChild(el("p", "q-ctx", q.context)); fs.appendChild(lg);');
swap("</style>", `${read("page.css")}\n</style>`);
swap("{{TOC}}", toc.join("\n"));
swap("{{CONTENT}}", content);
swap("{{QUESTIONS_JSON}}", JSON.stringify(questions).replace(/</g, "\\u003c"));
swap("{{WIDGETS_JS}}", "window.M3W = {};");
writeFileSync(out, page);
console.log(`wrote ${out}: ${questions.length} questions, ${parts.length} sections, ${(page.length / 1024).toFixed(0)} KB`);
