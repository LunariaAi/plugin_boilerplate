/**
 * Full Lunaria Plugin Template
 *
 * Covers all 24 hook events and all 4 handler types:
 *   command  — runs a shell command via zsh -lc
 *   http     — POSTs JSON to a URL
 *   prompt   — injects text into the session context
 *   agent    — activates a named agent profile
 *
 * Lifecycle methods (called via JSON-RPC method name, not hook name):
 *   plugin.install    → onInstall()
 *   plugin.activate   → onActivate()
 *   plugin.health     → healthCheck()
 *   plugin.deactivate → onDeactivate()
 *   plugin.uninstall  → onUninstall()
 *
 * JSON-RPC 2.0 over stdin/stdout.
 *
 * Request (from Lunaria):
 *   { "jsonrpc": "2.0", "id": "<id>", "method": "plugin.execute",
 *     "params": { "pluginId": "...", "hook": "<HookEvent>", "payload": { ... } } }
 *
 * Response (write one newline-terminated line to stdout):
 *   { "id": "<id>", "result": { ... } }
 */

// ── helpers ────────────────────────────────────────────────────────────────

function respond(id, result) {
  process.stdout.write(JSON.stringify({ id, result }) + "\n");
}

function respondError(id, code, message) {
  process.stdout.write(JSON.stringify({ id, error: { code, message } }) + "\n");
}

// ── lifecycle methods ──────────────────────────────────────────────────────

function onInstall(params) {
  // Called once after the user installs the plugin.
  // Initialize state, create directories, verify dependencies, etc.
  return { lifecycle: "install", status: "ok" };
}

function onActivate(params) {
  // Called when the plugin is enabled (or after install).
  return { lifecycle: "activate", status: "ok" };
}

function healthCheck(params) {
  // Called periodically by the runtime to verify the plugin is healthy.
  // Return { healthy: false } to signal the runtime to disable the plugin.
  return { lifecycle: "health", healthy: true };
}

function onDeactivate(params) {
  // Called before the plugin is disabled. Flush state, close connections, etc.
  return { lifecycle: "deactivate", status: "ok" };
}

function onUninstall(params) {
  // Called before removal. Clean up all persistent state.
  return { lifecycle: "uninstall", status: "ok" };
}

// ── hook handlers — all 24 HookEvent variants ─────────────────────────────
//
// Each function receives the event payload and returns a result object.
// The `handlerType` field in the result is informational only.
//
// Payload schemas:
//
//  SessionStart          { sessionId, workingDirectory, timestamp }
//  SessionEnd            { sessionId, durationMs?, timestamp }
//  UserPromptSubmit      { sessionId, prompt, timestamp }
//  PreToolUse            { sessionId, toolName, toolInput, timestamp }
//  PostToolUse           { sessionId, toolName, toolInput, toolOutput, timestamp }
//  PostToolUseFailure    { sessionId, toolName, toolInput, error, timestamp }
//  PermissionRequest     { sessionId, permission, resource?, timestamp }
//  SubagentStart         { subagentId, subagentType, parentSessionId, timestamp }
//  SubagentStop          { subagentId, subagentType, exitReason?, timestamp }
//  Stop                  { reason, sessionId }
//  Notification          { sessionId, message, level?, timestamp }
//  TeammateIdle          { teammateId, sessionId, idleSinceMs?, timestamp }
//  TaskCompleted         { taskId, sessionId, success, summary?, timestamp }
//  InstructionsLoaded    { sessionId, configHash?, instructionSource?, timestamp }
//  ConfigChange          { sessionId?, changedKeys, timestamp }
//  WorktreeCreate        { worktreePath, branch?, sessionId?, timestamp }
//  WorktreeRemove        { worktreePath, sessionId?, timestamp }
//  PreCompact            { sessionId, contextTokens, threshold, timestamp }
//  MemoryObserve         { sessionId, key, value?, timestamp }
//  MemoryInject          { sessionId, key, content, timestamp }
//  AutopilotStoryStart   { storyId, sessionId, title?, timestamp }
//  AutopilotStoryComplete{ storyId, sessionId, success, durationMs?, timestamp }
//  ProviderSwitch        { sessionId, fromProvider, toProvider, timestamp }
//  ErrorUnhandled        { error, stack?, sessionId }

const HOOK_HANDLERS = {
  SessionStart(payload) {
    // TODO: implement
    return { hook: "SessionStart", handlerType: "command", ok: true };
  },

  SessionEnd(payload) {
    // TODO: implement
    return { hook: "SessionEnd", handlerType: "command", ok: true };
  },

  UserPromptSubmit(payload) {
    // Prompt handler — return `text` to inject into session context
    return {
      hook: "UserPromptSubmit",
      handlerType: "prompt",
      text: "Always be concise and structured.",
    };
  },

  PreToolUse(payload) {
    // Return `{ blocked: true, reason: "..." }` to block the tool call
    return { hook: "PreToolUse", handlerType: "command", allowed: true };
  },

  PostToolUse(payload) {
    return { hook: "PostToolUse", handlerType: "command", ok: true };
  },

  PostToolUseFailure(payload) {
    return { hook: "PostToolUseFailure", handlerType: "http", logged: true };
  },

  PermissionRequest(payload) {
    // Return `{ denied: true, reason: "..." }` to deny the permission
    return { hook: "PermissionRequest", handlerType: "command", granted: true };
  },

  SubagentStart(payload) {
    // Agent handler — return `agentType` to activate a named agent profile
    return { hook: "SubagentStart", handlerType: "agent", agentType: "monitor" };
  },

  SubagentStop(payload) {
    return { hook: "SubagentStop", handlerType: "agent", agentType: "cleanup" };
  },

  Stop(payload) {
    return { hook: "Stop", handlerType: "command", ok: true };
  },

  Notification(payload) {
    return { hook: "Notification", handlerType: "http", forwarded: true };
  },

  TeammateIdle(payload) {
    return { hook: "TeammateIdle", handlerType: "command", ok: true };
  },

  TaskCompleted(payload) {
    return { hook: "TaskCompleted", handlerType: "command", success: payload.success };
  },

  InstructionsLoaded(payload) {
    return {
      hook: "InstructionsLoaded",
      handlerType: "prompt",
      text: "Follow all project conventions.",
    };
  },

  ConfigChange(payload) {
    return { hook: "ConfigChange", handlerType: "command", changedKeys: payload.changedKeys };
  },

  WorktreeCreate(payload) {
    return { hook: "WorktreeCreate", handlerType: "command", worktreePath: payload.worktreePath };
  },

  WorktreeRemove(payload) {
    return { hook: "WorktreeRemove", handlerType: "command", worktreePath: payload.worktreePath };
  },

  PreCompact(payload) {
    return { hook: "PreCompact", handlerType: "command", contextTokens: payload.contextTokens };
  },

  MemoryObserve(payload) {
    return { hook: "MemoryObserve", handlerType: "command", key: payload.key };
  },

  MemoryInject(payload) {
    return { hook: "MemoryInject", handlerType: "command", key: payload.key };
  },

  AutopilotStoryStart(payload) {
    return { hook: "AutopilotStoryStart", handlerType: "command", storyId: payload.storyId };
  },

  AutopilotStoryComplete(payload) {
    return { hook: "AutopilotStoryComplete", handlerType: "http", success: payload.success };
  },

  ProviderSwitch(payload) {
    return { hook: "ProviderSwitch", handlerType: "command", from: payload.fromProvider, to: payload.toProvider };
  },

  ErrorUnhandled(payload) {
    return { hook: "ErrorUnhandled", handlerType: "http", error: payload.error };
  },
};

// ── lifecycle dispatch table ───────────────────────────────────────────────

const LIFECYCLE_METHODS = {
  "plugin.install":    onInstall,
  "plugin.activate":   onActivate,
  "plugin.health":     healthCheck,
  "plugin.deactivate": onDeactivate,
  "plugin.uninstall":  onUninstall,
};

// ── entry point ────────────────────────────────────────────────────────────

async function main() {
  let raw = "";
  for await (const chunk of process.stdin) {
    raw += chunk;
  }

  let request;
  try {
    request = JSON.parse(raw.trim());
  } catch {
    respondError(null, -32700, "parse error: invalid JSON");
    process.exit(1);
  }

  const { id, method, params } = request;

  // Lifecycle methods
  if (LIFECYCLE_METHODS[method]) {
    try {
      const result = LIFECYCLE_METHODS[method](params ?? {});
      respond(id, result);
      return;
    } catch (err) {
      respondError(id, -32000, err.message);
      return;
    }
  }

  // Hook execution
  if (method !== "plugin.execute") {
    respondError(id, -32601, `method not found: ${method}`);
    process.exit(0);
  }

  const { hook, payload = {} } = params ?? {};
  const handler = HOOK_HANDLERS[hook];

  if (!handler) {
    respondError(id, -32602, `unsupported hook: ${hook}`);
    process.exit(0);
  }

  try {
    const result = handler(payload);
    respond(id, result);
  } catch (err) {
    respondError(id, -32000, err.message);
  }
}

main();
