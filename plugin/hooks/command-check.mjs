#!/usr/bin/env node
// command-check.mjs — PreToolUse(Bash|PowerShell), two parts in one node start, each switched by the mode of one
// switch (`on`, the default: the contract part; `all`: both parts; `off`: neither; see commandCheckParts()):
//   • The contract part enforces the canonical tooling contract (.claude/commands.json), so the agent stops reaching for
//     a grab-bag of tools and improvising when one is "wrong": when the command's leading token matches a `discourage`
//     entry AND the replacement is installed, DENY with the replacement NAMED in the reason, so the model re-issues
//     correctly. Deny-only by design: a deny is ROBUST when several PreToolUse hooks are wired, unlike an updatedInput
//     rewrite, which Claude Code drops when multiple PreToolUse hooks fire (anthropics/claude-code#15897). Never `ask`,
//     never exit-2 (the documented footguns). Only fires when the replacement is actually available (never blocks the
//     sole tool). No contract / no match → silent (allow by default).
//   • The reminder part, before a CODE-branch push or a PR create/merge, injects a reminder that the GATED code-review
//     decision must be made, so it can't be silently skipped (the gated review is the model's clickable ask; this is
//     the forcing function that surfaces it at the right moment). Non-blocking: it adds context, it does not deny.
// Each part fails silent on its own (any error → that part says nothing): an error in one never silences the other.
// A command both parts match gets the deny alone: the command does not run, so a note that says it already ran
// would be false; the re-issued command meets the reminder again.
import { spawnSync } from "node:child_process";
import { commandCheckParts, emitAdditionalContext, emitDeny, exitDrained, readPayload } from "./_hook-io.mjs";
import { readCommands, shellEnv } from "./_resolve.mjs";

const parts = commandCheckParts();
if (!parts.contract && !parts.reminder) await exitDrained();

const payload = await readPayload();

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

// The deny reason, or undefined.
function contractPart() {
  if (payload?.hook_event_name !== "PreToolUse") return;
  const cmd = payload?.tool_input?.command;
  if (!cmd || typeof cmd !== "string") return;
  // Leading command token (skip leading FOO=bar env-assignments); strip any path prefix and a `.exe`. On every
  // platform on purpose: `\tool` (the shell's alias escape) and `tool.exe` are the same tool, not a way around the contract.
  let lead = "";
  for (const t of cmd.trim().split(/\s+/)) {
    if (!t.includes("=")) {
      lead = t;
      break;
    }
  }
  if (!lead) return;
  const leadBase = lead.replace(/^.*[\\/]/, "").replace(/\.exe$/i, "");
  const cfg = readCommands({ metaUrl: import.meta.url, cwd: payload?.cwd });
  if (!cfg) return;
  for (const d of cfg.discourage || []) {
    if (d && d.tool === leadBase && available(d.use)) return `use ${d.use} instead of \`${d.tool}\` — re-run with the canonical tool.`;
  }
}

// The reminder text, or undefined.
function reminderPart() {
  const cmd = String(payload?.tool_input?.command ?? "");
  // Match command verbs on the INVOCATION only (the part before any heredoc body), so quoted text in a
  // `-F -`/heredoc message — e.g. an issue/PR-comment body that mentions "gh pr create" or "feature/…" —
  // can't false-positive the trigger (match the verb on the invocation, never the heredoc body).
  const invocation = cmd.split(/<<-?['"]?\w/)[0];
  // Target the moments just before code review would land: a push of a code branch (feature/… or fix/…) or a PR /
  // merge request create or merge on any forge's CLI (`gh pr`, `glab mr`, `tea pulls`, `az repos pr`). A push of any
  // other branch and the other git commands don't match, so they stay quiet.
  const isCodeBranchPush = /\bgit\b[^\n]*\bpush\b/.test(invocation) && /\b(feature|fix)\//.test(invocation);
  const isPrCreateOrMerge = /\b(pr|mr|pulls?)\s+(create|merge)\b/.test(invocation);
  if (!isCodeBranchPush && !isPrCreateOrMerge) return;
  return [
    "GATED CODE-REVIEW — this note arrives after the push/PR command already ran; the review decision is due now, before the merge (do not skip it silently).",
    "• If the diff is NON-trivial, or touches data-access/auth/security/sensitive data → ask whether to run code-review now or skip/defer it, WITH the rationale (diff size + risk surface), BEFORE merge. Default toward review for risky/sensitive changes.",
    "• Trivial / low-risk UI → skipping is fine (no need to ask).",
    "• code-review checks CODE correctness, not domain correctness — flag that domain-specific values need a domain expert's verification.",
    "• Consult the project's recurring-findings checklist (in its memory) so a known issue isn't reintroduced; add any new durable finding there afterwards.",
    "• Over-engineering pass: consider `/ensemble:altitude-review` on the diff — a delete-list of superfluous code / abstraction / deps against the code-altitude ladder (proposal-only, never cuts validation/error-handling/security/a11y; skip for a trivium).",
    "Ref: the code-review gate (Definition of Done); consult the project's recurring-findings memory.",
  ].join("\n");
}

const quiet = (part) => {
  try {
    return part();
  } catch {
    return undefined;
  }
};
const denial = parts.contract ? quiet(contractPart) : undefined;
const note = parts.reminder ? quiet(reminderPart) : undefined;
if (denial) emitDeny(denial);
else if (note) emitAdditionalContext("PreToolUse", note);
process.exit(0);
