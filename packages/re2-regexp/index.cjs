"use strict";

/**
 * The one class @smithy/server-common takes from re2-wasm, over the platform's RegExp. re2-wasm reads
 * its .wasm file from beside the script (a bundled Lambda has none) and never frees a compiled
 * pattern, while the validator compiles one per checked value. The model's patterns are anchored
 * character classes, so the platform's RegExp reads them the same and in linear time.
 */
class RE2 {
  constructor(pattern, flags) {
    this.regex = new RegExp(pattern, flags);
  }

  test(value) {
    return this.regex.test(value);
  }
}

exports.RE2 = RE2;
