/**
 * Command Handler Plugin
 *
 * Lunaria plugins communicate over JSON-RPC 2.0 via stdin/stdout.
 * The runtime sends a single newline-terminated JSON request and expects
 * a single newline-terminated JSON response.
 *
 * Request shape:
 *   { "jsonrpc": "2.0", "id": "<id>", "method": "plugin.execute",
 *     "params": { "pluginId": "...", "hook": "<HookEvent>", "payload": { ... } } }
 *
 * Response shape (success):
 *   { "id": "<id>", "result": { ... } }
 *
 * Response shape (error):
 *   { "id": "<id>", "error": { "code": -32000, "message": "..." } }
 */

import { execSync } from "child_process";

// ── helpers ────────────────────────────────────────────────────────────────

function respond(id, result) {
  process.stdout.write(JSON.stringify({ id, result }) + "\n");
}

function respondError(id, code, message) {
  process.stdout.write(JSON.stringify({ id, error: { code, message } }) + "\n");
}

/**
 * Run a shell command and return { stdout, stderr, exitCode }.
 * Never throws — errors are captured in the return value.
 */
function runCommand(command, envVars = {}) {
  try {
    const stdout = execSync(command, {
      encoding: "utf8",
      timeout: 10_000,
      env: { ...process.env, ...envVars },
    });
    return { stdout: stdout.trim(), stderr: "", exitCode: 0 };
  } catch (err) {
    return {
      stdout: "",
      stderr: err.stderr?.toString().trim() ?? err.message,
      exitCode: err.status ?? 1,
    };
  }
}

// ── hook handlers ──────────────────────────────────────────────────────────

/**
 * SessionStart payload:
 *   { sessionId: string, workingDirectory: string, timestamp: string }
 */
function onSessionStart(payload) {
  const env = { LUNARIA_SESSION_ID: payload.sessionId ?? "" };
  const result = runCommand("echo 'Session started: $LUNARIA_SESSION_ID'", env);
  return { hook: "SessionStart", ...result };
}

/**
 * SessionEnd payload:
 *   { sessionId: string, durationMs: number, timestamp: string }
 */
function onSessionEnd(payload) {
  const result = runCommand("echo 'Session ended'");
  return { hook: "SessionEnd", sessionId: payload.sessionId, ...result };
}

/**
 * Stop payload:
 *   { reason: string, sessionId: string }
 */
function onStop(payload) {
  const result = runCommand("echo 'Agent stopped'");
  return { hook: "Stop", reason: payload.reason, ...result };
}

/**
 * ErrorUnhandled payload:
 *   { error: string, stack: string | null, sessionId: string }
 */
function onErrorUnhandled(payload) {
  const result = runCommand("echo 'Unhandled error occurred' >&2");
  return { hook: "ErrorUnhandled", error: payload.error, ...result };
}

// ── dispatch ───────────────────────────────────────────────────────────────

const HANDLERS = {
  SessionStart: onSessionStart,
  SessionEnd: onSessionEnd,
  Stop: onStop,
  ErrorUnhandled: onErrorUnhandled,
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
