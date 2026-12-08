#!/usr/bin/env node
// Skill folders that must not sit beside a module-managed BMad install. Run it after every BMad install, update or
// cleanup.
//
// A module-managed skill folder holds a `bmod.toml`. A module record is a `bmod-*` folder holding one, plus a
// `retired.toml` listing the names that module no longer ships. Four roots are read: .claude/skills and
// .agents/skills in the project and under the home directory. On a name clash Claude Code runs the personal copy.
//
// It ABSTAINS when BMad is absent: a project need not use BMad. A project that ships its own
// scripts/bmad-drift.mjs runs that one instead; the residue hook prefers it.
// Blind spot: a module-managed skill whose module record is in none of the four roots is not checked against a
// retired list; `bmad setup --status` reports missing_module_records.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

const PROJECT = [".claude/skills", ".agents/skills"];
// Every prefix a BMad module has ever rendered; our own skills carry none.
const MODULE_PREFIX = /^(bmad|bmm|bmod|gds|wds|cis|tea)-/;
// Under ~ only BMad's own prefixes count: a third-party skill there may well start with cis- or tea-.
const PERSONAL_PREFIX = /^(bmad|bmod)-/;

// Reads a retired.toml as a strict subset of TOML: comments, blank lines, and at most one each of
// removed = ["name", …] and renamed = [{ from = "old", to = "new" }, …]. Arrays may span lines and end in a
// comma; an inline table stays on one line; a string is double-quoted without escapes, or single-quoted. Anything
// else throws.
const BASIC = /"([^"\\\x00-\x1f\x7f]*)"/y;
const LITERAL = /'([^'\x00-\x1f\x7f]*)'/y;
const COMMENT = /#[^\x00-\x08\x0a-\x1f\x7f]*(?=\n|$)/y;
const KEY = /[A-Za-z0-9_-]+/y;
function readRetired(file) {
  const src = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(file)).replace(/\r\n/g, "\n");
  let i = 0;
  const fail = (what) => {
    throw new Error(`line ${src.slice(0, i).split("\n").length}: ${what}`);
  };
  const skip = (newlines) => {
    for (;;) {
      if (src[i] === " " || src[i] === "\t" || (newlines && src[i] === "\n")) i++;
      else if (src[i] === "#") take(COMMENT, "a comment without control characters");
      else return;
    }
  };
  const take = (re, what) => {
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) fail(`expected ${what}`);
    i = re.lastIndex;
    return m[1] ?? m[0];
  };
  const key = (allowed, seen) => {
    const k = take(KEY, allowed.join(" or "));
    if (!allowed.includes(k)) fail(`unknown key ${k}`);
    if (seen.has(k)) fail(`duplicate key ${k}`);
    seen.add(k);
    skip(false);
    take(/=/y, "=");
    skip(false);
    return k;
  };
  const string = () =>
    src[i] === "'" ? take(LITERAL, "a single-quoted string") : take(BASIC, "a double-quoted string without escapes");
  const rename = () => {
    take(/\{/y, "{");
    const pair = {};
    const seen = new Set();
    for (;;) {
      skip(false);
      pair[key(["from", "to"], seen)] = string();
      skip(false);
      if (src[i] !== ",") break;
      i++;
    }
    take(/\}/y, ", or }");
    if (seen.size !== 2) fail("a rename needs both from and to");
    return pair;
  };
  const array = (item) => {
    take(/\[/y, "[");
    const out = [];
    for (;;) {
      skip(true);
      if (src[i] === "]") break;
      out.push(item());
      skip(true);
      if (src[i] !== ",") break;
      i++;
    }
    take(/\]/y, ", or ]");
    return out;
  };

  const doc = { removed: [], renamed: [] };
  const seen = new Set();
  for (;;) {
    skip(true);
    if (i >= src.length) return doc;
    const k = key(["removed", "renamed"], seen);
    doc[k] = array(k === "removed" ? string : rename);
    skip(false);
    if (i < src.length && src[i] !== "\n") fail("unexpected text after the array");
  }
}

// Symlinks are followed; an entry that cannot be stat'ed (dangling, a loop, no access) is no folder.
const isDir = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};
const folders = (root) => (existsSync(root) ? readdirSync(root).filter((n) => isDir(join(root, n))).sort() : []);
const has = (root, name, file) => existsSync(join(root, name, file));
const same = (a, b) => {
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return false;
  }
};
const DUPLICATE = [
  "shadowed by the personal copy in ~/.claude/skills (Claude Code runs that one)",
  "duplicate of the copy in ~/.agents/skills (which one Codex or Warp runs is not documented)",
];

function main() {
  const home = homedir();
  if (!isAbsolute(home)) throw new Error(`no usable home directory (${JSON.stringify(home)})`);
  const PERSONAL = PROJECT.map((r) => join(home, r));
  // A project root that resolves to its personal partner is that same root: it is read once, as personal.
  const pairs = PROJECT.map((r, i) => [r, PERSONAL[i]]).filter(([p, h]) => !same(p, h));
  const OWN = pairs.map(([p]) => p);
  const ROOTS = [...OWN, ...PERSONAL];
  const label = (root) => (PERSONAL.includes(root) ? `~/${PROJECT[PERSONAL.indexOf(root)]}` : root);
  const isClassic = (root, name) =>
    (name === "bmad" || (PERSONAL.includes(root) ? PERSONAL_PREFIX : MODULE_PREFIX).test(name)) &&
    !has(root, name, "bmod.toml");

  const listing = new Map(ROOTS.map((r) => [r, folders(r)]));
  const lists = new Map(); // realpath of a retired.toml -> its module
  let records = 0;
  for (const root of ROOTS) {
    for (const name of listing.get(root)) {
      if (!name.startsWith("bmod-") || !has(root, name, "bmod.toml")) continue;
      records++;
      const file = join(root, name, "retired.toml");
      if (existsSync(file) && !lists.has(realpathSync(file))) lists.set(realpathSync(file), name);
    }
  }
  if (!existsSync("_bmad") && !records && !OWN.some((r) => listing.get(r).some((n) => isClassic(r, n)))) {
    console.log("bmad-drift: no BMad here (no _bmad/, no module record, no classic copy) — nothing to check.");
    return;
  }

  const findings = [];
  for (const root of ROOTS) {
    const names = listing.get(root).filter((n) => isClassic(root, n));
    if (names.length) findings.push([label(root), "classic copy, no bmod.toml", names]);
  }

  const retired = new Map(); // name -> what retired it
  const rejected = [];
  const note = (name, by) => retired.set(name, (retired.get(name) ?? new Set()).add(by));
  for (const [file, module] of lists) {
    try {
      const { removed, renamed } = readRetired(file);
      for (const n of removed) note(n, module);
      for (const { from, to } of renamed) note(from, `${module}, now ${to}`);
    } catch (e) {
      rejected.push(`${file}: ${e.message}`);
    }
  }
  for (const root of ROOTS) {
    const names = listing.get(root).filter((n) => retired.has(n));
    const shown = names.map((n) => `${n} (${[...retired.get(n)].join("; ")})`);
    if (names.length) findings.push([label(root), "retired by its module", shown]);
  }
  if (rejected.length) {
    findings.push([
      "retired.toml",
      "unreadable here — malformed, or outside the subset scripts/bmad-drift.mjs reads (widen the reader); the file belongs to the module",
      rejected,
    ]);
  }

  for (const [p, h] of pairs) {
    const names = listing.get(p).filter((n) => has(h, n, "bmod.toml") && !same(join(p, n), join(h, n)));
    if (names.length) findings.push([p, DUPLICATE[PROJECT.indexOf(p)], names]);
  }

  // BMad no longer ships subagents, so a bmad* entry under .claude/agents is an old install's leftover. A
  // project's own subagents are not judged here.
  const AGENTS = ".claude/agents";
  if (existsSync(AGENTS)) {
    const files = [];
    const walk = (d) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".md")) files.push(p);
      }
    };
    for (const e of readdirSync(AGENTS, { withFileTypes: true })) {
      if (!e.name.startsWith("bmad")) continue;
      const p = join(AGENTS, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".md")) files.push(p);
    }
    if (files.length) findings.push([AGENTS, "BMad subagents left by an old install", files]);
  }

  if (!findings.length) {
    const checked = [...listing.values()].flat().length;
    console.log(`bmad-drift: ${checked} skill folder(s), ${lists.size} retired list(s) — nothing to remove.`);
    return;
  }
  console.error("\nbmad-drift: red.\n");
  for (const [where, what, names] of findings) {
    console.error(`  ${where} — ${what} (${names.length}):`);
    for (const n of names) console.error(`      ${n}`);
  }
  console.error(
    [
      "",
      "Clean up with /bmad setup: it removes retired names and duplicate copies, and keeps the skills-CLI lock and _bmad/custom in step.",
      "For a duplicate, remove the project copy, never the personal link: setup's \"keep the copy in use\" picks the wrong one in Claude Code.",
      "A classic copy that no module knows is removed by hand.",
      "A path under ~ affects every project on this machine.",
    ].join("\n"),
  );
  process.exitCode = 1;
}

try {
  main();
} catch (e) {
  // Exit 2, never 1: the SessionStart hook relays only a red verdict, never a crash.
  console.error(`bmad-drift: cannot run — ${e?.message ?? e}`);
  process.exitCode = 2;
}
