import { createSocketApp } from "../app/socket";
import { cloudSocket, socketAdapter } from "../platform/cloud/socket";

export const handler = socketAdapter(createSocketApp(cloudSocket()));
