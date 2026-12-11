#!/usr/bin/env node
// SubagentStart — give a sub-agent the hot core, and tell it what it does NOT have.
//
// A SessionStart hook's text reaches no sub-agent, and Explore skips the CLAUDE.md files (measured 2026-11-18; Plan
// skipped them and a custom agent got them on 2026-11-24, n = 1), so the hot core of the profile and the method folder line come from here (_hook-io.mjs hotCore, shared with
// method-sync-check), for every type but a `fork`: it holds its parent's conversation, the session's copy included
// (measured 2026-11-24 on 2.1.325). A sub-agent gets no memory topic body, and a path-scoped rule (one WITH `paths:`)
// loads only once the agent works with a matching file; one that believes it has those will not go and read them. So this names the missing
// pieces, read from disk. Its last sentence, who owns approvals and the tracker, goes to every sub-agent, even where
// there is neither a core to give nor a piece to name. Fail-silent throughout.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { emitAdditionalContext, exitDrained, hookSetting, hotCore, PLAYBOOK_LIST, playbookHintsSetting, readPayload, unnamed } from "./_hook-io.mjs";
import { resolveMemoryDir, resolveProjectRoot } from "./_resolve.mjs";

if (hookSetting(import.meta.url) === "off") await exitDrained();

const payload = await readPayload();
if (payload?.hook_event_name !== "SubagentStart") process.exit(0);

const root = resolveProjectRoot({ cwd: payload?.cwd, metaUrl: import.meta.url });
let pathScoped = [];
try {
  if (!root) throw new Error("no project root");
  const dir = join(root, ".claude", "rules");
  pathScoped = readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .filter((f) => {
      // Per file, so one unreadable rule cannot empty the list; CRLF and a BOM still match.
      try {
        const fm = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(join(dir, f), "utf8"));
        return !!fm && /^paths:/m.test(fm[1]);
      } catch {
        return false;
      }
    })
    .map((f) => {
      // The rule's own `description:` tells the sub-agent whether it is worth opening.
      let desc = "";
      try {
        const fm = /---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(join(dir, f), "utf8"));
        desc = /^description:[ \t]*(.+?)[ \t]*\r?$/m.exec(fm?.[1] ?? "")?.[1]?.replace(/^(["'])(.*)\1$/, "$2") ?? "";
      } catch {
        /* the name alone */
      }
      return `\`.claude/rules/${f}\`` + (desc ? ` (${desc})` : "");
    });
} catch {
  pathScoped = [];
}

// The first memory folder that holds an index: an empty harness folder must not hide the project's own `memory/`.
const memDir = resolveMemoryDir({ cwd: payload?.cwd, metaUrl: import.meta.url });
const hasIndex = Boolean(memDir && existsSync(join(memDir, "MEMORY.md")));

// The rule list is cut at 2 000 characters, so the whole output stays under the ~10 000 Claude Code passes in full.
const named = [];
for (const r of pathScoped) {
  if (named.join(", ").length + r.length > 2000) break;
  named.push(r);
}
const more = pathScoped.length - named.length;

let core = "";
let pathLine = "";
let playbooks = "";
try {
  if (payload?.agent_type !== "fork") ({ core, pathLine } = hotCore());
  // playbook-hints' list of the playbooks no tool call shows, under that hook's own switch, beside the folder it names.
  if (pathLine && playbookHintsSetting() === "on") playbooks = PLAYBOOK_LIST;
} catch {
  /* fail-silent */
}

const missing =
  hasIndex || pathScoped.length
    ? "Not in your context, measured rather than assumed:" +
      (hasIndex
        ? ` no memory topic body — when an index line is relevant to your task, read the topic file it links ` +
          `(\`<name>.md\` in ${memDir}); if the memory index is not in your context, read \`MEMORY.md\` in ${memDir}.`
        : "") +
      (pathScoped.length
        ? ` These rule files are path-scoped: not loaded until you work with a matching file — read the one for your ` +
          `area before you work:${named.length ? ` ${named.join(", ")}` : ""}${more ? `${named.length ? "," : ""} and ${more} more in .claude/rules/` : ""}.`
        : "") +
      " "
    : "";
const note =
  missing +
  "Never take a user-facing approval yourself, and do not write the tracker: commit, push, any irreversible " +
  "apply, the tracker and status updates stay with whoever dispatched you.";
emitAdditionalContext("SubagentStart", [core && unnamed(core), pathLine, playbooks, note].filter(Boolean));
process.exit(0);
