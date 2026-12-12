import { createApp } from "../app";
import { cloud, workerAdapter } from "../platform/cloud";

export const handler = workerAdapter(createApp(cloud()));
