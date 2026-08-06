import * as vscode from "vscode";
import { parseSnbtSafe, SnbtValue, SnbtEntry } from "./snbtFormat";

function symbolKindFor(value: SnbtValue): vscode.SymbolKind {
  switch (value.kind) {
    case "compound":
      return vscode.SymbolKind.Object;
    case "list":
    case "typedArray":
      return vscode.SymbolKind.Array;
    case "string":
      return vscode.SymbolKind.String;
    case "literal":
      if (value.raw === "true" || value.raw === "false")
        return vscode.SymbolKind.Boolean;
      if (/^[-+]?(\d+\.\d+|\.\d+|\d+)([bBsSlLfFdD])?$/.test(value.raw))
        return vscode.SymbolKind.Number;
      return vscode.SymbolKind.Field;
  }
}

function detailFor(value: SnbtValue): string {
  switch (value.kind) {
    case "compound":
      return `{ ${value.entries.length} }`;
    case "list":
    case "typedArray":
      return `[ ${value.items.length} ]`;
    default:
      return value.raw;
  }
}

function rangeFor(
  document: vscode.TextDocument,
  start: number,
  end: number
): vscode.Range {
  return new vscode.Range(document.positionAt(start), document.positionAt(end));
}

function nameForListItem(
  item: Extract<SnbtValue, { kind: "compound" }>,
  fallbackIndex: number
): { name: string; anchor: SnbtEntry | null } {
  const title = item.entries.find(
    (e) => e.key === "title" && e.value.kind === "string"
  );
  if (title) return { name: (title.value as any).raw, anchor: title };
  const id = item.entries.find(
    (e) => e.key === "id" && e.value.kind === "string"
  );
  if (id) return { name: `#${(id.value as any).raw}`, anchor: id };
  return { name: `[${fallbackIndex}]`, anchor: null };
}

function buildEntrySymbol(
  document: vscode.TextDocument,
  entry: SnbtEntry
): vscode.DocumentSymbol {
  const symbol = new vscode.DocumentSymbol(
    entry.key,
    detailFor(entry.value),
    symbolKindFor(entry.value),
    rangeFor(document, entry.keyStart, entry.value.end),
    rangeFor(document, entry.keyStart, entry.keyEnd)
  );
  symbol.children = buildChildren(document, entry.value);
  return symbol;
}

function buildChildren(
  document: vscode.TextDocument,
  value: SnbtValue
): vscode.DocumentSymbol[] {
  if (value.kind === "compound") {
    return value.entries.map((e) => buildEntrySymbol(document, e));
  }
  if (value.kind === "list") {
    const children: vscode.DocumentSymbol[] = [];
    value.items.forEach((item, index) => {
      if (item.kind !== "compound") return;
      const { name, anchor } = nameForListItem(item, index);
      const selectionRange = anchor
        ? rangeFor(document, anchor.keyStart, anchor.value.end)
        : rangeFor(document, item.start, item.start + 1);
      const symbol = new vscode.DocumentSymbol(
        name,
        `{ ${item.entries.length} }`,
        vscode.SymbolKind.Object,
        rangeFor(document, item.start, item.end),
        selectionRange
      );
      symbol.children = buildChildren(document, item);
      children.push(symbol);
    });
    return children;
  }
  return [];
}

export class SnbtDocumentSymbolProvider
  implements vscode.DocumentSymbolProvider
{
  provideDocumentSymbols(
    document: vscode.TextDocument
  ): vscode.DocumentSymbol[] {
    const root = parseSnbtSafe(document.getText());
    if (!root || root.kind !== "compound") return [];
    return root.entries.map((e) => buildEntrySymbol(document, e));
  }
}
