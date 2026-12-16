import * as vscode from 'vscode';
import { QoderModelProvider } from './provider.js';
import { registerQoderReadFileTool } from './nativeReadFileTool.js';
import { TokenStore } from './tokenStore.js';
import { QoderControlCenter } from './controlCenter.js';
import { QoderUsageStatusBar } from './usageStatusBar.js';
import { metadataCwd } from './workspaceCwd.js';
import { resolveAuth } from './auth.js';
import { readConfig } from './config.js';
import { localLoginAvailable, QoderCliSetup } from './qoderCli.js';

export function activate(context: vscode.ExtensionContext): void {
  const tokenStore = new TokenStore(context.secrets);
  const diagnosticOutput = vscode.window.createOutputChannel('Qoder Bridge', { log: true });
  const provider = new QoderModelProvider(tokenStore, (line) => {
    try { diagnosticOutput.info(line); } catch { /* Logging must not interrupt a request. */ }
  });
  const controlCenter = new QoderControlCenter(context, provider, tokenStore);
  const cliSetup = new QoderCliSetup();
  const statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100,
  );
  const usageStatus = new QoderUsageStatusBar(
    statusBar,
    provider,
    () => resolveAuth(tokenStore, readConfig().authMode),
    metadataCwd,
  );
  usageStatus.start();

  registerQoderReadFileTool(context);

  context.subscriptions.push(
    vscode.lm.registerLanguageModelChatProvider('qoder', provider),
  );
  context.subscriptions.push(provider);
  context.subscriptions.push(diagnosticOutput);
  context.subscriptions.push(controlCenter);
  context.subscriptions.push(cliSetup);
  context.subscriptions.push(statusBar);
  context.subscriptions.push(usageStatus);
  const resetAccountViews = () => {
    void usageStatus.reset();
    controlCenter.accountChanged();
  };
  context.subscriptions.push(tokenStore.onDidChange(resetAccountViews));
  context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(resetAccountViews));

  context.subscriptions.push(
    vscode.commands.registerCommand('qoderBridge.openControlCenter', () => {
      controlCenter.open();
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('qoderBridge.setupQoderCli', async () => {
      const result = await cliSetup.setup();
      if (result.status === 'ready') {
        const loaded = await provider.refreshModels().catch(() => false);
        await usageStatus.reset();
        controlCenter.accountChanged();
        void vscode.window.showInformationMessage(
          loaded
            ? 'Qoder CLI 已就绪，模型目录已刷新。'
            : 'Qoder CLI 登录成功，但模型目录暂不可用；可稍后刷新。',
        );
      } else if (result.status === 'failed') {
        void vscode.window.showErrorMessage(`Qoder CLI 配置失败：${result.message}`);
      }
      return result;
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('qoderBridge.setPat', async () => {
      const pat = await vscode.window.showInputBox({
        prompt: 'Qoder Personal Access Token',
        password: true,
        ignoreFocusOut: true,
        placeHolder: 'Paste the PAT once; it will be stored in SecretStorage.',
      });
      const normalized = pat?.trim();
      if (!normalized) {
        return false;
      }
      await tokenStore.set(normalized);
      const loaded = await provider.refreshModels();
      if (loaded) {
        void vscode.window.showInformationMessage(
          'Qoder PAT saved securely; the current model catalog is ready.',
        );
      } else {
        void vscode.window.showWarningMessage(
          'Qoder PAT saved securely, but the live model catalog was unavailable; retry refresh later.',
        );
      }
      return true;
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('qoderBridge.clearPat', async () => {
      await tokenStore.clear();
      await provider.refreshModels();
      void vscode.window.showInformationMessage('Qoder PAT cleared.');
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('qoderBridge.refreshModels', async () => {
      const loaded = await provider.refreshModels();
      void (loaded
        ? vscode.window.showInformationMessage(
            'Qoder model catalog refreshed from the account.',
          )
        : vscode.window.showWarningMessage(
            'Qoder model catalog is unavailable; the fallback tier list remains visible.',
          ));
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('qoderBridge.showUsage', async () => {
      const credentials = await resolveAuth(tokenStore, readConfig().authMode);
      const cwd = metadataCwd();
      if (!credentials) {
        void vscode.window.showWarningMessage(
          'Sign in to Qoder locally or configure a PAT before checking usage.',
        );
        return;
      }

      try {
        const usage = await provider.fetchUsage(credentials, cwd);
        if (!usage) {
          void vscode.window.showWarningMessage(
            'Qoder did not return usage information for this session.',
          );
          return;
        }
        const plan = usage.userType ?? 'unknown';
        const remaining = usage.userQuota?.remaining;
        const total = usage.userQuota?.total;
        const unit = usage.userQuota?.unit ?? 'Credits';
        const org = usage.orgResourcePackage?.remaining;
        const orgText = org === undefined ? '' : ` Organization remaining: ${org}.`;
        void vscode.window.showInformationMessage(
          `Qoder ${plan}: ${remaining ?? '?'} / ${total ?? '?'} ${unit} remaining.${orgText}`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        void vscode.window.showErrorMessage(`Qoder usage check failed: ${message}`);
      }
    }),
  );

  const promptForQoderCliSetup = async () => {
    const authMode = readConfig().authMode;
    if (authMode === 'pat' || localLoginAvailable()) return;
    if (authMode === 'auto' && await tokenStore.get()) return;
    if (context.globalState.get<boolean>('qoderBridge.cliOnboardingPrompted')) return;
    await context.globalState.update('qoderBridge.cliOnboardingPrompted', true);
    const action = await vscode.window.showInformationMessage(
      '未检测到 Qoder CLI 登录。可安装并登录 Qoder CLI，或配置 PAT。',
      '安装 / 登录 Qoder CLI',
      '配置 PAT',
      '取消',
    );
    if (action === '安装 / 登录 Qoder CLI') {
      await vscode.commands.executeCommand('qoderBridge.setupQoderCli');
    } else if (action === '配置 PAT') {
      await vscode.commands.executeCommand('qoderBridge.setPat');
    }
  };
  void promptForQoderCliSetup().catch(() => undefined);
}

export function deactivate(): void {}
