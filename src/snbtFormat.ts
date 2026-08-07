import { parseSnbt } from "./parser";
import { printValue } from "./printer";
import { SnbtParseError, SnbtValue } from "./ast";

export { tokenize } from "./tokenizer";
export type { Token, TokenType } from "./tokenizer";
export { SnbtParseError } from "./ast";
export type { SnbtEntry, SnbtValue } from "./ast";
export { parseSnbt } from "./parser";
export { printValue, printValueMinified } from "./printer";
export { sortKeys } from "./transform";

export function formatSnbt(source: string): string {
  const doc = parseSnbt(source);
  return printValue(doc, 0) + "\n";
}

export function validateSnbt(source: string): SnbtParseError | null {
  try {
    parseSnbt(source);
    return null;
  } catch (err) {
    if (err instanceof SnbtParseError) return err;
    return new SnbtParseError(
      err instanceof Error ? err.message : String(err),
      0,
      source.length
    );
  }
}

export function parseSnbtSafe(source: string): SnbtValue | null {
  try {
    return parseSnbt(source);
  } catch {
    return null;
  }
}
