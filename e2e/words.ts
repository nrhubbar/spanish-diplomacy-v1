/** A pattern matching text that starts with a rendered catalog string (escaped), for names that carry a count. */
export const startsWith = (text: string): RegExp => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}`, "u");
