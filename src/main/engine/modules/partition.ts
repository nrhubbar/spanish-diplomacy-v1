import type { RuleModule } from "../modules";
import {
  partitionCanDigIn,
  partitionOrderVerdict,
  partitionRetreatAllowed,
  partitionValidateWithdraw
} from "../partition/orders";
import { provincesControl, provincesOccupation, provincesStanding } from "../partition/steps";
import { settleOccupation } from "../phases/06-occupation";
import { updateControl } from "../phases/08-control";

/** Today's territory control: the preset's parts of steps 6 and 8. */
const partitionSteps = { control: updateControl, occupation: settleOccupation };

/**
 * The partition area's modules. `provinces` derives territory control from the
 * sub-territories' holders (`partition/`): battle ground, occupation, the path rule and
 * withdrawals in step 6, standing-battle ground in step 7, and in step 8 the whole-territory flip, the pockets,
 * rail damage and control. Its hooks validate Withdraw and refuse moves out of contested ground,
 * require a path for retreats, and stop works growing in contested ground.
 */
export const partitionModules: readonly RuleModule[] = [
  { area: "partition", blocks: [], id: "none", steps: partitionSteps },
  {
    area: "partition",
    blocks: ["subTerritories"],
    hooks: {
      canDigIn: ({ scenario, state, territoryId }) => partitionCanDigIn(scenario, state, territoryId),
      orderVerdict: partitionOrderVerdict,
      retreatAllowed: partitionRetreatAllowed,
      validateOrder: { withdraw: partitionValidateWithdraw }
    },
    id: "provinces",
    steps: { control: provincesControl, occupation: provincesOccupation, standing: provincesStanding }
  }
];
