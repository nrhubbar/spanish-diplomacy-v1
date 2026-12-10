/**
 * The message format: `{name}` placeholders and `{count, plural, =0 {...} one {# unit} other {# units}}`.
 * A placeholder whose value is missing stays in the text as written, so a mistake shows instead of
 * crashing a screen. Values are inserted once and never read again as message text.
 */

/** Values by placeholder name. A value left undefined counts as missing. */
export type Params = Readonly<Partial<Record<string, string | number>>>;

/** What formatting needs from the locale. */
export interface FormatContext {
  readonly number: (value: number) => string;
  readonly plural: (value: number) => string;
}

/** The index of the `}` that closes the `{` at `open`, or -1 when the message never closes it. */
function closing(message: string, open: number): number {
  let depth = 0;
  for (let index = open; index < message.length; index += 1) {
    const char = message[index];
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/** Each top-level `{...}` in a message: its start, its end, and the text between the braces. */
function* argumentsOf(
  message: string
): Generator<{ readonly body: string; readonly close: number; readonly open: number }> {
  let at = 0;
  for (;;) {
    const open = message.indexOf("{", at);
    if (open === -1) return;
    const close = closing(message, open);
    if (close === -1) return;
    yield { body: message.slice(open + 1, close), close, open };
    at = close + 1;
  }
}

/** The head of a plural argument: `count, plural,`. Its branches follow. */
const pluralPattern = /^\s*(\w+)\s*,\s*plural\s*,/u;

/** The branches of a plural argument, by selector (`=0`, `one`, `other`): each `{...}` and the word before it. */
function branchesOf(options: string): ReadonlyMap<string, string> {
  const branches = new Map<string, string>();
  let at = 0;
  for (const { body, close, open } of argumentsOf(options)) {
    branches.set(options.slice(at, open).trim(), body);
    at = close + 1;
  }
  return branches;
}

function formatArgument(body: string, params: Params, context: FormatContext): string {
  const plural = pluralPattern.exec(body);
  const name = (plural?.[1] ?? body).trim();
  const value = params[name];
  if (plural === null) {
    if (value === undefined) return `{${body}}`;
    return typeof value === "number" ? context.number(value) : value;
  }
  if (typeof value !== "number") return `{${body}}`;
  const branches = branchesOf(body.slice(plural[0].length));
  const branch = branches.get(`=${String(value)}`) ?? branches.get(context.plural(value)) ?? branches.get("other");
  return branch === undefined ? `{${body}}` : formatMessage(branch, params, context, context.number(value));
}

/** Fills a message. `count` is what `#` stands for inside a plural branch. */
export function formatMessage(message: string, params: Params, context: FormatContext, count?: string): string {
  const text = (part: string): string => (count === undefined ? part : part.replaceAll("#", count));
  let out = "";
  let at = 0;
  for (const { body, close, open } of argumentsOf(message)) {
    out += text(message.slice(at, open)) + formatArgument(body, params, context);
    at = close + 1;
  }
  return out + text(message.slice(at));
}

/** The names a message's top-level arguments use, in order: `{city}` and `{count, plural, ...}` give "city" and "count". */
export function argumentNames(message: string): readonly string[] {
  return [...argumentsOf(message)].map(({ body }) => (pluralPattern.exec(body)?.[1] ?? body).trim());
}
