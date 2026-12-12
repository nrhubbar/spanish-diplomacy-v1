import { AssetHashType, Duration } from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { buildSync, type BuildResult } from "esbuild";
import type { Construct } from "constructs";
import type { LogLevel } from "./config.ts";

const sourceDir = new URL("../../src/server/lambda", import.meta.url).pathname;

/**
 * What a bundle leaves to the Lambda runtime's own AWS SDK: the service clients the cloud platform
 * imports. Everything else is bundled, `@aws-sdk/core` too: the API's generated server (src/api) uses
 * its restJson1 codec at the version the game pins, not whichever the runtime ships.
 */
export const lambdaExternals: readonly string[] = ["@aws-sdk/client-*", "@aws-sdk/lib-*"];

/**
 * Bundles `src/server/lambda/<file>` into `<outDir>/index.js` with esbuild (infra's own dependency), the
 * AWS SDK clients left to the runtime. Errors and warnings are printed and fail the build.
 */
export function bundleLambda(file: string, outDir: string): BuildResult<{ metafile: true }> {
  return buildSync({
    bundle: true,
    entryPoints: [`${sourceDir}/${file}`],
    external: [...lambdaExternals],
    format: "cjs",
    logLevel: "warning",
    metafile: true,
    minify: true,
    outfile: `${outDir}/index.js`,
    platform: "node",
    target: "node22"
  });
}

/**
 * A server entry as Lambda code, bundled in this process: no Docker and nothing in the game's own
 * dependencies (what NodejsFunction does, minus its search for esbuild in the game's node_modules).
 * The asset's hash is the bundle's, so an unrelated source change redeploys nothing.
 */
export function bundled(file: string): lambda.Code {
  return lambda.Code.fromAsset(sourceDir, {
    assetHashType: AssetHashType.OUTPUT,
    bundling: {
      image: lambda.Runtime.NODEJS_22_X.bundlingImage,
      local: {
        tryBundle: (outputDir) => {
          bundleLambda(file, outputDir);
          return true;
        }
      }
    }
  });
}

export interface GameLambdaProps {
  readonly code: lambda.Code;
  readonly description: string;
  readonly environment?: Record<string, string>;
  /** Default `index.handler`, the bundle's export. */
  readonly handler?: string;
  /** The function's `LOG_LEVEL` (the stage's, `StageConfig.logLevel`). */
  readonly logLevel: LogLevel;
  /** The id of the function's log group, next to it in the same scope (see `gameLambda`). */
  readonly logsId: string;
  readonly memorySize: number;
  readonly timeout: Duration;
  readonly onFailure?: lambda.IDestination;
  readonly retryAttempts?: number;
}

/**
 * One of the game's Lambdas: Node 22 on ARM, its own log group kept 30 days, the stage's `LOG_LEVEL`. A function rather than a
 * construct on purpose: the function and its log group stay direct children of `scope` under the ids
 * they always had, so their logical ids (and the retained log groups) do not move.
 */
export function gameLambda(scope: Construct, id: string, props: GameLambdaProps): lambda.Function {
  const { environment, logsId, logLevel, handler = "index.handler", ...rest } = props;
  return new lambda.Function(scope, id, {
    ...rest,
    architecture: lambda.Architecture.ARM_64,
    environment: { ...environment, LOG_LEVEL: logLevel },
    handler,
    logGroup: new LogGroup(scope, logsId, { retention: RetentionDays.ONE_MONTH }),
    runtime: lambda.Runtime.NODEJS_22_X
  });
}
