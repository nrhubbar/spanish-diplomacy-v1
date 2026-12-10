import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

/** The server folder's fence: it may use the rules and the game service, and never anything that draws. */
const root = resolve(import.meta.dirname, "../../..");
const eslint = new ESLint({ cwd: root });
const restricted = async (code: string, file = "src/server/store/port.ts"): Promise<readonly string[]> => {
  const [result] = await eslint.lintText(code, { filePath: join(root, file) });
  return (result?.messages ?? [])
    .filter((message) => message.ruleId === "no-restricted-imports")
    .map((message) => message.message);
};

describe("the server's import fence", () => {
  it.each([
    ["react", 'import "react";'],
    ["react-dom", 'import "react-dom/client";'],
    ["redux", 'import "@reduxjs/toolkit";'],
    ["three", 'import "three";'],
    ["state", 'import "../../main/state/store";'],
    ["screens", 'import "../../main/screens/World";'],
    ["components", 'import "../../main/components/Button";'],
    ["map", 'import "../../main/map/camera";'],
    ["presentation", 'import "../../main/presentation/words/refusals";'],
    ["i18n", 'import "../../main/i18n/useT";'],
    ["the device's host", 'import "../../main/game/localHost";'],
    ["tests", 'import "../../test/support/support";']
  ])(
    "refuses an import of %s",
    async (_name, code) => {
      expect(await restricted(code)).not.toEqual([]);
    },
    60_000
  );

  it("allows the engine, the computer player, the game service and the scenario loader", async () => {
    const code = [
      'import "../../main/engine/types";',
      'import "../../main/ai/computerPlayer";',
      'import "../../main/game/service";',
      'import "../../main/scenarios/loader";'
    ].join("\n");
    expect(await restricted(code)).toEqual([]);
  }, 60_000);

  it.each([
    ["the game service", "src/main/game/service.ts", 'import "../../server/store/port";'],
    ["a screen", "src/main/screens/CreditsScreen.tsx", 'import "../../server/store/memory";'],
    ["a state slice", "src/main/state/store.ts", 'import "../../server/store";'],
    ["the engine", "src/main/engine/types.ts", 'import "@aws-sdk/lib-dynamodb";'],
    ["the components", "src/main/components/Flag.tsx", 'import "@smithy/core";']
  ])(
    "keeps the server and its AWS packages out of the app: %s may not import them",
    async (_name, file, code) => {
      expect(await restricted(code, file)).not.toEqual([]);
    },
    60_000
  );

  it("holds today: no file under src/server imports a UI layer", () => {
    const files = (directory: string): string[] =>
      readdirSync(directory).flatMap((name) =>
        statSync(join(directory, name)).isDirectory() ? files(join(directory, name)) : [join(directory, name)]
      );
    const imports = files(join(root, "src/server"))
      .filter((file) => file.endsWith(".ts"))
      .flatMap((file) => [...readFileSync(file, "utf8").matchAll(/from "([^"]+)"/gu)].map((match) => match[1] ?? ""));
    expect(
      imports.filter((target) => /main\/(state|screens|components|map|presentation|assets|i18n)\b|^react/u.test(target))
    ).toEqual([]);
    expect(imports.length).toBeGreaterThan(10);
  });
});
