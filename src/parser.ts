import { Token, tokenize } from "./tokenizer";
import { SnbtEntry, SnbtParseError, SnbtValue } from "./ast";
import { classifyLiteral } from "./literal";

const UNQUOTED_KEY = /^[A-Za-z_][A-Za-z0-9_.+-]*$/;
const UUID_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function valueKindName(value: SnbtValue): string {
  switch (value.kind) {
    case "compound":
      return "a compound";
    case "list":
      return "a list";
    case "typedArray":
      return `a ${value.arrayType} array`;
    case "string":
      return "a string";
    case "literal":
      switch (value.literalType) {
        case "number":
          return "a number";
        case "boolean":
          return "a boolean";
        case "string":
          return "a string";
      }
    case "func":
      return `a call to '${value.name}()'`;
  }
}

function validateArrayItem(arrayType: string, value: SnbtValue): string | null {
  if (value.kind !== "literal") {
    return `Expected an integer value in a '${arrayType}' array.`;
  }
  if (value.literalType === "boolean") {
    return arrayType === "B"
      ? null
      : `Booleans are only allowed in byte arrays.`;
  }
  if (value.literalType !== "number") {
    return `Expected an integer value in a '${arrayType}' array.`;
  }
  switch (arrayType) {
    case "B":
      return value.nbtType === "byte"
        ? null
        : "Byte arrays may only contain byte values.";
    case "I":
      return value.nbtType === "byte" ||
        value.nbtType === "short" ||
        value.nbtType === "int"
        ? null
        : "Int arrays may only contain byte, short, or int values.";
    case "L":
      return value.nbtType === "byte" ||
        value.nbtType === "short" ||
        value.nbtType === "int" ||
        value.nbtType === "long"
        ? null
        : "Long arrays may only contain byte, short, int, or long values.";
    default:
      return null;
  }
}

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
      if (t.error) {
        throw new SnbtParseError(t.error.message, t.error.start, t.error.end);
      }
      return {
        kind: "string",
        raw: t.value,
        quote: t.quote!,
        start: t.start,
        end: t.end,
      };
    }
    if (t.type === "IDENT") {
      if (
        (t.value === "bool" || t.value === "uuid") &&
        this.peek(1).type === "LPAREN"
      ) {
        return this.parseFuncCall();
      }
      this.next();
      const result = classifyLiteral(t.value);
      if (!result.ok) {
        throw new SnbtParseError(result.message, t.start, t.end);
      }
      return {
        kind: "literal",
        raw: t.value,
        literalType: result.info.literalType,
        nbtType: result.info.nbtType,
        start: t.start,
        end: t.end,
      };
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
      if (keyToken.type === "IDENT" && !UNQUOTED_KEY.test(keyToken.value)) {
        throw new SnbtParseError(
          `Unquoted key '${keyToken.value}' must start with a letter or '_' and only contain letters, digits, '_', '-', '.', or '+'. Wrap it in quotes if needed.`,
          keyToken.start,
          keyToken.end
        );
      }
      if (keyToken.type === "STRING" && keyToken.error) {
        throw new SnbtParseError(
          keyToken.error.message,
          keyToken.error.start,
          keyToken.error.end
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

    const maybeType = this.peek();
    if (
      maybeType.type === "IDENT" &&
      (maybeType.value === "B" ||
        maybeType.value === "I" ||
        maybeType.value === "L") &&
      this.peek(1).type === "SEMICOLON"
    ) {
      this.next();
      this.next();
      return this.parseTypedArray(openBracket, maybeType.value);
    }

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

  parseTypedArray(openBracket: Token, arrayType: string): SnbtValue {
    const items: SnbtValue[] = [];
    this.skipCommas();
    while (this.peek().type !== "RBRACKET" && this.peek().type !== "EOF") {
      const item = this.parseValue();
      const err = validateArrayItem(arrayType, item);
      if (err) {
        throw new SnbtParseError(err, item.start, item.end);
      }
      items.push(item);
      this.skipCommas();
    }
    let closeBracket: Token;
    if (this.peek().type === "RBRACKET") {
      closeBracket = this.next();
    } else {
      throw new SnbtParseError(
        `Unterminated '${arrayType}' array - reached end of file without a closing ']'.`,
        openBracket.start,
        openBracket.end
      );
    }
    return {
      kind: "typedArray",
      arrayType,
      items,
      start: openBracket.start,
      end: closeBracket.end,
    };
  }

  parseFuncCall(): SnbtValue {
    const nameToken = this.next();
    this.next(); // LPAREN
    const arg = this.parseValue();
    const close = this.peek();
    if (close.type !== "RPAREN") {
      throw new SnbtParseError(
        `Expected ')' to close '${nameToken.value}()'.`,
        close.start,
        close.end
      );
    }
    this.next();

    if (nameToken.value === "bool") {
      if (
        arg.kind !== "literal" ||
        (arg.literalType !== "number" && arg.literalType !== "boolean")
      ) {
        throw new SnbtParseError(
          `bool() expects a number or boolean, but got ${valueKindName(arg)}.`,
          nameToken.start,
          arg.end
        );
      }
    } else {
      if (arg.kind !== "string") {
        throw new SnbtParseError(
          `uuid() expects a string, but got ${valueKindName(arg)}.`,
          nameToken.start,
          arg.end
        );
      }
      if (!UUID_RE.test(arg.raw)) {
        throw new SnbtParseError(
          `Invalid UUID '${arg.raw}'.`,
          arg.start,
          arg.end
        );
      }
    }

    return {
      kind: "func",
      name: nameToken.value,
      arg,
      start: nameToken.start,
      end: close.end,
    };
  }
}

export function parseSnbt(source: string): SnbtValue {
  return new Parser(tokenize(source)).parseDocument();
}
