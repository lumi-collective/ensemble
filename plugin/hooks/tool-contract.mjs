#!/usr/bin/env node
// tool-contract.mjs — PreToolUse(Bash|PowerShell) enforcer of the canonical tooling contract (.claude/commands.json),
// so the agent stops reaching for a grab-bag of tools and improvising when one is "wrong".
//   • DISCOURAGE: when the command's leading token matches a `discourage` entry AND the replacement is
//     installed, DENY with the replacement NAMED in the reason, so the model re-issues correctly.
// Deny-only by design: a deny is ROBUST when several PreToolUse hooks are wired, unlike an updatedInput
// rewrite, which Claude Code drops when multiple PreToolUse hooks fire (anthropics/claude-code#15897). Never `ask`,
// never exit-2 (the documented footguns). Only fires when the replacement is actually available (never blocks
// the sole tool). No contract / no match → silent (allow by default). Fail-silent (any error → exit 0).
import { spawnSync } from "node:child_process";
import { emitDeny, exitDrained, hookSetting } from "./_hook-io.mjs";
import { readCommands, shellEnv } from "./_resolve.mjs";

if (hookSetting(import.meta.url) === "off") await exitDrained();

async function readStdin() {
  return await new Promise((resolve) => {
    let b = "";
    process.stdin.on("data", (c) => (b += c));
    process.stdin.on("end", () => resolve(b));
    process.stdin.on("error", () => resolve(b));
  });
}

let payload = {};
try {
  payload = JSON.parse((await readStdin()).replace(/^\uFEFF/, "") || "{}");
} catch {
  process.exit(0);
}

if (payload?.hook_event_name !== "PreToolUse") process.exit(0);
const cmd = payload?.tool_input?.command;
if (!cmd || typeof cmd !== "string") process.exit(0);

// Leading command token (skip leading FOO=bar env-assignments); strip any path prefix and a `.exe`. On every
// platform on purpose: `\tool` (the shell's alias escape) and `tool.exe` are the same tool, not a way around the contract.
let lead = "";
for (const t of cmd.trim().split(/\s+/)) {
  if (!t.includes("=")) {
    lead = t;
    break;
  }
}
if (!lead) process.exit(0);
const leadBase = lead.replace(/^.*[\\/]/, "").replace(/\.exe$/i, "");

// Is the replacement actually runnable here? (never block the only available tool.) Uses shellEnv()
// so a Dock-launched Claude's minimal PATH doesn't false-negative (homebrew/usr-local re-added).
function available(tool) {
  const bin = String(tool || "").trim().split(/\s+/)[0];
  if (!bin) return false;
  if (!/^[A-Za-z0-9_.+-]+$/.test(bin)) return true; // not a bare binary (e.g. "the Read tool") → advice only
  try {
    // cmd.exe has no `command -v`; `where` is its PATH×PATHEXT lookup. 8 s: under load a cold `where` can pass 4 s.
    if (process.platform === "win32")
      return spawnSync("where", [bin], { timeout: 8000, env: shellEnv(), windowsHide: true }).status === 0;
    return spawnSync(`command -v ${bin}`, { shell: true, timeout: 4000, env: shellEnv() }).status === 0;
  } catch {
    return false;
  }
}

try {
  const cfg = readCommands({ metaUrl: import.meta.url, cwd: payload?.cwd });
  if (!cfg) process.exit(0);

  for (const d of cfg.discourage || []) {
    if (d && d.tool === leadBase && available(d.use)) {
      emitDeny(`use ${d.use} instead of \`${d.tool}\` — re-run with the canonical tool.`);
      process.exit(0);
    }
  }
} catch {
  process.exit(0);
}
process.exit(0);
