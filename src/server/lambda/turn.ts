import { createApp } from "../app";
import { cloud, turnAdapter } from "../platform/cloud";

export const handler = turnAdapter(createApp(cloud()));
