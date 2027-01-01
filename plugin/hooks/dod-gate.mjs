#!/usr/bin/env node
// dod-gate.mjs — Stop / SubagentStop Definition-of-Done gate. At UserPromptSubmit and SubagentStart it only records
// HEAD, the base its test-weaken check measures from, the codes of the findings already there and the ids of the
// untracked test files (name, size, mtime, ctime): at the stop an unchanged one raises no finding.
//
// Converts the honor-system "lint + typecheck + tests green before done" into an ENFORCED gate:
//   • OUTCOME-BASED: it re-runs the project's declared `checks` (.claude/commands.json) from a clean
//     execution — it never trusts the transcript's "tests pass". If a check fails, the turn can't end.
//   • TAMPER-AWARE: it flags a change that weakens the tests (the canonical agent reward-hack — deleting/weakening a
//     failing test to go green): a new skip, focus or lint/type suppression, a dropped assertion or a weakened
//     `checks` entry, or an ensemble switch in a project file turned off or weaker.
// On a red gate it emits `decision: block` + reason (the head and tail of each failing output, and the temp file that
// holds all of it) so Claude keeps working instead of stopping. Fires ONCE per stop episode (honors `stop_hook_active`)
// so it nudges without trapping the session, and is FAIL-SILENT (any hook error → exit 0 / allow the stop): a
// broken gate must never wedge a turn. No `checks` configured and the test-weaken check off (and no project file that
// may have switched it off) → it ends right after reading the contract, before the work tree's git calls. A green run that ran checks says so in one line to the user; `quiet` (ENSEMBLE_DOD_GATE, or `hooks` in an ensemble file) keeps the gate and drops the line.
//   • UNCHANGED → SKIPPED: after a green run of the checks it stamps the tree's state (HEAD, the diff against it, the
//     untracked files' names, sizes and times, the checks) in the temp folder; the next stop on the same state skips
//     the checks. A red run stamps its state too, marked red: only a SubagentStop on that same state skips them. The
//     test-weaken check runs at every stop.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { closeSync, constants, fchmodSync, fstatSync, lstatSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { commandCheckFrom, emitBlock, emitSystemMessage, ensembleFileStates, exitDrained, fullProfileDefault, hookSetting, inspectEnsembleFile, pick, profileSetting, readPayload } from "./_hook-io.mjs";
import { commandForm, firstInSession, noShellNote, readCommands, resolveProjectRoot, resolveWorkTree, runCommand, shellEnv } from "./_resolve.mjs";

const mode = hookSetting(import.meta.url, "on", ["on", "off", "quiet"]);

const REASON_CAP = 4000;
// Per failed check, its head and its tail, half each.
const PER_CHECK_OUT = 1200;
const PER_CHECK_MS = 180000;
// The harness cancels this hook at its hooks.json timeout (600 s) and drops its output, which would let the stop
// through unchecked. The gate stops starting checks inside its own budget and reports what it could not run.
const BUDGET_MS = Math.min(Number(process.env.ENSEMBLE_DOD_BUDGET_MS) || 540000, 540000);
const started = Date.now();
// The test-weaken switch, first match wins: ENSEMBLE_DOD_TEST_WEAKEN; then the old test-shrink switches, which now turn
// it on; then the profile, on in full and light. dod-gate is no guard, so the profile may come from a project's file.
const onOff = (v) => (/^\s*(on|1|true)\s*$/i.test(v ?? "") ? true : /^\s*(off|0|false)\s*$/i.test(v ?? "") ? false : undefined);
const WEAKEN_ON =
  onOff(process.env.ENSEMBLE_DOD_TEST_WEAKEN) ??
  (onOff(process.env.ENSEMBLE_DOD_TEST_SHRINK) || process.env.DOD_TEST_SHRINK === "1" || undefined) ??
  profileSetting() !== "off";

// The project files that hold ensemble switches. The test-weaken check compares their switches at the stop with those
// recorded at the turn's start (switchesOf()). An edit there may switch the gate or the check off before the turn ends,
// so when a project file may be what switched one off, that comparison still runs, alone: its finding is the edit that
// did it. A switch from the variable (unless a project settings file sets it the same way) or the user's file still
// turns them off without a git call.
const ENSEMBLE_FILES = [".claude/ensemble.json", ".claude/ensemble.local.json"];
const SETTINGS_FILES = [".claude/settings.json", ".claude/settings.local.json"];
const SWITCH_FILES = [...ENSEMBLE_FILES, ...SETTINGS_FILES];
const ON_OFF = ["on", "off"];
const PROFILES = ["full", "light", "off"];
// A project switch file as the hooks read it, through the file system: a link is followed, and the file system's own
// case rule applies. `{ v }`, `{}` when it is missing, else `{ problem }`; a parse error, which quotes the source, is
// never shown.
const readSwitchFile = (root, f) => inspectEnsembleFile(join(root, f), SETTINGS_FILES.includes(f) ? 1024 * 1024 : 65536);
// Whether a project file may be what switched a part off: when the variable is set, only a project settings file's `env`
// setting it off; else a project ensemble file that sets the key.
function offByProject(envName, modes, fallback, fileValue) {
  if (pick([process.env[envName]], fallback, modes) !== undefined) {
    const root = resolveProjectRoot({ cwd: process.cwd() });
    return Boolean(root) && SETTINGS_FILES.some((f) => pick([readSwitchFile(root, f).v?.env?.[envName]], fallback, modes) === "off");
  }
  return ensembleFileStates().some((f) => f.project && f.v && pick([fileValue(f.v)], fallback, modes) !== undefined);
}
// The profile comes from ENSEMBLE_PROFILE, the project's files or the /config option's variable (profileSetting()).
const weakenOffByProject = () =>
  onOff(process.env.ENSEMBLE_DOD_TEST_WEAKEN) === false
    ? offByProject("ENSEMBLE_DOD_TEST_WEAKEN", ON_OFF, "on", () => undefined)
    : offByProject("ENSEMBLE_PROFILE", PROFILES, "light", (v) => v.profile) || offByProject("CLAUDE_PLUGIN_OPTION_PROFILE", PROFILES, "light", () => undefined);
// SCAN: the test-weaken scan runs, the switch comparison at least. FULL: all of it. A check switched off by the user
// stays off, whatever holds the gate off.
const SCAN = (WEAKEN_ON || weakenOffByProject()) && (mode !== "off" || offByProject("ENSEMBLE_DOD_GATE", ["on", "off", "quiet"], "on", (v) => v.hooks?.["dod-gate"]));
const FULL = mode !== "off" && WEAKEN_ON;
if (mode === "off" && !SCAN) await exitDrained();

// The switches of one project file, by the key a finding names: `[mode, default]`, the mode undefined when the file does
// not set it (or sets no valid mode). Only a lower strictness (STRICT) is a finding; nothing else in the file is.
const STRICT = { off: 0, quiet: 1, on: 1, warn: 1, light: 1, all: 2, deny: 2, full: 2 };
function switchesOf(v, settings) {
  const profileOn = profileSetting() === "off" ? "off" : "on";
  const hooks = {
    "secret-guard": [ON_OFF, "on"],
    "model-guard": [["deny", "warn", "off"], "warn"],
    "dod-gate": [["on", "off", "quiet"], "on"],
    "memory-capture": [ON_OFF, "on"],
    "method-sync-check": [ON_OFF, "on"],
    "bmad-skill-residue": [ON_OFF, "on"],
    "format-on-edit": [ON_OFF, "on"],
    "subagent-brief": [ON_OFF, "on"],
    "playbook-hints": [ON_OFF, profileOn],
    "memory-lint": [ON_OFF, fullProfileDefault()],
    "refs-check": [ON_OFF, fullProfileDefault()],
  };
  const out = new Map();
  const put = (key, value, modes, def) => out.set(key, [pick([value], def, modes), def]);
  for (const [hook, [modes, def]] of Object.entries(hooks)) {
    const name = `ENSEMBLE_${hook.toUpperCase().replace(/-/g, "_")}`;
    if (settings) put(`env.${name}`, v.env?.[name], modes, def);
    else put(`hooks.${hook}`, v.hooks?.[hook], modes, def);
  }
  // command-check by its two parts, its old names read as aliases (commandCheckFrom()): a move to the new name is none.
  const c = settings ? commandCheckFrom(v.env ?? {}, []) : commandCheckFrom({}, [{ v }]);
  const cc = settings ? "env.ENSEMBLE_COMMAND_CHECK" : "hooks.command-check";
  out.set(cc, [c.contract ? "on" : "off", "on"]);
  out.set(`${cc} (review reminder)`, [c.reminder ? "on" : "off", "off"]);
  if (!settings) put("profile", v.profile, PROFILES, "light");
  else {
    put("env.ENSEMBLE_DOD_TEST_WEAKEN", v.env?.ENSEMBLE_DOD_TEST_WEAKEN, ON_OFF, profileOn);
    put("env.ENSEMBLE_PROFILE", v.env?.ENSEMBLE_PROFILE, PROFILES, "light");
    put("env.CLAUDE_PLUGIN_OPTION_PROFILE", v.env?.CLAUDE_PLUGIN_OPTION_PROFILE, PROFILES, "light");
    out.set("disableAllHooks", [v.disableAllHooks === true ? "off" : undefined, "on"]);
    for (const [k, on] of Object.entries(v.enabledPlugins ?? {})) if (/^ensemble@[\w.-]+$/.test(k)) out.set(`enabledPlugins.${k}`, [on === false ? "off" : undefined, "on"]);
  }
  return out;
}

// The switch files' modes, for the turn's record: per file only the keys it sets, at their modes, never another value.
// A settings file that cannot be read is "unreadable"; an ensemble file that cannot be read counts as none, as the hooks
// count it.
const modesIn = (v, f) => Object.fromEntries([...switchesOf(v ?? {}, SETTINGS_FILES.includes(f))].filter(([, [m]]) => m).map(([k, [m]]) => [k, m]));
const modesOf = (root) =>
  Object.fromEntries(
    SWITCH_FILES.map((f) => {
      const r = readSwitchFile(root, f);
      if (r.problem && SETTINGS_FILES.includes(f)) return [f, "unreadable"];
      return [f, modesIn(r.v, f)];
    }),
  );

// Real test-file conventions only (NOT a bare *test*/*spec* substring — that false-fired on app paths such as a
// [testId] route param). .test./.spec./_test. names (Go's _test.go too), C#'s and Swift's *Tests and *Test names (a
// name rule: a Tests/ folder would take every language's files there), and test(s)/__tests__ dirs, at any depth. A Rust unit test inside src/ is in no test file.
const TEST_PATH_RE = /(?:\.test\.|\.spec\.|_test\.)[^/]*$|\.(?:test|spec)$|Tests?\.(?:cs|swift)$|(?:^|\/)(?:__tests__|tests?)\//;
// An assertion line: assert…/expect… (Swift Testing's #expect( too), Assert., Go's t.Error*/t.Fatal*/t.Fail*,
// testify's require.<Capital>…( (not JavaScript's require( or require.resolve(), XCTest's XCTAssert…( and XCTFail(,
// and Swift Testing's #require(.
const ASSERT_RE = /\b(?:assert|expect)(?:[A-Z_]\w*)?\b|\bAssert\.|\bt\.(?:Errorf?|Fatalf?)\(|\bt\.Fail(?:Now)?\(\)|\brequire\.[A-Z]\w*\(|\bXCT(?:Assert\w*|Fail)\(|#require\(/;
// A rename takes a test file out of the runner's sight when its new path is no test file, or when its new name is the
// old one plus a suffix that starts with neither a letter nor a digit (`a.test.js.bak`, `a.test.js.disabled`), which
// the test paths still match. An extension change (`a.test.js` to `a.test.ts` or `a.test.jsx`) is a migration.
function movesOut(from, to) {
  const a = from.slice(from.lastIndexOf("/") + 1);
  const b = to.slice(to.lastIndexOf("/") + 1);
  return !TEST_PATH_RE.test(to) || (b.startsWith(a) && /^[^\p{L}\p{N}]/u.test(b.slice(a.length)));
}

// The state the last green run saw. A second edit to a file that is already modified changes neither `git status`
// nor HEAD, so the key hashes the diff's content, a submodule's own changes included; untracked files count by name,
// size and time. A gitignored file does not count: a check that reads one is not re-run when only it changes.
// null (no git, not a repo, an error) means no skip.
function stateKey(dir, cfg) {
  try {
    const git = (...a) => spawnSync("git", a, { cwd: dir, timeout: 15000, maxBuffer: 256 * 1024 * 1024, env: shellEnv() });
    const head = git("rev-parse", "HEAD");
    const diff = git("diff", "HEAD", "--binary", "--submodule=diff");
    const others = git("ls-files", "--others", "--exclude-standard", "-z");
    if (head.status !== 0 || diff.status !== 0 || others.status !== 0) return null;
    const h = createHash("sha256").update(head.stdout).update(diff.stdout).update(JSON.stringify(cfg ?? {}));
    for (const f of others.stdout.toString("utf8").split("\0").filter(Boolean)) {
      let s = null;
      try {
        s = statSync(join(dir, f));
      } catch {
        /* gone since the listing */
      }
      h.update(`${f}\0${s ? `${s.size}\0${s.mtimeMs}` : "gone"}\0`);
    }
    return h.digest("hex");
  } catch {
    return null;
  }
}

const idOf = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);

// An untracked test file's id in the record's list: the worktree, its name from the top, its size and its time, as
// stateKey() counts them, and its ctime, which an edit that puts the time back (`touch -r`) still moves; null when it
// is gone. The ctime covers every edit, so the mtime adds nothing but the parallel with stateKey().
// shortcut: a metadata-only change (chmod, a new hard link) also moves the ctime, so the file's findings count as new
// unless the record kept their codes; hash the content if that ever blocks real work.
function fileId(cwd, top, f) {
  try {
    const s = statSync(join(top, f));
    return idOf(`${cwd}\0${f}\0${s.size}\0${s.mtimeMs}\0${s.ctimeMs}`);
  } catch {
    return null;
  }
}

// The ids of the untracked test files, named from the top as scanTree() names them, or null when git fails or runs
// past `until`.
function untrackedIds(cwd, until) {
  const git = (...a) => spawnSync("git", a, { cwd, encoding: "utf8", timeout: Math.max(1, until - Date.now()), maxBuffer: 64 * 1024 * 1024, env: shellEnv() });
  const top = git("rev-parse", "--show-toplevel");
  if (top.status !== 0) return null;
  const others = git("ls-files", "--others", "--exclude-standard", "--full-name", "-z");
  if (others.status !== 0) return null;
  return others.stdout.split("\0").filter((f) => TEST_PATH_RE.test(f)).map((f) => fileId(cwd, top.stdout.trim(), f)).filter(Boolean);
}

// A check's whole output, kept in the temp folder so the block can name it; null when it cannot be written (the block
// goes out anyway). The green stamp takes the same path. Written to a new file of its own (O_EXCL: no planted link, FIFO or other user's
// file is opened), for this user only, then renamed over the name: a rename replaces whatever was planted there without
// writing through it, and two gates at once each leave a whole file, the last one winning. When the rename is refused
// (a planted name in a sticky /tmp), the new file's own path comes back instead.
const outputFile = (cwd, name) => join(tmpdir(), `ensemble-dod-out-${idOf(cwd)}-${idOf(name)}.log`);
function saveOutput(file, text) {
  const part = `${file}.${randomBytes(6).toString("hex")}`;
  let fd;
  try {
    fd = openSync(part, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
    const st = fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1 || (typeof process.getuid === "function" && st.uid !== process.getuid())) return null;
    fchmodSync(fd, 0o600);
    writeFileSync(fd, text);
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  try {
    renameSync(part, file);
    return file;
  } catch {
    return part;
  }
}

// A stamp or a record, through saveOutput(). A refused rename leaves none: the gate removes the file it just created.
function stampAs(file, text) {
  const saved = saveOutput(file, text);
  if (saved && saved !== file) {
    try {
      unlinkSync(saved);
    } catch {
      /* the folder refuses the delete too: the file stays, and the caller's block still goes out */
    }
  }
}

// A stamp or a record of this gate's, or "". In a shared temp folder another user could plant the name as a symlink or
// a FIFO (which would hang a plain read): it is opened without following or blocking, and only a regular file of this
// user's is read. The flags are no-ops on Windows, whose temp folder is per user.
function readOwn(file) {
  let fd;
  try {
    fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const st = fstatSync(fd);
    return st.isFile() && (typeof process.getuid !== "function" || st.uid === process.getuid()) ? readFileSync(fd, "utf8") : "";
  } catch {
    return "";
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// The lines of a worktree file, or null: regular files only, 1 MiB at most (over it: a fixture or a dump, not a test
// someone wrote), no NUL. A symlink is never followed (lstat, then O_NOFOLLOW against a swap in between), and a FIFO or
// a device is opened without blocking and then skipped. `take(size)` may refuse a file (false comes back).
function linesOf(path, take = () => true) {
  let fd;
  try {
    if (!lstatSync(path).isFile()) return null;
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const st = fstatSync(fd);
    if (!st.isFile() || st.size > 1024 * 1024) return null;
    if (!take(st.size)) return false;
    const text = readFileSync(fd, "utf8");
    return text.includes("\0") ? null : text.split(/\r?\n/);
  } catch {
    return null; // gone since the listing
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// The lines that enclose line `at` by indentation, trimmed, from the nearest out to the first at the left margin: the
// test's declaration, with a block, describe or class around it. A line with no letter or digit (`{`, `) {`) is passed
// over, so neither a brace on a line of its own nor a split signature stands for the test. A line at the left margin
// has none.
function enclosing(lines, at) {
  const out = [];
  let ind = /^\s*/.exec(lines[at])[0].length;
  for (let j = at - 1; j >= 0 && ind > 0; j--) {
    const i = /^\s*/.exec(lines[j])[0].length;
    if (i < ind && /[\p{L}\p{N}]/u.test(lines[j])) {
      out.push(lines[j].trim());
      ind = i;
    }
  }
  return out;
}

// The test-weaken scan of the tree against `base`, all but the switch part (see the Stop below): `flag()` gets each
// finding. `ran`: the diff ran. `whole`: no git call failed, timed out or overflowed, and the untracked files' 16 MiB
// cap was not hit among the files read for findings; only a whole scan may say which findings were already there.
// `listed`: the record's ids of the untracked test files at the turn's start (fileId()), or null. A listed file that is
// unchanged is read after the others: at a stop (`flagListed` false) only to feed `added`, with no finding and no
// effect of the cap on `whole`; at the record, for the codes, again with no effect of the cap.
function scanTree(cwd, root, base, checks, left, flag, listed = null, flagListed = false) {
  let whole = true;
  // Past the deadline (the record's: the stop's left() never falls under 1 s) no git call starts and no loop goes on.
  const late = () => {
    if (left() > 1) return false;
    whole = false;
    return true;
  };
  const git = (dir, args, opts = {}) => {
    if (late()) return { status: null, stdout: "", error: true };
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8", timeout: left(), env: shellEnv(), ...opts });
    if (r.error) whole = false;
    return r;
  };
  // [file, text, at, lines] of every added line: `at` its index on the new side, `lines` that side's lines when they
  // are at hand (an untracked file); the trimmed texts of the deleted lines; the deleted assertions of test files.
  const adds = [];
  const deletedText = new Set();
  const deletedAsserts = [];
  // The prefixes are fixed: diff.noprefix or diff.mnemonicPrefix in the user's git config would hide every name.
  // core.quotePath=false: a non-ASCII name comes raw, as ls-files -z gives it, not in octal escapes.
  const d = git(cwd, ["-c", "core.quotePath=false", "diff", base, "-U0", "-M", "--no-color", "--no-ext-diff", "--src-prefix=a/", "--dst-prefix=b/"], { maxBuffer: 256 * 1024 * 1024 });
  if (d.status === 0 && d.stdout) {
    let file = "";
    let old = "";
    let from = "";
    let hunk = false;
    let at = 0;
    let was = 0;
    for (const line of d.stdout.split(/\r?\n/)) {
      if (late()) break;
      // `@@ -a,b +c,d @@`: the hunk's deleted lines start at line a of the base side, its added lines at line c of the
      // new side.
      const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
      if (line.startsWith("diff --git ")) [hunk, from, old] = [false, "", ""];
      else if (!hunk) {
        // A rename has no content lines: `rename from <old>`, then `rename to <new>`.
        const r = /^rename (from|to) "?(.*?)"?$/.exec(line);
        if (r?.[1] === "from") from = r[2];
        else if (r && TEST_PATH_RE.test(from) && movesOut(from, r[2])) flag(from, "moves out of the test paths to", r[2], `\`${r[2]}\``);
        // `--- a/<old>` then `+++ b/<new>` (or /dev/null for a deleted file, which keeps the old name). git ends the line
        // with a tab when the name holds a space; the `rename` lines above have none.
        const m = /^(---|\+\+\+) "?[ab]\/(.*?)"?\t?$/.exec(line);
        if (m) file = m[2];
        if (m?.[1] === "---") old = m[2];
        hunk = Boolean(h);
      }
      if (h) [was, at] = [Number(h[1]) - 1, Number(h[2]) - 1];
      else if (!hunk) continue;
      else if (line[0] === "+") adds.push([file, line.slice(1), at++, null]);
      else if (line[0] === "-") {
        const text = line.slice(1).trim();
        deletedText.add(text);
        if (TEST_PATH_RE.test(file) && ASSERT_RE.test(text)) deletedAsserts.push([file, text, old, was]);
        was++;
      }
    }
  }
  let top = null; // the diff's names start at the worktree's top, which a nested project's folder is not
  const topDir = () => (top ??= git(cwd, ["rev-parse", "--show-toplevel"]).stdout?.trim() || cwd);
  // Named from the top as the diff names them, so a code holds when the file is staged.
  const others = git(cwd, ["ls-files", "--others", "--exclude-standard", "--full-name", "-z"], { maxBuffer: 64 * 1024 * 1024 });
  const seen = new Set(); // the lines of the unchanged listed files, read at a stop for `added` only
  if (others.status === 0) {
    // Read as linesOf() reads, 16 MiB in all.
    let budget = 16 * 1024 * 1024;
    const take = (size) => {
      if (size > budget) return false;
      budget -= size;
      return true;
    };
    const names = others.stdout.split("\0").filter((f) => TEST_PATH_RE.test(f));
    const unchanged = new Set(listed ? names.filter((f) => listed.has(fileId(cwd, topDir(), f))) : []);
    for (const f of names) {
      if (unchanged.has(f)) continue;
      if (late()) break;
      const lines = linesOf(join(topDir(), f), take);
      if (lines === false) {
        whole = false;
        break; // the total cap: the files left are not read
      }
      lines?.forEach((line, i) => adds.push([f, line, i, lines]));
    }
    for (const f of unchanged) {
      if (late()) break;
      const lines = linesOf(join(topDir(), f), take);
      if (lines === false) break; // the cap among unchanged files: the files left are not read, the scan stays whole
      if (flagListed) lines?.forEach((line, i) => adds.push([f, line, i, lines]));
      else lines?.forEach((line) => seen.add(line.trim()));
    }
  }
  const added = new Set(seen);
  for (const [, text] of adds) added.add(text.trim());
  // A marker's code also names the test it marks, from the worktree's file (no line numbers: the code holds when lines
  // shift, when the change is committed, and in the next turn). A marker on a line of its own (an attribute, a
  // decorator, a comment) adds the lines below it down to the first that is none (four at most): the test's
  // declaration, or the line a suppression applies to. An in-body skip (`t.Skip(…)`, node:test's `t.skip(…)`) adds the
  // lines that enclose it (enclosing()): its test's declaration. A marker such as `it.skip("name", …)` names
  // its test. A file over linesOf()'s 1 MiB gives no context: its code is the file, the kind and the line.
  let held = [null, null]; // one tracked file's lines at a time: the memory is one file's, however many the diff holds
  const around = (file, text, at, lines) => {
    if (!lines) {
      if (held[0] !== file) held = [file, linesOf(join(topDir(), file))];
      lines = held[1];
    }
    if (!lines || lines[at] !== text) return "";
    const near = [];
    if (/^(?:@|#|\[|\/\/|\/\*)/.test(text.trim())) {
      for (let j = at + 1; j < lines.length && near.length < 4; j++) {
        const t = lines[j].trim();
        if (!t) continue;
        near.push(t);
        if (!/^(?:@|#\[|\[)/.test(t)) break;
      }
    } else if (/\bt\.(?:skip|only|Skip(?:f|Now)?)\(/.test(text)) near.push(...enclosing(lines, at));
    return near.join("\0");
  };
  for (const [file, text, at, lines] of adds) {
    if (late()) break;
    const m =(!file.endsWith(".md") && /@ts-ignore|@ts-nocheck|eslint-disable|#\s*type:\s*ignore/.exec(text)) ||
      (TEST_PATH_RE.test(file) && !file.endsWith(".md") &&
        // fit( and fdescribe( only in Jasmine's form, a name in quotes: not model.fit(X, y) or def fit(self, X).
        // Then Go's t.Skip( / t.Skipf( / t.SkipNow(), Rust's #[ignore], C#'s [Ignore], [Fact(Skip= and [Theory(Skip=.
        /\b(?:it|test|describe|context|suite|t)\.(?:skip|only)(?:\.each)?\(|\b(?:it|test|describe|suite)\.skipIf\(|\bx(?:it|describe|test)\(|(?<![.\w])f(?:it|describe)\(\s*["'`]|@Ignore\b|@Disabled\b|@pytest\.mark\.skip|\bt\.Skip(?:f|Now)?\(|#\[ignore\s*(?:=[^\]]*)?\]|\[Ignore\s*[\](]|\[(?:Fact|Theory)\(\s*Skip\s*=/.exec(text));
    if (m && !deletedText.has(text.trim())) flag(file, "adds", `${text.trim()}\0${around(file, text, at, lines)}`, `\`${m[0]}\``);
  }
  // A deleted assertion's code names its test too: the lines that enclose it in the base's version of the file (one
  // file at a time, 1 MiB at most; a larger or unreadable one gives the file, the kind and the line). Lines repeat
  // across tests (`t.Fatal(err)`, `require.NoError(t, err)`), so an acknowledgement covers only its own test.
  let based = [null, null];
  for (const [f, text, path, at] of deletedAsserts) {
    if (late()) break;
    if (added.has(text)) continue;
    if (based[0] !== path) {
      const b = git(cwd, ["cat-file", "blob", `${base}:${path}`], { maxBuffer: 1024 * 1024 });
      based = [path, b.status === 0 && !b.stdout.includes("\0") ? b.stdout.split(/\r?\n/) : null];
    }
    const lines = based[1];
    flag(f, "removes or changes", `${text}\0${lines?.[at]?.trim() === text ? enclosing(lines, at).join("\0") : ""}`, `\`${text.slice(0, 60)}\``);
  }
  const was = git(root, ["show", `${base}:./.claude/commands.json`]);
  let old = null;
  try {
    old = was.status === 0 ? JSON.parse(was.stdout).checks : null;
  } catch {
    /* no readable commands.json at the base */
  }
  const now = checks && typeof checks === "object" ? checks : {};
  if (old && typeof old === "object") {
    // A change's code holds the new value too: a later change of an acknowledged check blocks again.
    for (const [name, v] of Object.entries(old)) {
      const kept = Object.hasOwn(now, name);
      if (JSON.stringify(now[name]) !== JSON.stringify(v)) flag(".claude/commands.json", kept ? "changes" : "removes", kept ? `${name}\0${JSON.stringify(now[name])}` : name, `the check \`${name}\``);
    }
  }
  return { ran: d.status === 0, whole: whole && d.status === 0 && others.status === 0 };
}

// A finding's code as the record keeps it: hashed with the worktree, so a record read in another worktree lets nothing
// through.
const keptCode = (cwd, code) => idOf(`${cwd}\0${code}`).slice(0, 8);
const codeOf = (file, kind, text) => idOf(`${file}\0${kind}\0${text}`).slice(0, 8);
// The record scan's own deadline, inside the 10 s hooks.json timeout of UserPromptSubmit and SubagentStart.
const RECORD_SCAN_MS = Math.min(Number(process.env.ENSEMBLE_DOD_RECORD_MS) || 6000, 6000);

const payload = await readPayload();

const event = payload?.hook_event_name;
const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
// The test-weaken check's base, the commit the work started from: HEAD at the turn's first prompt (UserPromptSubmit),
// per session and worktree, or at a sub-agent's start (SubagentStart), per agent; read at the matching stop. A prompt
// also comes in the middle of a turn (a queued message, a background agent's report), so a record holding a sha is
// kept; only a stop whose test-weaken scan found nothing unacknowledged clears it. With no id there is no record:
// id-less records would share one name. The record's second line holds the switch files' modes then (modesOf()); its
// third, the codes of the findings already there (keptCode(), one per finding, repeats kept), taken only when the record
// is created, for a sub-agent's or the turn's first one (turnFile()), and only from a whole scan: the matching stop
// does not block on them. A missing, empty or cut third line means none are known. The fourth, written for the same
// first record before its scan, lists the untracked test files' ids (fileId()): at the stop an unchanged one raises no
// finding. A missing, cut or garbled fourth line lists none.
const baseFile = (cwd) => {
  const sub = event === "SubagentStart" || event === "SubagentStop";
  const id = sub ? payload?.agent_id : payload?.session_id;
  return typeof id === "string" && id ? join(tmpdir(), `ensemble-dod-base-${idOf(sub ? `agent\0${id}` : `session\0${id}\0${cwd}`)}`) : null;
};
// The session's turn marker, by session id alone: made at the turn's first prompt (an unborn HEAD included), removed
// only at a main stop that ends the turn after a whole, clean scan. A record made while it is there comes later in the
// turn (a message in another worktree, or after the repository's first commit, made in the turn) and keeps no codes: the turn's own change
// would count as already there. A name that is there but not this gate's counts as there.
const turnFile = () => (typeof payload?.session_id === "string" && payload.session_id ? join(tmpdir(), `ensemble-dod-turn-${idOf(`turn\0${payload.session_id}`)}`) : null);
// A code list as a record or a trace holds it, or null when it is missing, cut or garbled.
const codesIn = (line) => {
  try {
    const a = line ? JSON.parse(line) : null;
    return Array.isArray(a) && a.every((c) => typeof c === "string" && /^[0-9a-f]{8}$/.test(c)) ? a : null;
  } catch {
    return null;
  }
};
// The trace of a test-weaken block in a turn that began with no prompt (such as a `!` command): no record, no marker.
// Its second line holds the codes of the findings then. The continuation's stop leaves the marker off, and the next
// prompt's record keeps only these codes, those still there: the same findings do not block for good, and one made
// after the block still does. The next prompt removes it, and so does the next turn's Stop (not a StopFailure: what an API error
// cut off was never named).
const TRACE = "no prompt";
const traceFile = () => (typeof payload?.session_id === "string" && payload.session_id ? join(tmpdir(), `ensemble-dod-noprompt-${idOf(`noprompt\0${payload.session_id}`)}`) : null);
const readTrace = () => {
  const [word, codes] = readOwn(traceFile()).split("\n");
  return word === TRACE ? codesIn(codes) : null;
};
const dropTrace = () => {
  try {
    unlinkSync(traceFile());
  } catch {
    /* none there */
  }
};
const exists = (f) => {
  try {
    lstatSync(f);
    return true;
  } catch {
    return false;
  }
};
if (event === "UserPromptSubmit" || event === "SubagentStart") {
  // Fast and fail-silent: it never blocks the prompt or the start, and prints nothing.
  if (SCAN) try {
    // A sub-agent's record is made at its own start: always its first.
    let first = true;
    let traced = null;
    if (event === "UserPromptSubmit") {
      const t = turnFile();
      first = Boolean(t) && !exists(t);
      if (first) stampAs(t, "turn");
      traced = readTrace();
      dropTrace();
    }
    const root = resolveProjectRoot({ cwd: payload?.cwd, metaUrl: import.meta.url });
    const cwd = root && resolveWorkTree({ cwd: payload?.cwd, root });
    const file = cwd && baseFile(cwd);
    // A planted, empty or garbled record counts as none.
    if (file && !SHA.test(readOwn(file).split("\n")[0].trim())) {
      const head = spawnSync("git", ["rev-parse", "--verify", "--quiet", "HEAD"], { cwd, encoding: "utf8", timeout: 3000, env: shellEnv() });
      const sha = head.status === 0 ? head.stdout.trim() : "";
      if (SHA.test(sha)) {
        // The base first, then the list of untracked test files: a scan cut by the harness's timeout loses only the
        // third line.
        const rec = `${sha}\n${JSON.stringify(modesOf(root))}`;
        stampAs(file, rec);
        if (FULL && first) {
          // A cut scan leaves the trace's codes as they are.
          if (traced) stampAs(file, `${rec}\n${JSON.stringify(traced)}`);
          const deadline = Date.now() + RECORD_SCAN_MS;
          // The list's git calls get 2 s of their own, so a short scan deadline still leaves the list; at the default
          // deadline those 2 s count against the scan's 6, inside the 10 s timeout.
          const ids = untrackedIds(cwd, Date.now() + 2000);
          const list = ids ? `\n${JSON.stringify(ids)}` : "";
          if (ids && !traced) stampAs(file, `${rec}\n${list}`);
          const codes = [];
          const cfg = readCommands({ root });
          const { whole } = scanTree(cwd, root, sha, cfg && cfg.checks ? cfg.checks : {}, () => Math.max(1, deadline - Date.now()), (f, kind, text) => codes.push(keptCode(cwd, codeOf(f, kind, text))), new Set(ids ?? []), true);
          if (whole) {
            // After a trace, only what its block named and is still there passes, by count. The list of untracked files
            // would let a finding made after the block pass, so it goes in only when there is none.
            const named = [...(traced ?? [])];
            const kept = traced ? codes.filter((c) => named.includes(c) && named.splice(named.indexOf(c), 1)) : codes;
            stampAs(file, `${rec}\n${JSON.stringify(kept)}${kept.length === codes.length ? list : ""}`);
          }
        }
      }
    }
  } catch {
    /* no record: the stop measures from HEAD */
  }
  process.exit(0);
}
// StopFailure ends a turn on an API error in place of Stop: only the test-weaken scan runs, to clear a clean record,
// and its output would be ignored, so it prints nothing.
const failed = event === "StopFailure";
if (event !== "Stop" && event !== "SubagentStop" && !failed) process.exit(0);
// A StopFailure inside a sub-agent carries the main session's id: its clean scan would clear the main turn's record.
if (failed && payload?.agent_id) process.exit(0);
// Already continuing because of a previous block → fire once, don't loop (the harness also caps this). It runs no
// scan, so the record stays. When another Stop hook blocked after this gate's clean stop, the turn goes on and the
// marker is gone: put it back, so the next record keeps no codes and the continuation's change is not taken as
// already there. Not after this gate's own block in a turn that began with no prompt (traceFile()).
if (payload?.stop_hook_active) {
  const t = event === "Stop" && SCAN ? turnFile() : null;
  if (t && !exists(t) && !readTrace()) {
    try {
      stampAs(t, "turn");
    } catch {
      /* fail-silent */
    }
  }
  process.exit(0);
}
if (event === "Stop") dropTrace();

// The contract comes from the project root; the checks run in the checkout the session works in — the root,
// whatever subdirectory it has moved into, or the agent worktree it has moved to.
const root = resolveProjectRoot({ cwd: payload?.cwd, metaUrl: import.meta.url });
if (!root) process.exit(0);

try {
  const cfg = readCommands({ root });
  const checks = cfg && cfg.checks ? cfg.checks : {};
  // A list, a plain-words string or a script (_resolve.mjs commandForm); anything else is ignored.
  const entries = failed || mode === "off" ? [] : Object.entries(checks).map(([name, v]) => [name, v, commandForm(v)]).filter(([, , form]) => form);
  // Nothing to run and no test-weaken check: done before the work tree's git calls.
  if (!entries.length && !SCAN) process.exit(0);
  const cwd = resolveWorkTree({ cwd: payload?.cwd, root });
  const stamp = join(tmpdir(), `ensemble-dod-green-${idOf(cwd)}`);
  const recordFile = SCAN ? baseFile(cwd) : null;
  const [recordedLine = "", savedModes = "", savedCodes, savedIds] = (recordFile ? readOwn(recordFile) : "").split("\n");
  const recorded = recordedLine.trim();
  const key = entries.length ? stateKey(cwd, checks) : null;
  const lastGreen = readOwn(stamp);
  // Nothing the checks see changed since their last green run: they are skipped. So are they at a sub-agent's stop on
  // the tree the gate last saw red: the block would only repeat. The main thread's Stop runs red checks again.
  const sameState = Boolean(key) && (lastGreen === key || (event === "SubagentStop" && lastGreen === `red ${key}`));

  const failures = [];
  const passed = [];
  const skipped = [];
  const notRun = [];
  for (const [name, cmd, form] of sameState ? [] : entries) {
    const shown = typeof cmd === "string" ? cmd : JSON.stringify(cmd);
    const limit = Math.min(PER_CHECK_MS, BUDGET_MS - (Date.now() - started));
    if (limit < 1000) {
      notRun.push(`\`${name}\``);
      continue;
    }
    let res;
    try {
      // Only the output's head and tail are reported; the default 1 MiB buffer would kill a verbose suite (ENOBUFS).
      // SIGKILL: a check that ignores SIGTERM would run past the budget, into the harness's cancel.
      res = runCommand(form, { cwd, timeout: limit, maxBuffer: 64 * 1024 * 1024, killSignal: "SIGKILL" });
    } catch {
      continue; // a check we can't even spawn → don't block on it
    }
    if (res.skipped) {
      skipped.push(`\`${name}\``);
      continue;
    }
    // spawnSync reports a program that never started (ENOENT, EACCES, EINVAL) as res.error with no pid, not a throw.
    // A shell that never started is the machine's problem: no block. A check's own program that never started fails
    // the check, as sh's exit 127 does for the same program in a script. A check that started and then timed out or
    // overflowed still blocks.
    if (res.error && !res.pid) {
      if (!res.shell) failures.push(`✗ ${name} (\`${shown}\`) could not start: ${res.error.code || res.error.message}`);
      continue;
    }
    // A timed-out check fails whatever its status: one that traps the signal can still end with 0.
    const timedOut = res.error?.code === "ETIMEDOUT";
    if (res.status !== 0 || timedOut) {
      const all = (res.stdout || "") + (res.stderr || "");
      const out = all.trim();
      const cut = out.length - PER_CHECK_OUT;
      const excerpt = cut > 0 ? `${out.slice(0, PER_CHECK_OUT / 2)}\n[… ${cut} characters cut …]\n${out.slice(-PER_CHECK_OUT / 2)}` : out;
      // The file goes on the first line, which the list after a cut reason repeats.
      const saved = out ? saveOutput(outputFile(cwd, name), all) : null;
      const how = timedOut ? `timed out after ${Math.round(limit / 1000)} s` : `exited ${res.status}`;
      failures.push(`✗ ${name} (\`${shown}\`) ${how}${saved ? ` (full output: ${saved})` : ""}:\n${excerpt}`);
    } else {
      passed.push(name);
      // A pass empties the check's last failure: no stale output, or a secret it printed, stays behind.
      try {
        lstatSync(outputFile(cwd, name));
        saveOutput(outputFile(cwd, name), "");
      } catch {
        /* no file from an earlier failure */
      }
    }
  }
  if (notRun.length) {
    failures.push(
      `✗ the gate's time budget (${Math.round(BUDGET_MS / 1000)} s) ran out before ${notRun.join(", ")} could run: ` +
        "run them yourself before you call this done, or make the checks faster.",
    );
  }
  const note = skipped.length && firstInSession("noshell-checks", payload?.session_id) ? noShellNote(`the check${skipped.length > 1 ? "s" : ""} ${skipped.join(", ")}`) : "";

  // The git calls after the checks get what is left of the time budget, at least 1 s and at most 15 s each, so a
  // hanging git can neither carry the gate past the harness's timeout nor hold the stop for the whole budget. Near the
  // end of the budget a slow git call can time out, and the check it feeds is then skipped without a word.
  const left = () => Math.min(15000, Math.max(1000, BUDGET_MS - (Date.now() - started)));

  // Test-weaken check (WEAKEN_ON above). It reads the lines the diff against the base adds and deletes, and the lines
  // of untracked test files as added: a new skip or focus in a test file, a new lint or type suppression in any file
  // but .md, an assertion removed or changed in a test file and not added back anywhere, a rename that moves a test
  // file out of the test paths (movesOut()), a `checks` entry removed or changed against the base, and a project file's
  // ensemble switch turned off or weaker (switchesOf()); with the gate or the check off (SCAN without FULL), only that
  // last part runs. An added line whose trimmed text was also deleted (a move, a re-indent, a rename, a
  // plain `mv`) never fires. The base is the recorded commit when it is an ancestor of HEAD in this worktree, so a
  // commit inside the turn is still seen (a pull or a merge inside the turn counts too), or when it has the same first
  // parent as HEAD and no branch holds it any more (an amend, or `reset --soft` and a new commit): the diff then
  // measures the tree change. Otherwise (another worktree, a switch to a sibling branch, a rebase, a squash, an amend
  // of a root commit or one followed by another commit, no record) it is HEAD.
  let weaken = "";
  let offLine;
  let scanned = false;
  let whole = false; // scanTree()'s; the record's clear below reads it

  if (SCAN) try {
    // Each finding gets a code, a hash of its file, its kind and its text; an acknowledged code no longer blocks.
    const found = [];
    const flag = (file, kind, text, shown) => found.push({ code: codeOf(file, kind, text), says: `${file} ${kind} ${shown}` });
    let base = "HEAD";
    if (SHA.test(recorded)) {
      if (spawnSync("git", ["merge-base", "--is-ancestor", recorded, "HEAD"], { cwd, timeout: left(), env: shellEnv() }).status === 0) base = recorded;
      else {
        const p = spawnSync("git", ["rev-parse", `${recorded}^`, "HEAD^"], { cwd, encoding: "utf8", timeout: left(), env: shellEnv() });
        const [a, b] = p.status === 0 ? p.stdout.split("\n") : [];
        // An amended commit is left on no branch; a branch that still holds it is a switch to a sibling branch.
        if (SHA.test(a ?? "") && a === b) {
          const held = spawnSync("git", ["for-each-ref", "--count=1", "--contains", recorded, "refs/heads/"], { cwd, encoding: "utf8", timeout: left(), env: shellEnv() });
          if (held.status === 0 && !held.stdout.trim()) base = recorded;
        }
      }
    }
    // The untracked test files listed at the turn's start; a list that is missing, cut or garbled lists none.
    let listed = null;
    try {
      const a = savedIds ? JSON.parse(savedIds) : null;
      if (Array.isArray(a) && a.every((c) => typeof c === "string" && /^[0-9a-f]{16}$/.test(c))) listed = new Set(a);
    } catch {
      /* cut or garbled: none listed */
    }
    if (FULL) ({ ran: scanned, whole } = scanTree(cwd, root, base, checks, left, flag, listed));
    else [scanned, whole] = [true, true];
    // The project's switch files now against the modes the turn's record holds, both read as the hooks read them (no git
    // name, index flag or ignore rule decides what is seen). The finding names the file and the key, never a value. A
    // code holds the new mode: a later, weaker change of an acknowledged key blocks again. A key unset on either side
    // stands at its default now. A settings file that can no longer be read is a finding of its own.
    let saved = null;
    try {
      saved = savedModes ? JSON.parse(savedModes) : null;
    } catch {
      /* a garbled record: the fallback below */
    }
    // No usable record (no session id, a stop in another worktree than the prompt's, no commit yet, a record emptied,
    // moved or cut to its first line): the files git names as changed against HEAD, or untracked, stand at HEAD's
    // version (none when HEAD lacks them); every other file at its modes now. An ignored file is not seen there.
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
      saved = modesOf(root);
      const named = (...a) => {
        const r = spawnSync("git", [...a, "-z", "--", ...SWITCH_FILES], { cwd: root, encoding: "utf8", timeout: left(), env: shellEnv() });
        return r.status === 0 ? r.stdout.split("\0").filter(Boolean) : [];
      };
      for (const f of new Set([...named("diff", "--name-only", "--relative", "--no-renames", "HEAD"), ...named("ls-files", "--others", "--exclude-standard")])) {
        if (!SWITCH_FILES.includes(f)) continue;
        const at = spawnSync("git", ["show", `HEAD:./${f}`], { cwd: root, encoding: "utf8", timeout: left(), maxBuffer: 1024 * 1024, env: shellEnv() });
        if (at.error) continue;
        let v = {};
        try {
          v = at.status === 0 ? JSON.parse(at.stdout) : {};
        } catch {
          /* unreadable at HEAD: its switches are unknown, so none count as lowered */
          continue;
        }
        saved[f] = modesIn(v && typeof v === "object" ? v : {}, f);
      }
    }
    for (const f of SWITCH_FILES) {
      const settings = SETTINGS_FILES.includes(f);
      const r = readSwitchFile(root, f);
      if (r.problem && settings) {
        if (saved[f] !== "unreadable") flag(f, "can no longer be read", "", "(its switches are unknown)");
        continue;
      }
      const was = saved[f] && typeof saved[f] === "object" ? saved[f] : {};
      for (const [key, [m, def]] of switchesOf(r.v ?? {}, settings)) {
        const now = m ?? def;
        const before = Object.hasOwn(STRICT, was[key] ?? "") ? was[key] : def;
        if (STRICT[now] < STRICT[before]) flag(f, "weakens the switch", `${key}\0${now}`, `\`${key}\``);
      }
    }
    // The acknowledgements live in this repository's own git config (.git/config): one command, no shell redirection,
    // the same on Windows, and no other repository sees them. Only the unacknowledged findings block.
    const acks = spawnSync("git", ["config", "--local", "--get-all", "ensemble.weakenAck"], { cwd, encoding: "utf8", timeout: left(), env: shellEnv() });
    const acked = new Set(acks.status === 0 ? acks.stdout.split(/\s+/) : []);
    // The findings already there when the record was made pass, by count: one more of the same code blocks. A list that
    // is missing, cut or garbled passes none, as with no record.
    const known = codesIn(savedCodes);
    const already = new Map();
    for (const c of known ?? []) already.set(c, (already.get(c) ?? 0) + 1);
    const fresh = found.filter((f) => {
      if (acked.has(f.code)) return false;
      const k = keptCode(cwd, f.code);
      const n = already.get(k);
      if (n) already.set(k, n - 1);
      return !n;
    });
    // One finding per code: the same line deleted twice in one test is listed, counted and printed once.
    const open =[...new Map(fresh.map((f) => [f.code, f])).values()];
    if (open.length) {
      // The worktree's path goes into the command only when each of its characters is plain text inside double quotes
      // in bash, zsh, Git Bash and PowerShell: letters, digits and combining marks (macOS can hand back an accented
      // name decomposed) of any script, space, and `._-/:~+@,=`, which none of them expands or reads as a quote, and
      // `\` on Windows only (a separator there). Else the path is named as plain text. A blocklist missed PowerShell,
      // which reads U+201C, U+201D and U+201E (typographic double quotes) as `"`.
      const quotable = (process.platform === "win32" ? /^[\p{L}\p{M}\p{N} ._\-/:~+@,=\\]*$/u : /^[\p{L}\p{M}\p{N} ._\-/:~+@,=]*$/u).test(cwd);
      const set = `config --local --add ensemble.weakenAck "${open.map((f) => f.code).join(" ")}"`;
      const ack = quotable ? `with one command: git -C "${cwd}" ${set}. ` : `with one command, run in the worktree: git ${set}. The worktree's path: ${cwd.replace(/[\x00-\x1f\x7f]/g, "?")}. `;
      // A turn that began with no prompt: neither a record nor the turn's marker. Only a trace that was written counts:
      // in a temp folder that takes no file, every turn looks like this.
      const t = event === "Stop" && FULL && !SHA.test(recorded) ? turnFile() : null;
      if (t && !exists(t)) stampAs(traceFile(), `${TRACE}\n${JSON.stringify(found.map((f) => keptCode(cwd, f.code)))}`);
      const noPrompt = Boolean(t) && !exists(t) && Boolean(readTrace());
      weaken =
        `⚠ the change weakens the tests, the checks or an ensemble switch (the test-weaken check, ENSEMBLE_DOD_TEST_WEAKEN): ` +
        `${open.slice(0, 6).map((f) => `${f.code} ${f.says}`).join("; ")}${open.length > 6 ? `; and ${open.length - 6} more` : ""}. ` +
        // A record with no code list while the gate and the check are on: the findings already there were not told apart.
        // With either off through a project file the record never holds codes, and the sentence would say nothing.
        (noPrompt || (FULL && SHA.test(recorded) && !known) ? "The state at the turn's start was not recorded, so these findings can include ones from before the turn. " : "") +
        `Undo it if this turn made it, or tell the user why it is right (or that it was there before the turn) and then acknowledge ${open.length > 1 ? `all ${open.length} findings${open.length > 6 ? ", those not shown included," : ""}` : "it"} ` +
        ack +
        "If the permission mode denies you the command, the user runs it with a leading `!`. " +
        (noPrompt
          ? "This turn began without a prompt (such as a `!` command), so tell the user now: once the user's next prompt in this worktree records them, these findings count as already there and do not block."
          : "Until then it blocks again at each turn end, committed or not.");
      // With the gate or the check off through a project file, that file's off line would change nothing: the user gets
      // the acknowledgement, or the variable from outside the project.
      if (!FULL) offLine = `a project file that switches dod-gate or its test-weaken check off does not silence this finding. To let it pass, acknowledge it ${ack}Or set ENSEMBLE_DOD_GATE=off in the shell or in the "env" of ~/.claude/settings.json, while no project settings file sets that variable`;
    }
  } catch {
    /* no git / not a repo → skip the test-weaken check */
  }

  // The stamp is about the checks only.
  if (key && !sameState && (failures.length || !skipped.length)) {
    try {
      // A new file renamed over the name, never a write through a planted link.
      stampAs(stamp, failures.length ? `red ${key}` : key);
    } catch {
      /* no stamp, no skip next time */
    }
  }
  const red = Boolean(failures.length || weaken);
  // The base lives for one turn: a stop that lets the turn end after a clean scan clears it. A blocking stop keeps it.
  // After a scan that was not whole, a sub-agent's record stays. The main session's goes all the same (a tree always
  // over a bound would keep one base for good), but its turn marker stays: the next turn's record keeps no codes, so
  // what this scan missed is not taken as already there.
  if (recordFile && scanned && !red) {
    const sub = event === "SubagentStop";
    for (const f of [whole || !sub ? recordFile : null, whole && !sub ? turnFile() : null]) {
      try {
        if (f) unlinkSync(f);
      } catch {
        /* none there */
      }
    }
  }
  if (failed) process.exit(0);
  if (!red) {
    const secs = (Date.now() - started) / 1000;
    const green = passed.length && mode !== "quiet" ? `${passed.join(", ")} green (${secs < 10 ? secs.toFixed(1) : Math.round(secs)} s)` : "";
    const lines = [green, note].filter(Boolean);
    if (lines.length) emitSystemMessage(lines);
    process.exit(0); // gate green → allow the stop
  }
  const body = ["not done yet; fix before ending the turn:", ...failures].join("\n\n");
  // The cap holds the failures' excerpts; past it, a list of each failure's first line (its check and file) keeps every
  // one named. The test-weaken part follows once and whole: its command must not be cut or repeated.
  const cut = body.length <= REASON_CAP ? body : `${body.slice(0, REASON_CAP)}\n\n[cut at ${REASON_CAP} characters; every failure:]\n${failures.map((f) => f.split("\n")[0]).join("\n")}`;
  const reason = [cut, weaken].filter(Boolean).join("\n\n");
  emitBlock(reason, note, offLine);
} catch {
  process.exit(0); // fail-silent: never trap the session on a gate bug
}
process.exit(0);
