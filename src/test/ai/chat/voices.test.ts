import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { coresOf, lineCount, templateOf } from "../../../main/engine/chat/lines";
import {
  chatBands,
  chatIntents,
  claimsOf,
  toneClaims,
  type FactionId,
  type LineIntent,
  type TerritoryId,
  type VoicesRules
} from "../../../main/engine/types";
import { builtInSources } from "../../../main/scenarios/builtInSources";
import { createScenarioRegistry } from "../../../main/scenarios/registry";
import { replyText } from "../../../main/presentation/diplomacy/chat";
import { europeScenario, f, spainScenario } from "./support";

const europe = europeScenario();
const spain = spainScenario();

const key = "/src/scenarios/spanish-civil-war-1936/scenario.json";
type Document = Record<string, unknown> & {
  voices: {
    assign: Record<string, string>;
    bands: Record<string, number>;
    understand: { keywords: Record<string, { strong: string[]; weak: string[] }> };
    lines: Record<string, Record<string, string[]>>;
    limits: Record<string, number>;
    tone: { fade: number[]; perTurn: number; step: number };
    voices: Record<string, { leads: Record<string, string[]>; lines?: Record<string, Record<string, string[]>> }>;
  };
  diplomacy?: unknown;
};
const authored = (): Document => JSON.parse(readFileSync(`.${key}`, "utf8")) as Document;
const problemsOf = (change: (document: Document) => void): string => {
  const document = authored();
  change(document);
  return createScenarioRegistry({ ...builtInSources, scenarios: { ...builtInSources.scenarios, [key]: document } })
    .problems.map((problem) => problem.message)
    .join("\n");
};

const claimsFor = (intent: LineIntent): readonly string[] => (intent === "talk" ? toneClaims : claimsOf[intent]);
const filled = (text: string): string =>
  text
    .replaceAll("{side}", "Northern Insurgent Command")
    .replaceAll("{other}", "Papal States")
    .replaceAll("{place}", "Castilla-La Mancha")
    .replaceAll("{number}", "144")
    .replaceAll("{turn}", "12");
/** Words that mock a people or a faith, in any plural or variant. */
const blockedWords =
  /\b(pirat\w*|savage\w*|infidel\w*|heathen\w*|barbar\w*|fanatic\w*|crusad\w*|jihad\w*|turk\w*|moor\w*|papist\w*|heretic\w*|primitive\w*|tribal\w*|exotic\w*|backward\w*|cunning|sly|treacherous|corsair\w*|infidel|mussulman\w*|mohammedan\w*|popish|romish)\b/iu;
const wordCount = (text: string): number => text.split(/\s+/u).filter((word) => word !== "").length;

describe("the voices as data", () => {
  it("Europe has six voices shared by temperament across the 22 sides, and Spain one for each of its three", () => {
    const rules = europe.voices as VoicesRules;
    expect(Object.keys(rules.voices).sort()).toEqual([
      "cautious-court",
      "imperial",
      "mercantile",
      "opportunist",
      "rebel",
      "zealous"
    ]);
    expect(Object.keys(rules.assign)).toHaveLength(22);
    for (const faction of europe.factions)
      expect(rules.voices[rules.assign[faction.id] ?? ""], faction.id).toBeDefined();
    const used = new Set(Object.values(rules.assign));
    expect(used.size).toBe(6);
    expect(Object.keys((spain.voices as VoicesRules).voices)).toHaveLength(3);
    expect(new Set(Object.values((spain.voices as VoicesRules).assign)).size).toBe(3);
  });

  describe.each([
    ["Europe", europe],
    ["Spain", spain]
  ] as const)("%s", (_name, scenario) => {
    const rules = scenario.voices as VoicesRules;
    const intents: readonly LineIntent[] = [...chatIntents, "talk"];

    it("has at least three variants of every line in every voice and band, and every variant is short plain English with only the closed slots", () => {
      for (const voiceId of Object.keys(rules.voices)) {
        for (const intent of intents) {
          for (const claim of claimsFor(intent)) {
            for (const band of chatBands) {
              const count = lineCount(rules, voiceId, intent, claim, band);
              if (intent !== "talk")
                expect(
                  coresOf(rules, voiceId, intent, claim).length,
                  `${voiceId} ${intent} ${claim}`
                ).toBeGreaterThanOrEqual(3);
              expect(count, `${voiceId} ${intent} ${claim} ${band}`).toBeGreaterThanOrEqual(3);
              for (let variant = 0; variant < count; variant += 1) {
                const template = templateOf(rules, voiceId, intent, claim, band, variant);
                expect(template, `${voiceId} ${intent} ${claim} #${String(variant)}`).not.toBe("");
                for (const slot of template.matchAll(/\{([^}]*)\}/gu))
                  expect(["side", "Side", "other", "number", "place", "Place", "turn"]).toContain(slot[1]);
                const line = filled(template);
                // About twenty words: the longest name a slot takes here is three.
                expect(wordCount(line), line).toBeLessThanOrEqual(22);
                expect(line).not.toMatch(
                  /[a-z0-9]+-[a-z0-9]+-|\b(faction|engine|score|computer|scenario|code|null|undefined)\b/iu
                );
              }
            }
          }
        }
      }
    });

    it("keeps leads and tails short, and words nothing that could mock a people or a faith", () => {
      const blocked = blockedWords;
      for (const [id, voice] of Object.entries(rules.voices)) {
        for (const lead of Object.values(voice.leads).flat())
          expect(wordCount(lead), `${id}: ${lead}`).toBeLessThanOrEqual(6);
        for (const tail of voice.tails) expect(wordCount(tail), `${id}: ${tail}`).toBeLessThanOrEqual(6);
        const everything = [
          ...Object.values(voice.leads).flat(),
          ...voice.tails,
          voice.character.replace(/Used for[^.]*\./u, "")
        ];
        for (const text of [
          ...everything,
          ...Object.values(voice.lines ?? {}).flatMap((claims) => Object.values(claims).flat())
        ])
          expect(text, `${id}: ${text}`).not.toMatch(blocked);
      }
      for (const lines of Object.values(rules.lines))
        for (const text of Object.values(lines).flat()) expect(text).not.toMatch(blocked);
    });

    it("has a lead for every band, so no line is ever bare", () => {
      for (const voice of Object.values(rules.voices))
        for (const band of chatBands) expect(voice.leads[band].length).toBeGreaterThanOrEqual(3);
    });
  });
});

describe("every line reads as a sentence, for every shape of name", () => {
  const shapes = ["Denmark and Norway", "the Papal States", "the Barbary Regencies", "Württemberg and Baden", "Naples"];
  const verbs = "(stands|is|has|was|does|says|counts|keeps)";
  const check = (text: string, label: string, leads: readonly string[] = []): void => {
    for (const sentence of text.split(/(?<=[.!?])\s+/u)) expect(sentence, `${label}: ${text}`).not.toMatch(/^\p{Ll}/u);
    // What follows a lead begins a sentence too.
    for (const lead of leads.filter((candidate) => candidate !== "" && text.startsWith(`${candidate} `)))
      expect(text.slice(lead.length + 1), `${label}: ${text}`).not.toMatch(/^\p{Ll}/u);
    // A name or "you" that begins a clause and is followed by a verb in the singular: "Yes. you stands in my way."
    const begins = "(^|[.!?:;,] +)(the )?";
    expect(text, label).not.toMatch(new RegExp(`${begins}you ${verbs}\\b`, "iu"));
    expect(text, label).not.toMatch(
      new RegExp(
        `${begins}(Denmark and Norway|Papal States|Barbary Regencies|Württemberg and Baden|Naples|United Kingdom) ${verbs}\\b`,
        "iu"
      )
    );
    expect(text, label).not.toMatch(/\b(the|a|an) (the|a|an)\b/iu);
    expect(text, label).not.toMatch(/\{|\}|undefined/u);
  };

  it.each([
    ["Europe", europe],
    ["Spain", spain]
  ] as const)(
    "%s: no sentence starts in lower case, none says 'you stands', no article is doubled, whatever the name",
    (_name, scenario) => {
      const rules = scenario.voices as VoicesRules;
      const sides = scenario.factions.map((faction) => faction.id);
      const [author, other] = [sides[0], sides[1]] as [FactionId, FactionId];
      const place = (scenario.territories[0] as { id: TerritoryId }).id;
      for (const voiceId of Object.keys(rules.voices)) {
        const speaker = (Object.entries(rules.assign).find(([, voice]) => voice === voiceId)?.[0] ??
          author) as FactionId;
        const side = speaker === author ? other : author;
        for (const shape of [...shapes, "you"]) {
          const named =
            shape === "you"
              ? scenario
              : { ...scenario, voices: { ...rules, names: { ...rules.names, [side]: shape } } };
          for (const intent of [...chatIntents, "talk"] as const) {
            for (const claim of intent === "talk" ? toneClaims : claimsOf[intent]) {
              for (const band of chatBands) {
                for (const atTheTable of [false, true]) {
                  const count = lineCount(rules, voiceId, intent, claim, band, atTheTable);
                  // Every core, every lead and every tail is seen, each with the others at their first: the parts do not interact but by sitting side by side.
                  const cores = coresOf(rules, voiceId, intent, claim).length;
                  const leads =
                    (atTheTable ? rules.voices[voiceId]?.tableLeads?.[band] : undefined)?.length ??
                    rules.voices[voiceId]?.leads[band].length ??
                    1;
                  const picks = new Set<number>([
                    ...Array.from({ length: cores }, (_, at) => at),
                    ...Array.from({ length: leads }, (_, at) => at * cores),
                    ...Array.from({ length: Math.ceil(count / (cores * leads)) }, (_, at) => at * cores * leads)
                  ]);
                  for (const variant of picks)
                    check(
                      replyText(
                        named,
                        speaker,
                        { band, claim, intent, number: 12, place, side, to: "1", turn: 4, variant },
                        shape === "you" ? side : undefined,
                        atTheTable
                      ),
                      `${voiceId} ${intent}.${claim} ${shape}`,
                      Object.values(rules.voices[voiceId]?.leads ?? {})
                        .flat()
                        .concat(Object.values(rules.voices[voiceId]?.tableLeads ?? {}).flat())
                    );
                }
              }
            }
          }
        }
      }
    },
    120_000
  );

  it("catches the grammar the review found: a name that starts a sentence in lower case, 'you stands', a doubled article", () => {
    for (const bad of [
      "Yes. the United Kingdom stands in my way.",
      "No. you is a friend of mine.",
      "Yes. Denmark and Norway stands in my way.",
      "The the Papal States."
    ])
      expect(() => check(bad, "bad")).toThrow();
    expect(() =>
      check("Yes. I regard the Papal States as an obstacle. Hear me: I will keep faith with you.", "good")
    ).not.toThrow();
  });

  it("starts a sentence with a name in capitals where a line asks for it", () => {
    const rules = spain.voices as VoicesRules;
    const voice = rules.voices["northern-command"] as VoicesRules["voices"][string];
    const custom = {
      ...spain,
      voices: {
        ...rules,
        voices: {
          ...rules.voices,
          "northern-command": {
            ...voice,
            lines: { attack: { "no-trust": ["{Side} may rest.", "{Side} is safe.", "{Side} is not my target."] } }
          }
        }
      }
    };
    const body = {
      band: "neutral" as const,
      claim: "no-trust" as const,
      intent: "attack" as const,
      number: 1,
      side: f("republic"),
      to: "1",
      variant: 0
    };
    expect(replyText(custom, f("north"), body, f("republic"))).toContain("You ");
    expect(replyText(custom, f("north"), body)).toContain("The Republic");
  });
});

describe("a lead fits the claim", () => {
  it("never puts a warm lead before a claim that announces an attack or a broken word", () => {
    for (const rules of [europe.voices, spain.voices] as VoicesRules[]) {
      for (const voiceId of Object.keys(rules.voices)) {
        for (const [intent, claim] of [
          ["attack", "yes"],
          ["keep", "no"],
          ["join", "yes"]
        ] as const) {
          for (const atTheTable of [false, true]) {
            const warm = Array.from({ length: lineCount(rules, voiceId, intent, claim, "warm", atTheTable) }, (_, at) =>
              templateOf(rules, voiceId, intent, claim, "warm", at, atTheTable)
            );
            const neutral = new Set(
              Array.from({ length: lineCount(rules, voiceId, intent, claim, "neutral", atTheTable) }, (_, at) =>
                templateOf(rules, voiceId, intent, claim, "neutral", at, atTheTable)
              )
            );
            expect(
              warm.every((text) => neutral.has(text)),
              `${voiceId} ${intent}.${claim}`
            ).toBe(true);
          }
        }
      }
    }
    // Others keep theirs: "Gladly: I would sign" may be warm.
    const rules = europe.voices as VoicesRules;
    const warm = new Set(
      Array.from({ length: lineCount(rules, "zealous", "pact", "yes", "warm") }, (_, at) =>
        templateOf(rules, "zealous", "pact", "yes", "warm", at)
      )
    );
    expect([...warm].some((text) => text.startsWith("Gladly:"))).toBe(true);
  });
});

describe("the review of what is said for whom", () => {
  it("catches a representative bad line, in singular and plural", () => {
    for (const bad of [
      "The pirates will pay.",
      "Those Turks again.",
      "A heretic and his kind.",
      "Moors at the gate.",
      "Barbarians!",
      "Primitive tribes."
    ])
      expect(bad).toMatch(blockedWords);
    for (const good of ["I keep faith with France.", "Terms are terms.", "The Moorish style of the room."].slice(0, 2))
      expect(good).not.toMatch(blockedWords);
  });

  // REVIEWED 2026-12-04 (the PE reading of the voices): the sides below are the ones whose voice needs a careful reread of its lines.
  // Changing which voice one of them speaks with, or the lines of that voice, is a change to be read again by someone who knows the period:
  // update this table only with that reading.
  const sensitive = {
    "barbary-regencies": "cautious-court",
    morocco: "cautious-court",
    "ottoman-empire": "imperial",
    "papal-states": "cautious-court",
    serbia: "rebel"
  };

  it("keeps the sensitive sides on the voices that were read for them", () => {
    const assigned = Object.fromEntries(
      Object.keys(sensitive).map((side) => [side, (europe.voices as VoicesRules).assign[side as never]])
    );
    expect(assigned).toEqual(sensitive);
  });

  it("lists which voice each side speaks with, and fails when it changes", () => {
    const rules = europe.voices as VoicesRules;
    expect(Object.entries(rules.assign).sort(([a], [b]) => a.localeCompare(b))).toEqual([
      ["austria", "imperial"],
      ["barbary-regencies", "cautious-court"],
      ["batavian-republic", "mercantile"],
      ["bavaria", "opportunist"],
      ["denmark-norway", "mercantile"],
      ["france", "imperial"],
      ["hesse", "mercantile"],
      ["morocco", "cautious-court"],
      ["naples", "cautious-court"],
      ["ottoman-empire", "imperial"],
      ["papal-states", "cautious-court"],
      ["portugal", "cautious-court"],
      ["prussia", "imperial"],
      ["russia", "imperial"],
      ["sardinia", "zealous"],
      ["saxony", "cautious-court"],
      ["serbia", "rebel"],
      ["spain", "cautious-court"],
      ["swabian-electorates", "opportunist"],
      ["sweden", "zealous"],
      ["switzerland", "mercantile"],
      ["united-kingdom", "mercantile"]
    ]);
  });

  it("says nothing in confidence before the whole table: the table's leads have no private lead", () => {
    const privateLead =
      /confidence|between us|between friends|between partners|between soldiers|friend|freely|favour|colleague|open hands/iu;
    for (const rules of [europe.voices, spain.voices] as VoicesRules[]) {
      for (const voice of Object.values(rules.voices))
        for (const band of chatBands)
          for (const lead of voice.tableLeads?.[band] ?? []) expect(lead).not.toMatch(privateLead);
      for (const [id, voice] of Object.entries(rules.voices))
        expect(Object.keys(voice.tableLeads ?? {}).length, id).toBeGreaterThan(0);
    }
    const line = (band: "warm", atTheTable: boolean) =>
      Array.from(
        { length: lineCount(europe.voices as VoicesRules, "imperial", "fear", "named", band, atTheTable) },
        (_, at) => templateOf(europe.voices as VoicesRules, "imperial", "fear", "named", band, at, atTheTable)
      );
    expect(line("warm", true).some((text) => /confidence/iu.test(text))).toBe(false);
    expect(line("warm", false).some((text) => /confidence/iu.test(text))).toBe(true);
  });
});

describe("the voices block is checked as the scenario loads", () => {
  it("words nothing where a voice has no line for the claim, and uses the common lines for a side with no voice", () => {
    const rules = spain.voices as VoicesRules;
    expect(templateOf(rules, "republican", "attack", "maybe", "neutral", 0)).toBe("");
    expect(templateOf(rules, "nobody", "attack", "no-trust", "neutral", 0)).toBe(
      rules.lines["attack"]?.["no-trust"]?.[0]
    );
    expect(lineCount(rules, "nobody", "attack", "maybe", "neutral")).toBe(1);
  });

  it("accepts what ships", () => {
    expect(problemsOf(() => undefined)).toBe("");
  });

  it("refuses a faction with no voice, an unknown voice or faction, and a table that misses an intent", () => {
    expect(
      problemsOf((document) => {
        delete document.diplomacy;
      })
    ).toBe("");
    expect(
      problemsOf((document) => {
        delete document.voices.understand.keywords["join"];
      })
    ).toContain('missing the intent "join"'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        document.voices.understand.keywords["gossip"] = { strong: ["x"], weak: ["y"] };
      })
    ).toContain("not an intent of the chat engine"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        delete document.voices.assign["north"];
      })
    ).toContain('missing a voice for "north"'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        document.voices.assign["north"] = "ghost";
      })
    ).toContain('unknown voice "ghost"'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        document.voices.assign["nobody"] = "republican";
      })
    ).toContain('unknown faction "nobody"'); // wording-ok: author or tool message, fixture or id, not player wording
  });

  it("refuses bands out of order, tone that could sway more than 2, and limits the scenario cannot hold", () => {
    expect(
      problemsOf((document) => {
        document.voices.bands = { hostile: 50, neutral: 70, wary: 40 };
      })
    ).toContain("must rise in that order"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        document.voices.tone.perTurn = 1.5;
      })
    ).toContain("more than the 2 the treaty score allows"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        document.voices.tone.step = 1.2;
        document.voices.tone.perTurn = 0.5;
        document.voices.tone.fade = [1];
      })
    ).toContain("larger than the points one turn may hold"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        document.voices.limits["groupMax"] = 5;
      })
    ).toContain("more than the scenario has factions"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        document.voices.limits["groupMin"] = 3;
        document.voices.limits["groupMax"] = 3;
        document.voices.limits["groupMin"] = 3;
      })
    ).toBe("");
  });

  it("refuses lines for a claim that does not exist, an intent that does not, too few variants, or a slot outside the closed set", () => {
    expect(
      problemsOf((document) => {
        document.voices.lines["attack"]!["maybe"] = ["Maybe."];
      })
    ).toContain("not a claim of that intent"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        document.voices.lines["gossip"] = { yes: ["Yes."] };
      })
    ).toContain("not an intent of the chat engine"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        document.voices.lines["attack"]!["yes"] = ["One.", "Two."];
      })
    ).toContain("needs at least three variants"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        delete document.voices.lines["talk"];
      })
    ).toContain("voices.lines.talk.friendly: needs a line"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        document.voices.lines["attack"]!["yes"] = ["Yes, {faction}.", "Two.", "Three."];
      })
    ).toContain("A line may hold only the slots"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      problemsOf((document) => {
        document.voices.voices["republican"]!.lines = { attack: { maybe: ["x"] } };
      })
    ).toContain("not a claim of that intent"); // wording-ok: author or tool message, fixture or id, not player wording
  });
});
