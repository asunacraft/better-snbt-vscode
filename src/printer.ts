import { SnbtValue } from "./ast";

const IDENT_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const INDENT = "\t";

function indent(level: number): string {
  return INDENT.repeat(level);
}

function printKey(key: string): string {
  return IDENT_KEY.test(key) ? key : `"${key}"`;
}

export function printValueMinified(value: SnbtValue): string {
  switch (value.kind) {
    case "string":
      return `${value.quote}${value.raw}${value.quote}`;
    case "literal":
      return value.raw;
    case "func":
      return `${value.name}(${printValueMinified(value.arg)})`;
    case "typedArray":
      return `[${value.arrayType};${value.items
        .map(printValueMinified)
        .join(",")}]`;
    case "list":
      return `[${value.items.map(printValueMinified).join(",")}]`;
    case "compound":
      return `{${value.entries
        .map(
          (entry) => `${printKey(entry.key)}:${printValueMinified(entry.value)}`
        )
        .join(",")}}`;
  }
}

export function printValue(value: SnbtValue, level: number): string {
  switch (value.kind) {
    case "string":
      return `${value.quote}${value.raw}${value.quote}`;
    case "literal":
      return value.raw;
    case "func":
      return `${value.name}(${printValue(value.arg, level)})`;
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
