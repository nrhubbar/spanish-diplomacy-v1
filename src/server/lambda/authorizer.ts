import { createSocketApp } from "../app/socket";
import { authorizerAdapter, cloudSocket } from "../platform/cloud/socket";

export const handler = authorizerAdapter(createSocketApp(cloudSocket()));
