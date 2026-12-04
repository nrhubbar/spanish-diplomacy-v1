export interface TriggerEvent {
  request?: { userAttributes?: Record<string, unknown> };
  [key: string]: unknown;
}
export function createHandler(allowedEmails: readonly string[]): (event: TriggerEvent) => Promise<TriggerEvent>;
