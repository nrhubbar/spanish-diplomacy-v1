import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { itemLimitBytes, maxPlainBytes, pack, unpack } from "../../server/store/codec";
import { StoreError } from "../../server/store/port";

describe("the stored body codec", () => {
  it("round-trips a value through gzip, and shrinks JSON a good deal", () => {
    const value = {
      rows: Array.from({ length: 2000 }, (_, index) => ({
        at: index,
        name: `unit-${String(index % 40)}`,
        ok: index % 3 === 0
      }))
    };
    const packed = pack(value, "A test");
    expect(packed.length).toBeLessThan(JSON.stringify(value).length / 5);
    expect(unpack(packed, "gzip")).toEqual(value);
  });

  it("still reads the old plain JSON text an earlier build stored", () => {
    expect(unpack(JSON.stringify({ a: [1, 2] }), undefined)).toEqual({ a: [1, 2] });
  });

  it("refuses a value whose stored (compressed) size passes the item limit, and one whose plain size passes the generous cap", () => {
    // Random-looking text does not compress: a stored size over the limit.
    const noise = randomBytes(itemLimitBytes).toString("base64");
    expect(() => pack({ noise }, "The game")).toThrow(StoreError);
    // Repeated text compresses to almost nothing but is far past the plain cap.
    const huge = { text: "a".repeat(maxPlainBytes + 10) };
    expect(() => pack(huge, "The game")).toThrow(/larger than/u);
  });

  it("will not unpack a decompression bomb past the plain cap, nor a body that is not gzip or not JSON", () => {
    const bomb = gzipSync(Buffer.from('"' + "a".repeat(maxPlainBytes * 2) + '"'));
    expect(bomb.length).toBeLessThan(itemLimitBytes);
    expect(() => unpack(bomb, "gzip")).toThrow();
    expect(() => unpack(new Uint8Array([1, 2, 3]), "gzip")).toThrow();
    expect(() => unpack(gzipSync(Buffer.from("not json")), "gzip")).toThrow();
  });
});
