/**
 * What the computer players say (Milestone 5, phase B2): the chat engine's computer side. The
 * rules of channels and caps are the engine's (`engine/chat/`); the commands that call this are the
 * game service's (`game/chat.ts`).
 */
export { acknowledge, answerQuestion, bandOf, type Given, type Question } from "./answer";
export { choose, type Choice } from "./choose";
export { judgeStatements } from "./judge";
export { attacksOf, planAnswer, type Own, type Plan, type Statement } from "./plan";
export { swayFor } from "./swayedMark";
export { toneOf, understandText, type Tone, type Understood } from "./understand";
