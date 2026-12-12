import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Node by default; a test that needs a DOM says so with a `// @vitest-environment jsdom` first line.
    environment: "node",
    // .claude/** holds agent worktrees (their tests are other checkouts); infra/** is the CDK app.
    exclude: ["e2e/**", "node_modules/**", "build/**", ".claude/**", "infra/**"],
    setupFiles: ["src/test/setup.ts"],
    // Full user flows in jsdom, measured with coverage, share the CPU with every other test file
    // (and the harness smoke run). The slowest takes 11 s on the CI host, and a longer limit only
    // lengthens a test that would fail.
    testTimeout: 60_000,
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "text", "html"],
      reportsDirectory: "build/coverage",
      include: ["src/main/**/*.{ts,tsx}", "src/sim/**/*.ts", "src/server/**/*.ts", "src/api/**/*.ts"],
      // src/api/client and src/api/server are generated from the model (`npm run api:gen`) and tested by their generator.
      exclude: ["src/main/main.tsx", "src/main/**/*.json", "src/sim/cli.ts", "src/api/client/**", "src/api/server/**"],
      thresholds: {
        branches: 93,
        functions: 92,
        lines: 92,
        statements: 92,
        // The server's own bar, on CI, where its DynamoDB tests must run (they skip on a machine
        // with no Java, and the global numbers alone would then hide a gap in src/server).
        ...(process.env["CI"] === "true"
          ? { "src/server/**": { branches: 93, functions: 92, lines: 92, statements: 92 } }
          : {})
      }
    }
  }
});
