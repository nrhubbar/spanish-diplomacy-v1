import { loadAppRegistry } from "../scenarios/appRegistry";
import { answerPlan, type PlanAnswer, type PlanMessage } from "./planPool";

/** A planning worker's entry: loads the scenarios once, then plans each seat it is sent (`planPool.ts`). */
const scope = self as unknown as {
  onmessage: ((event: { readonly data: PlanMessage }) => void) | null;
  postMessage: (answer: PlanAnswer) => void;
};
const registry = loadAppRegistry();

scope.onmessage = ({ data }) => {
  registry.then(
    (loaded) => {
      scope.postMessage(answerPlan((id) => loaded.require(id), data));
    },
    (error: unknown) => {
      scope.postMessage({ error: String(error), id: data.id, ok: false });
    }
  );
};
