import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import type { Secrets } from "../../app/ports";

/** Secrets Manager as the secrets port: the secret's text, never an empty one. The client is made at the first read. */
export const secretsManager = (given?: Pick<SecretsManagerClient, "send">): Secrets => {
  let client = given;
  return {
    read: async (secretId) => {
      client ??= new SecretsManagerClient({});
      const answer = await client.send(new GetSecretValueCommand({ SecretId: secretId }));
      if (answer.SecretString === undefined || answer.SecretString === "")
        throw new Error("The push signing key secret is empty.");
      return answer.SecretString;
    }
  };
};
