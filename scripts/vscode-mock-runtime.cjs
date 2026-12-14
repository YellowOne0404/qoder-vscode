// Keep auth resolution away from the developer's real qodercli sign-in so tests
// stay deterministic and never reach the network.
process.env.QODER_CONFIG_DIR = require('node:path').join(
  require('node:os').tmpdir(),
  'qoder-bridge-test-no-local-login',
);

class LanguageModelTextPart {
  constructor(value) {
    this.value = value;
  }
}

class LanguageModelToolResultPart {
  constructor(callId, content) {
    this.callId = callId;
    this.content = content;
  }
}

class LanguageModelToolCallPart {
  constructor(callId, name, input) {
    this.callId = callId;
    this.name = name;
    this.input = input;
  }
}

class LanguageModelDataPart {
  constructor(data, mimeType) {
    this.data = data;
    this.mimeType = mimeType;
  }
}

class LanguageModelToolResult {
  constructor(content) {
    this.content = content;
  }
}

class MarkdownString {
  constructor(value = '') {
    this.value = value;
  }
}

class EventEmitter {
  event = () => ({ dispose() {} });
  fire() {}
  dispose() {}
}

module.exports = {
  LanguageModelTextPart,
  LanguageModelDataPart,
  LanguageModelToolResultPart,
  LanguageModelToolCallPart,
  LanguageModelToolResult,
  MarkdownString,
  EventEmitter,
  ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
  LanguageModelChatMessageRole: { User: 1, Assistant: 2 },
  workspace: {
    isTrusted: true,
    workspaceFolders: [{ uri: { fsPath: process.cwd() } }],
    getConfiguration() {
      return {
        get(_key, defaultValue) {
          return defaultValue;
        },
      };
    },
  },
  lm: {
    registerTool() {
      return { dispose() {} };
    },
  },
};
