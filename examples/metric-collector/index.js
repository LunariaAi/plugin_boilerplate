/**
 * Metric Collector Plugin
 *
 * Collects usage analytics across session lifecycle events:
 *   - Token counts per prompt
 *   - Tool invocation frequency
 *   - Session duration
 *   - Autopilot story completion rates
 *
 * Metrics are accumulated in a JSON file and can be exported on demand.
 *
 * JSON-RPC 2.0 over stdin/stdout — see command-handler/index.js for protocol docs.
 */

import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { dirname } from "path";

// ── config ─────────────────────────────────────────────────────────────────

const METRICS_FILE = process.env.LUNARIA_METRICS_FILE ?? "/tmp/lunaria-metrics.json";
const PLUGIN_ID = "com.example.metric-collector";

// ── helpers ────────────────────────────────────────────────────────────────

function respond(id, result) {
  process.stdout.write(JSON.stringify({ id, result }) + "\n");
}

function respondError(id, code, message) {
  process.stdout.write(JSON.stringify({ id, error: { code, message } }) + "\n");
}

function loadMetrics() {
  try {
    return JSON.parse(readFileSync(METRICS_FILE, "utf8"));
  } catch {
    return {
      sessions: {},
      toolFrequency: {},
      promptCount: 0,
      totalPromptChars: 0,
      autopilotStories: { started: 0, completed: 0, failed: 0 },
      tasks: { completed: 0, failed: 0 },
      updatedAt: null,
    };
  }
}

function saveMetrics(metrics) {
  const updated = { ...metrics, updatedAt: new Date().toISOString() };
  try {
    mkdirSync(dirname(METRICS_FILE), { recursive: true });
    writeFileSync(METRICS_FILE, JSON.stringify(updated, null, 2), "utf8");
  } catch (err) {
    process.stderr.write(`[metric-collector] metrics write failed: ${err.message}\n`);
  }
  return updated;
}

function increment(obj, key, by = 1) {
  return { ...obj, [key]: (obj[key] ?? 0) + by };
}

// ── hook handlers ──────────────────────────────────────────────────────────

/**
 * SessionStart payload:
 *   { sessionId: string, workingDirectory: string, timestamp: string }
 */
function onSessionStart(payload) {
  const metrics = loadMetrics();
  const sessions = {
    ...metrics.sessions,
    [payload.sessionId]: {
      startedAt: payload.timestamp ?? new Date().toISOString(),
      endedAt: null,
      durationMs: null,
      workingDirectory: payload.workingDirectory,
    },
  };
  saveMetrics({ ...metrics, sessions });
  return { hook: "SessionStart", sessionId: payload.sessionId, tracked: true };
}

/**
 * SessionEnd payload:
 *   { sessionId: string, durationMs?: number, timestamp: string }
 */
function onSessionEnd(payload) {
  const metrics = loadMetrics();
  const existing = metrics.sessions[payload.sessionId] ?? {};
  const sessions = {
    ...metrics.sessions,
    [payload.sessionId]: {
      ...existing,
      endedAt: payload.timestamp ?? new Date().toISOString(),
      durationMs: payload.durationMs ?? null,
    },
  };
  saveMetrics({ ...metrics, sessions });
  return { hook: "SessionEnd", sessionId: payload.sessionId, durationMs: payload.durationMs };
}

/**
 * UserPromptSubmit payload:
 *   { sessionId: string, prompt: string, timestamp: string }
 */
function onUserPromptSubmit(payload) {
  const metrics = loadMetrics();
  const promptLen = (payload.prompt ?? "").length;
  saveMetrics({
    ...metrics,
    promptCount: (metrics.promptCount ?? 0) + 1,
    totalPromptChars: (metrics.totalPromptChars ?? 0) + promptLen,
  });
  return { hook: "UserPromptSubmit", promptLength: promptLen };
}

/**
 * PostToolUse payload:
 *   { sessionId: string, toolName: string, toolInput: object, toolOutput: object, timestamp: string }
 */
function onPostToolUse(payload) {
  const metrics = loadMetrics();
  const toolFrequency = increment(metrics.toolFrequency ?? {}, payload.toolName);
  saveMetrics({ ...metrics, toolFrequency });
  return { hook: "PostToolUse", toolName: payload.toolName, count: toolFrequency[payload.toolName] };
}

/**
 * AutopilotStoryComplete payload:
 *   { storyId: string, sessionId: string, success: boolean, durationMs?: number, timestamp: string }
 */
function onAutopilotStoryComplete(payload) {
  const metrics = loadMetrics();
  const stories = metrics.autopilotStories ?? { started: 0, completed: 0, failed: 0 };
  const key = payload.success ? "completed" : "failed";
  const autopilotStories = increment(stories, key);
  saveMetrics({ ...metrics, autopilotStories });
  return { hook: "AutopilotStoryComplete", storyId: payload.storyId, success: payload.success, durationMs: payload.durationMs };
}

/**
 * TaskCompleted payload:
 *   { taskId: string, sessionId: string, success: boolean, summary?: string, timestamp: string }
 */
function onTaskCompleted(payload) {
  const metrics = loadMetrics();
  const tasks = metrics.tasks ?? { completed: 0, failed: 0 };
  const key = payload.success ? "completed" : "failed";
  const updatedTasks = increment(tasks, key);
  saveMetrics({ ...metrics, tasks: updatedTasks });
  return { hook: "TaskCompleted", taskId: payload.taskId, success: payload.success };
}

// ── dispatch ───────────────────────────────────────────────────────────────

const HANDLERS = {
  SessionStart:          onSessionStart,
  SessionEnd:            onSessionEnd,
  UserPromptSubmit:      onUserPromptSubmit,
  PostToolUse:           onPostToolUse,
  AutopilotStoryComplete: onAutopilotStoryComplete,
  TaskCompleted:         onTaskCompleted,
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
    const result = handler(payload);
    respond(id, result);
  } catch (err) {
    respondError(id, -32000, err.message);
  }
}

main();
