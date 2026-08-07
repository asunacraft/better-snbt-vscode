import { SnbtValue } from "./ast";

export function sortKeys(value: SnbtValue): SnbtValue {
  switch (value.kind) {
    case "compound": {
      const entries = value.entries
        .map((entry) => ({ ...entry, value: sortKeys(entry.value) }))
        .sort((a, b) => a.key.localeCompare(b.key));
      return { ...value, entries };
    }
    case "list":
    case "typedArray":
      return { ...value, items: value.items.map(sortKeys) };
    default:
      return value;
  }
}
