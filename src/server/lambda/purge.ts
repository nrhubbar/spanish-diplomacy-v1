import { createApp } from "../app";
import { cloud, purgeAdapter } from "../platform/cloud";

export const handler = purgeAdapter(createApp(cloud()));
