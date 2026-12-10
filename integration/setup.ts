import { afterEach } from "vitest";
import { takeProblems } from "./support/recorder";

/** Run-wide rules (leaks, unknown refusal codes) fail the test that was running when they were broken. */
afterEach(() => {
  const problems = takeProblems();
  if (problems.length > 0)
    throw new Error(`The API broke a rule that applies to every reply:\n  ${problems.join("\n  ")}`);
});
