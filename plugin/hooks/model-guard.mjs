#!/usr/bin/env node
// model-guard.mjs — PreToolUse gate for the hot core's "Model by alias" directive. A sub-agent never inherits the session's
// model: every Agent call names an alias (haiku / sonnet / opus / fable), never a dated id. Why: a planner left on
// the session model once ran a 40-agent round on the priciest model, and a dropped `"model"` setting silently
// changed what "the session model" meant.
// ENSEMBLE_MODEL_GUARD picks the mode: `deny` blocks the call with the reason; `warn` (the default, and what `on`
// means) sends the same text as additionalContext and lets the call proceed; `off` is silent.
// ENSEMBLE_MODEL_GUARD_APPROVAL is a comma list of aliases that need the operator's approval (default: none). Each
// needs `[<alias>-approved]` on the call AND the user's latest decision approving it. The latest decision is the last
// typed message (a transcript entry with `origin.kind: "human"`) or answer to an AskUserQuestion, whichever is later; a
// typed message approves when it names the alias, an answer only when it chose, in a single-select question, the one
// option label carrying `[<alias>-approved]`. Any other answer (declined, pre-filled, unmarked) denies. The answer must
// carry `permissionDecision.source: "user_temporary"`. That proves no human click: Claude Code also maps an allow from
// an SDK host or a `--permission-prompt-tool` to that label (unverified, no test here), and the guard cannot tell them apart.
// A click never approves in a call with a string that is not plain text, under any key. The known cost: a ZWJ emoji, a
// ZWNJ, a tab, a CR or a soft hyphen in any string of the call, or in the marked label three blanks in a row (NBSPs and
// braille or Hangul blanks among them, a zero-width mark between them not breaking the run) or an unassigned,
// private-use or lone surrogate code point, refuses the click too; and a character beyond ASCII, a combining mark
// included, counts 2 of the marked label's 100 columns, so a label in a non-Latin script holds about 50 characters.
// Injected entries never decide: sub-agent and task results, peer sessions' messages, hook feedback, skill bodies,
// compact summaries. A transcript with neither mark (an older Claude Code) approves nothing. Best effort: the
// transcript format is undocumented, and a typed "not <alias>" names the alias too.
// Exempt: a fork (it always runs on the parent's model) and an agent whose definition pins an alias in its
// frontmatter (matched by `name:`, in the project's, the user's and the installed plugins' agents folders, the
// plugins' taken from installed_plugins.json).
// Deliberate: a configured default sub-agent model does not count, and a built-in type (Explore, …) must
// name its model like any other call. A Workflow script gets a soft note when it has fewer `model:` options than
// `agent(` calls (heuristic; a script passed by `scriptPath`/`name` is not inspected). Separate from the model
// gate, in deny mode an Agent call without `effort` gets a note (never a deny): it inherits the session level, so a
// builder once ran 152 calls at the session's highest effort. No note in warn or off, for a fork, or for an agent
// whose frontmatter sets `effort:`. Fail-silent.
import { readFileSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { homedir } from "node:os";
import { emitAdditionalContext, emitDeny, exitDrained, hookSetting } from "./_hook-io.mjs";

const mode = hookSetting(import.meta.url, "warn", ["deny", "warn", "off"]);
if (mode === "off") await exitDrained();

// Aliases that need the operator's approval; one that is not a known alias becomes known by being listed.
const APPROVAL = [
  ...new Set(String(process.env.ENSEMBLE_MODEL_GUARD_APPROVAL ?? "").split(",").map((s) => s.trim().toLowerCase()).filter((s) => /^[a-z0-9._-]+$/.test(s))),
];
const ALIASES = new Set(["opus", "sonnet", "haiku", "fable", ...APPROVAL]);
// The tier text, with the approval aliases from the list; `skip` leaves out the alias a message is already about.
const tiers = (skip = "") => {
  const ask = APPROVAL.filter((a) => a !== skip);
  return (
    "pick the tier by risk: haiku for read-only sweeps and inventories, sonnet for routine builds and docs against a " +
    "clear spec, opus for planning, design, risky builds and review" +
    (ask.length ? `; ${ask.join(" / ")} only after asking the user` : "")
  );
};
const TIERS = tiers();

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
const tool = String(payload?.tool_name ?? "");
const input = payload?.tool_input ?? {};
// tool_input is model-written: an object field becomes a fixed string, since String() throws on some (exit 1 lets the call through).
const str = (v) => (typeof v === "object" && v !== null ? "[object]" : String(v ?? ""));

if (tool === "Workflow") {
  const script = str(input.script);
  const agents = (script.match(/\bagent\s*\(/g) || []).length;
  const models = (script.match(/\bmodel\s*:/g) || []).length;
  if (agents && models < agents)
    emitAdditionalContext(
      "PreToolUse",
      `this workflow has ${agents} agent() call(s) but only ${models} \`model:\` option(s). ` +
        `Give every agent() an explicit alias — ${TIERS}.`,
    );
  process.exit(0);
}
if (tool !== "Agent" && tool !== "Task") process.exit(0);

const type = str(input.subagent_type);
if (type === "fork") process.exit(0);

// The frontmatter's `name:`, `model:` and `effort:` values ("" when absent).
function frontmatterFields(text) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!fm) return { name: "", model: "", effort: "" };
  const field = (k) => (new RegExp(`^${k}:[ \\t]*["']?([^"'#\\s]+)`, "m").exec(fm[1])?.[1] ?? "").toLowerCase();
  return { name: field("name"), model: field("model"), effort: field("effort") };
}

// *.md files under dir, at most `depth` levels down.
function mdFiles(dir, depth) {
  let out = [];
  let entries = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isFile() && e.name.endsWith(".md")) out.push(p);
    else if (e.isDirectory() && depth > 0) out = out.concat(mdFiles(p, depth - 1));
  }
  return out;
}

// Agents folders of the plugins installed for this session, as ~/.claude/plugins/installed_plugins.json lists them
// (`<installPath>/agents`): per plugin, the record of the project at `root` first, then the user and managed (org)
// records; other projects' records and a record without a string installPath are skipped (mdFiles finds nothing in
// a missing agents folder). The cache itself is not walked: it keeps old versions, and a stray file in it (a
// .DS_Store) once emptied the whole list.
function pluginAgentDirs(root) {
  let plugins;
  try {
    plugins = JSON.parse(readFileSync(join(homedir(), ".claude", "plugins", "installed_plugins.json"), "utf8")).plugins;
  } catch {
    return []; /* no or unreadable plugin list */
  }
  const dirs = new Set();
  for (const records of Object.values(plugins && typeof plugins === "object" ? plugins : {})) {
    if (!Array.isArray(records)) continue;
    const mine = records.filter((r) => typeof r?.projectPath === "string" && resolve(r.projectPath) === resolve(root));
    for (const r of [...mine, ...records.filter((r) => r?.scope === "user" || r?.scope === "managed")])
      if (typeof r.installPath === "string") dirs.add(join(r.installPath, "agents"));
  }
  return [...dirs];
}

// The frontmatter fields of the agent this type names (project first, then user, then plugins), or null.
function findDefinition(fullName) {
  const name = fullName.includes(":") ? fullName.split(":").pop() : fullName;
  if (!name) return null;
  const root = process.env.CLAUDE_PROJECT_DIR || payload?.cwd || process.cwd();
  const dirs = [join(root, ".claude", "agents"), join(homedir(), ".claude", "agents")];
  if (fullName.includes(":")) dirs.push(...pluginAgentDirs(root));
  for (const dir of dirs) {
    for (const f of mdFiles(dir, 2)) {
      let fm;
      try {
        fm = frontmatterFields(readFileSync(f, "utf8"));
      } catch {
        continue;
      }
      if ((fm.name || basename(f, ".md")) !== name.toLowerCase()) continue;
      return fm; // the first definition with this name wins, as in Claude Code
    }
  }
  return null;
}

// The main-thread AskUserQuestion tool_use that entries[i] answers (one of its tool_results names it, and it comes
// earlier), or null when entries[i] answers none.
function askAnswered(entries, i) {
  const c = entries[i].message?.content;
  const ids = new Set((Array.isArray(c) ? c : []).filter((b) => b?.type === "tool_result" && typeof b.tool_use_id === "string").map((b) => b.tool_use_id));
  if (!ids.size) return null;
  for (let j = i - 1; j >= 0; j--) {
    const a = entries[j];
    if (a?.type !== "assistant" || a.isSidechain || !Array.isArray(a.message?.content)) continue;
    const use = a.message.content.find((b) => b?.type === "tool_use" && b.name === "AskUserQuestion" && ids.has(b.id));
    if (use) return use;
  }
  return null;
}

// Whether answer entry e to the AskUserQuestion `use` is a click on the one option label carrying `token`. It needs
// `toolUseResult.answers` (an Esc decline has none), `permissionDecision.source: "user_temporary"` ("config" and "hook"
// answer without the user), no idle auto-submit (`afkTimeoutMs`), one tool_result, an input without pre-filled
// `answers`, a question that is not multi-select (an absent key is single-select, the CLI's default), plain text in
// every string of the call (plainValue below: the dialog also draws the other questions' headers and answers,
// unverified; a question without options may stand beside it), and a marked label of at most
// 100 columns (columns below) with no run of three blanks (blankRun below) and no code point of REFUSED: a run could
// push the marker off screen, and a refused code point may draw anything.
// Characters that can hide or move text on screen: controls (ESC among them), format characters (bidi overrides,
// zero-width ones) and the line and paragraph separators. No string under a `label` key, at any depth (each option's
// label among them), holds one, a newline included; every other string of the call may hold a newline.
const HIDING = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const HIDING_BUT_NEWLINE = /(?!\n)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
// Every string under v, at any depth and under any key (an array's items keep the key the array has), so a field a
// newer schema adds is covered without a list.
const plainValue = (v, key) => (typeof v === "string" ? !(key === "label" ? HIDING : HIDING_BUT_NEWLINE).test(v)
  : !v || typeof v !== "object" || Object.entries(v).every(([k, x]) => plainValue(x, Array.isArray(v) ? key : k)));
// Code points refused outright in the marked label: unassigned, private-use and lone surrogate ones. "Unassigned"
// follows the running Node's Unicode tables, so an older Node also refuses a newly assigned character (fails closed).
const REFUSED = /[\p{Cn}\p{Co}\p{Cs}]/u;
// The marked label's run test. The glyphs that draw blank (the Hangul fillers, the Khitan filler and the braille blank)
// count as blanks first, as the fillers are default-ignorable or marks too; then the marks and default-ignorable code
// points, which draw nothing, drop out of the run test, so they cannot break a run (variation selectors among them).
const BLANK_GLYPHS = /[\u{115F}\u{1160}\u{3164}\u{FFA0}\u{16FE4}\u{2800}]/gu;
const DRAWS_NOTHING = /[\p{Mn}\p{Me}\p{Default_Ignorable_Code_Point}]/gu;
const blankRun = (s) => /\s{3,}/.test(s.replace(BLANK_GLYPHS, " ").replace(DRAWS_NOTHING, ""));
// An upper bound on terminal columns, with no width table: an ASCII character 1, any other code point 2.
const columns = (s) => [...s].length + (s.match(/[^\x00-\x7f]/gu) ?? []).length;
function clickApproves(e, use, token) {
  const r = e.toolUseResult;
  const answers = r?.answers;
  if (!r || typeof r !== "object" || r.afkTimeoutMs !== undefined || !answers || typeof answers !== "object" || Array.isArray(answers)) return false;
  if (e.permissionDecision?.source !== "user_temporary" || e.message.content.filter((b) => b?.type === "tool_result").length !== 1) return false;
  const inp = use.input;
  if (!inp || typeof inp !== "object" || "answers" in inp || !Array.isArray(inp.questions)) return false;
  // A question object without options (a text or number one) may stand beside the marked one; options not in a list
  // refuse, and so does a question that is not a plain object (null, a string, a number, an array) or whose text is no
  // string (an array or a number turns into the same `answers` key without counting as a repeat below).
  if (!plainValue(inp) || !inp.questions.every((q) => q && typeof q === "object" && !Array.isArray(q) && typeof q.question === "string" && (q.options === undefined || Array.isArray(q.options)))) return false;
  const texts = inp.questions.map((q) => q?.question);
  return inp.questions.some((q) => {
    // `answers` is keyed by text, so a repeated text has no answer of its own (2.1.326 refuses one, unverified).
    if (texts.indexOf(q?.question) !== texts.lastIndexOf(q?.question)) return false;
    if (q?.multiSelect === true || !Array.isArray(q.options)) return false;
    const marked = q.options.map((o) => o?.label).filter((l) => typeof l === "string" && l.includes(token));
    return marked.length === 1 && answers[q.question] === marked[0] && columns(marked[0]) <= 100 && !blankRun(marked[0]) && !REFUSED.test(marked[0]);
  });
}

// The user's latest decision approves the alias. Walking back, the first main-thread decision ends the walk: a typed
// message (only an entry Claude Code marks `origin.kind: "human"`), which approves when it names the alias, or any
// answer to an AskUserQuestion (declined, pre-filled or clicked), which approves only by clickApproves. Every other
// entry is skipped; with no decision, nothing approves. `alias` is [a-z0-9._-]+, so the pattern is safe.
function userApproved(alias) {
  const word = new RegExp(`(?<!\\w)${alias.replace(/\./g, "\\.")}(?!\\w)`, "i");
  const token = `[${alias}-approved]`;
  const path = String(payload?.transcript_path ?? "");
  if (!path) return false;
  let entries = [];
  try {
    entries = readFileSync(path, "utf8").trim().split("\n").slice(-400).map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    });
  } catch {
    return false;
  }
  // A shape the walk does not know may throw; that denies, since a crash (exit 1) would let the call through.
  try {
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      if (e?.type !== "user" || e.isSidechain || e.isMeta || e.isCompactSummary) continue;
      if (e.origin?.kind === "human") {
        const c = e.message?.content;
        const text = typeof c === "string" ? c : Array.isArray(c) ? c.filter((b) => b?.type === "text").map((b) => b.text).join(" ") : "";
        return word.test(text);
      }
      const use = askAnswered(entries, i);
      if (use) return clickApproves(e, use, token);
    }
  } catch {
    return false;
  }
  return false;
}

const model = str(input.model).trim().toLowerCase();
const def = type ? findDefinition(type) : null;
let flagged = false;
// deny mode blocks the call; warn mode hands the text to the model and lets the call proceed. A warn note arrives with
// the finished call's result, so a text that asks to re-issue the call gets its own warn wording.
const flag = (reason, warnReason = reason) => {
  flagged = true;
  if (mode === "deny") emitDeny(reason);
  else emitAdditionalContext("PreToolUse", warnReason);
};
if (!model) {
  // An agent pinned to an alias that needs approval is not exempt: the approval is the point.
  if (!ALIASES.has(def?.model ?? "") || APPROVAL.includes(def.model))
    flag(
      `a sub-agent never inherits the session model. Re-issue this Agent call with an explicit \`model\` alias — ${TIERS}.`,
      `the rule is that a sub-agent never inherits the session model, but this Agent call named no \`model\`, so it ran on the session model. ` +
        `Do not run it again; pass an explicit alias on the next Agent call — ${TIERS}.`,
    );
} else if (APPROVAL.includes(model)) {
  const text = `${str(input.description)} ${str(input.prompt)}`;
  const token = `[${model}-approved]`;
  // The label rules clickApproves() applies in full (control and format characters, blank runs, unassigned code
  // points) stay out of the text: a plain-text label meets them.
  const how =
    `Ask with AskUserQuestion: one single-select question with 2–4 options, exactly one of them carrying ${token} in its label ` +
    `(for example \`Use ${model} ${token}\` beside \`Use a cheaper tier\`); say what a cheaper tier cannot do here and the cost. ` +
    `Keep every string of that call plain text and that label at most 100 columns (a character beyond ASCII counts 2). ` +
    `Or the user types a message containing the word ${model} (a bare yes does not count). Then re-issue with ${token} in the description. ` +
    `A later user message or answer, or about 200 tool calls, voids the approval: ask again. Otherwise use another alias — ${tiers(model)}.`;
  if (!text.includes(token)) flag(`\`${model}\` needs the user's approval, and it must be their latest decision; this call carries no ${token}. ${how}`);
  else if (!userApproved(model)) flag(`this call carries ${token}, but the user's latest decision does not approve \`${model}\`. ${how}`);
} else if (!ALIASES.has(model)) {
  flag(`\`${model.slice(0, 64)}\` is not an alias. Use ${[...ALIASES].join(" / ")} (never a dated id) — ${TIERS}.`);
}

// A note, never a deny, and only in deny mode (the strict setup): no `effort` on the call and none in the agent's
// definition (`inherit` counts as none). In warn, the default, it would repeat on most sub-agent calls.
const effortSet = str(input.effort).trim() || (def?.effort && def.effort !== "inherit");
if (mode === "deny" && !flagged && !effortSet)
  emitAdditionalContext(
    "PreToolUse",
    "this Agent call has no `effort`, so the sub-agent inherits the session level. " +
      "Pass `effort` explicitly: medium or high, low for a haiku sweep.",
  );
process.exit(0);
