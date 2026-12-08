#!/usr/bin/env node
// memory-lint — integrity check for the file-based memory store. Flags the two
// silent failure modes of the wikilink + frontmatter conventions:
//   1. broken [[wikilinks]]   — a link whose target slug/file no longer exists
//                               (a renamed/deleted memory silently orphans inbound links).
//   2. missing frontmatter    — a memory file without name / description / metadata.type
//                               (so it can't be recalled by description or typed).
//
// Pure-local and zero-dependency: it reads the memory markdown and the files it cites, and writes nothing.
//   node <plugin>/scripts/memory-lint.mjs [dir] [--stale] [--pii]     dir defaults to the project's memory folder
// Exit 0 = clean, 1 = issues found (so it can also gate a future CI step if wanted). The session-start hook passes
// --hook: exit 0 always, and output only when there is a finding.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import { resolveSibling, resolveHarnessMemory, resolveMemoryDir, resolveProjectRoot } from "../hooks/_resolve.mjs";
import { checkRefs } from "./refs-check.mjs";
import { emitAdditionalContext, exitDrained, fullProfileDefault, hookSetting } from "../hooks/_hook-io.mjs";

// The switch is for the session-start hook (`--hook`); a run by hand or in CI always lints. Unset, the profile decides.
if (process.argv.includes("--hook") && hookSetting(import.meta.url, fullProfileDefault()) === "off") await exitDrained();

// Files that are intentionally not "memory facts": the always-loaded index and the
// transient capture buffer. They are exempt from the frontmatter requirement.
const FRONTMATTER_EXEMPT = new Set(["MEMORY.md", "SESSION_CHECKPOINT.md", "README.md"]);

// The always-loaded memory index (MEMORY.md) must stay LEAN — one-line entries + bounded
// size — because it's read (partly) every turn and cold-read on resume at full token cost.
// These thresholds are ADVISORY nudges (compact opportunistically), overridable per project via env.
const INDEX_FILE = "MEMORY.md";
const MAX_INDEX_BYTES = Number(process.env.MEMORY_INDEX_MAX_BYTES) || 24000;
const MAX_INDEX_LINE = Number(process.env.MEMORY_INDEX_MAX_LINE) || 200;

// A memory file's `description` is the recall surface — when it's terse AND the file has no
// aliases/keywords, recall only hits on the exact original wording. Advisory (non-fatal) nudge to
// add synonyms so recall works without the precise term — the human-curated stand-in for semantic
// search (CLAUDE.core.md §Memory). Overridable per project via env.
const MIN_DESC_WORDS = Number(process.env.MEMORY_MIN_DESC_WORDS) || 6;

// Parse an optional `aliases:`/`keywords:` frontmatter field — synonyms/alternate terms that widen
// recall AND count as extra [[link]] targets. Accepts inline (`aliases: [a, b]` or `aliases: a, b`)
// and YAML block-list (`aliases:` then indented `  - a`) forms.
function parseAliases(block) {
  const out = [];
  const m = block.match(/^(?:aliases|keywords):[ \t]*(.*)$/m);
  if (!m) return out;
  const inline = m[1].trim();
  if (inline) {
    for (const part of inline.replace(/^\[|\]$/g, "").split(",")) {
      const v = part.replace(/^["']|["']$/g, "").trim();
      if (v) out.push(v);
    }
  } else {
    // Block list: take indented `- item` lines until the next top-level key.
    const after = block.slice(block.indexOf(m[0]) + m[0].length);
    for (const line of after.split(/\r?\n/)) {
      const li = line.match(/^[ \t]+-[ \t]*(.+?)[ \t]*$/);
      if (li) {
        const v = li[1].replace(/^["']|["']$/g, "").trim();
        if (v) out.push(v);
      } else if (line.trim() && !/^[ \t]/.test(line)) {
        break; // a non-indented non-empty line is the next key — end of the list
      }
    }
  }
  return out;
}

// Memory dir: an explicit path arg wins (used by tooling/tests) and must exist; else resolve layout-awarely via
// the shared helper (../hooks/_resolve.mjs).
const rootMemory = resolveSibling({ metaUrl: import.meta.url, cwd: process.cwd(), sibling: "memory" });
const harnessMemory = resolveHarnessMemory({ metaUrl: import.meta.url, cwd: process.cwd() });
// --pii prints the suspected values; by default only their count, since the hook runs at every session start.
const showPii = process.argv.includes("--pii");
// --stale lists the stale-fact passes in detail and adds the CLI-flag check, which spawns tools and so stays off at session start.
const showStale = process.argv.includes("--stale");
const pathArg = process.argv.slice(2).find((a) => !a.startsWith("--"));
// A named folder that is missing is an error, not a cue to lint another one.
if (pathArg && !existsSync(pathArg)) {
  console.error(`memory-lint: no such folder: ${pathArg}`);
  process.exit(2);
}
const dir = pathArg || resolveMemoryDir({ metaUrl: import.meta.url, cwd: process.cwd() });
// --hook: the session-start hook. It always exits 0 and prints only findings, so a clean or absent memory costs nothing.
const hookMode = process.argv.includes("--hook");
if (!dir && hookMode) process.exit(0);
if (!dir) {
  console.error("memory-lint: could not locate the memory directory.");
  process.exit(2);
}

// A project can hold TWO memory corpora — the harness's own auto-memory (what the runtime loads) and the
// project root's own `memory/` folder. Only `dir` is LINTED, but a `[[link]]` into the other one is a real target, not
// a broken link. Without this the linter reported 22 broken links on one project, most of them pointing
// at files that exist in the other corpus — a guard whose loudest output is false is a guard nobody wires up.
const companion = [harnessMemory, rootMemory].find((d) => d && d !== dir) || null;

const mdIn = (d) => (d ? readdirSync(d).filter((f) => f.toLowerCase().endsWith(".md")) : []);
// A .md that cannot be read (a dangling link, a folder, no permission): skipped in --hook mode, an error otherwise.
const read = (p) => { try { return readFileSync(p, "utf8"); } catch (e) { if (hookMode) return null; throw e; } };
const files = mdIn(dir);

// --- Pass 1: collect valid link targets (frontmatter name slug + filename stem) ---
const validTargets = new Set();
// Companion-corpus targets: slug + filename stem, collected but never linted.
for (const f of mdIn(companion)) {
  validTargets.add(basename(f, ".md"));
  const m = /^\s*name:\s*(.+?)\s*$/m.exec(read(join(companion, f)) ?? "");
  if (m) validTargets.add(m[1].replace(/^["']|["']$/g, ""));
}
const parsed = []; // { file, body, name, hasDescription, hasType }

for (const file of files) {
  const text = read(join(dir, file));
  if (text === null) continue;
  const stem = basename(file, ".md");
  validTargets.add(stem);

  let name = null;
  let description = "";
  let aliases = [];
  let hasType = false;
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fm) {
    const block = fm[1];
    const nameLine = block.match(/^name:\s*(.+?)\s*$/m);
    if (nameLine) {
      name = nameLine[1].replace(/^["']|["']$/g, "").trim();
      if (name) validTargets.add(name);
    }
    const descLine = block.match(/^description:\s*(.+?)\s*$/m);
    description = descLine ? descLine[1].replace(/^["']|["']$/g, "").trim() : "";
    hasType = /^\s+type:\s*\S/m.test(block); // an indented `type:` (the metadata.type field; not strictly scoped under metadata:)
    // Optional aliases/keywords — synonyms that widen recall AND act as extra link targets.
    aliases = parseAliases(block);
    for (const a of aliases) validTargets.add(a);
  }
  parsed.push({ file, body: text, name, hasFrontmatter: !!fm, hasDescription: !!description, description, aliases, hasType });
}

// --- Pass 2: check links + frontmatter ---
const brokenLinks = [];
const frontmatterIssues = [];
const piiSuspects = [];
const mdLinkBroken = [];
const thinDescriptions = [];

// Stems of files that actually exist on disk (for markdown-link integrity).
const stems = new Set(files.map((f) => basename(f, ".md")));
// identity (stem or frontmatter name) -> set of files that link to it (for orphan detection).
const inbound = new Map();
function recordInbound(identity, fromFile) {
  if (!inbound.has(identity)) inbound.set(identity, new Set());
  inbound.get(identity).add(fromFile);
}

// Strip code (fenced blocks + inline spans) AND HTML comments so a documented `[[…]]`
// placeholder, a wikilink shown as a code example, or a `[Title](file.md)` format hint
// inside an <!-- … --> comment isn't mistaken for a real, broken link.
function stripCode(md) {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
}

// Advisory PII backstop (inspired by claude-mem, github.com/thedotmack/claude-mem, Apache-2.0): flag apparent
// UN-REDACTED PII in committed memory. Heuristic + NON-FATAL — a defense-in-depth nudge, NOT a substitute for the
// IDs-only redaction discipline. Synthetic/config addresses (noreply@…, *.test) may show up.
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PHONE_RE = /(?<!\d)\+?\d[\d().\s-]{8,}\d(?!\d)/g; // phone-shaped run; filtered to ≥10 digits below
function scanPii(body) {
  const hits = new Set();
  for (const m of body.matchAll(EMAIL_RE)) hits.add(m[0]);
  for (const m of body.matchAll(PHONE_RE)) {
    const s = m[0].trim();
    if ((s.match(/\d/g) || []).length < 10) continue; // excludes dates (8 digits), ports, issue refs
    if (/^\d{14}$/.test(s)) continue; // migration timestamp YYYYMMDDHHMMSS
    if (/^\d{4,5}\s*-\s*\d{4,5}$/.test(s)) continue; // numeric/port range (e.g. 54321-54324)
    if (/\d{4}-\d\d-\d\d/.test(s)) continue; // contains an ISO date (count+date prose)
    hits.add(s);
  }
  return [...hits];
}

for (const p of parsed) {
  const scanBody = stripCode(p.body);
  // [[target]] or [[target|alias]] or [[target#anchor]] -> take the bare slug
  for (const m of scanBody.matchAll(/\[\[([^\]]+)\]\]/g)) {
    const target = m[1].split("|")[0].split("#")[0].trim();
    if (!target) continue;
    recordInbound(target, p.file);
    if (!validTargets.has(target)) {
      brokenLinks.push({ file: p.file, target });
    }
  }
  // Markdown links to local .md files (e.g. the index pointing at a topic file):
  // [Title](slug.md) or [Title](slug.md:42) — verify the target exists, and record it as an
  // inbound reference so the orphan check counts index entries as reachability. Only INTRA-dir
  // links (a bare slug, no "/") are checked; a relative/cross-layer link like
  // ../other-dir/STATUS.md points outside this flat memory dir, so it's not ours to resolve.
  for (const m of scanBody.matchAll(/\]\(([^)]+?\.md)(?::\d+)?\)/g)) {
    const raw = m[1].split("#")[0].trim();
    if (raw.includes("/")) continue; // cross-dir / relative link — outside the memory dir
    const stem = basename(raw, ".md");
    if (!stem) continue;
    recordInbound(stem, p.file);
    if (!stems.has(stem)) mdLinkBroken.push({ file: p.file, target: `${stem}.md` });
  }
  const pii = scanPii(p.body);
  if (pii.length) piiSuspects.push({ file: p.file, hits: pii.slice(0, 5) });
  if (FRONTMATTER_EXEMPT.has(p.file)) continue;
  const missing = [];
  if (!p.hasFrontmatter) missing.push("frontmatter");
  else {
    if (!p.name) missing.push("name");
    if (!p.hasDescription) missing.push("description");
    if (!p.hasType) missing.push("metadata.type");
  }
  if (missing.length) frontmatterIssues.push({ file: p.file, missing });
  // Thin recall surface: a terse description with no aliases only matches the exact original term.
  if (p.hasDescription) {
    const words = p.description.split(/\s+/).filter(Boolean).length;
    if (words < MIN_DESC_WORDS && (!p.aliases || p.aliases.length === 0)) {
      thinDescriptions.push({ file: p.file, words });
    }
  }
}

// --- Orphans: non-exempt memory files nothing else links to (unreachable → never recalled) ---
const orphans = [];
for (const p of parsed) {
  if (FRONTMATTER_EXEMPT.has(p.file)) continue;
  const stem = basename(p.file, ".md");
  const reachableBy = (id) => (inbound.get(id) ? [...inbound.get(id)].some((src) => src !== p.file) : false);
  // An inbound link to the stem, the frontmatter name, OR any alias makes a file reachable.
  const ids = [stem, p.name, ...(p.aliases || [])].filter(Boolean);
  if (!ids.some((id) => reachableBy(id))) orphans.push(p.file);
}

// --- Stale-fact passes (ADVISORY, never change the exit code): a memory entry states only checked facts (CLAUDE.core §Prose discipline). ---
const blank = (m) => m.replace(/[^\n]/g, " "); // keeps line numbers while hiding the span
const unresolvedRefs = [];
const refStats = { skipped: 0 }; // lines carrying the refs-ok marker; checkRefs reads the raw body, before any comment stripping
const dateHits = [];
// Lookarounds instead of \b, which is ASCII-only and splits words with accented letters.
const REL_DATE = /(?<![\p{L}\p{N}_])(?:(?:last|next)\s+(?:week|month)|yesterday(?!['\p{Pf}]s)|today(?!['\p{Pf}]s)|tomorrow)(?![\p{L}\p{N}_])/giu;
// "today's" and "yesterday's" (ASCII or curly apostrophe, \p{Pf}) are rhetorical, not a dated claim.
// Words of another language: ENSEMBLE_MEMORY_LINT_DATE_WORDS, a comma-separated list of words or phrases, each matched
// as a whole word, case-insensitively; a blank inside a phrase matches any run of blanks. An entry led by `=` is
// matched with its case as written, for a short word that is also a unit (`=xy` finds "xy" but not "xY" or "Xy").
const extraDates = String(process.env.ENSEMBLE_MEMORY_LINT_DATE_WORDS ?? "").split(",").map((w) => w.trim()).filter((w) => w.replace(/^=/, "").trim());
const wordsRe = (words, flags) =>
  words.length
    ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")).join("|")})(?![\\p{L}\\p{N}_])`, flags)
    : null;
const DATE_RES = [
  REL_DATE,
  wordsRe(extraDates.filter((w) => !w.startsWith("=")), "giu"),
  wordsRe(extraDates.filter((w) => w.startsWith("=")).map((w) => w.slice(1).trim()), "gu"),
].filter(Boolean);
const projectRoot = resolveProjectRoot({ cwd: process.cwd() });
for (const p of parsed) {
  for (const r of checkRefs(join(dir, p.file), p.body, { flags: showStale, extraRoots: [projectRoot], stats: refStats })) unresolvedRefs.push({ file: p.file, ...r });
  const prose = p.body
    .replace(/^---\r?\n[\s\S]*?\r?\n---/, blank)
    .replace(/^[ \t]*(`{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*$/gm, blank) // closes on the opening run, so a 4-backtick fence may hold ```
    .replace(/`[^`\n]*`|<!--[\s\S]*?-->|"[^"\n]*"|“[^”\n]*”|„[^”“"\n]*[”“"]|(?<!\w)'[^'\n]*'(?!\w)/g, blank);
  prose.split("\n").forEach((line, i) => {
    const words = [...new Set(DATE_RES.flatMap((re) => [...line.matchAll(re)]).map((m) => m[0].toLowerCase()))];
    if (words.length) dateHits.push({ file: p.file, line: i + 1, words });
  });
}
const wordSet = (d) => new Set(d.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
const described = parsed.filter((p) => !FRONTMATTER_EXEMPT.has(p.file) && p.hasDescription).map((p) => ({ file: p.file, words: wordSet(p.description) })).filter((d) => d.words.size >= 4);
const nearDuplicates = [];
for (let i = 0; i < described.length; i++) {
  for (let j = i + 1; j < described.length; j++) {
    const shared = [...described[i].words].filter((w) => described[j].words.has(w)).length;
    const jaccard = shared / (described[i].words.size + described[j].words.size - shared);
    if (jaccard >= 0.8) nearDuplicates.push({ a: described[i].file, b: described[j].file, jaccard });
  }
}

// --- Report ---
const report = [];
if (hookMode) console.log = (s) => report.push(String(s)); // collected, then printed below without the ✓ lines
console.log(`memory-lint: scanned ${files.length} files in ${dir}` + (companion ? ` (+${mdIn(companion).length} link targets from ${companion})` : ""));

if (brokenLinks.length === 0) {
  console.log("✓ wikilinks: all [[links]] resolve");
} else {
  console.log(`✗ wikilinks: ${brokenLinks.length} broken link(s):`);
  for (const b of brokenLinks) console.log(`   ${b.file}  ->  [[${b.target}]]  (no such slug/file)`);
}

if (frontmatterIssues.length === 0) {
  console.log("✓ frontmatter: every memory file has name + description + metadata.type");
} else {
  console.log(`✗ frontmatter: ${frontmatterIssues.length} file(s) with issues:`);
  for (const f of frontmatterIssues) console.log(`   ${f.file}  missing: ${f.missing.join(", ")}`);
}

if (mdLinkBroken.length === 0) {
  console.log("✓ md-links: every [..](*.md) target exists");
} else {
  console.log(`✗ md-links: ${mdLinkBroken.length} broken markdown link(s) to a missing file:`);
  for (const b of mdLinkBroken) console.log(`   ${b.file}  ->  ${b.target}  (no such file)`);
}

if (orphans.length) {
  console.log("ⓘ orphan memory files (nothing links to them — add an index line / wikilink, or remove):");
  for (const f of orphans) console.log(`   ${f}`);
}

if (piiSuspects.length && showPii) {
  console.log("ⓘ possible PII (heuristic backstop — verify; NOT the redaction control; synthetic/config values may appear):");
  for (const s of piiSuspects) console.log(`   ${s.file}  ~  ${s.hits.join("  ·  ")}`);
} else if (piiSuspects.length) {
  console.log(`ⓘ possible PII in ${piiSuspects.length} file(s) (heuristic backstop; run memory-lint.mjs with --pii to list them)`);
}

if (thinDescriptions.length) {
  console.log(
    `ⓘ thin recall surface: ${thinDescriptions.length} file(s) with a description under ~${MIN_DESC_WORDS} words and no aliases ` +
      `(add synonyms/keywords or an \`aliases:\` line so recall hits without the exact original term):`,
  );
  for (const t of thinDescriptions) console.log(`   ${t.file}  (${t.words} word${t.words === 1 ? "" : "s"})`);
}

const hint = "run memory-lint.mjs with --stale to list them";
const filesOf = (hits) => new Set(hits.map((h) => h.file)).size;
// At session start only the precise class counts: the target exists but is shorter than the cited line.
const lineRefs = unresolvedRefs.filter((r) => r.why.startsWith("line "));
if (unresolvedRefs.length && showStale) {
  console.log(`ⓘ unresolved refs: ${unresolvedRefs.length} in ${filesOf(unresolvedRefs)} file(s) (missing paths beside an existing folder, line numbers past the end of the file, CLI flags, section pointers):`);
  for (const r of unresolvedRefs) console.log(`   ${r.file}:${r.line}: ${r.ref} (${r.why})`);
} else if (lineRefs.length) {
  console.log(`ⓘ stale line refs: ${lineRefs.length} in ${filesOf(lineRefs)} file(s) (the file exists but is shorter than the cited line; ${hint}, with the missing paths and the CLI-flag check)`);
}
const dateFiles = filesOf(dateHits);
if (dateHits.length && showStale) {
  console.log(`ⓘ relative-date words in ${dateFiles} file(s) (store an absolute date instead):`);
  for (const d of dateHits) console.log(`   ${d.file}:${d.line}: ${d.words.join(", ")}`);
} else if (dateHits.length) {
  console.log(`ⓘ relative-date words in ${dateFiles} file(s) (store an absolute date instead; ${hint})`);
}
if (nearDuplicates.length && showStale) {
  console.log(`ⓘ near-duplicate descriptions: ${nearDuplicates.length} pair(s) (word-set Jaccard >= 0.8; merge or sharpen):`);
  for (const n of nearDuplicates) console.log(`   ${n.a}  ~  ${n.b}  (${n.jaccard.toFixed(2)})`);
} else if (nearDuplicates.length) {
  console.log(`ⓘ near-duplicate descriptions: ${nearDuplicates.length} pair(s) (${hint})`);
}

// --- Index hygiene (ADVISORY): the always-loaded index must stay lean. Flag when it outgrows the
// soft byte budget or carries fat multi-line entries that belong in a topic/log file. Non-fatal. ---
const idxText = files.includes(INDEX_FILE) ? read(join(dir, INDEX_FILE)) : null;
if (idxText !== null) {
  const bytes = Buffer.byteLength(idxText, "utf8");
  if (bytes > MAX_INDEX_BYTES) {
    console.log(
      `ⓘ index size: ${INDEX_FILE} is ${bytes} bytes (over the ~${MAX_INDEX_BYTES} soft limit) — run a ` +
        `consolidation sweep: archive completed-work detail to log files, collapse overgrown entries to one-line pointers.`,
    );
  }
  const longLines = [];
  idxText.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t || t.startsWith("#") || /^([-*_])\1{2,}$/.test(t) || t.startsWith(">")) return; // skip headings / hr / callouts
    if (line.length > MAX_INDEX_LINE) longLines.push({ n: i + 1, len: line.length });
  });
  if (longLines.length) {
    longLines.sort((a, b) => b.len - a.len);
    const worst = longLines.slice(0, 5).map((l) => `line ${l.n} (${l.len})`).join(", ");
    console.log(
      `ⓘ index entries: ${longLines.length} line(s) over ~${MAX_INDEX_LINE} chars in ${INDEX_FILE} ` +
        `(longest: ${worst}) — an index entry is a one-line hook + a link; move the detail into the topic/log file.`,
    );
  }
  // Hedged phrasing in an always-loaded file reads as optional — prefer command-first imperatives
  // (CLAUDE.core §Rule layering). Advisory, non-fatal.
  const HEDGES = /\b(consider|try to|where possible|if possible|as needed|should probably|might want to|feel free to)\b/i;
  const hedged = [];
  idxText.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t || t.startsWith("#") || t.startsWith(">")) return;
    if (HEDGES.test(line)) hedged.push(i + 1);
  });
  if (hedged.length) {
    console.log(
      `ⓘ hedged phrasing in ${INDEX_FILE} (line${hedged.length === 1 ? "" : "s"} ${hedged.slice(0, 6).join(", ")}) — ` +
        `prefer command-first imperatives in always-loaded files (CLAUDE.core §Rule layering).`,
    );
  }
}

if (showStale) console.log(`${refStats.skipped} line(s) marked refs-ok`);

if (hookMode) {
  // Only the findings, under the folder's name: the scan count and the ✓ lines say nothing to act on.
  const findings = report.slice(1).filter((l) => !l.startsWith("✓"));
  if (findings.length) emitAdditionalContext("SessionStart", [`in ${dir}:`, ...findings].join("\n"));
  process.exit(0);
}
process.exit(brokenLinks.length || frontmatterIssues.length || mdLinkBroken.length ? 1 : 0);
