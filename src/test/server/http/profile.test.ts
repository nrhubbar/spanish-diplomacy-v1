import { describe, expect, it } from "vitest";
import { cleanName } from "../../../main/game/names";
import { isBlockedName } from "../../../server/app/nameBlocklist";
import { createMemoryStore } from "../../../server/store/memory";
import { bodyOf, harness, lobby, north, republic } from "./harness";

describe("a display name", () => {
  it("is trimmed, single-spaced, 3 to 20 letters, digits, spaces or hyphens", () => {
    expect(cleanName("  Ana   Maria ")).toBe("Ana Maria");
    expect(cleanName("A-1")).toBe("A-1");
    for (const bad of ["ab", "x".repeat(21), "Ana_", "Ana!", "Ñandú", "   ", "---"])
      expect(cleanName(bad)).toBeUndefined();
  });

  it("is blocked by a listed word whatever its case, spacing or hyphens", () => {
    expect(isBlockedName("Big Sh-it")).toBe(true);
    expect(isBlockedName("FUCK off")).toBe(true);
    expect(isBlockedName("General Franco")).toBe(false);
  });
});

describe("GetProfile and SetName", () => {
  it("has no name until one is set, then answers it", async () => {
    const h = harness();
    expect(bodyOf(await h.call("ana", "GetProfile"))).toEqual({});
    expect(await h.call("ana", "SetName", { name: " Ana  Lopez " })).toEqual({
      body: { name: "Ana Lopez" },
      status: 200
    });
    expect(bodyOf(await h.call("ana", "GetProfile"))).toEqual({ name: "Ana Lopez" });
  });

  it("answers busy when the store keeps losing the race", async () => {
    const store = createMemoryStore();
    const h = harness({ store: { ...store, setName: () => Promise.resolve({ ok: false, reason: "contention" }) } });
    expect((await h.call("ana", "SetName", { name: "Ana" })).status).toBe(503);
  });

  it("holds one name for spellings that differ in case, spaces or hyphens", async () => {
    const h = harness();
    await h.call("ana", "SetName", { name: "Ana Lopez" });
    expect(bodyOf(await h.call("bea", "SetName", { name: "Ana-Lopez" }))).toEqual({ code: "name-taken" });
    expect(bodyOf(await h.call("bea", "SetName", { name: "analopez" }))).toEqual({ code: "name-taken" });
    expect((await h.call("ana", "SetName", { name: "Ana-Lopez" })).status).toBe(200);
  });

  it("refuses a name that breaks the rules, is blocked, or is another player's in any case", async () => {
    const h = harness();
    await h.call("ana", "SetName", { name: "Ana" });
    expect(bodyOf(await h.call("bea", "SetName", { name: "x!" }))).toEqual({ code: "name-invalid" });
    expect(bodyOf(await h.call("bea", "SetName", { name: "Mr Shit" }))).toEqual({ code: "name-blocked" });
    expect(bodyOf(await h.call("bea", "SetName", { name: "aNA" }))).toEqual({ code: "name-taken" });
    expect(bodyOf(await h.call("bea", "GetProfile"))).toEqual({});
  });

  it("lets a player keep their name in another case, and frees the old name when they change it", async () => {
    const h = harness();
    await h.call("ana", "SetName", { name: "Ana" });
    expect((await h.call("ana", "SetName", { name: "ANA" })).status).toBe(200);
    expect((await h.call("ana", "SetName", { name: "ANA" })).status).toBe(200);
    expect(bodyOf(await h.call("ana", "GetProfile"))).toEqual({ name: "ANA" });
    expect((await h.call("ana", "SetName", { name: "Anita" })).status).toBe(200);
    expect(bodyOf(await h.call("bea", "SetName", { name: "ana" }))).toEqual({ name: "ana" });
    expect(bodyOf(await h.call("ana", "SetName", { name: "Bea2" }))).toEqual({ name: "Bea2" });
  });

  it("shows names on the host and on seats held by people, and none for those without one", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    await h.call("ana", "SetName", { name: "Ana" });
    await h.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
    const game = bodyOf(await h.call("bea", "GetGame", { gameId }))["game"];
    expect(game.hostName).toBe("Ana");
    expect(game.seats.find((seat: { factionId: string }) => seat.factionId === republic).name).toBe("Ana");
    expect(game.seats.find((seat: { factionId: string }) => seat.factionId === north).name).toBeUndefined();
  });
});
