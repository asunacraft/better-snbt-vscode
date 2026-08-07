import { SnbtValue } from "./ast";

export function valueTypeName(value: SnbtValue): string {
  switch (value.kind) {
    case "compound":
      return "compound";
    case "list":
      return "list";
    case "typedArray":
      return `${value.arrayType} array`;
    case "string":
      return "string";
    case "literal":
      switch (value.literalType) {
        case "number":
          return "number";
        case "boolean":
          return "boolean";
        case "string":
          return "string";
      }
    case "func":
      return "function";
  }
}

export function valueDetail(value: SnbtValue): string {
  switch (value.kind) {
    case "compound":
      return `( ${value.entries.length} )`;
    case "list":
      return `[ ${value.items.length} ]`;
    case "typedArray":
      return `[ ${value.arrayType}:${value.items.length} ]`;
    case "func":
      return value.name;
    default:
      return value.raw;
  }
}
