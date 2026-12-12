// Fails when a test pins an English sentence.
//   npm run check:wording
// A string literal of three or more words inside expect(...), getByText(...), getByRole(...),
// toHaveText(...), toHaveTextContent(...) or toContain(...) in src/test/**, e2e/** and integration/** must go
// through the catalog (t(key, params)) or a refusal code. Text that is not player wording (ids,
// file names) is allowed by `// wording-ok: <reason>` on the same line or the line above.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// The calls whose arguments are checked: what a test looks up, and what it compares against.
const triggers =
  /\b(?:expect|(?:get|getAll|find|findAll|query|queryAll)By(?:Text|Role|Label|LabelText|Title|PlaceholderText|AltText)|toBe|toEqual|toStrictEqual|toMatch|toContain|toContainText|toHaveText|toHaveTextContent|toHaveAccessibleName)\(/gu;
const MIN_WORDS = 3;

/** Whether a literal's text reads as three or more words. */
export function isSentence(text) {
  return text.split(/\s+/u).filter((word) => /\p{L}/u.test(word)).length >= MIN_WORDS;
}

/**
 * One pass over the source: the text with comments blanked (so a quote inside one opens nothing, and
 * offsets still line up) and the string literals that carry no interpolation.
 */
function scan(source) {
  let clean = "";
  const found = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") {
        clean += " ";
        i++;
      }
    } else if (ch === "/" && next === "*") {
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
        clean += source[i] === "\n" ? "\n" : " ";
        i++;
      }
      clean += "  ";
      i += 2;
    } else if (ch === "/" && /[(,=:[!&|?{};]$/u.test(clean.trimEnd()) && next !== " ") {
      // A regular expression: its quotes open nothing.
      let inClass = false;
      clean += ch;
      i++;
      while (i < source.length && source[i] !== "\n" && (inClass || source[i] !== "/")) {
        if (source[i] === "\\") clean += source[i++];
        else if (source[i] === "[") inClass = true;
        else if (source[i] === "]") inClass = false;
        clean += source[i++] ?? "";
      }
      clean += source[i] ?? "";
      i++;
    } else if ((ch === '"' || ch === "'" || ch === "`") && !(ch === "'" && /[A-Za-z]/u.test(source[i - 1] ?? ""))) {
      const start = i;
      let interpolated = false;
      i++;
      while (i < source.length && source[i] !== ch) {
        if (source[i] === "\\") i++;
        else if (ch === "`" && source[i] === "$" && source[i + 1] === "{") {
          interpolated = true;
          let depth = 0;
          do {
            if (source[i] === "{") depth++;
            else if (source[i] === "}") depth--;
            i++;
          } while (i < source.length && depth > 0);
          continue;
        }
        i++;
      }
      i++;
      clean += source.slice(start, i);
      if (!interpolated) found.push({ end: i, start, text: source.slice(start + 1, i - 1) });
    } else {
      clean += ch;
      i++;
    }
  }
  return { clean, found };
}

/**
 * The literals the call at `open` takes directly: its own arguments, the items of an array argument,
 * and a `name:` property (getByRole). A literal deeper in an object or another call is that call's own.
 */
function directLiterals(clean, open, all, firstOnly) {
  const byStart = new Map(all.map((literal) => [literal.start, literal]));
  const stack = [];
  const found = [];
  let i = open;
  let previous = "";
  while (i < clean.length) {
    const ch = clean[i];
    // expect(value, "message"): only the value is compared; the message is the test's own.
    if (firstOnly && ch === "," && stack.length === 1) break;
    if (byStart.has(i)) {
      const literal = byStart.get(i);
      const direct =
        stack.length === 1 ||
        (stack.length > 1 && stack.slice(1).every((open) => open === "[")) ||
        (stack.length === 2 && stack[1] === "{" && /\bname\s*:\s*$/u.test(previous));
      if (direct) found.push(literal.start);
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      i++;
      while (i < clean.length && clean[i] !== quote) i += clean[i] === "\\" ? 2 : 1;
    } else if (ch === "(" || ch === "[" || ch === "{") stack.push(ch);
    else if (ch === ")" || ch === "]" || ch === "}") {
      stack.pop();
      if (stack.length === 0) break;
    }
    previous = clean.slice(Math.max(0, i - 12), i + 1);
    i++;
  }
  return found;
}

/** The pinned sentences: `{ line, start, end, text }` for each, minus the `wording-ok` ones. */
export function findPinnedLiterals(source) {
  const { clean, found: literals } = scan(source);
  const all = literals.filter((literal) => isSentence(literal.text));
  const hits = new Set();
  for (const match of clean.matchAll(triggers)) {
    const open = match.index + match[0].length - 1;
    for (const start of directLiterals(clean, open, all, match[0] === "expect(")) hits.add(start);
  }
  const lines = source.split("\n");
  const marked = (line) =>
    /\/\/ wording-ok:/u.test(lines[line - 1] ?? "") || /\/\/ wording-ok:/u.test(lines[line - 2] ?? "");
  return all
    .filter((literal) => hits.has(literal.start))
    .map((literal) => ({ ...literal, line: clean.slice(0, literal.start).split("\n").length }))
    .filter((literal) => !marked(literal.line));
}

/** The 1-based line numbers where a test pins a sentence, each once. */
export function findPinnedWording(source) {
  return [...new Set(findPinnedLiterals(source).map((literal) => literal.line))];
}

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "baselines" ? [] : filesUnder(path);
    return /\.(?:ts|tsx|mjs|js)$/u.test(name) ? [path] : [];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = [];
  for (const root of ["src/test", "e2e", "integration"]) {
    for (const file of filesUnder(root)) {
      const source = readFileSync(file, "utf8");
      const lines = source.split("\n");
      for (const line of findPinnedWording(source)) problems.push(`${file}:${line}: ${lines[line - 1].trim()}`);
    }
  }
  if (problems.length > 0) {
    console.error(
      `wording: ${problems.length} test line(s) pin an English sentence. Assert through t(key, params) or a code, ` +
        "or add `// wording-ok: <reason>` for text that is not player wording.\n" +
        problems.join("\n")
    );
    process.exit(1);
  }
  console.log("wording: no test pins an English sentence.");
}
