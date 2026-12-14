import * as os from 'node:os';
import * as vscode from 'vscode';

export function workspaceCwd(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

// Catalog and usage are account-level metadata, so they must stay reachable
// without an open folder. Chat requests still require a real workspace folder.
export function metadataCwd(): string {
  return workspaceCwd() ?? os.homedir();
}