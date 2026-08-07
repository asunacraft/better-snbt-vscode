import * as vscode from "vscode";
import { parseSnbtSafe, SnbtValue } from "./snbtFormat";
import { valueDetail } from "./valueInfo";

export class SnbtCodeLensProvider implements vscode.CodeLensProvider {
  provideCodeLenses(
    document: vscode.TextDocument
  ): vscode.CodeLens[] | null {
    const root = parseSnbtSafe(document.getText());
    if (!root) return null;

    const lenses: vscode.CodeLens[] = [];

    const walk = (value: SnbtValue): void => {
      if (
        value.kind === "compound" ||
        value.kind === "list" ||
        value.kind === "typedArray"
      ) {
        const line = document.positionAt(value.start).line;
        const range = new vscode.Range(
          document.positionAt(value.start),
          document.positionAt(value.start).translate(0, 1)
        );
        const lens = new vscode.CodeLens(range);
        lens.command = {
          title: valueDetail(value),
          command: "better-snbt.foldRange",
          arguments: [line],
        };
        lenses.push(lens);
      }

      switch (value.kind) {
        case "compound":
          value.entries.forEach((entry) => walk(entry.value));
          break;
        case "list":
        case "typedArray":
          value.items.forEach(walk);
          break;
      }
    };

    walk(root);
    return lenses;
  }
}
