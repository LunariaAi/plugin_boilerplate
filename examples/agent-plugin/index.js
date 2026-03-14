/**
 * Agent Plugin
 *
 * Demonstrates the "agent" handler type. When Lunaria fires a hook whose
 * handler type is "agent", it reads the `agentType` from handler_config and
 * returns it as the output. The runtime then uses that value to identify which
 * agent profile to activate.
 *
 * This index.js shows how a plugin's JS entry-point can augment that flow:
 * it receives the full JSON-RPC payload, performs its own logic (e.g. deciding
 * which agent type to spawn based on context), and returns a result that the
 * runtime merges with the hook invocation record.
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

// ── agent type selection ───────────────────────────────────────────────────

/**
 * Determine which agent type to activate based on event context.
 * This mirrors the static config in manifest.json but allows runtime logic.
 */
function selectAgentType(hook, payload) {
  switch (hook) {
    case "SubagentStart": {
      // Activate a monitor agent when a new subagent starts
      const subagentType = payload.subagentType ?? "unknown";
      if (subagentType === "executor") return "monitor-executor";
      if (subagentType === "verifier") return "monitor-verifier";
      return "monitor";
    }

    case "SubagentStop": {
      // Activate a cleanup agent when a subagent stops
      return "cleanup";
    }

    case "TaskCompleted": {
      // Activate a verifier agent after task completion
      const success = payload.success ?? true;
      return success ? "verifier" : "debugger";
    }

    default:
      return "generic";
  }
}

// ── hook handlers ──────────────────────────────────────────────────────────

/**
 * SubagentStart payload:
 *   { subagentId: string, subagentType: string, parentSessionId: string, timestamp: string }
 */
function onSubagentStart(payload) {
  const agentType = selectAgentType("SubagentStart", payload);
  return {
    hook: "SubagentStart",
    agentType,
    subagentId: payload.subagentId,
    parentSessionId: payload.parentSessionId,
  };
}

/**
 * SubagentStop payload:
 *   { subagentId: string, subagentType: string, exitReason: string, timestamp: string }
 */
function onSubagentStop(payload) {
  const agentType = selectAgentType("SubagentStop", payload);
  return {
    hook: "SubagentStop",
    agentType,
    subagentId: payload.subagentId,
    exitReason: payload.exitReason,
  };
}

/**
 * TaskCompleted payload:
 *   { taskId: string, sessionId: string, success: boolean, summary: string, timestamp: string }
 */
function onTaskCompleted(payload) {
  const agentType = selectAgentType("TaskCompleted", payload);
  return {
    hook: "TaskCompleted",
    agentType,
    taskId: payload.taskId,
    success: payload.success,
    summary: payload.summary,
  };
}

// ── dispatch ───────────────────────────────────────────────────────────────

const HANDLERS = {
  SubagentStart: onSubagentStart,
  SubagentStop: onSubagentStop,
  TaskCompleted: onTaskCompleted,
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
