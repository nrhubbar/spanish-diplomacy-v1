import { describe, expect, it } from "vitest";
import { seededEntropy } from "../../server/platform/local/seed";

const counting = () => {
  let next = 0;
  return { generate: (bytes: number) => Promise.resolve(new Uint8Array(bytes).fill(++next)) };
};

describe("the local platform's seeded entropy", () => {
  it("gives a turn the same bytes for the same seed, however often and whatever the game is called", async () => {
    const dice = seededEntropy(counting());
    const turn = (seed: string, game: string, n: number) => dice.run(seed, () => dice.generate(64, game, n));
    const one = await turn("a", "g-1", 2);
    expect(one).toHaveLength(64);
    expect(await dice.generate(64, "g-1", 2), "a try again, in a later request").toEqual(one);
    expect(await turn("a", "g-2", 2), "another game, same seed").toEqual(one);
    expect(await turn("a", "g-3", 3), "another turn").not.toEqual(one);
    expect(await turn("b", "g-4", 2), "another seed").not.toEqual(one);
  });

  it("leaves unseeded games and draws that name no game random", async () => {
    const dice = seededEntropy(counting());
    await dice.run("a", () => dice.generate(32, "g-1", 1));
    expect(await dice.run("a", () => dice.generate(32))).toEqual(new Uint8Array(32).fill(1));
    expect(await dice.generate(40, "g-9", 1)).toEqual(new Uint8Array(40).fill(2));
  });
});
