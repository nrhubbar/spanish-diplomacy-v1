import { createAuthorizer } from "../app/socket";
import { authorizerAdapter, cloudAuthorizer } from "../platform/cloud/socket";

export const handler = authorizerAdapter(createAuthorizer(cloudAuthorizer()));
