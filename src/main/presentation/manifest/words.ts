import { manifestLines } from "../report/system/manifest";
import { manifestRefusalText } from "./items";
import { registerManifestWords } from "./registry";

/** Loaded with the first scenario that has Manifesting: puts its words where the report and refusals look for them. */
registerManifestWords({ lines: manifestLines, refusal: manifestRefusalText });
