#!/usr/bin/env node
// Memory capture hook — two boundaries, one script:
//
//   • PreCompact   — before context is compacted (manual /compact or auto). Claude Code hands a PreCompact hook's
//     plain stdout to the compaction summary as its instructions (measured on 2.1.326, manual /compact), so this
//     branch prints one static line: keep the decisions, the ticket ids, the open steps and the unsaved facts. The
//     durable-fact flush itself relies on the model's in-session memory discipline + the SessionStart re-hydration.
//   • SessionStart — if SESSION_CHECKPOINT.md has pending content (e.g. left over after a
//     /clear, which has no pre-hook of its own), surface it so the NEW session re-hydrates
//     it, folds it into the proper topic file, then clears the checkpoint.
//
// Model-in-the-loop BY DESIGN: the script never reads the transcript, so it cannot leak
// sensitive data — it only nudges, and surfaces an agent-authored checkpoint file. It NEVER
// commits or pushes. All output shapes go through ./_hook-io.mjs so they can't violate the per-event contract.
//
// PORTABLE: the memory dir hangs off the project root that ./_resolve.mjs finds, so the hook works from
// the installed plugin as well as from a copy inside the project — not via a hardcoded relative path.
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { emitAdditionalContext, emitCompactInstructions, exitDrained, hookSetting } from "./_hook-io.mjs";
import { resolveHarnessMemory, resolveMemoryDir, resolveSibling } from "./_resolve.mjs";

if (hookSetting(import.meta.url) === "off") await exitDrained();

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

const event = String(payload?.hook_event_name ?? "");

// Static, with or without a memory folder: what is worth keeping does not depend on where memory lives.
if (event === "PreCompact") {
  emitCompactInstructions(
    "In the summary, keep every decision and why it was made, every ticket or issue id, the open steps, and any fact " +
      "not yet saved to memory.",
  );
  process.exit(0);
}

// Memory dir resolution is layout-aware + shared (see ./_resolve.mjs): the HARNESS dir where it holds the index, or
// where neither does; the root's `memory/` where only it holds MEMORY.md, or no harness dir exists.
const at = { cwd: payload?.cwd, metaUrl: import.meta.url };
const memoryDir = resolveMemoryDir(at);

if (event === "SessionStart") {
  // "Pending" = a real entry, not just a header/comment/whitespace — keeps the hook
  // silent on the common case (empty checkpoint) so it never adds noise. A leading YAML
  // frontmatter block is metadata, so a frontmatter-only checkpoint counts as empty too.
  const pending = (body) =>
    body
      .replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "")
      .split(/\r?\n/)
      .some((l) => {
        const t = l.trim();
        return t && !t.startsWith("#") && !t.startsWith("<!--") && !t.startsWith("-->");
      });
  // Both folders, not only memoryDir: a checkpoint left where an earlier choice wrote it must still come back. Compared
  // by real path, since a harness folder is often a symlink to memory/ and the note would show twice.
  const seen = new Set();
  const notes = [];
  const BODY_CAP = 6000;
  for (const dir of [memoryDir, resolveHarnessMemory(at), resolveSibling({ ...at, sibling: "memory" })]) {
    if (!dir) continue;
    let real = dir;
    try {
      real = realpathSync(dir);
    } catch {
      /* compare by the path itself */
    }
    if (seen.has(real)) continue;
    seen.add(real);
    const file = join(dir, "SESSION_CHECKPOINT.md");
    let body = "";
    try {
      body = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    // A long body is cut: the whole output must stay one JSON object Claude Code passes in full.
    const text = body.trim();
    const shown = text.length > BODY_CAP ? `${text.slice(0, BODY_CAP)}\n[… cut at ${BODY_CAP} of ${text.length} characters; read the rest in ${file}]` : text;
    if (pending(body)) notes.push(`UNFLUSHED MEMORY CHECKPOINT — a previous session left notes in ${file}:`, "", shown, "");
  }
  if (!notes.length) process.exit(0);
  emitAdditionalContext(
    "SessionStart",
    [
      ...notes,
      "Fold each durable item into the right memory topic file (IDs/correlation-keys only, never PII / sensitive data), update MEMORY.md if needed, then clear SESSION_CHECKPOINT.md.",
    ].join("\n"),
  );
  process.exit(0);
}

process.exit(0);
