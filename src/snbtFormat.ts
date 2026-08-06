// tokenizer

export type TokenType =
  | "LBRACE"
  | "RBRACE"
  | "LBRACKET"
  | "RBRACKET"
  | "COLON"
  | "COMMA"
  | "STRING"
  | "IDENT"
  | "EOF";

export interface Token {
  type: TokenType;
  value: string;
  quote?: '"' | "'";
  start: number;
  end: number;
}

export function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = input.length;

  while (i < n) {
    const c = input[i];
    if (c === " " || c === "\t" || c === "\r" || c === "\n") {
      i++;
      continue;
    }

    const start = i;

    if (c === "{") {
      tokens.push({ type: "LBRACE", value: "{", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === "}") {
      tokens.push({ type: "RBRACE", value: "}", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === "[") {
      tokens.push({ type: "LBRACKET", value: "[", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === "]") {
      tokens.push({ type: "RBRACKET", value: "]", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === ":") {
      tokens.push({ type: "COLON", value: ":", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === ",") {
      tokens.push({ type: "COMMA", value: ",", start, end: i + 1 });
      i++;
      continue;
    }

    if (c === '"' || c === "'") {
      const quote = c;
      let j = i + 1;
      let raw = "";
      while (j < n && input[j] !== quote) {
        if (input[j] === "\\" && j + 1 < n) {
          raw += input[j] + input[j + 1];
          j += 2;
        } else {
          raw += input[j];
          j++;
        }
      }
      const end = j + 1;
      tokens.push({ type: "STRING", value: raw, quote, start, end });
      i = end;
      continue;
    }

    const identMatch = /^[A-Za-z0-9_.+-]+/.exec(input.slice(i));
    if (identMatch) {
      const text = identMatch[0];
      tokens.push({
        type: "IDENT",
        value: text,
        start,
        end: start + text.length,
      });
      i += text.length;
      continue;
    }

    i++; // unknown character - skip defensively
  }

  tokens.push({ type: "EOF", value: "", start: n, end: n });
  return tokens;
}

// AST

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
  | { kind: "literal"; raw: string; start: number; end: number };

export class SnbtParseError extends Error {
  constructor(message: string, public start: number, public end: number) {
    super(message);
    this.name = "SnbtParseError";
  }
}

// parser

class Parser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }
  private next(): Token {
    return this.tokens[this.pos++];
  }
  private skipCommas() {
    while (this.peek().type === "COMMA") this.next();
  }

  parseDocument(): SnbtValue {
    const value = this.parseValue();
    const trailing = this.peek();
    if (trailing.type !== "EOF") {
      throw new SnbtParseError(
        `Unexpected trailing content starting with '${
          trailing.value || trailing.type
        }' after the top-level value - did you forget to wrap the file in { }?`,
        trailing.start,
        trailing.end
      );
    }
    return value;
  }

  parseValue(): SnbtValue {
    const t = this.peek();
    if (t.type === "LBRACE") return this.parseCompound();
    if (t.type === "LBRACKET") return this.parseArray();
    if (t.type === "STRING") {
      this.next();
      return {
        kind: "string",
        raw: t.value,
        quote: t.quote!,
        start: t.start,
        end: t.end,
      };
    }
    if (t.type === "IDENT") {
      this.next();
      return { kind: "literal", raw: t.value, start: t.start, end: t.end };
    }
    throw new SnbtParseError(
      `Unexpected token '${t.value || t.type}' where a value was expected.`,
      t.start,
      t.end
    );
  }

  parseCompound(): SnbtValue {
    const openBrace = this.next();
    const entries: SnbtEntry[] = [];
    this.skipCommas();
    while (this.peek().type !== "RBRACE" && this.peek().type !== "EOF") {
      const keyToken = this.next();
      if (keyToken.type !== "IDENT" && keyToken.type !== "STRING") {
        throw new SnbtParseError(
          `Expected a key but found '${keyToken.value || keyToken.type}'.`,
          keyToken.start,
          keyToken.end
        );
      }
      const quotedKey = keyToken.type === "STRING";
      const key = keyToken.value;
      const colon = this.peek();
      
      if (colon.type !== "COLON") {
        throw new SnbtParseError(
          `Expected ':' after key '${key}'.`,
          colon.start,
          colon.end
        );
      }
      
      this.next();
      const value = this.parseValue();

      entries.push({
        key,
        quotedKey,
        keyStart: keyToken.start,
        keyEnd: keyToken.end,
        value,
      });
      this.skipCommas();
    }
    let closeBrace: Token;
    if (this.peek().type === "RBRACE") {
      closeBrace = this.next();
    } else {
      throw new SnbtParseError(
        `Unterminated object, reached end of file without a closing '}'.`,
        openBrace.start,
        openBrace.end
      );
    }
    return {
      kind: "compound",
      entries,
      start: openBrace.start,
      end: closeBrace.end,
    };
  }

  parseArray(): SnbtValue {
    const openBracket = this.next();
    const items: SnbtValue[] = [];
    this.skipCommas();
    while (this.peek().type !== "RBRACKET" && this.peek().type !== "EOF") {
      const t = this.peek();
      if (t.type === "COLON") {
        throw new SnbtParseError(
          `Unexpected ':' inside an array, arrays hold values, not key: value pairs.`,
          t.start,
          t.end
        );
      }
      items.push(this.parseValue());
      const after = this.peek();
      if (after.type === "COLON") {
        throw new SnbtParseError(
          `Unexpected key: value pair inside an array.`,
          after.start,
          after.end
        );
      }
      this.skipCommas();
    }
    let closeBracket: Token;
    if (this.peek().type === "RBRACKET") {
      closeBracket = this.next();
    } else {
      throw new SnbtParseError(
        `Unterminated array - reached end of file without a closing ']'.`,
        openBracket.start,
        openBracket.end
      );
    }
    return {
      kind: "list",
      items,
      start: openBracket.start,
      end: closeBracket.end,
    };
  }
}

// printer

const IDENT_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const INDENT = "\t";

function indent(level: number): string {
  return INDENT.repeat(level);
}

function printKey(key: string): string {
  return IDENT_KEY.test(key) ? key : `"${key}"`;
}

function printValue(value: SnbtValue, level: number): string {
  switch (value.kind) {
    case "string":
      return `${value.quote}${value.raw}${value.quote}`;
    case "literal":
      return value.raw;
    case "typedArray": {
      const inner = value.items.map((i) => printValue(i, level)).join(",");
      return `[${value.arrayType};${inner}]`;
    }
    case "list": {
      if (value.items.length === 0) return "[]";
      if (value.items.length === 1)
        return `[${printValue(value.items[0], level)}]`;
      const lines = value.items.map(
        (item) => `${indent(level + 1)}${printValue(item, level + 1)}`
      );
      return `[\n${lines.join("\n")}\n${indent(level)}]`;
    }
    case "compound": {
      if (value.entries.length === 0) return "{}";
      const lines = value.entries.map(
        (entry) =>
          `${indent(level + 1)}${printKey(entry.key)}: ${printValue(
            entry.value,
            level + 1
          )}`
      );
      return `{\n${lines.join("\n")}\n${indent(level)}}`;
    }
  }
}

// public api

export function formatSnbt(source: string): string {
  const doc = new Parser(tokenize(source)).parseDocument();
  return printValue(doc, 0) + "\n";
}

export function validateSnbt(source: string): SnbtParseError | null {
  try {
    new Parser(tokenize(source)).parseDocument();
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
    return new Parser(tokenize(source)).parseDocument();
  } catch {
    return null;
  }
}
