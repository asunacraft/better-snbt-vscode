import * as vscode from "vscode";

import { formatSnbt, validateSnbt } from "./snbtFormat";
import { SnbtDocumentSymbolProvider } from "./symbolProvider";
import { SnbtFoldingRangeProvider } from "./foldingProvider";

export function activate(context: vscode.ExtensionContext) {
  const formatterProvider =
    vscode.languages.registerDocumentFormattingEditProvider(
      { language: "snbt" },
      {
        provideDocumentFormattingEdits(
          document: vscode.TextDocument
        ): vscode.TextEdit[] {
          const original = document.getText();

          let formatted: string;
          try {
            formatted = formatSnbt(original);
          } catch (err) {
            vscode.window.showErrorMessage(
              `SNBT formatting failed: ${
                err instanceof Error ? err.message : String(err)
              }`
            );
            return [];
          }

          if (formatted === original) return [];

          const fullRange = new vscode.Range(
            document.positionAt(0),
            document.positionAt(original.length)
          );
          return [vscode.TextEdit.replace(fullRange, formatted)];
        },
      }
    );

  context.subscriptions.push(formatterProvider);

  const diagnostics = vscode.languages.createDiagnosticCollection("snbt");
  context.subscriptions.push(diagnostics);

  const debounceTimers = new Map<string, NodeJS.Timeout>();

  function scheduleValidate(document: vscode.TextDocument) {
    if (document.languageId !== "snbt") return;

    const key = document.uri.toString();
    const existing = debounceTimers.get(key);
    if (existing) clearTimeout(existing);

    debounceTimers.set(
      key,
      setTimeout(() => {
        debounceTimers.delete(key);
        validate(document);
      }, 250)
    );
  }

  function validate(document: vscode.TextDocument) {
    const error = validateSnbt(document.getText());

    if (!error) {
      diagnostics.set(document.uri, []);
      return;
    }

    const range = new vscode.Range(
      document.positionAt(error.start),
      document.positionAt(Math.max(error.end, error.start + 1))
    );
    const diagnostic = new vscode.Diagnostic(
      range,
      error.message,
      vscode.DiagnosticSeverity.Error
    );
    diagnostic.source = "snbt";
    diagnostics.set(document.uri, [diagnostic]);
  }

  vscode.workspace.textDocuments.forEach(scheduleValidate);

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(scheduleValidate),
    vscode.workspace.onDidChangeTextDocument((e) =>
      scheduleValidate(e.document)
    ),
    vscode.workspace.onDidCloseTextDocument((document) =>
      diagnostics.delete(document.uri)
    )
  );

  context.subscriptions.push(
    vscode.languages.registerDocumentSymbolProvider(
      { language: "snbt" },
      new SnbtDocumentSymbolProvider()
    ),
    vscode.languages.registerFoldingRangeProvider(
      { language: "snbt" },
      new SnbtFoldingRangeProvider()
    )
  );
}

export function deactivate() {}
