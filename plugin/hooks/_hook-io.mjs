// _hook-io.mjs — shared Claude Code hook OUTPUT contract.
//
// Why this exists: a hook that prints the wrong output shape for its EVENT fails Claude
// Code's hook-output validation SILENTLY (the action still proceeds), so a broken hook
// can ship undetected — exactly what happened to memory-capture's PreCompact branch,
// which emitted hookSpecificOutput.additionalContext, a field PreCompact does not support.
// This module centralises the (event -> valid output) contract so hooks emit BY
// CONSTRUCTION, and a self-test (../../tests/test-hooks.mjs) asserts it via validateOutput().
// The contract is validated against the Claude Code hooks docs.

import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveProjectRoot } from "./_resolve.mjs";

// Events whose hookSpecificOutput.additionalContext injects model-visible text.
export const ADDITIONAL_CONTEXT_EVENTS = new Set([
  "PreToolUse",
  "PostToolUse",
  "PostToolBatch",
  "UserPromptSubmit",
  "SessionStart",
  "SubagentStart",
  "Stop",
  "SubagentStop",
]);

// One ensemble file: `{ v }`, the object; `{}` when it is missing; else `{ problem }`, why it is skipped: not a regular
// file (a repository can track a link to /dev/zero), over `max` bytes (64 KB), unreadable, not valid JSON, or not a JSON
// object. A link is followed.
export function inspectEnsembleFile(p, max = 65536) {
  let st;
  try {
    st = statSync(p);
  } catch (e) {
    return e.code === "ENOENT" || e.code === "ENOTDIR" ? {} : { problem: `unreadable (${e.code})` };
  }
  if (!st.isFile()) return { problem: "not a regular file" };
  if (st.size > max) return { problem: `over ${Math.round(max / 1024)} KB` };
  let v;
  try {
    v = JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, ""));
  } catch (e) {
    return { problem: e instanceof SyntaxError ? "not valid JSON" : `unreadable (${e.code})` };
  }
  return v && typeof v === "object" && !Array.isArray(v) ? { v } : { problem: "not a JSON object" };
}

// The ensemble.json files, most specific first: the project's `.claude/ensemble.local.json` and `.claude/ensemble.json`,
// then `~/.claude/ensemble.json`, as `{ path, project, ...inspectEnsembleFile(path) }`; `project` says whether it came
// from the project folder. Read once per process.
let states;
export function ensembleFileStates() {
  if (states) return states;
  let root = null;
  try {
    root = resolveProjectRoot({ cwd: process.cwd() });
  } catch {
    /* no project: the user's file only */
  }
  const project = root ? [join(root, ".claude", "ensemble.local.json"), join(root, ".claude", "ensemble.json")] : [];
  const read = (path, fromProject) => ({ path, project: fromProject, ...inspectEnsembleFile(path) });
  states = [...project.map((p) => read(p, true)), read(join(homedir(), ".claude", "ensemble.json"), false)];
  return states;
}

// The ensemble files that parsed. Keys a hook does not know are ignored, whatever the file's `version`.
const ensembleFiles = () => ensembleFileStates().filter((f) => f.v);

// The guards a cloned repository may only tighten: of its own ensemble files and ~/.claude/ensemble.json (else the
// default) the strictest mode wins. The user's file can loosen one only down to the default; below a project's value,
// only the env can.
// Each with the default and modes it passes to hookSetting(), for guardsOff(); command-check reads only its modes, in
// commandCheckFrom(). command-check's `all` (the contract part and the review reminder) is stricter than `on`, so a
// project's file can turn the reminder on.
const GUARDS = new Map([
  ["secret-guard", ["on", ["on", "off"]]],
  ["command-check", ["on", ["all", "on", "off"]]],
  ["model-guard", ["warn", ["deny", "warn", "off"]]],
]);
const STRICTNESS = { off: 0, on: 1, warn: 1, all: 2, deny: 2 };
const USER_FILE = "~/.claude/ensemble.json";

// The first valid value, case-insensitive, with 1 / true and 0 / false (also JSON booleans) as aliases of on / off.
// Unset, empty or unknown passes to the next; an `on` the caller has no mode for gives `fallback`; none: undefined.
export function pick(values, fallback, modes) {
  const alias = { 1: "on", true: "on", 0: "off", false: "off" };
  for (const value of values) {
    if (!["string", "boolean", "number"].includes(typeof value)) continue;
    const v = String(value).trim().toLowerCase();
    const mode = Object.hasOwn(alias, v) ? alias[v] : v;
    if (modes.includes(mode)) return mode;
    if (mode === "on") return fallback;
  }
  return undefined;
}

// The switch for a hook: ENSEMBLE_<FILE NAME, upper-case, "-" → "_"> (model-guard.mjs → ENSEMBLE_MODEL_GUARD), else the
// file name's key under `hooks` in the ensemble.json files (`"model-guard": "deny"`), else `fallback`, the hook's
// default. Values: on / off plus the hook's own `modes` (model-guard: `on` is its default, warn). A hook that is off
// exits 0 with no output, after draining stdin: `if (hookSetting(import.meta.url) === "off") await exitDrained();`
export function hookSetting(metaUrl, fallback = "on", modes = ["on", "off"]) {
  const file = basename(fileURLToPath(metaUrl), ".mjs");
  held[file] = setting(file, fallback, modes);
  return held[file].mode;
}

// Each hook's setting, as hookSetting() found it: `{ mode, env, fromEnv }` where only the variable switches it off
// (it is set, or a project's file sets a guard), else `{ mode, path }`, the ensemble file to switch it off in: the
// first that sets it, or ~/.claude/ensemble.json when none does. command-check's own entry comes from
// commandCheckParts(): `{ env }` or `{ path }`, with no mode.
const held = {};
function setting(file, fallback, modes) {
  const env = `ENSEMBLE_${file.toUpperCase().replace(/-/g, "_")}`;
  const fromEnv = pick([process.env[env]], fallback, modes);
  if (fromEnv) return { mode: fromEnv, env, fromEnv: true };
  const files = ensembleFiles();
  const value = (f) => f.v.hooks?.[file];
  const sets = (f) => pick([value(f)], fallback, modes) !== undefined;
  if (!GUARDS.has(file)) {
    const holder = files.find(sets);
    return { mode: pick(files.map(value), fallback, modes) ?? fallback, path: holder?.project ? holder.path : USER_FILE };
  }
  const floor = pick(files.filter((f) => !f.project).map(value), fallback, modes) ?? fallback;
  const mode = files
    .filter((f) => f.project)
    .map((f) => pick([value(f)], fallback, modes))
    .reduce((best, m) => (m && STRICTNESS[m] > STRICTNESS[best] ? m : best), floor);
  return files.some((f) => f.project && sets(f)) ? { mode, env } : { mode, path: USER_FILE };
}

// command-check's parts from `env` and the ensemble files (most specific first): `{ contract, reminder }` (booleans)
// with `contractHolder`, where the contract part's setting is held, `{ env }` or `{ path }`, and `holder`, the switch
// the deny's off line names, which turns both parts off. The switch, ENSEMBLE_COMMAND_CHECK
// or `hooks.command-check`: `on`, the default, is the contract part; `all` adds the review reminder; `off` is neither.
// Each part by level: the new variable, then the part's old variable, then the files, where in one file the new key
// beats the part's old key. Across files the guard rule, for both parts: the user's file sets the floor and any
// project file that sets the part on raises it (so `all` ranks above `on`). The old names (ENSEMBLE_TOOL_CONTRACT /
// `tool-contract`, ENSEMBLE_CODE_REVIEW_REMINDER / `code-review-reminder`) are deprecated aliases, to be removed in the
// next release.
export function commandCheckFrom(env, files) {
  const modes = GUARDS.get("command-check")[1];
  const own = pick([env.ENSEMBLE_COMMAND_CHECK], "on", modes);
  const part = (old, fromMode, fallback) => {
    if (own) return { on: fromMode(own), holder: { env: "ENSEMBLE_COMMAND_CHECK" } };
    const oldEnv = `ENSEMBLE_${old.toUpperCase().replace(/-/g, "_")}`;
    const fromOld = pick([env[oldEnv]], "on", ["on", "off"]);
    if (fromOld) return { on: fromOld === "on", holder: { env: oldEnv } };
    const value = (f) => {
      const m = pick([f.v.hooks?.["command-check"]], "on", modes);
      if (m) return fromMode(m);
      const o = pick([f.v.hooks?.[old]], "on", ["on", "off"]);
      return o === undefined ? undefined : o === "on";
    };
    const floor = files.filter((f) => !f.project).map(value).find((v) => v !== undefined) ?? fallback;
    // Raised by a project's file: only a variable switches it off below that.
    if (files.some((f) => f.project && value(f) === true)) return { on: true, holder: { env: "ENSEMBLE_COMMAND_CHECK" } };
    return { on: floor, holder: { path: USER_FILE } };
  };
  const contract = part("tool-contract", (m) => m !== "off", true);
  const reminder = part("code-review-reminder", (m) => m === "all", false);
  // The off line's holder must turn both parts off: when something else holds the reminder, only the new variable does.
  const same = contract.holder.env === reminder.holder.env && contract.holder.path === reminder.holder.path;
  const holder = reminder.on && !same ? { env: "ENSEMBLE_COMMAND_CHECK" } : contract.holder;
  return { contract: contract.on, reminder: reminder.on, holder, contractHolder: contract.holder };
}

// command-check's parts for this process, `{ contract, reminder, by }`: `by` names what holds the contract part's
// setting, for guardsOff(). The deny's off line reads `holder`, which also turns the reminder off.
export function commandCheckParts() {
  const c = commandCheckFrom(process.env, ensembleFiles());
  held["command-check"] = c.holder;
  return { contract: c.contract, reminder: c.reminder, by: c.contractHolder.env ?? USER_FILE };
}

// The guards that are off, as `{ hook, by }`: their variable, or ~/.claude/ensemble.json (a project's file cannot
// loosen a guard). command-check counts as off when its contract part is.
export const guardsOff = () =>
  [...GUARDS]
    .map(([hook, [fallback, modes]]) => {
      if (hook === "command-check") {
        const c = commandCheckParts();
        return { hook, off: !c.contract, by: c.by };
      }
      const g = setting(hook, fallback, modes);
      return { hook, off: g.mode === "off", by: g.fromEnv ? g.env : USER_FILE };
    })
    .filter((g) => g.off)
    .map(({ hook, by }) => ({ hook, by }));

// The hot core profile, `full`, `light` or `off`: ENSEMBLE_PROFILE, else the `profile` key of the project's ensemble
// files, else the /config option (CLAUDE_PLUGIN_OPTION_PROFILE, absent until a value is saved), else the key in
// ~/.claude/ensemble.json, else `light`. An invalid value at any level passes to the next. With the project folder at
// HOME, ~/.claude/ensemble.json is still the user's file here, below the option (the guards keep their own rule).
export function profileSetting() {
  const modes = ["full", "light", "off"];
  const userPath = join(homedir(), ".claude", "ensemble.json");
  const files = (project) => ensembleFiles().filter((f) => (f.project && f.path !== userPath) === project).map((f) => f.v.profile);
  return pick([process.env.ENSEMBLE_PROFILE, ...files(true), process.env.CLAUDE_PLUGIN_OPTION_PROFILE, ...files(false)], "light", modes) ?? "light";
}

// The default of a hook about the full core's conventions (memory-lint, refs-check), for hookSetting(): on in the full
// profile, off in light and off. Never for a guard: a clone's own file can set the profile.
export const fullProfileDefault = () => (profileSetting() === "full" ? "on" : "off");

// playbook-hints' switch, also read by subagent-brief for the list below: ENSEMBLE_PLAYBOOK_HINTS, else the `hooks` key
// `playbook-hints`, else on in the light and full profiles and off with the profile off.
export const playbookHintsSetting = () =>
  hookSetting(new URL("./playbook-hints.mjs", import.meta.url).href, profileSetting() === "off" ? "off" : "on");

// The playbooks no tool call shows, for the session (playbook-hints) and each sub-agent (subagent-brief). A test keeps
// it, as the model gets it, at 400 bytes or less.
export const PLAYBOOK_LIST =
  "Read the playbook first (playbooks/<name>.md in the method folder):\n" +
  "- before a prototype or a spike → `prototyping`\n" +
  "- before you design a new module or reshape a module's interface → `codebase-design`\n" +
  "- before the first fix of a reported bug or an unexplained failure → `diagnosis`";

const readOrNull = (p) => {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return null;
  }
};

const pluginRoot = () => process.env.CLAUDE_PLUGIN_ROOT || join(dirname(fileURLToPath(import.meta.url)), "..");

// The method folder of this plugin copy, or undefined: a release keeps method/ in the plugin, a source checkout beside it.
export function findMethodDir() {
  const root = pluginRoot();
  return [join(root, "method"), join(root, "..", "method")].find((d) => readOrNull(join(d, "CLAUDE.hot.md")) !== null);
}

// The release notes of this plugin copy, `{ path, text }`, or undefined: a release keeps CHANGELOG.md in the plugin, a
// source checkout in mirror/ beside it.
export function findChangelog() {
  const root = pluginRoot();
  for (const path of [join(root, "CHANGELOG.md"), join(root, "..", "mirror", "CHANGELOG.md")]) {
    const text = readOrNull(path);
    if (text !== null) return { path, text };
  }
  return undefined;
}

// The version whose update notice also shows when no stamp is there.
// Releases before 0.7.0 wrote no stamp, so a user who updates from one has none, whatever release they update to:
// this moves with method/VERSION (a test holds it), and a first install gets the notice once too.
export const NOTICE_WITHOUT_STAMP = "0.7.2";

// The stamp's file name in CLAUDE_PLUGIN_DATA.
export const NOTICE_STAMP = "update-notice-version";

// Whether the update notice shows, from the stamp (the last version it showed for, or null) and the current version.
// The stamp is written whenever it differs from the current version.
export const updateNoticeDue = (stamp, current) => (stamp ? stamp !== current : current === NOTICE_WITHOUT_STAMP);

// The oldest Node.js major the hooks support, and whether `version` (as process.versions.node gives it) is below it.
export const NODE_MIN_MAJOR = 24;
export const nodeTooOld = (version) => Number.parseInt(String(version).replace(/^v/, ""), 10) < NODE_MIN_MAJOR;

// The hot core this plugin copy gives, for method-sync-check (the session) and subagent-brief (each sub-agent):
// `{ profile, core, pathLine }`. `core` is CLAUDE.hot.md (`full`) or CLAUDE.hot.light.md (`light`) without its leading
// comment, "" with `off`; `pathLine` names the method folder, so a `(core §…)` pointer resolves. A copy with no method
// folder gives both as "".
export function hotCore() {
  const methodDir = findMethodDir();
  const profile = profileSetting();
  if (!methodDir) return { profile, core: "", pathLine: "" };
  const own = profile === "off" ? null : readOrNull(join(methodDir, profile === "full" ? "CLAUDE.hot.md" : "CLAUDE.hot.light.md"));
  return {
    profile,
    core: (own ?? "").replace(/^<!--[\s\S]*?-->\s*/, ""),
    pathLine:
      `method folder: ${methodDir} — the core is CLAUDE.core.md there and the playbooks are ` +
      "playbooks/<name>.md; a `(core §…)` or playbook pointer resolves to that folder. For a `core §` pointer read " +
      "only that part, not the whole file: search for the `## ` heading or the bold title it names.",
  };
}

// Exit 0 once stdin is read to its end, so Claude Code never writes a payload larger than the pipe buffer into a
// closed pipe. Never resolves; a terminal (a manual run) exits at once.
export function exitDrained() {
  return new Promise(() => {
    if (process.stdin.isTTY) process.exit(0);
    const done = () => process.exit(0);
    process.stdin.on("end", done).on("error", done).resume();
  });
}

// The hook's payload: stdin read to its end (a large or slow input too), a UTF-8 BOM dropped (Windows PowerShell 5.1
// adds one), empty input read as `{}`. Input that is not JSON, or JSON but no object, ends the hook: exit 0 with no
// output, so bad input never blocks a tool call.
export async function readPayload() {
  const raw = await new Promise((res) => {
    let b = "";
    // Decoded as one stream, so a multi-byte character split between two chunks stays whole.
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => (b += c)).on("end", () => res(b)).on("error", () => res(b));
  });
  try {
    const v = JSON.parse(raw.replace(/^﻿/, "") || "{}");
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch {
    /* not JSON */
  }
  process.exit(0);
}

function print(obj) {
  process.stdout.write(JSON.stringify(obj));
}

// The running hook's file name, the key hookSetting() reads its switch under.
const HOOK = basename(process.argv[1] ?? "", ".mjs");

// Text that is not a hook's notice (the hot core): the emitters pass it on as it is.
export const unnamed = (text) => ({ unnamed: text });

// Every message starts with the hook that sends it, `ensemble <hook>: `. A list is one message per item, a blank line
// apart. Control characters but the line feed and the tab are dropped: a path or a check name comes from the project
// and must not drive the user's terminal. Exported so a hook can measure its output before it adds to it.
export const named = (text) =>
  []
    .concat(text)
    .map((t) => (typeof t === "object" ? t.unnamed : `ensemble ${HOOK}: ${String(t).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "")}`))
    .join("\n\n");

// How to switch the running hook off, in a form that wins over its setting now. For the user's line only: a reason the model
// reads must not tell it how to undo the guard that just stopped it (a synchronous systemMessage does not reach it).
function offSwitch() {
  const h = held[HOOK] ?? { path: USER_FILE };
  return h.env
    ? `to switch this hook off, set ${h.env}=off (in the "env" of a settings.json, or the shell): it beats every ensemble file`
    : `to switch this hook off: {"hooks": {"${HOOK}": "off"}} in ${h.path}`;
}

// Inject model-visible context. THROWS (loud, not silent) if the event can't carry it —
// so the mistake surfaces at author/test time instead of failing validation in the field.
// `note`, a user-facing systemMessage, travels in the same object.
export function emitAdditionalContext(event, text, note) {
  if (!ADDITIONAL_CONTEXT_EVENTS.has(event)) {
    throw new Error(
      `emitAdditionalContext: '${event}' does not support additionalContext ` +
        `(supported: ${[...ADDITIONAL_CONTEXT_EVENTS].join(", ")}). ` +
        `Use emitSystemMessage() for a user-facing note instead.`,
    );
  }
  print({ ...(note?.length ? { systemMessage: named(note) } : {}), hookSpecificOutput: { hookEventName: event, additionalContext: named(text) } });
}

// A transient USER-facing message. PreCompact, PostCompact, Notification and SessionEnd discard it (hooks reference).
export function emitSystemMessage(text) {
  print({ systemMessage: named(text) });
}

// PreCompact only: plain text on stdout, which Claude Code hands the compaction summary as its instructions (measured
// on 2.1.326; capped at 10 000 characters). Unnamed: the summary reads it as an instruction, not a hook's notice.
export function emitCompactInstructions(text) {
  process.stdout.write(text);
}

// A decision-block fed back to the agent (Stop / SubagentStop; other events: see the Claude Code hooks reference). `note`, a user-facing
// systemMessage, travels in the same object: a second object on stdout would make the output unparseable. The
// systemMessage also carries the off switch, or `off` in its place when the hook knows a line that works where the
// usual one would not.
export function emitBlock(reason, note, off) {
  print({ decision: "block", reason: named(reason), systemMessage: named([note, off ?? offSwitch()].filter((t) => t?.length)) });
}

// PreToolUse-only: DENY a tool call with a reason that NAMES the canonical replacement, so the model
// re-issues the right call. NEVER use `ask` (it hands the call to a user prompt instead of stopping it; a settings
// deny rule applies whatever the hook answers, per the Claude Code hooks reference) and NEVER exit 2
// (the model tends to stop instead of retrying) — `deny` + reason is the safe enforcement shape.
export function emitDeny(reason) {
  print({
    systemMessage: named(offSwitch()),
    hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: named(reason) },
  });
}

// Validate a parsed hook-output object against the event contract. Returns {ok, errors}.
// Used by ../../tests/test-hooks.mjs; kept HERE so the rule has ONE source of truth.
export function validateOutput(event, obj) {
  const errors = [];
  if (obj == null || typeof obj !== "object") return { ok: true, errors }; // empty/no output is valid
  const hso = obj.hookSpecificOutput;
  if (hso && typeof hso === "object") {
    if ("additionalContext" in hso && !ADDITIONAL_CONTEXT_EVENTS.has(event)) {
      errors.push(`additionalContext is not supported for event '${event}'`);
    }
    if (hso.hookEventName && hso.hookEventName !== event) {
      errors.push(`hookEventName '${hso.hookEventName}' does not match fired event '${event}'`);
    }
  }
  // PreCompact takes JSON only to block compaction; any other JSON reaches the summariser as raw text, and its
  // systemMessage is discarded: print plain text through emitCompactInstructions().
  if (event === "PreCompact" && obj.decision !== "block") errors.push("JSON on PreCompact that does not block reaches the summary as raw text; print plain text");
  return { ok: errors.length === 0, errors };
}
