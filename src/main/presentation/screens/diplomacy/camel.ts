/** "passage-abused" as the type "passageAbused". */
export type Camel<Code extends string> = Code extends `${infer Head}-${infer Tail}`
  ? `${Head}${Capitalize<Camel<Tail>>}`
  : Code;

/** A code as the camelCase word a catalog key ends in ("passage-abused" is "passageAbused"). */
export const camel = <Code extends string>(code: Code): Camel<Code> =>
  code.replace(/-(\w)/gu, (_match, letter: string) => letter.toUpperCase()) as Camel<Code>;
