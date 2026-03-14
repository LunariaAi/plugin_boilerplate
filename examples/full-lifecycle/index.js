/**
 * Full Lifecycle Plugin
 *
 * Demonstrates every stage of a plugin's lifecycle:
 *   install    -> onInstall()    — first run after installation
 *   activate   -> onActivate()   — called when plugin is enabled
 *   execute    -> hook handlers  — normal per-event execution
 *   health     -> healthCheck()  — periodic health verification
 *   deactivate -> onDeactivate() — called before plugin is disabled
 *   uninstall  -> onUninstall()  — cleanup before removal
 *
 * Covers 12 of the 24 hook events across all 4 handler types:
 *   command, http, prompt, agent
 *
 * JSON-RPC 2.0 over stdin/stdout — see command-handler/index.js for protocol docs.
 */

import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from "fs";
import { execSync } from "child_process";

// ── config ─────────────────────────────────────────────────────────────────

const PLUGIN_ID = "com.example.full-lifecycle";
const STATE_FILE = process.env.PLUGIN_STATE_FILE ?? "/tmp/lunaria-full-lifecycle-state.json";
const LOG_FILE = process.env.PLUGIN_LOG_FILE ?? "/tmp/lunaria-full-lifecycle.log";

// ── helpers ────────────────────────────────────────────────────────────────

function respond(id, result) {
  process.stdout.write(JSON.stringify({ id, result }) + "\n");
}

function respondError(id, code, message) {
  process.stdout.write(JSON.stringify({ id, error: { code, message } }) + "\n");
}

function log(level, message, data = {}) {
  const entry = JSON.stringify({ ts: new Date().toISOString(), level, plugin: PLUGIN_ID, message, ...data });
  try {
    mkdirSync(require("path").dirname(LOG_FILE), { recursive: true });
    appendFileSync(LOG_FILE, entry + "\n", "utf8");
  } catch {
    // Non-fatal
  }
}

function loadState() {
  try {
    return JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch {
    return { installed: false, activatedAt: null, invocationCount: 0, lastHook: null, healthy: true };
  }
}

function saveState(state) {
  try {
    mkdirSync(require("path").dirname(STATE_FILE), { recursive: true });
    writeFileSync(STATE_FILE, JSON.stringify({ ...state, updatedAt: new Date().toISOString() }, null, 2), "utf8");
  } catch (err) {
    process.stderr.write(`[full-lifecycle] state write failed: ${err.message}\n`);
  }
}

// ── lifecycle methods ──────────────────────────────────────────────────────

function onInstall() {
  const state = { installed: true, installedAt: new Date().toISOString(), activatedAt: null, invocationCount: 0, lastHook: null, healthy: true };
  saveState(state);
  log("info", "plugin installed");
  return { lifecycle: "install", status: "ok" };
}

function onActivate() {
  const state = loadState();
  const next = { ...state, activatedAt: new Date().toISOString() };
  saveState(next);
  log("info", "plugin activated");
  return { lifecycle: "activate", status: "ok", activatedAt: next.activatedAt };
}

function healthCheck() {
  const state = loadState();
  const healthy = state.installed && state.healthy;
  log("info", "health check", { healthy, invocationCount: state.invocationCount });
  return { lifecycle: "health", healthy, invocationCount: state.invocationCount, lastHook: state.lastHook };
}

function onDeactivate() {
  const state = loadState();
  saveState({ ...state, activatedAt: null });
  log("info", "plugin deactivated");
  return { lifecycle: "deactivate", status: "ok" };
}

function onUninstall() {
  saveState({ installed: false });
  log("info", "plugin uninstalled");
  return { lifecycle: "uninstall", status: "ok" };
}

// ── hook tracking ──────────────────────────────────────────────────────────

function trackInvocation(hook) {
  const state = loadState();
  saveState({ ...state, invocationCount: (state.invocationCount ?? 0) + 1, lastHook: hook });
}

// ── hook handlers (command) ────────────────────────────────────────────────

function onSessionStart(payload) {
  trackInvocation("SessionStart");
  log("info", "session started", { sessionId: payload.sessionId });
  return { hook: "SessionStart", sessionId: payload.sessionId, handlerType: "command" };
}

function onSessionEnd(payload) {
  trackInvocation("SessionEnd");
  log("info", "session ended", { sessionId: payload.sessionId, durationMs: payload.durationMs });
  return { hook: "SessionEnd", sessionId: payload.sessionId, durationMs: payload.durationMs, handlerType: "command" };
}

function onPreToolUse(payload) {
  trackInvocation("PreToolUse");
  log("debug", "pre tool use", { toolName: payload.toolName });
  return { hook: "PreToolUse", toolName: payload.toolName, handlerType: "command", allowed: true };
}

function onPostToolUse(payload) {
  trackInvocation("PostToolUse");
  log("debug", "post tool use", { toolName: payload.toolName });
  return { hook: "PostToolUse", toolName: payload.toolName, handlerType: "command" };
}

function onStop(payload) {
  trackInvocation("Stop");
  log("info", "agent stopped", { reason: payload.reason });
  return { hook: "Stop", reason: payload.reason, handlerType: "command" };
}

function onErrorUnhandled(payload) {
  trackInvocation("ErrorUnhandled");
  const state = loadState();
  saveState({ ...state, healthy: false, lastError: payload.error });
  log("error", "unhandled error", { error: payload.error });
  return { hook: "ErrorUnhandled", error: payload.error, handlerType: "command" };
}

function onProviderSwitch(payload) {
  trackInvocation("ProviderSwitch");
  log("info", "provider switched", { from: payload.fromProvider, to: payload.toProvider });
  return { hook: "ProviderSwitch", fromProvider: payload.fromProvider, toProvider: payload.toProvider, handlerType: "command" };
}

function onConfigChange(payload) {
  trackInvocation("ConfigChange");
  log("info", "config changed", { keys: payload.changedKeys });
  return { hook: "ConfigChange", changedKeys: payload.changedKeys, handlerType: "command" };
}

// ── hook handlers (prompt) ─────────────────────────────────────────────────

function onUserPromptSubmit(payload) {
  trackInvocation("UserPromptSubmit");
  return {
    hook: "UserPromptSubmit",
    handlerType: "prompt",
    text: "You are operating within a monitored session. Prefer small, verified changes.",
  };
}

// ── hook handlers (agent) ──────────────────────────────────────────────────

function onSubagentStart(payload) {
  trackInvocation("SubagentStart");
  log("info", "subagent started", { subagentId: payload.subagentId });
  return { hook: "SubagentStart", agentType: "monitor", handlerType: "agent", subagentId: payload.subagentId };
}

function onSubagentStop(payload) {
  trackInvocation("SubagentStop");
  log("info", "subagent stopped", { subagentId: payload.subagentId });
  return { hook: "SubagentStop", agentType: "cleanup", handlerType: "agent", subagentId: payload.subagentId };
}

// ── dispatch ───────────────────────────────────────────────────────────────

const LIFECYCLE_METHODS = {
  "plugin.install":    onInstall,
  "plugin.activate":   onActivate,
  "plugin.health":     healthCheck,
  "plugin.deactivate": onDeactivate,
  "plugin.uninstall":  onUninstall,
};

const HOOK_HANDLERS = {
  SessionStart:    onSessionStart,
  SessionEnd:      onSessionEnd,
  UserPromptSubmit: onUserPromptSubmit,
  PreToolUse:      onPreToolUse,
  PostToolUse:     onPostToolUse,
  SubagentStart:   onSubagentStart,
  SubagentStop:    onSubagentStop,
  Stop:            onStop,
  ErrorUnhandled:  onErrorUnhandled,
  ProviderSwitch:  onProviderSwitch,
  ConfigChange:    onConfigChange,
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

  // Handle lifecycle methods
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

  // Handle hook execution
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
