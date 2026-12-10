import { GenerateRandomCommand, KMSClient } from "@aws-sdk/client-kms";
import type { Entropy } from "../../entropy/fetch";

/** KMS GenerateRandom as the entropy port. A short or missing answer is an error, never padded. */

/** A call that hangs must not hold a turn: a short timeout, and a few attempts (the SDK backs off between them). */
export const kmsClientOptions = {
  maxAttempts: 3,
  requestHandler: { connectionTimeout: 1000, requestTimeout: 3000 }
} as const;

export const kmsRandom = (client: Pick<KMSClient, "send"> = new KMSClient(kmsClientOptions)): Entropy => ({
  generate: async (bytes) => {
    const out = await client.send(new GenerateRandomCommand({ NumberOfBytes: bytes }));
    if (out.Plaintext === undefined || out.Plaintext.length !== bytes)
      throw new Error("KMS returned the wrong amount of random bytes.");
    return Uint8Array.from(out.Plaintext);
  }
});
