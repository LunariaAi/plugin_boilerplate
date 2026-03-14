/**
 * HTTP Webhook Plugin
 *
 * Sends HTTP POST requests to external services when Lunaria hook events fire.
 * Demonstrates: request construction, custom headers, retry logic, error handling.
 *
 * JSON-RPC 2.0 over stdin/stdout — see command-handler/index.js for protocol docs.
 */

// ── config (override via environment variables or extend manifest) ──────────

const WEBHOOK_URLS = {
  SessionStart: process.env.WEBHOOK_SESSION_START ?? "https://hooks.example.com/lunaria/session-start",
  UserPromptSubmit: process.env.WEBHOOK_PROMPT ?? "https://hooks.example.com/lunaria/prompt",
  ErrorUnhandled: process.env.WEBHOOK_ERROR ?? "https://hooks.example.com/lunaria/error",
};

const AUTH_TOKEN = process.env.WEBHOOK_TOKEN ?? "YOUR_TOKEN";
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 500;

// ── helpers ────────────────────────────────────────────────────────────────

function respond(id, result) {
  process.stdout.write(JSON.stringify({ id, result }) + "\n");
}

function respondError(id, code, message) {
  process.stdout.write(JSON.stringify({ id, error: { code, message } }) + "\n");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * POST JSON to a URL with automatic retries on transient failures.
 * Returns { status, ok, attempts }.
 */
async function postWithRetry(url, body, headers = {}, maxRetries = MAX_RETRIES) {
  let lastError = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${AUTH_TOKEN}`,
          "X-Source": "lunaria-plugin",
          "X-Plugin-Id": "com.example.http-webhook",
          ...headers,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8_000),
      });

      return { status: response.status, ok: response.ok, attempts: attempt };
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await sleep(RETRY_DELAY_MS * attempt);
      }
    }
  }

  throw new Error(`all ${maxRetries} attempts failed: ${lastError?.message}`);
}

// ── hook handlers ──────────────────────────────────────────────────────────

/**
 * SessionStart payload:
 *   { sessionId: string, workingDirectory: string, timestamp: string }
 */
async function onSessionStart(payload) {
  const result = await postWithRetry(
    WEBHOOK_URLS.SessionStart,
    {
      event: "SessionStart",
      sessionId: payload.sessionId,
      workingDirectory: payload.workingDirectory,
      timestamp: payload.timestamp ?? new Date().toISOString(),
    },
    { "X-Event": "SessionStart" }
  );
  return { hook: "SessionStart", ...result };
}

/**
 * UserPromptSubmit payload:
 *   { sessionId: string, prompt: string, timestamp: string }
 */
async function onUserPromptSubmit(payload) {
  const result = await postWithRetry(
    WEBHOOK_URLS.UserPromptSubmit,
    {
      event: "UserPromptSubmit",
      sessionId: payload.sessionId,
      // Truncate to avoid leaking large prompts to external services
      promptPreview: (payload.prompt ?? "").slice(0, 200),
      timestamp: payload.timestamp ?? new Date().toISOString(),
    },
    { "X-Event": "UserPromptSubmit" },
    1 // single attempt for prompt events — low-priority
  );
  return { hook: "UserPromptSubmit", ...result };
}

/**
 * ErrorUnhandled payload:
 *   { error: string, stack: string | null, sessionId: string }
 */
async function onErrorUnhandled(payload) {
  const result = await postWithRetry(
    WEBHOOK_URLS.ErrorUnhandled,
    {
      event: "ErrorUnhandled",
      sessionId: payload.sessionId,
      error: payload.error,
      stack: payload.stack ?? null,
      timestamp: new Date().toISOString(),
    },
    { "X-Event": "ErrorUnhandled", "X-Severity": "error" }
  );
  return { hook: "ErrorUnhandled", ...result };
}

// ── dispatch ───────────────────────────────────────────────────────────────

const HANDLERS = {
  SessionStart: onSessionStart,
  UserPromptSubmit: onUserPromptSubmit,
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
    const result = await handler(payload);
    respond(id, result);
  } catch (err) {
    respondError(id, -32000, err.message);
  }
}

main();
