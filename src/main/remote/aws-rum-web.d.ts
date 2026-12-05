/**
 * The few parts of `aws-rum-web` the wrapper uses. Declared here so the wrapper type-checks with
 * the same shape whether or not the package's own types are resolved first.
 */
declare module "aws-rum-web" {
  export interface AwsRumConfig {
    allowCookies?: boolean;
    disableAutoPageView?: boolean;
    enableXRay?: boolean;
    endpoint?: string;
    identityPoolId?: string;
    recordResourceUrl?: boolean;
    sessionSampleRate?: number;
    telemetries?: unknown[];
  }
  export class AwsRum {
    constructor(applicationId: string, applicationVersion: string, region: string, config?: AwsRumConfig);
    recordError(error: unknown): void;
    recordEvent(eventType: string, eventData: object): void;
    recordPageView(pageId: string): void;
    disable(): void;
  }
}
