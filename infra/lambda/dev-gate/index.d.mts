export interface GateDeps {
  domain: string;
  clientId: string;
  allowedEmails: string[];
  keyPairId: string;
  getSecret: (name: string) => Promise<string>;
  secretNames: { googleClientSecret: string; cookiePrivateKey: string };
  fetchImpl?: typeof fetch;
  now?: () => number;
  randomState?: () => string;
}
export interface GateEvent {
  rawPath: string;
  queryStringParameters?: Record<string, string>;
  cookies?: string[];
}
export interface GateResult {
  statusCode: number;
  headers: Record<string, string>;
  cookies?: string[];
  body?: string;
}
export function cloudfrontBase64(buffer: Buffer): string;
export function signedCookies(args: {
  domain: string;
  keyPairId: string;
  privateKey: string;
  expires: number;
}): Record<string, string>;
export function idTokenClaims(idToken: string): Record<string, unknown>;
export function createHandler(deps: GateDeps): (event: GateEvent) => Promise<GateResult>;
