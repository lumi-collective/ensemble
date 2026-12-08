#!/usr/bin/env node
// format-on-edit.mjs — PostToolUse(Edit|Write) hook: run the project's formatter on the JUST-edited
// file (the `format` command in .claude/commands.json), so formatting is deterministic and the model
// can't forget it as context grows. PostToolUse is the only 100%-reliable enforcement point for this.
// No `format` configured, no file, or the formatter absent/failing → no-op. NEVER blocks an edit.
// Fail-silent (any error → exit 0).
import { emitSystemMessage, exitDrained, hookSetting } from "./_hook-io.mjs";
import { realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { commandForm, firstInSession, noShellNote, readCommands, resolveProjectRoot, resolveWorkTree, runCommand } from "./_resolve.mjs";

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

if (payload?.hook_event_name !== "PostToolUse") process.exit(0);
const file = payload?.tool_input?.file_path;
if (!file || typeof file !== "string") process.exit(0);

try {
  const cwd = resolveProjectRoot({ cwd: payload?.cwd, metaUrl: import.meta.url });
  const cfg = cwd ? readCommands({ root: cwd }) : null;
  const form = commandForm(cfg?.format);
  if (!form) process.exit(0);
  // Only a file under the project root or the session's work tree: a memory note elsewhere is no project file.
  // Realpath'd (a missing tail through its nearest existing folder), as the root is, so /tmp and /private/tmp agree.
  const real = (p) => { try { return realpathSync(p); } catch { return dirname(p) === p ? p : join(real(dirname(p)), basename(p)); } };
  const target = real(resolve(payload?.cwd || cwd, file));
  const under = (dir) => { const r = dir ? relative(real(dir), target) : ""; return r !== "" && r !== ".." && !r.startsWith(`..${sep}`) && !isAbsolute(r); };
  if (!under(cwd) && !under(resolveWorkTree({ cwd: payload?.cwd, root: cwd }))) process.exit(0);
  // The model-controlled file path never reaches a shell parser, so a path containing $(...) / backticks / ; cannot
  // inject: it is the last argv element of a list or a plain-words `format`, and a script (or a .cmd shim retried
  // in Git Bash, or a plain-words `format` whose program does not start and falls back to sh) reads it from an
  // environment variable. With no POSIX shell, or no sh twin beside it, a .cmd shim is skipped, never sent
  // through cmd.exe, since the file name is its argument (_resolve.mjs runCommand).
  const res = runCommand(form, { cwd, args: [file], timeout: 60000 });
  if (res.skipped && firstInSession("noshell-format", payload?.session_id)) emitSystemMessage(noShellNote("`format`"));
} catch {
  /* fail-silent: a formatter hiccup must never block an edit */
}
process.exit(0);
