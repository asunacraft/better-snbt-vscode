import * as vscode from "vscode";
import {
  parseSnbt,
  printValue,
  printValueMinified,
  sortKeys,
} from "./snbtFormat";

function activeSnbtEditor(): vscode.TextEditor | null {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== "snbt") return null;
  return editor;
}

function replaceWholeDocument(editor: vscode.TextEditor, text: string): void {
  const document = editor.document;
  const fullRange = new vscode.Range(
    document.positionAt(0),
    document.positionAt(document.getText().length)
  );
  editor.edit((edit) => edit.replace(fullRange, text));
}

function showCommandError(err: unknown): void {
  vscode.window.showErrorMessage(
    `SNBT command failed: ${err instanceof Error ? err.message : String(err)}`
  );
}

export function registerCommands(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand("better-snbt.minify", () => {
      const editor = activeSnbtEditor();
      if (!editor) return;
      try {
        const minified = printValueMinified(
          parseSnbt(editor.document.getText())
        );
        replaceWholeDocument(editor, minified + "\n");
      } catch (err) {
        showCommandError(err);
      }
    }),
    vscode.commands.registerCommand("better-snbt.sortKeys", () => {
      const editor = activeSnbtEditor();
      if (!editor) return;
      try {
        const sorted = sortKeys(parseSnbt(editor.document.getText()));
        replaceWholeDocument(editor, printValue(sorted, 0) + "\n");
      } catch (err) {
        showCommandError(err);
      }
    }),
    vscode.commands.registerCommand(
      "better-snbt.foldRange",
      (line: number | undefined) => {
        if (typeof line !== "number") return;
        vscode.commands.executeCommand("editor.fold", {
          selectionLines: [line],
        });
      }
    )
  );
}
