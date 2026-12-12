/** The model's limit on a push endpoint (`PushEndpoint` in model/push.smithy): long enough for every real one. */
export const maxEndpointLength = 1000;

/**
 * Which push services the server will call. A subscription's endpoint is a URL the browser chose,
 * so without a list a caller could aim the server at any address. Only https, the default port,
 * no credentials, and a host that belongs to a known push service.
 */
const exactHosts: readonly string[] = ["fcm.googleapis.com", "updates.push.services.mozilla.com"];
const suffixHosts: readonly string[] = [".notify.windows.com", ".push.apple.com"];

/** The endpoint as a URL if it may be called, else `undefined`. */
export function allowedEndpoint(endpoint: string): URL | undefined {
  if (endpoint.length > maxEndpointLength || !URL.canParse(endpoint)) return undefined;
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "" || url.hash !== "")
    return undefined;
  const host = url.hostname.toLowerCase();
  if (exactHosts.includes(host) || suffixHosts.some((suffix) => host.endsWith(suffix) && host.length > suffix.length))
    return url;
  return undefined;
}
