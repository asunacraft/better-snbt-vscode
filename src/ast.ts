import { NbtNumericType } from "./literal";

export interface SnbtEntry {
  key: string;
  quotedKey: boolean;
  keyStart: number;
  keyEnd: number;
  value: SnbtValue;
}

export type SnbtValue =
  | { kind: "compound"; entries: SnbtEntry[]; start: number; end: number }
  | { kind: "list"; items: SnbtValue[]; start: number; end: number }
  | {
      kind: "typedArray";
      arrayType: string;
      items: SnbtValue[];
      start: number;
      end: number;
    }
  | {
      kind: "string";
      raw: string;
      quote: '"' | "'";
      start: number;
      end: number;
    }
  | {
      kind: "literal";
      raw: string;
      literalType: "number" | "boolean" | "string";
      nbtType?: NbtNumericType;
      start: number;
      end: number;
    }
  | {
      kind: "func";
      name: string;
      arg: SnbtValue;
      start: number;
      end: number;
    };

export class SnbtParseError extends Error {
  constructor(message: string, public start: number, public end: number) {
    super(message);
    this.name = "SnbtParseError";
  }
}
