// Downloads the pinned DynamoDB Local jar (once, sha256 checked) and starts it to prove Java and the
// jar work together. The tests do the same on their own; this makes the first test run quick.
import { startDynamoLocal } from "../src/test/server/dynamoLocal.ts";

const emulator = await startDynamoLocal();
if (emulator === undefined) {
  console.error("DynamoDB Local did not start: needs Java (mise install) and a network for the first download.");
  process.exit(1);
}
console.log(`DynamoDB Local is ready (${emulator.endpoint}).`);
emulator.stop();
