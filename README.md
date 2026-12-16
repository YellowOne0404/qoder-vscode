# Qoder VS Code Bridge

把企业版 Qoder 接入 VS Code 原生 Chat。安装后，在模型选择器中选一个 Qoder 模型即可开始对话。

[English](README.en.md) · [Releases](https://github.com/YellowOne0404/qoder-vscode/releases)

<table>
  <tr>
    <th width="39%">VS Code Chat</th>
    <th width="61%">插件配置</th>
  </tr>
  <tr>
    <td valign="top"><img src="docs/images/qoder-team-chat.png" alt="在 VS Code Chat 中选择 Qoder 模型" width="100%"></td>
    <td valign="top"><img src="docs/images/model-catalog.png" alt="Qoder 控制中心：插件配置与模型设置" width="100%"></td>
  </tr>
</table>

## 安装

需要 VS Code `1.106.0` 或更高版本。从源码打包需要 Node.js 22 或更高版本及 npm。

1. 从 [Releases](https://github.com/YellowOne0404/qoder-vscode/releases) 下载 `.vsix`；若当前版本尚未发布 Release，请使用下方源码打包方式。
2. 在 VS Code 执行 `Extensions: Install from VSIX...` 并选择文件。
3. 执行 `Developer: Reload Window`。

也可以从源码打包：

```sh
npm install
npm run package
```

## 开始使用

1. 在命令面板执行 `Qoder: Set Up Qoder CLI`。扩展会检测本机 Qoder CLI，并引导完成安装和登录。
2. 未安装 Qoder CLI 时，确认后会在 VS Code 终端运行官方安装脚本；安装完成后自动继续。
3. 未登录或登录验证失败时，扩展会打开 `qodercli login`；检测到新的登录凭据并通过账号验证后自动继续。
4. 如果无法使用本机登录，执行 `Qoder: Set Personal Access Token` 配置 PAT；令牌会保存到 VS Code SecretStorage。
5. 打开 Chat，在模型选择器中选择 `Qoder` 下的模型。
6. 需要更新模型列表时执行 `Qoder: Refresh Model Catalog`。
7. 执行 `Qoder: Open Control Center` 查看用量、模型能力和 Qoder CLI 状态。

不需要输入 `@qoder`。清除令牌可执行 `Qoder: Clear Personal Access Token`。

### Qoder CLI 自动配置

- 扩展优先使用 `QODERCLI_PATH`、本机默认安装目录和 `PATH` 检测 Qoder CLI。
- Windows 使用 PowerShell 运行 `irm https://qoder.com/install.ps1 | iex`。
- macOS / Linux 运行 `curl -fsSL https://qoder.com/install | bash`。
- 登录检测只使用凭据文件的存在性和文件状态，不读取或记录凭据内容。
- 取消、超时或验证失败时不会继续；可随时重新执行 `Qoder: Set Up Qoder CLI`，或改用 PAT。

## 支持的能力

- 使用 VS Code 原生 Chat 和模型选择器。
- 从账号目录加载可用模型，并按模型保存上下文窗口和 reasoning effort。
- 传递文件、文件内选区、粘贴文本和图片引用。
- 使用 VS Code 提供的 Bash、Read、Edit 等宿主工具，并把结果返回同一个会话。
- 查看账号用量、方案和服务端返回的到期信息。
- 状态栏显示已用 / 总量，点击可打开控制中心。

## 控制中心

运行参数可在 VS Code 的 Qoder Bridge 设置中调整；模型卡片里的上下文窗口和推理强度按模型 ID 保存，切换项目或会话不会重置。

宿主工具的审批由 VS Code Chat 控制，扩展不提供第二套权限设置。Chat 未提供宿主工具时，请求仅能进行文本对话；不会调用 SDK 内置工具。

## 配置项

可在 VS Code 设置中搜索 `Qoder Bridge`，也可以直接编辑用户设置。

| 配置项 | 默认值 | 作用 |
| --- | --- | --- |
| `qoderBridge.authMode` | `auto` | 认证来源：`auto` 优先使用本机 `qodercli` 登录，失败时回退到 PAT；`local` 仅使用本机登录；`pat` 仅使用 PAT。 |
| `qoderBridge.modelOverrides` | `{}` | 按模型保存上下文窗口和 reasoning effort。 |
| `qoderBridge.maxTurns` | `100` | 单次请求最多执行的 Agent 循环轮数。 |
| `qoderBridge.includePartialMessages` | `true` | 尽可能显示流式文本增量。 |
| `qoderBridge.showActivity` | `true` | 显示工具、任务、重试和完成摘要。 |
| `qoderBridge.nativeToolLoop` | `true` | 使用 VS Code 原生工具循环。 |
| `qoderBridge.nativeToolResultTimeoutMs` | `300000` | 等待宿主工具结果的最长时间（毫秒）。范围 `5000`-`1800000`。 |
| `qoderBridge.sdkIdleTimeoutMs` | `300000` | 等待模型有效进展的超时时长（毫秒）；不限制正在执行的宿主工具。 |
| `qoderBridge.debugLogging` | `true` | 在“输出 → Qoder Bridge”记录链路元数据，不记录 prompt、文件内容或令牌。 |
| `qoderBridge.maxNativeTools` | `91` | 单次请求暴露的宿主工具上限。 |
| `qoderBridge.maxInlineReferenceChars` | `24000` | 选区或粘贴文本直接放入 prompt 的字符上限。 |

## 文件和图片

- 选区和粘贴文本会作为有界上下文发送。
- 完整文件通常由 VS Code 的 `read_file` 工具按需读取。
- 图片需要选择账号目录中标记为“视觉”的模型。
- `qoder_read_file` 只是回退工具，只能读取当前工作区内的 UTF-8 文件。

## 常见问题

- **模型目录为空**：先执行 `Qoder: Set Up Qoder CLI` 完成安装、登录和验证，或手动执行 `qodercli login`；也可以执行 `Qoder: Set Personal Access Token` 配置 PAT，然后运行 `Qoder: Refresh Model Catalog`。
- **找不到 Qoder CLI**：执行 `Qoder: Set Up Qoder CLI` 重新检测；自定义安装路径时可设置 `QODERCLI_PATH` 后重启 VS Code。
- **图片或引用没有生效**：图片需要视觉模型；完整文件依赖 VS Code 的 `read_file` 工具，工作区外路径不能由回退工具读取。
- **长任务超时**：宿主工具执行慢可提高 `qoderBridge.nativeToolResultTimeoutMs`；模型长时间无消息可调整 `qoderBridge.sdkIdleTimeoutMs`。打开调试日志可查看等待边界。
- **`session expired`**：先等待或取消仍在运行的宿主工具，再使用 Chat 的重试操作。

## 开发

```sh
npm install
npm test
npm run package
```

按 `F5` 可启动 Extension Development Host。真实账号 smoke 测试从环境变量读取 PAT，例如：

```sh
QODER_PERSONAL_ACCESS_TOKEN='你的PAT' npm run catalog:smoke
```

## 许可证

MIT
