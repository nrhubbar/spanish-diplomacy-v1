import { manifestLines } from "./systemText/manifest";
import { manifestRefusalText } from "./manifest";
import { registerManifestWords } from "./manifestWordsRegistry";

/** Loaded with the first scenario that has Manifesting: puts its words where the report and refusals look for them. */
registerManifestWords({ lines: manifestLines, refusal: manifestRefusalText });
