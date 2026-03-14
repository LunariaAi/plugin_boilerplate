/**
 * Security Gate Plugin
 *
 * Enforces security policies by inspecting tool-use and permission events.
 * Demonstrates how a plugin can block disallowed tools and log policy violations.
 *
 * Policy decisions are returned as part of the JSON-RPC result. The Lunaria
 * runtime is responsible for acting on the `blocked` flag.
 *
 * JSON-RPC 2.0 over stdin/stdout — see command-handler/index.js for protocol docs.
 */

import { appendFileSync, mkdirSync } from "fs";
import { dirname } from "path";

// ── policy config ──────────────────────────────────────────────────────────

const BLOCKED_TOOLS = new Set(
  (process.env.SECURITY_BLOCKED_TOOLS ?? "").split(",").map((t) => t.trim()).filter(Boolean)
);

// Default blocked tools if env not set
if (BLOCKED_TOOLS.size === 0) {
  for (const t of ["rm -rf", "curl", "wget", "nc", "netcat"]) {
    BLOCKED_TOOLS.add(t);
  }
}

const ALLOWED_PATH_PREFIXES = (process.env.SECURITY_ALLOWED_PATHS ?? "/tmp,/home")
  .split(",")
  .map((p) => p.trim())
  .filter(Boolean);

const REQUIRE_VERIFICATION_FOR = new Set(["filesystem:write", "network:outbound", "shell:execute"]);

const AUDIT_LOG = process.env.SECURITY_AUDIT_LOG ?? "/tmp/lunaria-security-audit.log";

// ── helpers ────────────────────────────────────────────────────────────────

function respond(id, result) {
  process.stdout.write(JSON.stringify({ id, result }) + "\n");
}

function respondError(id, code, message) {
  process.stdout.write(JSON.stringify({ id, error: { code, message } }) + "\n");
}

function auditLog(entry) {
  const line = JSON.stringify({ ts: new Date().toISOString(), plugin: "com.example.security-gate", ...entry });
  try {
    mkdirSync(dirname(AUDIT_LOG), { recursive: true });
    appendFileSync(AUDIT_LOG, line + "\n", "utf8");
  } catch {
    // Non-fatal
  }
}

function isPathAllowed(path) {
  if (!path) return true;
  return ALLOWED_PATH_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function isToolBlocked(toolName, toolInput) {
  // Block by exact tool name
  if (BLOCKED_TOOLS.has(toolName)) return true;

  // Block shell commands that contain blocked patterns
  if (toolName === "Bash" || toolName === "shell") {
    const command = toolInput?.command ?? toolInput?.cmd ?? "";
    for (const blocked of BLOCKED_TOOLS) {
      if (command.includes(blocked)) return true;
    }
  }

  // Block file operations on disallowed paths
  if (toolName === "Write" || toolName === "Edit") {
    const path = toolInput?.file_path ?? toolInput?.path ?? "";
    if (!isPathAllowed(path)) return true;
  }

  return false;
}

// ── hook handlers ──────────────────────────────────────────────────────────

/**
 * PreToolUse payload:
 *   { sessionId: string, toolName: string, toolInput: object, timestamp: string }
 */
function onPreToolUse(payload) {
  const { sessionId, toolName, toolInput = {} } = payload;
  const blocked = isToolBlocked(toolName, toolInput);

  const entry = {
    event: "PreToolUse",
    sessionId,
    toolName,
    blocked,
    reason: blocked ? `tool "${toolName}" blocked by security policy` : null,
  };

  auditLog(entry);

  if (blocked) {
    process.stderr.write(`[security-gate] BLOCKED tool=${toolName} session=${sessionId}\n`);
  }

  return entry;
}

/**
 * PermissionRequest payload:
 *   { sessionId: string, permission: string, resource?: string, timestamp: string }
 */
function onPermissionRequest(payload) {
  const { sessionId, permission, resource } = payload;
  const requiresVerification = REQUIRE_VERIFICATION_FOR.has(permission);
  const pathAllowed = resource ? isPathAllowed(resource) : true;
  const denied = !pathAllowed;

  const entry = {
    event: "PermissionRequest",
    sessionId,
    permission,
    resource,
    requiresVerification,
    denied,
    reason: denied
      ? `resource "${resource}" is outside allowed paths`
      : requiresVerification
      ? `permission "${permission}" requires additional verification`
      : null,
  };

  auditLog(entry);
  return entry;
}

/**
 * PostToolUseFailure payload:
 *   { sessionId: string, toolName: string, toolInput: object, error: string, timestamp: string }
 */
function onPostToolUseFailure(payload) {
  const entry = {
    event: "PostToolUseFailure",
    sessionId: payload.sessionId,
    toolName: payload.toolName,
    error: payload.error,
    severity: "warning",
  };

  auditLog(entry);
  process.stderr.write(`[security-gate] tool failure tool=${payload.toolName} error=${payload.error}\n`);
  return entry;
}

// ── dispatch ───────────────────────────────────────────────────────────────

const HANDLERS = {
  PreToolUse: onPreToolUse,
  PermissionRequest: onPermissionRequest,
  PostToolUseFailure: onPostToolUseFailure,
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
