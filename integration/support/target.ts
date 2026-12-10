import { inject } from "vitest";
import type { Capabilities } from "./env";
import type { Provided } from "./provided";
import "./provided";

/** The API a run plays against, as the suites see it. */
export interface Target {
  readonly baseUrl: string;
  readonly capabilities: Capabilities;
  readonly kind: "dev" | "local";
  /** The server with the fast clock, when there is one. */
  readonly fastUrl?: string;
  readonly orderedUrl?: string;
  readonly downUrl?: string;
  /** A unique tag for this run, to put in names. */
  readonly runId: string;
  readonly socketUrl?: string;
  /** The Authorization header value for person number `slot` of a suite (0, 1, 2 ...). `label` names the person locally. */
  authorization(slot: number, label: string): Promise<string>;
}

const memo = new Map<string, Promise<string>>();

/** Cognito's USER_PASSWORD_AUTH over plain HTTPS: an id token for one test user. No AWS credentials, no SDK. */
async function cognitoIdToken(
  cognito: { clientId: string; region: string },
  email: string,
  password: string
): Promise<string> {
  const response = await fetch(`https://cognito-idp.${cognito.region}.amazonaws.com/`, {
    body: JSON.stringify({
      AuthFlow: "USER_PASSWORD_AUTH",
      AuthParameters: { PASSWORD: password, USERNAME: email },
      ClientId: cognito.clientId
    }),
    headers: {
      "content-type": "application/x-amz-json-1.1",
      "x-amz-target": "AWSCognitoIdentityProviderService.InitiateAuth"
    },
    method: "POST"
  });
  const body = (await response.json()) as { AuthenticationResult?: { IdToken?: string }; message?: string };
  const token = body.AuthenticationResult?.IdToken;
  if (!response.ok || token === undefined)
    throw new Error(
      `Cognito refused to sign in a test user (HTTP ${String(response.status)}${body.message === undefined ? "" : `: ${body.message}`}).`
    );
  return token;
}

export function currentTarget(): Target {
  const given: Provided = inject("target");
  return {
    ...given,
    authorization: (slot, label) => {
      if (given.kind === "local") return Promise.resolve(`Dev ${given.runId}-${label}`);
      const person = given.people[slot];
      if (person === undefined)
        throw new Error(
          `This suite needs person ${String(slot + 1)}, but the dev target has ${String(given.people.length)}.`
        );
      // A value that is already an Authorization header (`Dev ana`, for trying the dev path against a local server) is sent as it is.
      if ("idToken" in person)
        return Promise.resolve(person.idToken.startsWith("Dev ") ? person.idToken : `Bearer ${person.idToken}`);
      const key = `${String(slot)}:${person.email}`;
      const cognito = given.cognito;
      if (cognito === undefined)
        throw new Error("INTEGRATION_COGNITO_CLIENT_ID is needed to sign in test users with a password.");
      // Id tokens last an hour; a run is shorter. One sign-in per person per process.
      if (!memo.has(key))
        memo.set(
          key,
          cognitoIdToken(cognito, person.email, person.password).then((token) => `Bearer ${token}`)
        );
      return memo.get(key) ?? Promise.reject(new Error("unreachable"));
    }
  };
}
