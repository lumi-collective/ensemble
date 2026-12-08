#!/usr/bin/env node
// refs-check — advisory check that the file paths, `path:N` line references and CLI flags a prose file cites still exist,
// and that its `hot §<name>` and `core §<name>` pointers name exactly one title of the method folder.
//   node refs-check.mjs [--strict] [--flags] [file…]     prints `file:line: <ref> (missing|line N > M|flag not in --help|
//                                                        number pointer|no such title|ambiguous: A | B)`
// A line containing <!-- refs-ok --> is skipped (per line; not inside a fence).
// No files: the cwd repo's CLAUDE*.md, AGENTS.md and .claude/rules/*.md. Exit 0, or 1 with --strict when anything is unresolved.
// Zero-dependency. Spawns `git rev-parse` once per directory (the repo root); --flags also runs the whitelisted commands below, without a shell.
//   node refs-check.mjs --hook   PostToolUse(Edit|Write): after an edit to a CLAUDE*.md, AGENTS.md or .claude/rules/*.md,
//                                tells Claude which references in the edit's new text (a Write: the whole file) no longer
//                                resolve. Silent otherwise; fail-silent;
//                                on in the full profile, off in light and off; ENSEMBLE_REFS_CHECK=on|off wins.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { emitAdditionalContext, exitDrained, findMethodDir, fullProfileDefault, hookSetting } from "../hooks/_hook-io.mjs";
import { shellEnv } from "../hooks/_resolve.mjs";

const FLAG_COMMANDS = new Set(["claude", "gh", "rg", "jq", "scc", "vale", "brew"]);
const SUBCOMMAND = /^[a-z][a-z0-9-]*$/;
const NOT_A_REF = /[*?[\]<>{}$…\s]|\.\.\.|:\/\//;
const PATH_START = /^(?:~\/|\/|\.\/|\.\.\/)/;
// `.git` is excluded: `owner/repo.git` is a remote, not a file.
const PATH_END = /\/[^/]+\.(?!git$)[A-Za-z][A-Za-z0-9]*$/;
// `--config=/x/y.toml` and `VAR=/x/y.txt` are flag and assignment values, not references.
const ASSIGNMENT = /^-|^\w+=/;
// `!keep.md` negates a gitignore rule, not a file reference.
const GITIGNORE_RULE = /^!/;
// A `help` listing subcommands: the flag may belong to one of them, so its absence proves nothing.
const HELP_HAS_SUBCOMMANDS = /^[ \t]*(?:[\w-]+[ \t]+)*(?:sub)?commands:?[ \t]*$/im;
// Past this size a line count is not worth reading in: the target is unverifiable, not stale.
const MAX_BYTES = 50 * 1024 * 1024;
// `/deploy`, `/plugin:skill`, `//`: slash commands and comment markers, not files.
const SLASH_WORD = /^\/[\w:-]*\/?$|^\/\//;
// Any two-letter country domain counts too; a rare `name.js/` is then skipped, never reported falsely.
const DOMAIN_FIRST = /^[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|io|dev|ai|app|[a-z]{2})\//;

const topCache = new Map();
function gitTop(dir) {
  if (!topCache.has(dir)) {
    const r = spawnSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], { encoding: "utf8", timeout: 4000, env: shellEnv() });
    topCache.set(dir, r.status === 0 ? r.stdout.trim() || null : null);
  }
  return topCache.get(dir);
}

const helpCache = new Map();
function helpText(cmd, subs) {
  const key = [cmd, ...subs].join(" ");
  if (!helpCache.has(key)) {
    const r = spawnSync(cmd, [...subs, "--help"], {
      encoding: "utf8",
      timeout: 5000,
      killSignal: "SIGKILL", // a child that ignores SIGTERM would outlive the timeout
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...shellEnv(), NO_COLOR: "1", PAGER: "cat" },
    });
    // A missing tool, a timeout or a failing --help proves nothing about the flag.
    helpCache.set(key, r.error || r.status !== 0 ? null : `${r.stdout}\n${r.stderr}`);
  }
  return helpCache.get(key);
}

const isDir = (d) => { try { return statSync(d).isDirectory(); } catch { return false; } };

// null = unverifiable (unreadable or oversized), never "short".
function lineCount(path) {
  try {
    if (statSync(path).size > MAX_BYTES) return null;
    const t = readFileSync(path, "utf8");
    const n = t.split("\n").length;
    return t.endsWith("\n") ? n - 1 : n;
  } catch {
    return null;
  }
}

function candidates(p, file, roots, home) {
  if (p.startsWith("~/")) return [join(home, p.slice(2))];
  // `/.githooks/pre-push` is anchored at the repo root, as in .gitignore, not at the filesystem root.
  if (/^\/\./.test(p)) return roots.map((r) => join(r, p));
  if (isAbsolute(p)) return [p, ...roots.map((r) => join(r, p))];
  return [...roots, dirname(file), home].map((r) => resolve(r, p));
}

// "missing" only beside an existing folder: a path whose whole parent is absent (another machine, a URL path,
// another repo's relative path) cannot be judged here.
function pathVerdict(ref, file, roots, home) {
  const m = /^(.*?):(\d+)(?:-(\d+))?(?::\d+)?$/.exec(ref);
  const p = m ? m[1] : ref;
  if (ASSIGNMENT.test(p) || GITIGNORE_RULE.test(p) || !(PATH_START.test(p) || PATH_END.test(p)) || SLASH_WORD.test(p) || DOMAIN_FIRST.test(p)) return null;
  try {
    const cands = candidates(p, file, roots, home);
    const found = cands.filter(existsSync);
    if (!found.length) return cands.some((c) => isDir(dirname(c))) ? "missing" : null;
    const files = m ? found.filter((c) => statSync(c).isFile()) : [];
    if (!files.length) return null;
    const want = Math.max(Number(m[2]), Number(m[3] || 0));
    const have = files.map(lineCount);
    if (have.includes(null)) return null;
    return have.some((n) => n >= want) ? null : `line ${want} > ${have[0]}`;
  } catch {
    return null;
  }
}

function flagVerdicts(span) {
  const tokens = span.replace(/"[^"]*"|'[^']*'/g, "Q").trim().split(/\s+/);
  const stop = tokens.findIndex((t) => /^(?:\||\|\||&&|;|>|>>|<|2>&1)$/.test(t));
  const words = stop < 0 ? tokens : tokens.slice(0, stop);
  const [cmd, ...rest] = words;
  if (!FLAG_COMMANDS.has(cmd)) return [];
  const first = rest.findIndex((t) => t.startsWith("-"));
  if (first < 0) return [];
  const subs = rest.slice(0, first);
  if (subs.length > 3 || !subs.every((s) => SUBCOMMAND.test(s))) return [];
  const out = [];
  for (const t of rest.slice(first)) {
    const f = /^(--[a-z][a-z0-9-]*)(?:=.*)?$/.exec(t)?.[1];
    if (!f) continue;
    const help = helpText(cmd, subs);
    if (help === null || new RegExp(`(?<![\\w-])${f}(?![\\w-])`).test(help)) continue;
    if (subs.length && HELP_HAS_SUBCOMMANDS.test(help)) continue; // a command group: the flag likely belongs to a subcommand below it
    out.push({ ref: [cmd, ...subs, f].join(" "), why: "flag not in --help" });
  }
  return out;
}

// Section pointers name a title by its opening words: `hot §<name>` a top-level bold title of the full CLAUDE.hot.md,
// `core §<name>` a `## ` heading of CLAUDE.core.md or a bold title under its `## Operating principles`. null: unreadable.
const targetCache = new Map();
function pointerTargets(dir) {
  if (!targetCache.has(dir)) {
    let t = null;
    try {
      const hot = readFileSync(join(dir, "CLAUDE.hot.md"), "utf8");
      const core = readFileSync(join(dir, "CLAUDE.core.md"), "utf8");
      const lead = (s) => [...s.matchAll(/^- \*\*(.+?)\*\*/gm)].map((m) => m[1]);
      const at = core.indexOf("\n## Operating principles");
      const principles = at < 0 ? "" : core.slice(at + 1).split(/\n## /)[0];
      t = { hot: lead(hot), core: [...[...core.matchAll(/^## (.+)$/gm)].map((m) => m[1]), ...lead(principles)] };
    } catch {
      /* no targets: pointers go unjudged */
    }
    targetCache.set(dir, t);
  }
  return targetCache.get(dir);
}

// How many characters two strings share from the start, cut back to a whole word in both.
function sharedWords(a, b) {
  let cut = 0;
  for (let i = 0; i < a.length && i < b.length && a[i] === b[i]; i++) {
    if (!/[\w-]/.test(a[i + 1] ?? " ") && !/[\w-]/.test(b[i + 1] ?? " ")) cut = i + 1;
  }
  return cut;
}

// The verdict on the text after a `§`: null when exactly one title shares the most opening words with it.
function pointerVerdict(titles, rest) {
  if (/^\d/.test(rest)) return "number pointer";
  const scored = titles.map((t) => [sharedWords(rest, t), t]).filter(([n]) => n > 0);
  const best = Math.max(0, ...scored.map(([n]) => n));
  const won = scored.filter(([n]) => n === best).map(([, t]) => t);
  return won.length === 1 ? null : won.length ? `ambiguous: ${won.join(" | ")}` : "no such title";
}

// An old number without `§`; a unit after it makes it a size (`hot core 4 798 bytes`, `4.8 KB`), not a pointer.
const BARE_NUMBER = /\bhot(?: core)? (\d+)\b/g;
const UNIT_AFTER = /^(?:\s?\d|[.,]\d|\s*(?:[kKM]?B\b|bytes?\b|characters?\b|chars?\b|lines?\b|tokens?\b|words?\b|%))/;

// The pointers of one line that do not resolve. The namespace is the word before the `§`; `·` carries the one before.
function pointerFindings(line, targets, inCore) {
  const out = [];
  let ns = null;
  for (const m of line.matchAll(/§/g)) {
    const before = line.slice(0, m.index);
    const rest = line.slice(m.index + 1);
    if (/\bhot(?: core)?\s*$/.test(before)) ns = "hot";
    else if (/\bcore(?:\.md)?`?\s*$/.test(before)) ns = "core";
    else if (/·\s*$/.test(before)) { /* keeps the namespace of the pointer before */ }
    else if (/(?:\.md`?|\bplaybook)\s*$/.test(before)) ns = null; // a section of another document
    else ns = inCore ? "core" : null;
    if (!ns || !/^[\p{L}\p{N}]/u.test(rest)) continue; // not ours, or a placeholder such as `§…` or `§<name>`
    const why = pointerVerdict(targets[ns], rest);
    const name = /^\d/.test(rest) ? /^\d+\w*/.exec(rest)[0] : rest.split(/[)`·]/)[0].trimEnd().slice(0, 40);
    if (why) out.push({ ref: `${ns} §${name}`, why });
  }
  for (const m of line.matchAll(BARE_NUMBER)) {
    if (!UNIT_AFTER.test(line.slice(m.index + m[0].length))) out.push({ ref: m[0], why: "number pointer" });
  }
  return out;
}

// A line carrying this HTML comment cites something on purpose that cannot resolve (a removed file, another machine).
export const SKIP_MARKER = "<!-- refs-ok -->";

// Unresolved references of one prose file: [{ line, ref, why }], in line order. `stats.skipped` counts the marked lines outside fences.
// Section pointers are judged against `methodDir` (default: this plugin copy's method folder); without one, they are not.
export function checkRefs(file, text, { flags = false, home = homedir(), extraRoots = [], stats = {}, methodDir = findMethodDir() } = {}) {
  const targets = methodDir ? pointerTargets(methodDir) : null;
  const inCore = basename(file) === "CLAUDE.core.md";
  const top = gitTop(dirname(file));
  const roots = [top, ...extraRoots].filter(Boolean);
  const out = [];
  let fence = null; // the opening run; only a run of the same character, at least as long, closes it
  text.split("\n").forEach((line, i) => {
    const run = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (run && run[1][0] === fence[0] && run[1].length >= fence.length && !run[2].trim()) fence = null;
      return;
    }
    if (run) { fence = run[1]; return; }
    if (line.includes(SKIP_MARKER)) { stats.skipped = (stats.skipped || 0) + 1; return; }
    const refs = [];
    for (const m of line.matchAll(/`([^`]+)`/g)) {
      refs.push(m[1].trim().split("#")[0]); // a route or URL fragment is not part of the file name
      if (flags) for (const v of flagVerdicts(m[1])) out.push({ line: i + 1, ...v });
    }
    for (const m of line.matchAll(/\]\(([^)]+)\)/g)) refs.push(m[1].split("#")[0]);
    for (const ref of refs) {
      if (!ref || NOT_A_REF.test(ref)) continue;
      const why = pathVerdict(ref, file, roots, home);
      if (why) out.push({ line: i + 1, ref, why });
    }
    if (targets) for (const p of pointerFindings(line, targets, inCore)) out.push({ line: i + 1, ...p });
  });
  return out.sort((a, b) => a.line - b.line);
}

function defaultFiles(cwd) {
  const top = gitTop(cwd) || cwd;
  const rules = join(top, ".claude", "rules");
  const names = readdirSync(top).filter((f) => /^CLAUDE.*\.md$/.test(f) || f === "AGENTS.md");
  const inRules = existsSync(rules) ? readdirSync(rules, { recursive: true }).filter((f) => f.endsWith(".md")).map((f) => join(".claude", "rules", f)) : [];
  return [...names, ...inRules].map((f) => relative(cwd, join(top, f)));
}

// Hook mode lives inside the main guard: memory-lint imports this module, and its own `--hook` must not trigger this.
const isMain = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.argv.includes("--hook")) {
  if (hookSetting(import.meta.url, fullProfileDefault()) === "off") await exitDrained();
  try {
    const raw = await new Promise((res) => {
      let b = "";
      process.stdin.on("data", (c) => (b += c));
      process.stdin.on("end", () => res(b));
      process.stdin.on("error", () => res(b));
    });
    const payload = JSON.parse(raw.replace(/^﻿/, "") || "{}");
    const given = String(payload?.tool_input?.file_path ?? "");
    const rules = /(^|[\\/])(CLAUDE[^\\/]*|AGENTS)\.md$/.test(given) || /(^|[\\/])\.claude[\\/]rules[\\/].+\.md$/.test(given);
    if (payload?.hook_event_name === "PostToolUse" && given && rules) {
      const file = resolve(payload?.cwd || process.cwd(), given);
      const body = readFileSync(file, "utf8");
      // An Edit is judged on its new text only: the lines it covers at each place it now stands. A Write's text is the
      // whole file. A reference elsewhere in the file was there before, and repeating it on every edit is noise.
      // The Edit writes the file's own CRLF and curly quotes, while new_string keeps LF and ASCII: fold both sides.
      // Each fold keeps every line break, so a line number in the folded text is the file's.
      const fold = (s) => s.replace(/\r\n/g, "\n").replace(/[\u{2018}\u{2019}]/gu, "'").replace(/[\u{201c}\u{201d}]/gu, '"');
      const added = typeof payload?.tool_input?.new_string === "string" ? fold(payload.tool_input.new_string) : undefined;
      const text = fold(body);
      let lines = null;
      if (typeof added === "string") {
        lines = new Set();
        const n = added.split("\n").length - (added.endsWith("\n") ? 1 : 0);
        for (let at = added ? text.indexOf(added) : -1; at >= 0; at = text.indexOf(added, at + added.length)) {
          const first = text.slice(0, at).split("\n").length;
          for (let l = first; l < first + n; l++) lines.add(l);
        }
      }
      const found = checkRefs(file, body, {}).filter((r) => !lines || lines.has(r.line));
      if (found.length) {
        const top = gitTop(dirname(file));
        const shown = top ? relative(top, file) : given;
        const list = found.slice(0, 8).map((r) => `line ${r.line}: \`${r.ref.slice(0, 120)}\` (${r.why})`).join("; ");
        emitAdditionalContext(
          "PostToolUse",
          `${shown} cites ${found.length} reference(s) that no longer resolve — ${list}` +
            `${found.length > 8 ? "; …" : ""}. If this edit moved or removed what they name, update them; a reference ` +
            "that is right as it is can be marked with <!-- refs-ok --> on its line.",
        );
      }
    }
  } catch {
    /* fail-silent */
  }
  process.exit(0);
}

if (isMain) {
  const args = process.argv.slice(2);
  const strict = args.includes("--strict");
  const flags = args.includes("--flags");
  const files = args.filter((a) => !a.startsWith("--"));
  let bad = 0;
  let unreadable = 0;
  for (const f of files.length ? files : defaultFiles(process.cwd())) {
    let text;
    try { text = readFileSync(f, "utf8"); } catch (e) { console.error(`refs-check: cannot read ${f}: ${e.code}`); unreadable++; continue; }
    for (const r of checkRefs(resolve(f), text, { flags })) { console.log(`${f}:${r.line}: ${r.ref} (${r.why})`); bad++; }
  }
  process.exit(unreadable ? 2 : strict && bad ? 1 : 0);
}
