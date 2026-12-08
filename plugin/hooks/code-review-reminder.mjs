#!/usr/bin/env node
// PreToolUse hook (Bash|PowerShell): before a CODE-branch push or a PR create/merge, inject a
// reminder that the GATED code-review decision must be made — so it can't be silently
// skipped (the gated review is the model's clickable ask; this hook is the forcing
// function that surfaces it at the right moment). Non-blocking: it adds context, it
// does not deny the command. Only a push of a feature/ or fix/ branch, or a PR / merge request create or
// merge (`gh pr`, `glab mr`, `tea pulls`, `az repos pr`), matches below.
//
// Output goes through ./_hook-io.mjs so the PreToolUse additionalContext shape can't
// drift from the per-event contract.
import { emitAdditionalContext, exitDrained, hookSetting } from "./_hook-io.mjs";

// Ships off: ENSEMBLE_CODE_REVIEW_REMINDER=on turns it on.
if (hookSetting(import.meta.url, "off") !== "on") await exitDrained();

let raw = "";
try {
  raw = await new Promise((resolve) => {
    let buf = "";
    process.stdin.on("data", (c) => (buf += c));
    process.stdin.on("end", () => resolve(buf));
    process.stdin.on("error", () => resolve(buf));
  });
} catch {
  process.exit(0);
}

let payload = {};
try {
  payload = JSON.parse(raw.replace(/^\uFEFF/, "") || "{}");
} catch {
  process.exit(0);
}

const cmd = String(payload?.tool_input?.command ?? "");
// Match command verbs on the INVOCATION only (the part before any heredoc body), so quoted text in a
// `-F -`/heredoc message — e.g. an issue/PR-comment body that mentions "gh pr create" or "feature/…" —
// can't false-positive the trigger (match the verb on the invocation, never the heredoc body).
const invocation = cmd.split(/<<-?['"]?\w/)[0];

// Target the moments just before code review would land: a push of a code branch
// (feature/… or fix/…) or a PR / merge request create or merge on any forge's CLI. A push of any other
// branch and the other git commands don't match, so they stay quiet.
const isCodeBranchPush = /\bgit\b[^\n]*\bpush\b/.test(invocation) && /\b(feature|fix)\//.test(invocation);
const isPrCreateOrMerge = /\b(pr|mr|pulls?)\s+(create|merge)\b/.test(invocation);

if (!isCodeBranchPush && !isPrCreateOrMerge) {
  process.exit(0);
}

const reminder = [
  "GATED CODE-REVIEW — this note arrives after the push/PR command already ran; the review decision is due now, before the merge (do not skip it silently).",
  "• If the diff is NON-trivial, or touches data-access/auth/security/sensitive data → ask whether to run code-review now or skip/defer it, WITH the rationale (diff size + risk surface), BEFORE merge. Default toward review for risky/sensitive changes.",
  "• Trivial / low-risk UI → skipping is fine (no need to ask).",
  "• code-review checks CODE correctness, not domain correctness — flag that domain-specific values need a domain expert's verification.",
  "• Consult the project's recurring-findings checklist (in its memory) so a known issue isn't reintroduced; add any new durable finding there afterwards.",
  "• Over-engineering pass: consider `/ensemble:altitude-review` on the diff — a delete-list of superfluous code / abstraction / deps against the code-altitude ladder (proposal-only, never cuts validation/error-handling/security/a11y; skip for a trivium).",
  "Ref: the code-review gate (Definition of Done); consult the project's recurring-findings memory.",
].join("\n");

emitAdditionalContext("PreToolUse", reminder);
process.exit(0);
