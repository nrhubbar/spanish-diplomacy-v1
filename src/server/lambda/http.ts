import { createApp } from "../app";
import { cloud, httpAdapter } from "../platform/cloud";

export const handler = httpAdapter(createApp(cloud()));
