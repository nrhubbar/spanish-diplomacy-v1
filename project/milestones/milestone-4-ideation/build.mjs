// Builds the Milestone 4 UX plan page (review tooling, not game code).
//   MARKED=/path/marked.esm.js node build.mjs [out.html]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mockups } from "./mockups.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const { marked } = await import(pathToFileURL(process.env.MARKED).href);
const out = process.argv[2] ?? join(here, "m4-ux-plan.html");
const read = (file) => readFileSync(join(here, file), "utf8");
// Third-party screenshots (images/ref-*.jpg) are kept out of the repository; without them the page shows a blank figure.
const image = (name) => {
  const file = join(here, "images", `${name}.jpg`);
  return existsSync(file) ? `data:image/jpeg;base64,${readFileSync(file).toString("base64")}` : "data:,";
};

const titles = { audience: "Who we build for", patterns: "The three patterns", map: "The map", orders: "Giving and changing orders", text: "Words", model: "Data model", scope: "Scope and order of work" };
const questions = JSON.parse(read("questions.json")).map((question) => {
  if (!titles[question.idea]) throw new Error(`unknown group ${question.idea}`);
  return { ...question, groupTitle: titles[question.idea] };
});

let md = read("content.md");
md = md.replace(/\{\{mock:([\w-]+)\}\}/g, (_, key) => { if (!mockups[key]) throw new Error(`no mockup ${key}`); return mockups[key]; });
md = md.replace(/\{\{img:([\w-]+)\}\}/g, (_, name) => image(name));
md = md.replace(/\{\{score:(\d)\}\}/g, (_, n) => `<span class="score ${Number(n) >= 3 ? "ok" : Number(n) === 2 ? "mid" : ""}">${[1, 2, 3, 4].map((i) => `<i${i <= Number(n) ? ' class="on"' : ""}></i>`).join("")}</span>${n}`);

const parts = [...md.matchAll(/<!--\s*section:([\w-]+)\s*-->/g)];
const toc = ["<ol>"];
let content = "";
parts.forEach((part, index) => {
  const key = part[1];
  const body = md.slice(part.index + part[0].length, index + 1 < parts.length ? parts[index + 1].index : md.length).trim();
  const html = marked.parse(body).replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, "</table></div>");
  const heading = (body.match(/^## (.+)$/m) || [])[1];
  if (heading) toc.push(`<li><a href="#${key}"><span>${heading}</span><span class="count"${questions.some((question) => question.idea === key) ? ` data-toc-idea="${key}"` : ""}></span></a></li>`);
  content += `<section class="sheet${key === "intro" ? " masthead-sheet" : ""}" id="${key}">\n${html}\n</section>\n`;
});
toc.push("</ol>");
for (const question of questions) if (!content.includes(`data-idea="${question.idea}"`)) throw new Error(`no section for ${question.idea}`);

const bases = ["phone-plain", "phone-selected", "phone-targets", "desk-selected"];
const imageVars = `:root{${bases.map((name) => `--img-${name}:url(${image(`base-${name}`)})`).join(";")}}`;

let page = readFileSync(join(here, "..", "milestone-3-ideation", "tools", "template.html"), "utf8");
const swap = (from, to) => { if (!page.includes(from)) throw new Error(`template changed: ${from.slice(0, 40)}`); page = page.replace(from, () => to); };
swap("<title>Milestone 3 Ideation</title>", "<title>Milestone 4 UX Plan</title>");
swap('var KEY = "m3-ideation-answers-v1";', 'var KEY = "m4-ux-plan-v1";');
swap('["# Milestone 3 ideation answers", ""]', '["# Milestone 4 UX plan answers", ""]');
swap("lg.appendChild(head); fs.appendChild(lg);", 'lg.appendChild(head); if (q.context) lg.appendChild(el("p", "q-ctx", q.context)); fs.appendChild(lg);');
swap("</style>", `${read("page.css")}\n${imageVars}\n</style>`);
swap("{{TOC}}", toc.join("\n"));
swap("{{CONTENT}}", content);
swap("{{QUESTIONS_JSON}}", JSON.stringify(questions).replace(/</g, "\\u003c"));
swap("{{WIDGETS_JS}}", "window.M3W = {};");
writeFileSync(out, page);
console.log(`wrote ${out}: ${questions.length} questions, ${parts.length} sections, ${(page.length / 1024).toFixed(0)} KB`);
