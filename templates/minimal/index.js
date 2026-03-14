/**
 * Minimal Lunaria Plugin Template
 *
 * Replace this with your plugin logic. The runtime communicates via
 * JSON-RPC 2.0 over stdin/stdout.
 *
 * Request (from Lunaria):
 *   { "jsonrpc": "2.0", "id": "<id>", "method": "plugin.execute",
 *     "params": { "pluginId": "...", "hook": "<HookEvent>", "payload": { ... } } }
 *
 * Response (your plugin must write one line to stdout):
 *   { "id": "<id>", "result": { ... } }
 */

function respond(id, result) {
  process.stdout.write(JSON.stringify({ id, result }) + "\n");
}

function respondError(id, code, message) {
  process.stdout.write(JSON.stringify({ id, error: { code, message } }) + "\n");
}

// Add your hook handlers here
const HANDLERS = {
  SessionStart(payload) {
    // TODO: implement your logic
    return { hook: "SessionStart", ok: true };
  },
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
