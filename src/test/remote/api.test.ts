import { NormalizedSchema } from "@smithy/core/schema";
import { describe, expect, it } from "vitest";
import { callApi, fits } from "../../api/call";
import { bodyText } from "../../api/serve";
import { createDevAuth } from "../../main/remote/devAuth";
import { createTransport } from "../../main/remote/transport";
import { memoryStorage } from "./support";

/** The generated client, as the app uses it: what goes out, and what a reply must hold to be used. */
describe("the API client", () => {
  const signedIn = () => {
    const auth = createDevAuth(memoryStorage());
    void auth.signIn("ana");
    return auth;
  };
  const game = (gameId: string) => ({
    gameId,
    host: true,
    scenarioId: "spain-1936",
    seats: [],
    status: "LOBBY",
    timerMinutes: 0,
    turnNumber: 1,
    version: 1
  });
  const answering = (body: unknown, sent: { url?: string; init?: RequestInit | undefined } = {}) =>
    createTransport({
      apiUrl: "https://api.test/",
      auth: signedIn(),
      fetch: (url, init) => {
        sent.url = url as string;
        sent.init = init;
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
      },
      random: () => 1,
      retry: { attempts: 1, baseMs: 1, maxMs: 1 },
      sleep: () => Promise.resolve()
    });

  it("posts the model's JSON to /<Action> with only the token and the content type (the gateway allows no other header)", async () => {
    const sent: { url?: string; init?: RequestInit | undefined } = {};
    await answering({ game: game("g1") }, sent).call("ReadySeat", { gameId: "g1", ready: true });
    expect(sent.url).toBe("https://api.test/ReadySeat");
    expect(sent.init?.method).toBe("POST");
    expect(Object.keys(sent.init?.headers ?? {}).sort()).toEqual(["authorization", "content-type"]);
    expect(JSON.parse(sent.init?.body as string)).toEqual({ gameId: "g1", ready: true });
    // An input with nothing in it still goes as a JSON object.
    await answering({}, sent).call("GetProfile", {});
    expect(sent.init?.body).toBe("{}");
  });

  it("uses a reply only when it holds what the model requires, leaving out a listed game it cannot read", async () => {
    expect(await answering({}).call("ListGames", {})).toMatchObject({ refusal: { code: "bad-response" } });
    expect(await answering({ games: [{ gameId: 3 }] }).call("ListGames", {})).toEqual({
      ok: true,
      value: { games: [] }
    });
    expect(await answering({ game: { ...game("g1"), seats: "none" } }).call("GetGame", { gameId: "g1" })).toMatchObject(
      {
        refusal: { code: "bad-response" }
      }
    );
    // A member the model does not name is not passed on; documents (the engine's shapes) come as sent.
    const listed = await answering({ extra: 1, games: [game("g1")], nextToken: "t" }).call("ListGames", {});
    expect(listed).toEqual({ ok: true, value: { games: [game("g1")], nextToken: "t" } });
    const turn = { board: { units: { u1: { factionId: "republic" } } }, turnNumber: 2 };
    expect(await answering({ turn }).call("GetTurn", { gameId: "g1", turnNumber: 2 })).toEqual({
      ok: true,
      value: { turn }
    });
  });

  it("hands back a refusal's fields as the server wrote them, and rethrows a failed send", async () => {
    const answer = await callApi("SetName", { name: "x" }, () =>
      Promise.resolve({ status: 409, text: JSON.stringify({ code: "name-taken", retryable: false }) })
    );
    expect(answer).toEqual({
      fields: { code: "name-taken", refusal: undefined, retryable: false, saved: undefined },
      kind: "refused",
      status: 409
    });
    expect(await callApi("GetProfile", {}, () => Promise.resolve({ status: 502, text: "<html>" }))).toMatchObject({
      kind: "refused",
      status: 502
    });
    await expect(callApi("GetProfile", {}, () => Promise.reject(new TypeError("offline")))).rejects.toThrow("offline");
    // A success that is not JSON cannot be read.
    expect(await callApi("GetProfile", {}, () => Promise.resolve({ status: 200, text: "<html>" }))).toEqual({
      kind: "unreadable",
      status: 200
    });
  });

  it("holds a value to a shape: lists, maps and structures with their required members", () => {
    const strings = NormalizedSchema.of([1, "t", "Strings", 0, 0]);
    expect(fits(strings, ["a"])).toBe(true);
    expect(fits(strings, "a")).toBe(false);
    const counts = NormalizedSchema.of([2, "t", "Counts", 0, 0, 1]);
    expect(fits(counts, { a: 1 })).toBe(true);
    expect(fits(counts, { a: "1" })).toBe(false);
    expect(fits(counts, [1])).toBe(false);
    const pair = NormalizedSchema.of([3, "t", "Pair", 0, ["need", "may"], [0, 2], 1]);
    expect(fits(pair, { need: "x" })).toBe(true);
    expect(fits(pair, { may: true })).toBe(false);
    expect(fits(pair, { may: "yes", need: "x" })).toBe(false);
    expect(fits(pair, null)).toBe(false);
  });

  it("reads the generated server's body as text, however it comes", () => {
    expect(bodyText("{}")).toBe("{}");
    expect(bodyText(new TextEncoder().encode("{}"))).toBe("{}");
    expect(bodyText(undefined)).toBe("");
  });
});
