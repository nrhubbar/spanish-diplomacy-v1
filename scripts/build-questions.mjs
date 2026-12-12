// Builds an owner question page: rendered mockups, multiple-choice questions with notes, answers
// kept in the browser and a "Copy my answers" button (review tooling, not game code).
//
//   node scripts/build-questions.mjs <folder> "<Page title>"
//
// The folder holds:
//   content.html    sections, each opened by <!-- section:<key> -->, holding an <h1>/<h2> and a
//                   <div class="questions" data-idea="<key>"></div> where its questions go;
//                   {{mock:<name>}} places a mockup
//   questions.json  [{ id, idea: <section key>, text, context?, multi?, options?: [{ label, rationale, recommended? }] }]
//                   (a question without options is a short answer: a text box only)
//   mockups.mjs     optional: export const mockups = { <name>: "<html>" }
//   page.css        optional: styles for the mockups
// It writes <folder>/questions.html; publish that file as an artifact (skill: revision-kickoff).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const folder = resolve(process.argv[2] ?? "");
const title = process.argv[3] ?? "Questions";
if (!existsSync(join(folder, "questions.json"))) throw new Error(`no questions.json in ${folder}`);
const read = (file) => readFileSync(join(folder, file), "utf8");
const optional = (file) => (existsSync(join(folder, file)) ? read(file) : "");
const questions = JSON.parse(read("questions.json"));
const { mockups = {} } = existsSync(join(folder, "mockups.mjs"))
  ? await import(pathToFileURL(join(folder, "mockups.mjs")).href)
  : {};

const html = read("content.html").replace(/\{\{mock:(\w+)\}\}/g, (_, key) => {
  if (!mockups[key]) throw new Error(`no mockup ${key}`);
  return mockups[key];
});
const parts = [...html.matchAll(/<!--\s*section:([\w-]+)\s*-->/g)];
const toc = ["<ol>"];
let content = "";
parts.forEach((part, index) => {
  const key = part[1];
  const body = html
    .slice(part.index + part[0].length, index + 1 < parts.length ? parts[index + 1].index : html.length)
    .trim();
  const heading = (body.match(/<h[12]>(.+?)<\/h[12]>/) || [])[1];
  if (heading)
    toc.push(
      `<li><a href="#${key}"><span>${heading}</span><span class="count"${questions.some((q) => q.idea === key) ? ` data-toc-idea="${key}"` : ""}></span></a></li>`
    );
  content += `<section class="sheet${index === 0 ? " masthead-sheet masthead" : ""}" id="${key}">\n${body}\n</section>\n`;
});
toc.push("</ol>");
for (const q of questions) if (!content.includes(`data-idea="${q.idea}"`)) throw new Error(`no section for ${q.idea}`);

let page = readFileSync(join(here, "questions-template.html"), "utf8");
const swap = (from, to) => {
  if (!page.includes(from)) throw new Error(`template changed: ${from.slice(0, 40)}`);
  page = page.replace(from, () => to);
};
const key = `questions-${basename(folder)}-v1`;
swap("<title>Milestone 3 Ideation</title>", `<title>${title}</title>`);
swap('var KEY = "m3-ideation-answers-v1";', `var KEY = "${key}";`);
swap('["# Milestone 3 ideation answers", ""]', JSON.stringify([`# ${title}: answers`, ""]));
swap(
  "lg.appendChild(head);\n      fs.appendChild(lg);",
  'lg.appendChild(head);\n      if (q.context) lg.appendChild(el("p", "q-ctx", q.context));\n      fs.appendChild(lg);'
);
swap(
  "</style>",
  `.q .q-ctx { font-size: 0.84rem; color: var(--ink-soft); margin: 0 0 8px; max-width: 72ch; }\n${optional("page.css")}\n</style>`
);
// Short-answer questions (no options): a larger box labelled as the answer, and no "(no option chosen)" line.
swap(
  'var nl = el("label", "notes-label", "Other / notes");',
  'var short = !(q.options && q.options.length); var nl = el("label", "notes-label", short ? "Your answer" : "Other / notes");'
);
swap(
  'ta.rows = 1;\n      ta.placeholder = "Optional: another option, a condition, or a reason";',
  'ta.rows = short ? 3 : 1;\n      ta.placeholder = short ? "Type your answer" : "Optional: another option, a condition, or a reason";'
);
swap(
  'lines.push("  - Answer: " + (picked.length ? picked.join("; ") : "(no option chosen)"));',
  'if (q.options && q.options.length) lines.push("  - Answer: " + (picked.length ? picked.join("; ") : "(no option chosen)"));'
);
swap("{{TOC}}", toc.join("\n"));
swap("{{CONTENT}}", content);
swap("{{QUESTIONS_JSON}}", JSON.stringify(questions).replace(/</g, "\\u003c"));
swap("{{WIDGETS_JS}}", "window.M3W = {};");
const out = join(folder, "questions.html");
writeFileSync(out, page);
console.log(
  `wrote ${out}: ${questions.length} questions, ${parts.length} sections, ${(page.length / 1024).toFixed(0)} KB`
);
