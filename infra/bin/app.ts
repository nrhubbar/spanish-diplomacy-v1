import { paramsFromEnv } from "../lib/config.ts";
import { App } from "aws-cdk-lib";
import { buildApp, optionsFromEnv, selectionFromEnv } from "../lib/app.ts";

// STAGE=dev|prod deploys one stage; without it (synth, diff) both are built.
buildApp(selectionFromEnv(process.env["STAGE"]), paramsFromEnv(), new App(), optionsFromEnv());
