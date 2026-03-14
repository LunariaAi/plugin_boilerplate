# Lunaria Plugin Boilerplate

Boilerplate, examples, and templates for building Lunaria plugins.

## What is a Lunaria Plugin?

A **plugin** is a Bun/Node.js script that Lunaria invokes over **JSON-RPC 2.0** via stdin/stdout whenever a hook event fires. Plugins run as isolated child processes — one process per hook invocation — keeping them crash-safe and independently deployable.

Plugins are distinct from **extensions**:

| | Plugin | Extension |
|---|---|---|
| Focus | Runtime actions (commands, webhooks, agents, prompt injection) | UI contributions (panels, widgets, themes) |
| Format | Directory with `manifest.json` + JS entry point | Single `.luna` file |
| Invocation | Per-event, via JSON-RPC over stdin/stdout | Lifecycle hooks within the UI process |
| Runtime | Bun (spawned by Lunaria) | Lunaria UI runtime |

## Quick Start

1. Copy a template:
   ```sh
   cp -r templates/minimal ~/my-plugin
   cd ~/my-plugin
   ```

2. Edit `manifest.json` — set your `id`, `name`, and the events you want to handle.

3. Implement your logic in `index.js`.

4. Install the plugin (see Installation below).

5. Validate your manifest:
   ```sh
   bun run validate
   ```

## Installation Methods

### Deeplink

Lunaria supports `lunaria://plugin/install?...` deeplinks:

```
lunaria://plugin/install?id=com.yourname.my-plugin&source=https://github.com/yourname/my-plugin&manifestUrl=https://raw.githubusercontent.com/yourname/my-plugin/main/manifest.json&version=1.0.0&publisher=yourname&title=My+Plugin&signature=<sig>
```

Parameters:

| Parameter | Required | Description |
|---|---|---|
| `id` | yes | Plugin ID (must match manifest) |
| `source` | yes | Repository or download URL |
| `manifestUrl` | no | Direct URL to `manifest.json` (HTTPS = trusted) |
| `version` | no | Version hint |
| `publisher` | no | Publisher name |
| `title` | no | Human-readable title |
| `signature` | no | Cryptographic signature (required for trusted install) |

A plugin is marked **trusted** only when `manifestUrl` starts with `https://` AND `signature` is present. Unsigned or HTTP plugins show a warning in the install UI.

### URL / Manual

1. Download or clone the plugin directory.
2. Place it inside Lunaria's plugins root (check Settings → Plugins for the path).
3. Restart Lunaria or trigger plugin discovery.

## JSON-RPC Protocol

Lunaria communicates with your plugin over stdin/stdout using JSON-RPC 2.0.

**Request** (Lunaria → plugin, one newline-terminated line):
```json
{
  "jsonrpc": "2.0",
  "id": "plugin-exec-1",
  "method": "plugin.execute",
  "params": {
    "pluginId": "com.yourname.my-plugin",
    "hook": "SessionStart",
    "payload": { "sessionId": "abc123", "workingDirectory": "/home/user/project" }
  }
}
```

**Response** (plugin → Lunaria, one newline-terminated line):
```json
{ "id": "plugin-exec-1", "result": { "ok": true } }
```

**Error response**:
```json
{ "id": "plugin-exec-1", "error": { "code": -32000, "message": "something went wrong" } }
```

Your plugin must:
- Read all of stdin until EOF
- Parse the single JSON-RPC request
- Write exactly one newline-terminated JSON line to stdout
- Exit cleanly

## Manifest Schema

```json
{
  "id": "com.yourname.my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "author": "Your Name",
  "description": "What the plugin does",
  "main": "index.js",
  "permissions": ["filesystem", "network"],
  "activationEvents": ["SessionStart", "SessionEnd"],
  "divisionAffinity": ["*"],
  "hooks": [
    {
      "event": "SessionStart",
      "handlerType": "command",
      "config": { "command": "echo hello" }
    }
  ]
}
```

### Fields

| Field | Required | Description |
|---|---|---|
| `id` | yes | Reverse-domain ID, e.g. `com.yourname.plugin-name` |
| `name` | yes | Human-readable name |
| `version` | yes | Semver string |
| `author` | no | Author name |
| `description` | yes | Short description |
| `main` | yes | Entry point filename relative to plugin directory |
| `permissions` | no | Capability grants (e.g. `filesystem`, `network`, `agents`, `security`) |
| `activationEvents` | no | Events that activate the plugin |
| `divisionAffinity` | no | Division scopes (`["*"]` = all) |
| `hooks` | no | Hook registrations (see below) |

## Handler Types

All four handler types are implemented in the Lunaria `HookEngine` (`hooks.rs`).

### command

Runs a shell command via `zsh -lc`. The command string is taken from `config.command`.

```json
{
  "event": "SessionStart",
  "handlerType": "command",
  "config": { "command": "notify-send 'Session started'" }
}
```

### http

POSTs the event payload as JSON to a URL. The URL is taken from `config.url`.

```json
{
  "event": "ErrorUnhandled",
  "handlerType": "http",
  "config": {
    "url": "https://hooks.example.com/error",
    "headers": { "Authorization": "Bearer TOKEN" }
  }
}
```

### prompt

Injects text into the session context. The text is taken from `config.text`. Use for system-prompt augmentation.

```json
{
  "event": "UserPromptSubmit",
  "handlerType": "prompt",
  "config": { "text": "Always be concise." }
}
```

### agent

Activates a named agent profile. The agent type is taken from `config.agentType`.

```json
{
  "event": "SubagentStart",
  "handlerType": "agent",
  "config": { "agentType": "monitor" }
}
```

## Hook Event Reference

All 24 events from the Lunaria `HookEvent` enum:

| Event | When it fires | Typical payload fields |
|---|---|---|
| `SessionStart` | A new session is created | `sessionId`, `workingDirectory`, `timestamp` |
| `SessionEnd` | A session is closed | `sessionId`, `durationMs`, `timestamp` |
| `UserPromptSubmit` | User submits a prompt | `sessionId`, `prompt`, `timestamp` |
| `PreToolUse` | Before a tool is invoked | `sessionId`, `toolName`, `toolInput`, `timestamp` |
| `PostToolUse` | After a tool succeeds | `sessionId`, `toolName`, `toolInput`, `toolOutput`, `timestamp` |
| `PostToolUseFailure` | After a tool fails | `sessionId`, `toolName`, `toolInput`, `error`, `timestamp` |
| `PermissionRequest` | A permission is requested | `sessionId`, `permission`, `resource`, `timestamp` |
| `SubagentStart` | A subagent is spawned | `subagentId`, `subagentType`, `parentSessionId`, `timestamp` |
| `SubagentStop` | A subagent exits | `subagentId`, `subagentType`, `exitReason`, `timestamp` |
| `Stop` | The agent stops | `reason`, `sessionId` |
| `Notification` | A notification is emitted | `sessionId`, `message`, `level`, `timestamp` |
| `TeammateIdle` | A team member becomes idle | `teammateId`, `sessionId`, `idleSinceMs`, `timestamp` |
| `TaskCompleted` | A task finishes | `taskId`, `sessionId`, `success`, `summary`, `timestamp` |
| `InstructionsLoaded` | System instructions are loaded | `sessionId`, `configHash`, `instructionSource`, `timestamp` |
| `ConfigChange` | Configuration changes | `sessionId`, `changedKeys`, `timestamp` |
| `WorktreeCreate` | A git worktree is created | `worktreePath`, `branch`, `sessionId`, `timestamp` |
| `WorktreeRemove` | A git worktree is removed | `worktreePath`, `sessionId`, `timestamp` |
| `PreCompact` | Context window is about to compact | `sessionId`, `contextTokens`, `threshold`, `timestamp` |
| `MemoryObserve` | A memory key is read | `sessionId`, `key`, `value`, `timestamp` |
| `MemoryInject` | A memory key is written | `sessionId`, `key`, `content`, `timestamp` |
| `AutopilotStoryStart` | An autopilot story begins | `storyId`, `sessionId`, `title`, `timestamp` |
| `AutopilotStoryComplete` | An autopilot story finishes | `storyId`, `sessionId`, `success`, `durationMs`, `timestamp` |
| `ProviderSwitch` | The AI provider changes | `sessionId`, `fromProvider`, `toProvider`, `timestamp` |
| `ErrorUnhandled` | An unhandled error occurs | `error`, `stack`, `sessionId` |

## Plugin Lifecycle

Beyond per-event hooks, plugins can implement lifecycle methods called via
their JSON-RPC method name (not as hook events):

| Method | When called |
|---|---|
| `plugin.install` | Once, immediately after installation |
| `plugin.activate` | When the plugin is enabled |
| `plugin.health` | Periodically by the runtime |
| `plugin.deactivate` | Before the plugin is disabled |
| `plugin.uninstall` | Before removal |

See `examples/full-lifecycle/index.js` for a complete implementation.

## Examples

| Example | Handler Types | Events | Description |
|---|---|---|---|
| `command-handler` | command | SessionStart, SessionEnd, Stop, ErrorUnhandled | Shell command execution on session events |
| `http-webhook` | http | SessionStart, UserPromptSubmit, ErrorUnhandled | Webhook delivery with retry logic |
| `agent-plugin` | agent | SubagentStart, SubagentStop, TaskCompleted | Dynamic agent type selection |
| `prompt-injector` | prompt | UserPromptSubmit, InstructionsLoaded | Context injection into sessions |
| `session-logger` | command | All 24 events | Structured logging with payload schemas |
| `security-gate` | command | PreToolUse, PermissionRequest, PostToolUseFailure | Policy enforcement and audit logging |
| `metric-collector` | command | SessionStart/End, UserPromptSubmit, PostToolUse, AutopilotStoryComplete, TaskCompleted | Usage analytics exported as JSON |
| `full-lifecycle` | all 4 | 12 events | Complete lifecycle demonstration |

## Validate Your Plugin

```sh
bun run validate
```

This checks all manifests in `examples/` and `templates/` for:
- Valid JSON
- Required fields
- Known event names (from the 24-event enum)
- Known handler types
- Existence of the `main` entry file
- Handler-type-specific config requirements

## Tips

- **One process per invocation**: Lunaria spawns a fresh Bun process for every hook. Do not rely on in-memory state between invocations — persist state to a file.
- **Timeout**: Hooks have a default timeout of 30 seconds. Long-running work should be fire-and-forget (write to a queue, spawn a background process).
- **stderr**: Write diagnostic output to `process.stderr`. It surfaces in Lunaria's plugin log without interfering with the JSON-RPC response on stdout.
- **Immutability**: Build new result objects rather than mutating payload fields.
- **Trust**: Unsigned plugins trigger a warning. Sign your plugin with a `signature` parameter in the deeplink for trusted installs.
