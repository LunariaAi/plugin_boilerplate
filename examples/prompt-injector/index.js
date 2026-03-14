/**
 * Prompt Injector Plugin
 *
 * Demonstrates the "prompt" handler type. The runtime reads the `text` field
 * from handler_config and injects it into the session context. This plugin's
 * JS entry-point shows how to generate dynamic prompt text based on event
 * payload data instead of relying on a static string in the manifest.
 *
 * JSON-RPC 2.0 over stdin/stdout — see command-handler/index.js for protocol docs.
 */

// ── helpers ────────────────────────────────────────────────────────────────

function respond(id, result) {
  process.stdout.write(JSON.stringify({ id, result }) + "\n");
}

function respondError(id, code, message) {
  process.stdout.write(JSON.stringify({ id, error: { code, message } }) + "\n");
}

// ── prompt templates ───────────────────────────────────────────────────────

/**
 * Build a context-aware prompt prefix for user prompt submissions.
 * The returned `text` is injected before the user's prompt reaches the model.
 */
function buildUserPromptPrefix(payload) {
  const lines = [
    "Always respond in a concise and structured manner.",
    "Prefer bullet points for lists and code blocks for code samples.",
  ];

  if (payload.sessionId) {
    lines.push(`Session ID: ${payload.sessionId}`);
  }

  if (payload.workingDirectory) {
    lines.push(`Working directory: ${payload.workingDirectory}`);
  }

  return lines.join("\n");
}

/**
 * Build an instructions injection for when the session loads its system prompt.
 */
function buildInstructionsPrefix(payload) {
  return [
    "You are operating within a Lunaria session.",
    "Follow all project conventions defined in CLAUDE.md or AGENTS.md.",
    "Prefer small, focused changes. Verify before claiming completion.",
    payload.configHash ? `Config hash: ${payload.configHash}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

// ── hook handlers ──────────────────────────────────────────────────────────

/**
 * UserPromptSubmit payload:
 *   { sessionId: string, prompt: string, workingDirectory: string, timestamp: string }
 */
function onUserPromptSubmit(payload) {
  const text = buildUserPromptPrefix(payload);
  return { hook: "UserPromptSubmit", text };
}

/**
 * InstructionsLoaded payload:
 *   { sessionId: string, configHash: string, instructionSource: string, timestamp: string }
 */
function onInstructionsLoaded(payload) {
  const text = buildInstructionsPrefix(payload);
  return { hook: "InstructionsLoaded", text };
}

// ── dispatch ───────────────────────────────────────────────────────────────

const HANDLERS = {
  UserPromptSubmit: onUserPromptSubmit,
  InstructionsLoaded: onInstructionsLoaded,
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
