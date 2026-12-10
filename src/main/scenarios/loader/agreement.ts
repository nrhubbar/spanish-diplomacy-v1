import type { Scenario } from "../../engine/types";
import type { ScenarioDocument } from "../schema/scenarioSchema";
import type { Unbranded } from "./branded";

/**
 * Compile-time checks that the Zod schemas and the engine's hand-written types agree: each
 * scenario block, as Zod parses it, fills the engine type it becomes, but for the id brands the
 * loader stamps. A field added to one and not the other fails the build here. Blocks the loader
 * reshapes field by field (units, territories, the roster, the opening treaties) are checked by
 * the conversion functions that build them.
 */
type Agrees<Parsed, Engine> = [Parsed] extends [Unbranded<Engine>] ? true : false;
type Expect<Check extends true> = Check;
type Block<Name extends keyof ScenarioDocument> = NonNullable<ScenarioDocument[Name]>;
type Rules<Name extends keyof Scenario> = NonNullable<Scenario[Name]>;

export type SchemaAgreement = [
  Expect<Agrees<Block<"air">, Rules<"air">>>,
  Expect<Agrees<Block<"calendar">, Rules<"calendar">>>,
  Expect<Agrees<Block<"combat">, Rules<"combat">>>,
  // The opening treaties are converted by the loader (`@type` clauses become typed ones).
  Expect<Agrees<Omit<Block<"diplomacy">, "start">, Omit<Rules<"diplomacy">, "start">>>,
  Expect<Agrees<Block<"improvements">, Rules<"improvements">>>,
  Expect<Agrees<Block<"manifest">, Rules<"manifest">>>,
  Expect<Agrees<Block<"movement">, Rules<"movement">>>,
  Expect<Agrees<Block<"recruitment">, Rules<"recruitment">>>,
  Expect<Agrees<Block<"rules">, Rules<"rules">>>,
  Expect<Agrees<Block<"upkeep">, Rules<"upkeep">>>,
  Expect<Agrees<Block<"weather">, Rules<"weather">>>,
  Expect<Agrees<NonNullable<Block<"victory">["goals"]>, NonNullable<Rules<"victory">["goals"]>>>,
  Expect<Agrees<Block<"resources">[number], Rules<"resources">[number]>>,
  Expect<Agrees<Block<"development">[number], Rules<"development">[number]>>,
  Expect<Agrees<Block<"buildings">[number], Rules<"buildings">[number]>>,
  Expect<Agrees<Block<"generals">["traits"][number], Rules<"generalTraits">[number]>>
];
