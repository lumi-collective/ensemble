#!/usr/bin/env node
// SessionStart hook: where BMad is visible, gives the BMad half of the hot core's "Brief every delegation" (unnamed, like a directive; not on resume,
// when the copy given at startup is still in the history, nor with the profile `off`). Then, again only where BMad is
// visible, runs the BMad drift gate and, when it is red, hands its findings to the session as additionalContext, whatever the profile. The gate is the
// project's own scripts/bmad-drift.mjs when it has one, else the one shipped beside this hook
// (../scripts/bmad-drift.mjs). The rules live in the gate only.
//
// Fail-silent: no gate, a green gate, a gate that cannot run, or any error here → no drift output, exit 0.
import { emitAdditionalContext, exitDrained, hookSetting, profileSetting, unnamed } from "./_hook-io.mjs";
import { bmadVisible, resolveProjectRoot, shellEnv } from "./_resolve.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname, relative } from "node:path";

const BMAD =
  "**BMad on demand, asked first** (a `_bmad/` or a `bmad-*` skill is visible here). For coding or where a persona " +
  "adds value (Mary, John, Sofia, Winston, Sally, Amelia), ask: clickable multi-select, recommended-first, persona + *why*, " +
  'plus "no BMad". Chores, recon, config and Q&A skip it; a contract that mandates BMad binds. The sub-agent\'s ' +
  "**FIRST action invokes the skill**; brief it with the task, the AC and the persona's history. Walk the flow in " +
  "order; skip no step, especially the pre-push review-offer. `bmad-build` may commit locally at its step 5; the push " +
  "stays gated. BMad's review lenses run on their dispatcher's model: dispatch `bmad-build` and `bmad-code-review` at " +
  "the tier the review needs. Routing: the project's own `.claude/rules/` rule " +
  "when it has one, else playbook `bmad-v7-routing`. (core §BMad-first)";

if (hookSetting(import.meta.url) === "off") await exitDrained();

let raw = "";
try {
  raw = await new Promise((res) => {
    let b = "";
    process.stdin.on("data", (c) => (b += c));
    process.stdin.on("end", () => res(b));
    process.stdin.on("error", () => res(b));
  });
} catch {
  process.exit(0);
}
let payload = {};
try { payload = JSON.parse(raw.replace(/^\uFEFF/, "") || "{}"); } catch { process.exit(0); }
if (payload?.hook_event_name !== "SessionStart" || !payload.cwd) process.exit(0);

// The BMad test runs on the project root, without the plugin-folder fallback the drift gate uses.
const project = resolveProjectRoot({ cwd: payload?.cwd });
const visible = bmadVisible(project);
const texts = !["resume", "fork"].includes(payload.source) && profileSetting() !== "off" && visible ? [unnamed(BMAD)] : [];

try {
  // The gate starts only where BMad is visible. shortcut: a project whose BMad shows only in .agents/skills, a bmod-*
  // record or a classic copy (gds-, cis-, …; the gate's own test) gets no drift report; widen bmadVisible() when such a project turns up.
  const root = visible ? (project ?? resolveProjectRoot({ cwd: payload?.cwd, metaUrl: import.meta.url })) : null;
  if (root) {
    const own = join(dirname(realpathSync(fileURLToPath(import.meta.url))), "..", "scripts", "bmad-drift.mjs");
    const gate = [join(root, "scripts/bmad-drift.mjs"), own].find((p) => existsSync(p));
    const run = gate
      ? spawnSync(process.execPath, [gate], { cwd: root, env: shellEnv(), encoding: "utf8", timeout: 10_000 })
      : null;
    // Only the gate's own red is relayed: exit 1 carrying its "bmad-drift: red." marker.
    const out = `${run?.stdout ?? ""}${run?.stderr ?? ""}`;
    if (run?.status === 1 && out.includes("bmad-drift: red.")) {
      const shown = gate.startsWith(`${root}/`) ? relative(root, gate) : gate;
      texts.push(`\`${shown}\` exited 1:\n\n${out.trim()}`);
    }
  }
} catch { /* fail-silent */ }
// No process.exit after this: it can cut a long piped write short.
if (texts.length) emitAdditionalContext("SessionStart", texts);
