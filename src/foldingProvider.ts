import * as vscode from "vscode";
import { tokenize } from "./snbtFormat";

export class SnbtFoldingRangeProvider implements vscode.FoldingRangeProvider {
  provideFoldingRanges(document: vscode.TextDocument): vscode.FoldingRange[] {
    const tokens = tokenize(document.getText());
    const ranges: vscode.FoldingRange[] = [];
    const stack: { start: number }[] = [];

    for (const token of tokens) {
      if (token.type === "LBRACE" || token.type === "LBRACKET") {
        stack.push({ start: token.start });
      } else if (token.type === "RBRACE" || token.type === "RBRACKET") {
        const open = stack.pop();
        
        if (!open) continue;

        const startLine = document.positionAt(open.start).line;
        const endLine = document.positionAt(token.start).line;
        if (endLine > startLine) {
          ranges.push(new vscode.FoldingRange(startLine, endLine));
        }
      }
    }
    return ranges;
  }
}
