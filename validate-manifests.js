/**
 * validate-manifests.js
 *
 * Validates all manifest.json files in examples/ and templates/.
 * Run with: bun run validate
 *
 * Checks:
 *   - Valid JSON
 *   - Required fields present (id, name, version, description, main)
 *   - Hook events are from the known set of 24 valid events
 *   - Handler types are from the known set (command, http, prompt, agent)
 *   - main entry file exists
 */

import { readdirSync, existsSync, readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── known values derived from hooks.rs ────────────────────────────────────

const VALID_EVENTS = new Set([
  "SessionStart",
  "SessionEnd",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "PermissionRequest",
  "SubagentStart",
  "SubagentStop",
  "Stop",
  "Notification",
  "TeammateIdle",
  "TaskCompleted",
  "InstructionsLoaded",
  "ConfigChange",
  "WorktreeCreate",
  "WorktreeRemove",
  "PreCompact",
  "MemoryObserve",
  "MemoryInject",
  "AutopilotStoryStart",
  "AutopilotStoryComplete",
  "ProviderSwitch",
  "ErrorUnhandled",
]);

const VALID_HANDLER_TYPES = new Set(["command", "http", "prompt", "agent"]);

const REQUIRED_FIELDS = ["id", "name", "version", "description", "main"];

// ── discovery ──────────────────────────────────────────────────────────────

function findManifests(root) {
  const manifests = [];
  for (const category of ["examples", "templates"]) {
    const categoryDir = join(root, category);
    if (!existsSync(categoryDir)) continue;
    for (const name of readdirSync(categoryDir)) {
      const manifestPath = join(categoryDir, name, "manifest.json");
      if (existsSync(manifestPath)) {
        manifests.push(manifestPath);
      }
    }
  }
  return manifests;
}

// ── validation ─────────────────────────────────────────────────────────────

function validateManifest(manifestPath) {
  const errors = [];
  const warnings = [];

  // Parse JSON
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (err) {
    return { path: manifestPath, errors: [`invalid JSON: ${err.message}`], warnings: [] };
  }

  const pluginDir = dirname(manifestPath);

  // Required fields
  for (const field of REQUIRED_FIELDS) {
    if (!manifest[field]) {
      errors.push(`missing required field: ${field}`);
    }
  }

  // Version format
  if (manifest.version && !/^\d+\.\d+\.\d+/.test(manifest.version)) {
    warnings.push(`version "${manifest.version}" does not follow semver`);
  }

  // ID format
  if (manifest.id && !/^[a-z][a-z0-9]*(\.[a-z][a-z0-9-]*)+$/.test(manifest.id)) {
    warnings.push(`id "${manifest.id}" should be reverse-domain format (e.g. com.yourname.plugin-name)`);
  }

  // main entry file exists
  if (manifest.main) {
    const entryPath = join(pluginDir, manifest.main);
    if (!existsSync(entryPath)) {
      errors.push(`main entry "${manifest.main}" does not exist at ${entryPath}`);
    }
  }

  // Hook validation
  if (Array.isArray(manifest.hooks)) {
    for (let i = 0; i < manifest.hooks.length; i++) {
      const hook = manifest.hooks[i];
      const prefix = `hooks[${i}]`;

      if (!hook.event) {
        errors.push(`${prefix}: missing "event" field`);
      } else if (!VALID_EVENTS.has(hook.event)) {
        errors.push(`${prefix}: unknown event "${hook.event}" (not in HookEvent enum)`);
      }

      if (!hook.handlerType) {
        errors.push(`${prefix}: missing "handlerType" field`);
      } else if (!VALID_HANDLER_TYPES.has(hook.handlerType)) {
        errors.push(`${prefix}: unknown handlerType "${hook.handlerType}" (must be one of: command, http, prompt, agent)`);
      }

      if (hook.handlerType === "command" && !hook.config?.command) {
        warnings.push(`${prefix}: command handler missing config.command`);
      }
      if (hook.handlerType === "http" && !hook.config?.url) {
        errors.push(`${prefix}: http handler missing config.url`);
      }
      if (hook.handlerType === "prompt" && !hook.config?.text) {
        warnings.push(`${prefix}: prompt handler missing config.text (will use dynamic text from index.js)`);
      }
      if (hook.handlerType === "agent" && !hook.config?.agentType) {
        errors.push(`${prefix}: agent handler missing config.agentType`);
      }
    }
  }

  // activationEvents validation
  if (Array.isArray(manifest.activationEvents)) {
    for (const event of manifest.activationEvents) {
      if (!VALID_EVENTS.has(event)) {
        errors.push(`activationEvents: unknown event "${event}"`);
      }
    }
  }

  return { path: manifestPath, errors, warnings };
}

// ── main ───────────────────────────────────────────────────────────────────

const manifests = findManifests(__dirname);

if (manifests.length === 0) {
  console.error("No manifests found in examples/ or templates/");
  process.exit(1);
}

let totalErrors = 0;
let totalWarnings = 0;

for (const manifestPath of manifests) {
  const { path, errors, warnings } = validateManifest(manifestPath);
  const rel = path.replace(__dirname + "/", "");

  if (errors.length === 0 && warnings.length === 0) {
    console.log(`  ok  ${rel}`);
  } else {
    if (errors.length > 0) {
      console.log(`  FAIL  ${rel}`);
      for (const e of errors) console.log(`        error: ${e}`);
    } else {
      console.log(`  WARN  ${rel}`);
    }
    for (const w of warnings) console.log(`        warn:  ${w}`);
  }

  totalErrors += errors.length;
  totalWarnings += warnings.length;
}

console.log(`\n${manifests.length} manifests checked — ${totalErrors} errors, ${totalWarnings} warnings`);

if (totalErrors > 0) {
  process.exit(1);
}
