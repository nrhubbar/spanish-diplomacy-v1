import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

/** The server's shape (src/server/README.md): thin entries, one place for the AWS SDK, nothing local in a Lambda. */
const root = resolve(import.meta.dirname, "../../..");
const server = join(root, "src/server");
const entries = readdirSync(join(server, "lambda")).filter((name) => name.endsWith(".ts"));
const source = (file: string): string => readFileSync(file, "utf8");
const filesUnder = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(join(directory, entry.name)) : [join(directory, entry.name)]
  );
const importsOf = (text: string): string[] =>
  [...text.matchAll(/(?:from|import) "([^"]+)"/gu)].map((match) => match[1] ?? "");

describe("the Lambda entry files", () => {
  it("are the six the stacks name", () => {
    expect(entries.sort()).toEqual(["authorizer.ts", "http.ts", "purge.ts", "socket.ts", "turn.ts", "worker.ts"]);
  });

  it.each(entries)(
    "%s is short, and only builds the application from the cloud platform and hands it to an adapter",
    (name) => {
      const text = source(join(server, "lambda", name));
      const code = text
        .split("\n")
        .filter(
          (line) =>
            line.trim() !== "" &&
            !line.trim().startsWith("//") &&
            !line.trim().startsWith("*") &&
            !line.trim().startsWith("/*")
        );
      expect(code.length).toBeLessThanOrEqual(40);
      // The socket pair is built from the socket-only slice (no scenarios, no engine); the other three from the whole application.
      const socketOnly = name === "socket.ts" || name === "authorizer.ts";
      expect(importsOf(text).sort()).toEqual(
        socketOnly ? ["../app/socket", "../platform/cloud/socket"] : ["../app", "../platform/cloud"]
      );
      // No branching, no loops, no limits: a call, and nothing else.
      expect(text).not.toMatch(/\b(if|for|while|switch|try|catch|throw)\b|\?|&&|\|\|/u);
      const built = {
        "authorizer.ts": /^export const handler = \w+\(createAuthorizer\(cloudAuthorizer\(\)\)\);$/mu,
        "socket.ts": /^export const handler = \w+\(createSocketApp\(cloudSocket\(\)\)\);$/mu
      }[name];
      expect(text).toMatch(built ?? /^export const handler = \w+\(createApp\(cloud\(\)\)\);$/mu);
    }
  );
});

describe("where the AWS SDK may be imported", () => {
  it("only under src/server/platform/cloud", () => {
    const outside = filesUnder(server).filter(
      (file) =>
        file.endsWith(".ts") &&
        !file.startsWith(join(server, "platform/cloud")) &&
        /@(aws-sdk|smithy)\//u.test(source(file))
    );
    expect(outside).toEqual([]);
    const inside = filesUnder(join(server, "platform/cloud")).filter((file) => /@aws-sdk\//u.test(source(file)));
    expect(inside.length).toBeGreaterThan(4);
  });

  it("and the cloud platform never reaches the local one, nor the dev sign-in", () => {
    const text = filesUnder(join(server, "platform/cloud")).map(source).join("\n");
    expect(importsOf(text).filter((target) => /platform\/local|\/test\//u.test(target))).toEqual([]);
    expect(text).not.toMatch(/Dev <|devTokens/u);
  });
});

describe("the application reaches the world only through ports", () => {
  const eslint = new ESLint({ cwd: root });
  const messages = async (file: string, code: string): Promise<readonly string[]> => {
    const [result] = await eslint.lintText(code, { filePath: join(root, file) });
    return (result?.messages ?? [])
      .filter((message) => message.ruleId === "no-restricted-syntax" || message.ruleId === "no-restricted-globals")
      .map((message) => message.message);
  };

  it.each([
    ["the environment", 'export const a = process.env["X"];'],
    ["the wall clock", "export const a = Date.now();"],
    ["the wall clock as a value", "export const a = { now: Date.now };"],
    ["a new Date()", "export const a = new Date();"],
    ["the console", 'export const a = () => { console.log("x"); };'],
    ["a global fetch", 'export const a = () => fetch("https://x");'],
    ["random bytes", 'import { randomBytes } from "node:crypto";\nexport const a = randomBytes(8);'],
    ["Math.random", "export const a = Math.random();"]
  ])(
    "refuses %s in the application and in a feature",
    async (_name, code) => {
      expect(await messages("src/server/app/index.ts", code)).not.toEqual([]);
      expect(await messages("src/server/socket/handlers.ts", code)).not.toEqual([]);
    },
    60_000
  );

  it("allows a Date made from a value, and the platforms their own clocks", async () => {
    expect(await messages("src/server/app/index.ts", "export const a = new Date(5);")).toEqual([]);
    expect(await messages("src/server/platform/cloud/parts.ts", "export const a = [Date.now(), console.log];")).toEqual(
      []
    );
  }, 60_000);
});

describe("the import fence", () => {
  const eslint = new ESLint({ cwd: root });
  const refused = async (file: string, code: string): Promise<readonly string[]> => {
    const [result] = await eslint.lintText(code, { filePath: join(root, file) });
    return (result?.messages ?? [])
      .filter((message) => message.ruleId === "no-restricted-imports")
      .map((message) => message.message);
  };

  it.each([
    ["the application", "src/server/app/index.ts", 'import "@aws-sdk/client-kms";'],
    ["a feature folder", "src/server/http/lobby.ts", 'import "@aws-sdk/lib-dynamodb";'],
    ["a Lambda entry", "src/server/lambda/http.ts", 'import "@smithy/core";'],
    ["the local platform", "src/server/platform/local/index.ts", 'import "@aws-sdk/client-dynamodb";'],
    ["the application importing the cloud platform", "src/server/app/index.ts", 'import "../platform/cloud";'],
    ["a feature importing a cloud adapter", "src/server/socket/handlers.ts", 'import "../platform/cloud/gateway";'],
    ["a feature importing the local platform", "src/server/store/port.ts", 'import "../platform/local";'],
    ["a Lambda importing the local platform", "src/server/lambda/http.ts", 'import "../platform/local";'],
    ["the local platform importing the cloud one", "src/server/platform/local/index.ts", 'import "../cloud";'],
    ["the cloud platform importing the local one", "src/server/platform/cloud/index.ts", 'import "../local";']
  ])(
    "refuses %s",
    async (_name, file, code) => {
      expect(await refused(file, code)).not.toEqual([]);
    },
    60_000
  );

  it.each([
    ["the cloud platform and the AWS SDK", "src/server/platform/cloud/kms.ts", 'import "@aws-sdk/client-kms";'],
    ["a Lambda entry and the cloud platform", "src/server/lambda/http.ts", 'import "../platform/cloud";'],
    [
      "the cloud platform and the application's ports",
      "src/server/platform/cloud/gateway.ts",
      'import "../../app/ports";'
    ]
  ])(
    "allows %s",
    async (_name, file, code) => {
      expect(await refused(file, code)).toEqual([]);
    },
    60_000
  );
});
