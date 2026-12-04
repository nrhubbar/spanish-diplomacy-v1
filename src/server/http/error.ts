/**
 * What a log line says about a thrown error: its name and message, cut short and on one line.
 * Never its properties (an SDK error can carry a request, a record or bytes) and never its stack.
 */
export function describeError(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : "a value that is not an error was thrown";
  return text.replaceAll(/\s+/gu, " ").slice(0, 300);
}
