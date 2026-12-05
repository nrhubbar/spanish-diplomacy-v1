import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { createHandler } from "./index.mjs";

const ssm = new SSMClient({});
const cache = new Map();
const getSecret = async (name) => {
  if (!cache.has(name)) {
    const { Parameter } = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
    cache.set(name, Parameter?.Value ?? "");
  }
  return cache.get(name);
};

export const handler = createHandler({
  domain: process.env.SITE_DOMAIN,
  clientId: process.env.GOOGLE_CLIENT_ID,
  allowedEmails: (process.env.ALLOWED_EMAILS ?? "").split(",").filter((e) => e !== ""),
  keyPairId: process.env.KEY_PAIR_ID,
  secretNames: { googleClientSecret: process.env.GOOGLE_SECRET_PARAM, cookiePrivateKey: process.env.COOKIE_KEY_PARAM },
  getSecret
});
