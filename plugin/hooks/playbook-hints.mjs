#!/usr/bin/env node
// playbook-hints: names a playbook at the moment a tool call shows the situation it covers.
//
// SessionStart, not on resume nor fork (their history still holds the last copy): the playbooks no tool call shows
// (PLAYBOOK_LIST, when this plugin copy has its method folder), and the names of the project's behavior specs,
// `specs/<name>/spec.md` at the root or one folder down. `compact` and `clear` start a new hint generation, because the
// earlier hints left the context.
// PreToolUse: one line per playbook, once per agent (`agent_id`, absent in the main conversation) per generation; the
// spec hint once per capability. A file hint fires on Read too: PreToolUse context reaches the model beside the tool's
// result, after the call, so the Read before an Edit is what brings it in time. The first GitHub write or install
// command of the session is denied once, keyed on the session alone, so the playbook is read before the command runs;
// every later one passes. hooks.json never matches ExitPlanMode.
// SubagentStart and SubagentStop: a running stamp per sub-agent, so an Agent or Task call names `parallel-agents` only
// while another agent of the session runs. Silent. Fail-silent throughout.
import { randomUUID } from "node:crypto";
import { closeSync, constants, existsSync, lstatSync, mkdirSync, opendirSync, openSync, lutimesSync, readdirSync, readSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, posix, relative, sep } from "node:path";
import { emitAdditionalContext, emitDeny, exitDrained, findMethodDir, PLAYBOOK_LIST, playbookHintsSetting, readPayload } from "./_hook-io.mjs";
import { firstInSession, resolveProjectRoot } from "./_resolve.mjs";

if (playbookHintsSetting() === "off") await exitDrained();

const IN = " in the method folder";
// Each hint asks for the read before the change: a bare pointer to a playbook is opened rarely. A hint arrives beside
// the tool's result, so the dependency text (an install) and the GitHub text (a GitHub write) also ask to check what
// was just done. The plain-english text after `gh release create|edit` and the parallel-agents text after
// `git worktree add` ask only for the read.
const TEXT = {
  "dependency-versions": `This touches a dependency (a manifest, a lockfile or an install command): read playbook \`dependency-versions\`${IN} before you add or upgrade one, and check any dependency just added against it.`,
  "github-usage": `This touches GitHub (a pull request, a release, a workflow run, an API write or a file under \`.github/\`): read playbook \`github-usage\`${IN} before you change a file under \`.github/\` or write to GitHub, and check any change or write just made against it.`,
  "parallel-agents": `Two or more agents or worktrees work at once here: read playbook \`parallel-agents\`${IN} before you go on.`,
  "plain-english":
    `This is English text a user reads (a README, a CHANGELOG, a SKILL.md, docs or release notes): read playbook \`plain-english\`${IN} before you write it. ` +
    "In a SKILL.md only the frontmatter `description` needs full sentences; the body keeps the skill's own form.",
  "ui-design": `This file is user interface code: read playbook \`ui-design\`${IN} before you design or change a UI.`,
};
const specText = (name) =>
  `This file is in the \`paths:\` of the \`${name}\` behavior spec: read playbook \`spec-layer\`${IN} before you change it, and keep the spec in step with the code.`;

// Repository input reaches the model only in these shapes: a capability name, and at most this many of them.
const NAME = /^[A-Za-z0-9._-]{1,40}$/;
const MAX_NAMES = 10;
const MAX_SPECS = 20; // spec files whose frontmatter is read
const MAX_GLOBS = 20; // globs kept per spec
const HEAD_BYTES = 8192; // the frontmatter must close within this many bytes
const WALK_ENTRIES = 2000; // folder entries the whole spec walk reads, every folder together
const STALE_MS = 4 * 3600 * 1000; // a running stamp this old is a sub-agent whose stop never came
const LAUNCH_MS = 3 * 1000; // a launch stamp counts this long, until its sub-agent's start replaces it
// path.matchesGlob is stable from Node 24.8 (experimental before); below that only literal paths and folder prefixes count.
const [major, minor] = process.versions.node.split(".").map(Number);
const GLOB = (major > 24 || (major === 24 && minor >= 8)) && typeof posix.matchesGlob === "function";

const DEP_FILES = new Set([
  "package.json", "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb",
  "pyproject.toml", "poetry.lock", "uv.lock", "Pipfile", "Pipfile.lock", "go.mod", "go.sum", "Cargo.toml", "Cargo.lock",
  "Gemfile", "Gemfile.lock", "composer.json", "composer.lock",
]);
const FILE_TOOLS = new Set(["Read", "Edit", "Write", "MultiEdit"]);

const payload = await readPayload();

// The harness sends string ids; any other type makes the call skipped (in the try below).
const oddId = (v) => v !== undefined && v !== null && typeof v !== "string";
const sid = typeof payload?.session_id === "string" ? payload.session_id : undefined;
// firstInSession's own form of the session id, for the stamps this hook only looks at.
const sidKey = (sid || "none").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "none";
const agent = (typeof payload?.agent_id === "string" && payload.agent_id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)) || "main";
const stamped = (key) => existsSync(join(tmpdir(), `ensemble-${key}-${sidKey}`));
// The generation: how many compactions and clears this session has had, one exclusive stamp each.
const generation = () => {
  let n = 0;
  while (n < 1000 && stamped(`playbook-hints-gen${n + 1}`)) n++;
  return n;
};
let rootCache;
const root = () => (rootCache === undefined ? (rootCache = resolveProjectRoot({ cwd: payload?.cwd })) : rootCache);

const isFile = (p) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};
// At most `max` entries of a folder: the walk itself stops there, so a very wide folder costs no more.
const dirents = (d, max) => {
  const out = [];
  let dir;
  try {
    dir = opendirSync(d);
    for (let e; out.length < max && (e = dir.readSync()); ) out.push(e);
  } catch {
    /* unreadable: what was read so far */
  } finally {
    try {
      dir?.closeSync();
    } catch {
      /* already closed */
    }
  }
  return out;
};

// The project's behavior specs: { name, file }, at `specs/` in the root and in each folder directly under it.
// Read on every call, no cache. One budget of WALK_ENTRIES covers every folder read, in this order: the root's
// `specs/`, the root, then each child's `specs/`; so the walk reads and stats at most that many entries in all.
function specs(r) {
  if (!r) return [];
  let left = WALK_ENTRIES;
  const read = (d) => {
    if (left <= 0) return [];
    const out = dirents(d, left);
    left -= out.length;
    return out;
  };
  const found = [];
  const scan = (h) => {
    for (const e of read(h)) {
      const file = join(h, e.name, "spec.md");
      if (e.isDirectory() && NAME.test(e.name) && isFile(file)) found.push({ name: e.name, file });
    }
  };
  scan(join(r, "specs"));
  const homes = [];
  for (const e of read(r)) if (e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules") homes.push(join(r, e.name, "specs"));
  for (const h of homes) scan(h);
  return found;
}

// The first HEAD_BYTES of a file, or "".
function head(file) {
  let fd;
  try {
    fd = openSync(file, "r");
    const buf = Buffer.alloc(HEAD_BYTES);
    return buf.toString("utf8", 0, readSync(fd, buf, 0, HEAD_BYTES, 0));
  } catch {
    return "";
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// The glob shape that is matched; any other is skipped. It stays inside the project root (relative, no `..` segment)
// and costs linear time in path.matchesGlob: only letters, digits and `._/*?-` (no braces, classes or extglobs), at
// most 200 characters and 20 segments, at most two single `*` per segment, `**` only as a whole segment and at most twice.
function safeGlob(g) {
  if (!g || g.length > 200 || !/^[A-Za-z0-9._/*?-]+$/.test(g) || g.startsWith("/")) return false;
  const segs = g.split("/");
  if (segs.length > 20 || segs.includes("..")) return false;
  let globstars = 0;
  for (const s of segs) {
    if (s === "**") globstars++;
    else if (s.includes("**") || s.split("*").length > 3) return false;
  }
  return globstars <= 2;
}

// The `paths:` globs of a spec's frontmatter (an inline list, one value, or a block list, indented or not; a trailing
// `# comment` dropped), the unsafe ones dropped.
function specGlobs(file) {
  const fm = /^﻿?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(head(file))?.[1];
  if (!fm) return [];
  const lines = fm.split(/\r?\n/);
  const at = lines.findIndex((l) => /^paths:/.test(l));
  if (at < 0) return [];
  const bare = (s) => s.replace(/(^|\s)#.*$/, "").trim();
  const inline = bare(lines[at].slice(6));
  let raw = [];
  if (inline.startsWith("[")) raw = inline.replace(/^\[|\]$/g, "").split(",");
  else if (inline) raw = [inline];
  else for (const l of lines.slice(at + 1)) {
    const m = /^\s*-\s*(.*)$/.exec(l);
    if (!m) break;
    raw.push(bare(m[1]));
  }
  return raw.map((g) => g.trim().replace(/^(["'])(.*)\1$/, "$2")).filter(safeGlob).slice(0, MAX_GLOBS);
}

// The first spec whose `paths:` name the file, or null.
function specFor(file) {
  const r = root();
  if (!r) return null;
  const rel = relative(r, file).split(sep).join("/");
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
  const hit = (g) => {
    if (!/[*?[\]{}]/.test(g)) {
      const lit = g.replace(/\/+$/, "");
      return rel === lit || rel.startsWith(`${lit}/`);
    }
    return GLOB && posix.matchesGlob(rel, g);
  };
  for (const s of specs(r).slice(0, MAX_SPECS)) if (specGlobs(s.file).some(hit)) return s.name;
  return null;
}

// The playbooks a file path calls for. Windows paths too: `\` counts as a separator.
function fileBooks(file) {
  const norm = String(file).replace(/\\/g, "/");
  const base = norm.slice(norm.lastIndexOf("/") + 1);
  const r = root();
  const inside = r && relative(r, String(file));
  const rel = inside && !inside.startsWith("..") && !isAbsolute(inside) ? inside.split(sep).join("/") : norm;
  const books = [];
  if (DEP_FILES.has(base) || /^requirements.*\.txt$/i.test(base)) books.push("dependency-versions");
  if (/(^|\/)\.github\//.test(norm)) books.push("github-usage");
  if (/^(README|CHANGELOG)/i.test(base) || base === "SKILL.md" || /(^|\/)docs\/.+\.md$/i.test(rel)) books.push("plain-english");
  if (/\.(css|scss|tsx|jsx|vue|svelte|html)$/i.test(base) && !/\.(test|spec)\./i.test(base) && !/(^|\/)__tests__\//.test(norm)) books.push("ui-design");
  return books;
}

const INSTALL = {
  npm: ["i", "install", "add", "update", "up", "upgrade"],
  pnpm: ["i", "install", "add", "update", "up", "upgrade"],
  yarn: ["add", "upgrade", "up"],
  bun: ["i", "install", "add", "update"],
  pip: ["install"],
  uv: ["add"],
  poetry: ["add"],
  go: ["get"],
  cargo: ["add"],
  gem: ["install"],
  bundle: ["add"],
  composer: ["require"],
};

// Global flags that take a value, skipped with it when the subcommand is read (`gh -R o/r pr create`, `npm --prefix web install`).
const VALUE_FLAGS = new Set(["-R", "--repo", "--prefix", "-C", "--dir", "--cwd", "--filter", "--directory", "--project"]);
// The words that run the command after them, and per wrapper the letters of its options that take a value (a number
// needs none: it is skipped as a number).
const WRAPPERS = new Set(["sudo", "env", "command", "exec", "time", "nice", "nohup", "timeout", "xargs", "!", "then", "(", "{"]);
const VALUED = { sudo: "ughpCD", env: "uCP", timeout: "s", xargs: "IJdEa" };
// A cluster with a digit flag whose valued letter takes the next word: xargs's plain flags (GNU and BSD), `-0` among them.
const DIGIT_CLUSTER = { xargs: new RegExp(`^-[0oprtx]*0[0oprtx]*[${VALUED.xargs}]$`) };

// The playbooks a shell command (Bash or PowerShell) calls for, and the subset that comes from a write command.
// shortcut: a word split on blanks and separators after quoted strings are flattened, so a heredoc body still reads as
// commands (a `gh pr create` line in one is denied once per session); an apostrophe (in a heredoc body or a comment)
// can shift the pairing of later single quotes, so commands may be hidden or quoted text read as commands; and an odd
// `"` runs to the end and hides the commands after it. Parse with a real tokenizer if a heredoc shows a false deny
// that costs more than one retry, or a write after an apostrophe or an odd `"` turns out to be missed often.
function commandBooks(cmd) {
  const books = [];
  const writes = [];
  const add = (b, write) => {
    if (!books.includes(b)) books.push(b);
    if (write && !writes.includes(b)) writes.push(b);
  };
  // A single quote counts only when it closes, so an apostrophe with no later `'` hides nothing (one with a later `'`
  // pairs with it and can shift later pairs: the shortcut above); it fails to match only at the last `'`,
  // so it scans to the end at most once. An unclosed double quote runs to the end: that arm matches wherever it
  // starts (a lone `\` last included), so it never rescans. Both stay linear on any length.
  const flat = cmd.replace(/'[^']*'|"(?:[^"\\]|\\[\s\S]?)*(?:"|$)/g, (q) => q.slice(1, q.length > 1 && q.endsWith(q[0]) ? -1 : undefined).replace(/[\s;|&]/g, "_"));
  for (const seg of flat.split(/&&|\|\||[;|&\n]/)) {
    const words = seg.trim().split(/\s+/).filter(Boolean);
    // Past the leading VAR= and wrapper words by index: shifting each off would copy the array every time. A wrapper's
    // options and numbers go with it (`sudo -E`, `nice -n 5`, `timeout 60`), and so does the next word when an option's
    // first letter that takes a value is its cluster's last (`sudo -u x`, `timeout -s KILL`; `sudo -ubackup` holds its
    // value), as getopt and secret-guard's commandAt() read them. A digit is read only where it is a plain flag: xargs's
    // `-0`, before only plain flags and a valued letter that ends the cluster (`xargs -0I {}`); any other digit may be
    // part of a value (`sudo -T2h`).
    let k = 0;
    for (; k < words.length; k++) {
      if (/^[A-Za-z_]\w*=/.test(words[k])) continue;
      if (!WRAPPERS.has(words[k])) break;
      const w = words[k];
      const valued = VALUED[w];
      while (k + 1 < words.length && /^(-|\d)/.test(words[k + 1])) {
        k++;
        const v = valued && /^-[a-zA-Z]+$/.test(words[k]) ? [...words[k].slice(1)].findIndex((l) => valued.includes(l)) : -1;
        if ((v >= 0 && v === words[k].length - 2) || DIGIT_CLUSTER[w]?.test(words[k])) k++;
      }
    }
    if (k >= words.length) continue;
    let prog = words[k].replace(/^[({]+/, "").replace(/^.*[\\/]/, "").replace(/\.(exe|cmd|bat)$/i, "").toLowerCase();
    let args = words.slice(k + 1);
    if (/^python[\d.]*$/.test(prog) && args[0] === "-m" && /^pip\d?$/.test(args[1] ?? "")) [prog, args] = ["pip", args.slice(2)];
    if (/^pip\d$/.test(prog)) prog = "pip";
    if (prog === "uv" && args[0] === "pip") [prog, args] = ["pip", args.slice(1)];
    const pos = [];
    for (let i = 0; i < args.length; i++) {
      if (VALUE_FLAGS.has(args[i])) i++;
      else if (!args[i].startsWith("-")) pos.push(args[i]);
    }
    if (prog === "gh") {
      const [sub, act] = pos;
      const write =
        (sub === "pr" && ["create", "merge", "edit", "review", "comment"].includes(act)) ||
        (sub === "release" && ["create", "edit", "delete", "upload", "delete-asset"].includes(act)) ||
        (sub === "workflow" && ["run", "enable", "disable"].includes(act)) ||
        (sub === "api" && apiWrites(args));
      if (write) add("github-usage", true);
      if (sub === "release" && ["create", "edit"].includes(act)) add("plain-english", false);
    } else if (INSTALL[prog] && INSTALL[prog].includes(pos[0]) && pos.length > 1) {
      add("dependency-versions", true);
    } else if (prog === "git") {
      const i = args.indexOf("worktree");
      if (i >= 0 && args[i + 1] === "add") add("parallel-agents", false);
    }
  }
  return { books, writes };
}

// A `gh api` call that writes: an explicit method other than GET or HEAD, else a field or an input body (gh then POSTs).
// A `graphql` call always POSTs, and writes only when its query is a mutation operation.
function apiWrites(args) {
  if (args.includes("graphql") && !args.includes("--input")) {
    // shortcut: a query from a file (`-F query=@file`) is not read, so it counts as a read; read the file if a
    // mutation sent that way needs the hint.
    const fields = [];
    args.forEach((a, i) => {
      const m = /^(?:-[fF]|--field|--raw-field)=?(.*)$/.exec(a);
      if (m) fields.push(m[1] || args[i + 1] || "");
    });
    return fields.some((f) => /^query=[\s_]*mutation(?![A-Za-z0-9])/.test(f));
  }
  let method = null;
  args.forEach((a, i) => {
    const m = /^(?:-X|--method=?)(.*)$/.exec(a);
    if (m) method = (m[1] || args[i + 1] || "").toUpperCase();
  });
  if (method) return !["GET", "HEAD"].includes(method);
  return args.some((a) => /^(-[fF]|--field|--raw-field|--input)(=|$)/.test(a) || /^-[fF]\S/.test(a));
}

// This session's folder of sub-agent stamps: `run-<agent_id>` while one runs, `launch-<id>` from an Agent or Task call
// until its sub-agent starts. Used only when it is our own: a real folder, not a link, owned by this user and not
// writable by group or others (a shared temp folder lets another user make it first). Windows has a per-user temp
// folder and no POSIX mode bits, so there only the link check applies. Null when it cannot be used.
function agentsDir() {
  const d = join(tmpdir(), `ensemble-playbook-hints-agents-${sidKey}`);
  try {
    mkdirSync(d, { mode: 0o700 });
  } catch {
    /* there already */
  }
  try {
    const s = lstatSync(d);
    if (!s.isDirectory() || s.isSymbolicLink()) return null;
    if (process.platform === "win32") return d;
    return (!process.getuid || s.uid === process.getuid()) && (s.mode & 0o022) === 0 ? d : null;
  } catch {
    return null;
  }
}
// Creates a stamp, or brings an existing one's time up to now; never follows a link.
function touch(f) {
  try {
    writeFileSync(f, "", { flag: constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL });
  } catch {
    try {
      if (lstatSync(f).isFile()) lutimesSync(f, new Date(), new Date());
    } catch {
      /* gone */
    }
  }
}
// The stamps in the folder (regular files only), with their age in ms.
const stamps = (d) =>
  readdirSync(d).flatMap((name) => {
    try {
      const s = lstatSync(join(d, name));
      return s.isFile() ? [{ name, age: Date.now() - s.mtimeMs }] : [];
    } catch {
      return [];
    }
  });

// SubagentStart: a running stamp, which replaces the oldest launch stamp. SubagentStop: the running stamp goes.
function subagentLife(started) {
  const d = agentsDir();
  if (!d || agent === "main") return;
  const run = join(d, `run-${agent}`);
  if (started) {
    touch(run);
    // shortcut: a start cannot tell which launch was its own, so it removes the oldest; a stray launch stamp counts at
    // most LAUNCH_MS. Match by the Agent call's tool_use_id if the start payload ever carries it.
    const launch = stamps(d).filter((s) => s.name.startsWith("launch-")).sort((a, b) => b.age - a.age)[0];
    if (launch) unlinkSync(join(d, launch.name));
  } else unlinkSync(run);
}

// An Agent or Task call writes its own launch stamp first, then looks: two calls in one message both run this before
// either sub-agent starts. Another agent runs when it has a running stamp younger than STALE_MS, or a launch stamp
// younger than LAUNCH_MS; the caller's own running stamp does not count.
function othersRunning() {
  const d = agentsDir();
  if (!d) return false;
  const id = (typeof payload.tool_use_id === "string" && payload.tool_use_id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)) || randomUUID();
  touch(join(d, `launch-${id}`));
  return stamps(d).some(({ name, age }) =>
    name.startsWith("run-") ? name !== `run-${agent}` && age < STALE_MS : name.startsWith("launch-") && name !== `launch-${id}` && age < LAUNCH_MS,
  );
}

function sessionStart() {
  if (["resume", "fork"].includes(payload.source)) return;
  if (["compact", "clear"].includes(payload.source)) {
    const n = generation() + 1;
    firstInSession(`playbook-hints-gen${n}`, sid);
  }
  const texts = [];
  try {
    if (findMethodDir()) texts.push(PLAYBOOK_LIST);
  } catch {
    /* no list */
  }
  const names = [...new Set(specs(root()).map((s) => s.name))].sort();
  if (names.length) {
    const more = names.length - MAX_NAMES;
    texts.push(`Behavior specs in this project (playbook \`spec-layer\`): ${names.slice(0, MAX_NAMES).join(", ")}${more > 0 ? `, and ${more} more` : ""}.`);
  }
  if (texts.length) emitAdditionalContext("SessionStart", texts);
}

function preToolUse() {
  const tool = payload.tool_name;
  const input = payload.tool_input ?? {};
  let books = [];
  let writes = [];
  let spec = null;
  if (FILE_TOOLS.has(tool) && typeof input.file_path === "string" && input.file_path) {
    spec = specFor(input.file_path);
    books = [...(spec ? ["spec-layer"] : []), ...fileBooks(input.file_path)];
  } else if ((tool === "Bash" || tool === "PowerShell") && typeof input.command === "string") {
    ({ books, writes } = commandBooks(input.command));
  } else if (tool === "Workflow") {
    books = ["parallel-agents"];
  } else if (tool === "Agent" || tool === "Task") {
    if (othersRunning()) books = ["parallel-agents"];
  }
  if (!books.length) return;
  const text = (b) => (b === "spec-layer" ? specText(spec) : TEXT[b]);
  const gen = generation();
  const fresh = (b) => firstInSession(`playbook-hints-${b === "spec-layer" ? `${b}-${spec}` : b}-g${gen}-${agent}`, sid);
  const denied = writes.filter((b) => firstInSession(`playbook-hints-deny-${b}`, sid));
  if (denied.length) {
    books.forEach(fresh); // the deny names them: no second hint for this agent and generation
    const names = denied.map((b) => `\`${b}\``).join(" and ");
    const one = denied.length === 1;
    const others = books.filter((b) => !denied.includes(b)).map(text);
    emitDeny(
      `first such command in this session; ${one ? "playbook" : "playbooks"} ${names}${IN} ${one ? "covers" : "cover"} it; ` +
        `read ${one ? "it" : "them"}, then run the command again.${others.length ? ` ${others.join(" ")}` : ""}`,
    );
    return;
  }
  const due = books.filter(fresh);
  if (due.length) emitAdditionalContext("PreToolUse", due.map(text));
}

try {
  const event = payload?.hook_event_name;
  if (oddId(payload?.session_id) || oddId(payload?.agent_id)) {
    /* skipped */
  } else if (event === "SessionStart") sessionStart();
  else if (event === "PreToolUse") preToolUse();
  else if (event === "SubagentStart") subagentLife(true);
  else if (event === "SubagentStop") subagentLife(false);
} catch {
  /* fail-silent */
}
