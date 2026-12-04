import { CfnOutput, Stack, type StackProps } from "aws-cdk-lib";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import type { Construct } from "constructs";

export interface AlertsStackProps extends StackProps {
  /** From the ALARM_EMAIL deploy parameter; never committed. */
  readonly alarmEmail: string;
}

/**
 * One SNS topic per stage that emails the owner. Later cards (the API, the store) point their
 * CloudWatch alarms at `topic`; AWS sends a confirmation mail on first deploy.
 */
export class AlertsStack extends Stack {
  readonly topic: sns.Topic;

  constructor(scope: Construct, id: string, props: AlertsStackProps) {
    super(scope, id, props);
    this.topic = new sns.Topic(this, "Alarms", { displayName: "Spanish Diplomacy alarms" });
    this.topic.addSubscription(new subscriptions.EmailSubscription(props.alarmEmail));
    new CfnOutput(this, "AlarmTopicArn", { value: this.topic.topicArn });
  }
}
