/**
 * Session Logger Plugin
 *
 * Hooks into all 24 Lunaria hook events and writes structured log entries to
 * a file. Optionally forwards logs to an external endpoint.
 *
 * All 24 HookEvent variants with their expected payload schemas are documented
 * inline. Payload fields marked "?" are optional.
 *
 * JSON-RPC 2.0 over stdin/stdout — see command-handler/index.js for protocol docs.
 */

import { appendFileSync, mkdirSync } from "fs";
import { dirname } from "path";

// ── config ─────────────────────────────────────────────────────────────────

const LOG_FILE = process.env.LUNARIA_LOG_FILE ?? "/tmp/lunaria-session.log";
const FORWARD_URL = process.env.LUNARIA_LOG_FORWARD_URL ?? null;
const PLUGIN_ID = "com.example.session-logger";

// ── helpers ────────────────────────────────────────────────────────────────

function respond(id, result) {
  process.stdout.write(JSON.stringify({ id, result }) + "\n");
}

function respondError(id, code, message) {
  process.stdout.write(JSON.stringify({ id, error: { code, message } }) + "\n");
}

function writeLog(entry) {
  const line = JSON.stringify({ ts: new Date().toISOString(), ...entry });
  try {
    mkdirSync(dirname(LOG_FILE), { recursive: true });
    appendFileSync(LOG_FILE, line + "\n", "utf8");
  } catch (err) {
    // Log write failures must not crash the plugin — stderr is visible in Lunaria
    process.stderr.write(`[session-logger] log write failed: ${err.message}\n`);
  }
}

async function forwardLog(entry) {
  if (!FORWARD_URL) return;
  try {
    await fetch(FORWARD_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry),
      signal: AbortSignal.timeout(3_000),
    });
  } catch {
    // Forward failures are non-fatal
  }
}

// ── handlers for all 24 HookEvent variants ─────────────────────────────────
//
// Payload schemas are derived from hooks.rs HookEvent definitions and the
// PluginRegistryService.execute_hook call site.

/**
 * SessionStart
 *   { sessionId: string, workingDirectory: string, timestamp: string }
 */
function onSessionStart(payload) {
  return { event: "SessionStart", sessionId: payload.sessionId, workingDirectory: payload.workingDirectory };
}

/**
 * SessionEnd
 *   { sessionId: string, durationMs?: number, timestamp: string }
 */
function onSessionEnd(payload) {
  return { event: "SessionEnd", sessionId: payload.sessionId, durationMs: payload.durationMs };
}

/**
 * UserPromptSubmit
 *   { sessionId: string, prompt: string, timestamp: string }
 */
function onUserPromptSubmit(payload) {
  return { event: "UserPromptSubmit", sessionId: payload.sessionId, promptLength: (payload.prompt ?? "").length };
}

/**
 * PreToolUse
 *   { sessionId: string, toolName: string, toolInput: object, timestamp: string }
 */
function onPreToolUse(payload) {
  return { event: "PreToolUse", sessionId: payload.sessionId, toolName: payload.toolName };
}

/**
 * PostToolUse
 *   { sessionId: string, toolName: string, toolInput: object, toolOutput: object, timestamp: string }
 */
function onPostToolUse(payload) {
  return { event: "PostToolUse", sessionId: payload.sessionId, toolName: payload.toolName };
}

/**
 * PostToolUseFailure
 *   { sessionId: string, toolName: string, toolInput: object, error: string, timestamp: string }
 */
function onPostToolUseFailure(payload) {
  return { event: "PostToolUseFailure", sessionId: payload.sessionId, toolName: payload.toolName, error: payload.error };
}

/**
 * PermissionRequest
 *   { sessionId: string, permission: string, resource?: string, timestamp: string }
 */
function onPermissionRequest(payload) {
  return { event: "PermissionRequest", sessionId: payload.sessionId, permission: payload.permission, resource: payload.resource };
}

/**
 * SubagentStart
 *   { subagentId: string, subagentType: string, parentSessionId: string, timestamp: string }
 */
function onSubagentStart(payload) {
  return { event: "SubagentStart", subagentId: payload.subagentId, subagentType: payload.subagentType, parentSessionId: payload.parentSessionId };
}

/**
 * SubagentStop
 *   { subagentId: string, subagentType: string, exitReason?: string, timestamp: string }
 */
function onSubagentStop(payload) {
  return { event: "SubagentStop", subagentId: payload.subagentId, exitReason: payload.exitReason };
}

/**
 * Stop
 *   { reason: string, sessionId: string }
 */
function onStop(payload) {
  return { event: "Stop", sessionId: payload.sessionId, reason: payload.reason };
}

/**
 * Notification
 *   { sessionId: string, message: string, level?: string, timestamp: string }
 */
function onNotification(payload) {
  return { event: "Notification", sessionId: payload.sessionId, message: payload.message, level: payload.level };
}

/**
 * TeammateIdle
 *   { teammateId: string, sessionId: string, idleSinceMs?: number, timestamp: string }
 */
function onTeammateIdle(payload) {
  return { event: "TeammateIdle", teammateId: payload.teammateId, sessionId: payload.sessionId, idleSinceMs: payload.idleSinceMs };
}

/**
 * TaskCompleted
 *   { taskId: string, sessionId: string, success: boolean, summary?: string, timestamp: string }
 */
function onTaskCompleted(payload) {
  return { event: "TaskCompleted", taskId: payload.taskId, sessionId: payload.sessionId, success: payload.success, summary: payload.summary };
}

/**
 * InstructionsLoaded
 *   { sessionId: string, configHash?: string, instructionSource?: string, timestamp: string }
 */
function onInstructionsLoaded(payload) {
  return { event: "InstructionsLoaded", sessionId: payload.sessionId, configHash: payload.configHash, instructionSource: payload.instructionSource };
}

/**
 * ConfigChange
 *   { sessionId?: string, changedKeys: string[], timestamp: string }
 */
function onConfigChange(payload) {
  return { event: "ConfigChange", changedKeys: payload.changedKeys };
}

/**
 * WorktreeCreate
 *   { worktreePath: string, branch?: string, sessionId?: string, timestamp: string }
 */
function onWorktreeCreate(payload) {
  return { event: "WorktreeCreate", worktreePath: payload.worktreePath, branch: payload.branch };
}

/**
 * WorktreeRemove
 *   { worktreePath: string, sessionId?: string, timestamp: string }
 */
function onWorktreeRemove(payload) {
  return { event: "WorktreeRemove", worktreePath: payload.worktreePath };
}

/**
 * PreCompact
 *   { sessionId: string, contextTokens: number, threshold: number, timestamp: string }
 */
function onPreCompact(payload) {
  return { event: "PreCompact", sessionId: payload.sessionId, contextTokens: payload.contextTokens, threshold: payload.threshold };
}

/**
 * MemoryObserve
 *   { sessionId: string, key: string, value?: string, timestamp: string }
 */
function onMemoryObserve(payload) {
  return { event: "MemoryObserve", sessionId: payload.sessionId, key: payload.key };
}

/**
 * MemoryInject
 *   { sessionId: string, key: string, content: string, timestamp: string }
 */
function onMemoryInject(payload) {
  return { event: "MemoryInject", sessionId: payload.sessionId, key: payload.key, contentLength: (payload.content ?? "").length };
}

/**
 * AutopilotStoryStart
 *   { storyId: string, sessionId: string, title?: string, timestamp: string }
 */
function onAutopilotStoryStart(payload) {
  return { event: "AutopilotStoryStart", storyId: payload.storyId, sessionId: payload.sessionId, title: payload.title };
}

/**
 * AutopilotStoryComplete
 *   { storyId: string, sessionId: string, success: boolean, durationMs?: number, timestamp: string }
 */
function onAutopilotStoryComplete(payload) {
  return { event: "AutopilotStoryComplete", storyId: payload.storyId, sessionId: payload.sessionId, success: payload.success, durationMs: payload.durationMs };
}

/**
 * ProviderSwitch
 *   { sessionId: string, fromProvider: string, toProvider: string, timestamp: string }
 */
function onProviderSwitch(payload) {
  return { event: "ProviderSwitch", sessionId: payload.sessionId, fromProvider: payload.fromProvider, toProvider: payload.toProvider };
}

/**
 * ErrorUnhandled
 *   { error: string, stack?: string, sessionId?: string }
 */
function onErrorUnhandled(payload) {
  return { event: "ErrorUnhandled", sessionId: payload.sessionId, error: payload.error, hasStack: !!payload.stack };
}

// ── dispatch table — all 24 events ────────────────────────────────────────

const HANDLERS = {
  SessionStart:          onSessionStart,
  SessionEnd:            onSessionEnd,
  UserPromptSubmit:      onUserPromptSubmit,
  PreToolUse:            onPreToolUse,
  PostToolUse:           onPostToolUse,
  PostToolUseFailure:    onPostToolUseFailure,
  PermissionRequest:     onPermissionRequest,
  SubagentStart:         onSubagentStart,
  SubagentStop:          onSubagentStop,
  Stop:                  onStop,
  Notification:          onNotification,
  TeammateIdle:          onTeammateIdle,
  TaskCompleted:         onTaskCompleted,
  InstructionsLoaded:    onInstructionsLoaded,
  ConfigChange:          onConfigChange,
  WorktreeCreate:        onWorktreeCreate,
  WorktreeRemove:        onWorktreeRemove,
  PreCompact:            onPreCompact,
  MemoryObserve:         onMemoryObserve,
  MemoryInject:          onMemoryInject,
  AutopilotStoryStart:   onAutopilotStoryStart,
  AutopilotStoryComplete: onAutopilotStoryComplete,
  ProviderSwitch:        onProviderSwitch,
  ErrorUnhandled:        onErrorUnhandled,
};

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

  if (method !== "plugin.execute") {
    respondError(id, -32601, `method not found: ${method}`);
    process.exit(0);
  }

  const { hook, payload = {} } = params ?? {};
  const handler = HANDLERS[hook];

  if (!handler) {
    respondError(id, -32602, `unsupported hook: ${hook}`);
    process.exit(0);
  }

  try {
    const entry = handler(payload);
    writeLog({ plugin: PLUGIN_ID, ...entry });
    await forwardLog({ plugin: PLUGIN_ID, ...entry });
    respond(id, { logged: true, ...entry });
  } catch (err) {
    respondError(id, -32000, err.message);
  }
}

main();
