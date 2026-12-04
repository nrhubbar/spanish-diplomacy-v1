import { createHandler } from "./index.mjs";

export const handler = createHandler((process.env.ALLOWED_EMAILS ?? "").split(","));
