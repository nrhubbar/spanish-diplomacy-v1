/**
 * Cognito's pre-sign-up and pre-token triggers. One rule for both: the email Google vouched for
 * must be on this stage's allow-list, or the sign-in is refused (the thrown message is all the
 * person sees). Pre-sign-up stops an unlisted person from ever getting an account; pre-token stops
 * someone removed from the list from getting a new token. The list is read from the environment,
 * set at deploy time from a parameter, never from the repository. An empty list admits nobody.
 */
export function createHandler(allowedEmails) {
  const allowed = new Set(allowedEmails.map((email) => email.trim().toLowerCase()).filter((email) => email !== ""));
  return async (event) => {
    const attributes = event?.request?.userAttributes ?? {};
    const email = typeof attributes.email === "string" ? attributes.email.trim().toLowerCase() : "";
    const verified = attributes.email_verified === true || attributes.email_verified === "true";
    // Google always verifies; an address nobody verified is not an address to trust.
    if (email === "" || !verified || !allowed.has(email))
      throw new Error("This email address is not on the list for this game.");
    return event;
  };
}
