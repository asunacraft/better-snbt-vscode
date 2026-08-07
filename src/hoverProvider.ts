import * as vscode from "vscode";
import { parseSnbtSafe, SnbtValue, tokenize } from "./snbtFormat";
import { valueDetail, valueTypeName } from "./valueInfo";

function findValueAt(value: SnbtValue, offset: number): SnbtValue | null {
  if (offset < value.start || offset > value.end) return null;

  switch (value.kind) {
    case "compound": {
      for (const entry of value.entries) {
        if (offset >= entry.keyStart && offset <= entry.value.end) {
          return findValueAt(entry.value, offset) ?? entry.value;
        }
      }
      return value;
    }
    case "list":
    case "typedArray": {
      for (const item of value.items) {
        if (offset >= item.start && offset <= item.end) {
          return findValueAt(item, offset) ?? item;
        }
      }
      return value;
    }
    default:
      return value;
  }
}

export class SnbtHoverProvider implements vscode.HoverProvider {
  provideHover(
    document: vscode.TextDocument,
    position: vscode.Position
  ): vscode.Hover | null {
    const text = document.getText();
    const offset = document.offsetAt(position);

    const token = tokenize(text).find(
      (t) => t.type !== "EOF" && offset >= t.start && offset < t.end
    );
    if (!token) return null;

    const root = parseSnbtSafe(text);
    if (!root) return null;

    const value = findValueAt(root, offset);
    if (!value || value === root) return null;

    const markdown = new vscode.MarkdownString();
    markdown.appendMarkdown(
      `\`\`\`snbt\n${valueDetail(value)}\n\`\`\`\n\n_${valueTypeName(value)}_`
    );

    const range = new vscode.Range(
      document.positionAt(token.start),
      document.positionAt(token.end)
    );
    return new vscode.Hover(markdown, range);
  }
}
