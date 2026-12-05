/**
 * Which push services the server will call. A subscription's endpoint is a URL the browser chose,
 * so without a list a caller could aim the server at any address. Only https, the default port,
 * no credentials, and a host that belongs to a known push service.
 */
const exactHosts: readonly string[] = ["fcm.googleapis.com", "updates.push.services.mozilla.com"];
const suffixHosts: readonly string[] = [".notify.windows.com", ".push.apple.com"];

export const maxEndpointLength = 1000;

/** The endpoint as a URL if it may be called, else `undefined`. */
export function allowedEndpoint(endpoint: string): URL | undefined {
  if (endpoint.length > maxEndpointLength) return undefined;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "" || url.hash !== "") return undefined;
  const host = url.hostname.toLowerCase();
  if (exactHosts.includes(host) || suffixHosts.some((suffix) => host.endsWith(suffix) && host.length > suffix.length)) return url;
  return undefined;
}
