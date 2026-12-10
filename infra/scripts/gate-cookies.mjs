// Mints the dev gate's CloudFront signed cookies for the pipeline's dye and smoke tests.
//
//   node gate-cookies.mjs header            prints a Cookie header value
//   node gate-cookies.mjs storage <file>    writes a Playwright storage state file
//
// Needs DEV_GATE_PRIVATE_KEY (PEM; the private half of the cookie key, a GitHub secret) and the
// key pair id from the dev stack outputs (GATE_KEY_PAIR_ID, else infra/cdk-outputs.json).
import { readFileSync, writeFileSync } from "node:fs";
import { signedCookies } from "../lambda/dev-gate/index.mjs";

const domain = "dev.spanish-diplomacy.nicholas-hubbard.com";
const privateKey = (process.env.DEV_GATE_PRIVATE_KEY ?? "").replaceAll("\\n", "\n");
if (privateKey === "") throw new Error("DEV_GATE_PRIVATE_KEY is not set");
const keyPairId =
  process.env.GATE_KEY_PAIR_ID ??
  JSON.parse(readFileSync(new URL("../cdk-outputs.json", import.meta.url), "utf8")).SpanishDiplomacyDevSite
    .GateKeyPairId;

const expires = Math.floor(Date.now() / 1000) + 3600;
const cookies = signedCookies({ domain, keyPairId, privateKey, expires });

if (process.argv[2] === "header") {
  process.stdout.write(
    Object.entries(cookies)
      .map(([name, value]) => `${name}=${value}`)
      .join("; ")
  );
} else if (process.argv[2] === "storage" && process.argv[3] !== undefined) {
  writeFileSync(
    process.argv[3],
    JSON.stringify({
      cookies: Object.entries(cookies).map(([name, value]) => ({
        name,
        value,
        domain,
        path: "/",
        expires,
        httpOnly: true,
        secure: true,
        sameSite: "Lax"
      })),
      origins: []
    })
  );
} else {
  throw new Error("usage: gate-cookies.mjs header | storage <file>");
}
