/**
 * Looks through a reply, however deeply nested, for what must never leave the server: the dice's
 * entropy (or anything that looks like a seed or a stream) and raw bytes. Returns where it found
 * each one, as a path like `turn.report.finalState.seed`.
 *
 * Three kinds of finding:
 *  - a KEY whose name says randomness (entropy, seed, nonce, stream, bytes, ...). Dice RESULTS are
 *    part of the game (a report says what was rolled); the stream they came from is not.
 *  - a list of 16 or more whole numbers, every one 0 to 255 (a byte array, as JSON writes one).
 *  - a STRING that is 48 or more hex digits, or 43 or more base64 characters with no break in them:
 *    32 random bytes written either way. Ids and words in this API have hyphens, and the longest
 *    id is far shorter.
 */
const secretKey =
  /^(entropy|seeds?|nonces?|salt|streams?|rng|rngstate|randomness|random|bytes|rollstream|rollseed|diceseed|dicebytes|resolveentropy)$/iu;
const hex = /^[0-9a-f]{48,}$/iu;
const base64 = /^[A-Za-z0-9+/]{43,}={0,2}$/u;

/**
 * Looks for strings a seat must never be sent (a secret clause's marker amount, an id salt, the text of attached orders):
 * wherever they are, in any key or value. `where` names the reply for the message.
 */
export function scanForMarkers(value: unknown, markers: readonly string[], where = "reply"): string[] {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return markers
    .filter((marker) => marker !== "" && text.includes(marker))
    .map((marker) => `${where} holds "${marker}"`);
}

export function scanForLeaks(value: unknown, path = "$"): string[] {
  if (typeof value === "string")
    return hex.test(value) || base64.test(value) ? [`${path} is a long hex or base64 string`] : [];
  if (Array.isArray(value)) {
    const found: string[] = [];
    if (
      value.length >= 16 &&
      value.every((item) => typeof item === "number" && Number.isInteger(item) && item >= 0 && item <= 255)
    )
      found.push(`${path} is a list of ${String(value.length)} byte-sized numbers`);
    value.forEach((item, index) => {
      found.push(...scanForLeaks(item, `${path}[${String(index)}]`));
    });
    return found;
  }
  if (typeof value === "object" && value !== null) {
    // The engine's view keeps an empty `next` (the id counters, never in it): anything in it is a counter that leaked.
    return Object.entries(value).flatMap(([key, item]) => [
      ...(secretKey.test(key) ? [`${path}.${key} is named like randomness`] : []),
      ...(key === "next" && typeof item === "object" && item !== null && Object.keys(item as object).length > 0
        ? [`${path}.next holds a counter`]
        : []),
      ...scanForLeaks(item, `${path}.${key}`)
    ]);
  }
  return [];
}
