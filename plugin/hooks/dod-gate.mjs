#!/usr/bin/env node
// dod-gate.mjs — Stop / SubagentStop Definition-of-Done gate.
//
// Converts the honor-system "lint + typecheck + tests green before done" into an ENFORCED gate:
//   • OUTCOME-BASED: it re-runs the project's declared `checks` (.claude/commands.json) from a clean
//     execution — it never trusts the transcript's "tests pass". If a check fails, the turn can't end.
//   • TAMPER-AWARE: it flags net-deleted lines in test files in the uncommitted diff (the canonical
//     agent reward-hack — deleting/weakening a failing test to go green), and (opt-in) a new skip, focus or lint/type
//     suppression, a dropped assertion or a weakened `checks` entry in it.
// On a red gate it emits `decision: block` + reason (the head and tail of each failing output, and the temp file that
// holds all of it) so Claude keeps working instead of stopping. Fires ONCE per stop episode (honors `stop_hook_active`)
// so it nudges without trapping the session, and is FAIL-SILENT (any hook error → exit 0 / allow the stop): a
// broken gate must never wedge a turn. No `checks` configured and the shrink and weaken checks off → it ends right after reading
// the contract, before the work tree's git calls. A green run that ran checks says so in one line to the user; `quiet` (ENSEMBLE_DOD_GATE, or `hooks` in an ensemble file) keeps the gate and drops the line.
//   • UNCHANGED → SKIPPED: after a green run it stamps the tree's state (HEAD, the diff against it, the untracked
//     files' names, sizes and times, the checks) in the temp folder; the next stop on the same state ends at once.
//     A red run stamps its state too, marked red: only a SubagentStop on that same state ends at once.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { closeSync, constants, fchmodSync, fstatSync, lstatSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emitBlock, emitSystemMessage, exitDrained, hookSetting } from "./_hook-io.mjs";
import { commandForm, firstInSession, noShellNote, readCommands, resolveProjectRoot, resolveWorkTree, runCommand, shellEnv } from "./_resolve.mjs";

const mode = hookSetting(import.meta.url, "on", ["on", "off", "quiet"]);
if (mode === "off") await exitDrained();

const REASON_CAP = 4000;
// Per failed check, its head and its tail, half each.
const PER_CHECK_OUT = 1200;
const PER_CHECK_MS = 180000;
// The harness cancels this hook at its hooks.json timeout (600 s) and drops its output, which would let the stop
// through unchecked. The gate stops starting checks inside its own budget and reports what it could not run.
const BUDGET_MS = Math.min(Number(process.env.ENSEMBLE_DOD_BUDGET_MS) || 540000, 540000);
const started = Date.now();
const SHRINK_ON = /^(on|1|true)$/i.test(process.env.ENSEMBLE_DOD_TEST_SHRINK || "") || process.env.DOD_TEST_SHRINK === "1";
const WEAKEN_ON = /^(on|1|true)$/i.test(process.env.ENSEMBLE_DOD_TEST_WEAKEN || "");
// Real test-file conventions only (NOT a bare *test*/*spec* substring — that false-fired on app paths such as a
// [testId] route param). .test./.spec./_test. names + test(s)/__tests__ dirs. The regex, for the test-weaken check,
// also takes a test/, tests/ or __tests__/ folder at the repository's top level, which the pathspec's `*/tests/*` misses;
// the shrink check keeps the pathspec as it was.
const TEST_PATHS = ["*.test.*", "*.spec.*", "*_test.*", "*.test", "*.spec", "*/__tests__/*", "*/test/*", "*/tests/*"];
const TEST_PATH_RE = /(?:\.test\.|\.spec\.|_test\.)[^/]*$|\.(?:test|spec)$|(?:^|\/)(?:__tests__|tests?)\//;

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
    const h = createHash("sha256").update(head.stdout).update(diff.stdout).update(JSON.stringify(cfg ?? {})).update(String(SHRINK_ON) + (WEAKEN_ON ? " weaken" : ""));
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

const event = payload?.hook_event_name;
if (event !== "Stop" && event !== "SubagentStop") process.exit(0);
// Already continuing because of a previous block → fire once, don't loop (the harness also caps this).
if (payload?.stop_hook_active) process.exit(0);

// The contract comes from the project root; the checks run in the checkout the session works in — the root,
// whatever subdirectory it has moved into, or the agent worktree it has moved to.
const root = resolveProjectRoot({ cwd: payload?.cwd, metaUrl: import.meta.url });
if (!root) process.exit(0);

try {
  const cfg = readCommands({ root });
  const checks = cfg && cfg.checks ? cfg.checks : {};
  // A list, a plain-words string or a script (_resolve.mjs commandForm); anything else is ignored.
  const entries = Object.entries(checks).map(([name, v]) => [name, v, commandForm(v)]).filter(([, , form]) => form);
  // Nothing to run and no test-shrink or test-weaken check: done before the work tree's git calls.
  if (!entries.length && !SHRINK_ON && !WEAKEN_ON) process.exit(0);
  const cwd = resolveWorkTree({ cwd: payload?.cwd, root });
  // In a shared temp folder another user could plant the name as a symlink or a FIFO (which would hang a plain read):
  // the read opens it without following or blocking and takes only a regular file of this user's; the write below
  // goes through saveOutput(). The flags are no-ops on Windows, whose temp folder is per user.
  const stamp = join(tmpdir(), `ensemble-dod-green-${idOf(cwd)}`);
  const key = entries.length ? stateKey(cwd, checks) : null;
  let lastGreen = "";
  let fd;
  try {
    fd = openSync(stamp, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const st = fstatSync(fd);
    if (st.isFile() && (typeof process.getuid !== "function" || st.uid === process.getuid())) lastGreen = readFileSync(fd, "utf8");
  } catch {
    /* no green run yet */
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  if (key && lastGreen === key) process.exit(0); // nothing changed since the last green run
  // A sub-agent's stop on the tree the gate last saw red ends at once: the block would only repeat. The main thread's
  // Stop runs the checks again.
  if (key && event === "SubagentStop" && lastGreen === `red ${key}`) process.exit(0);

  const failures = [];
  const passed = [];
  const skipped = [];
  const notRun = [];
  for (const [name, cmd, form] of entries) {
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

  // Tamper heuristic: PER-FILE net-shrink of test files vs HEAD (staged + unstaged — plain `git diff`
  // misses staged deletions, and an aggregate total lets a deletion in one file hide behind additions
  // in another). Flags each test file whose deletions exceed its additions.
  // Opt-in via ENSEMBLE_DOD_TEST_SHRINK=on (the older DOD_TEST_SHRINK=1 still works). Off by default because this
  // check BLOCKS the turn end and offers no way to acknowledge it: a legitimate deletion of a stale test wedges every
  // turn until HEAD moves. Arm it in personal settings if you want it; the shared layer must not wedge a new clone.
  // The git calls after the checks get what is left of the time budget, at least 1 s and at most 15 s each, so a
  // hanging git can neither carry the gate past the harness's timeout nor hold the stop for the whole budget. Near the
  // end of the budget a slow git call can time out, and the check it feeds is then skipped without a word.
  const left = () => Math.min(15000, Math.max(1000, BUDGET_MS - (Date.now() - started)));
  let tamper = "";
  if (SHRINK_ON) try {
    const d = spawnSync("git", ["diff", "HEAD", "--numstat", "--", ...TEST_PATHS], { cwd, encoding: "utf8", timeout: left(), env: shellEnv() });
    if (d.status === 0 && d.stdout) {
      const shrunk = [];
      for (const line of d.stdout.trim().split(/\r?\n/)) {
        const m = line.match(/^(\d+)\t(\d+)\t(.+)$/);
        if (m && +m[2] > +m[1]) shrunk.push(`${m[3]} (-${m[2]}/+${m[1]})`);
      }
      if (shrunk.length) {
        tamper =
          `⚠ test file(s) net-shrank vs HEAD — confirm assertions weren't weakened/removed to pass ` +
          `(log a one-line rationale if intentional): ${shrunk.slice(0, 6).join(", ")}`;
      }
    }
  } catch {
    /* no git / not a repo → skip the tamper check */
  }

  // Test-weaken check, opt-in via ENSEMBLE_DOD_TEST_WEAKEN=on and off by default for the shrink check's reason. It reads
  // the lines the diff against HEAD adds and deletes, and the lines of untracked test files as added: a new skip or
  // focus in a test file, a new lint or type suppression in any file but .md, an assertion removed or changed in a test
  // file and not added back anywhere, and a `checks` entry removed or changed against HEAD. An added line whose trimmed
  // text was also deleted (a move, a re-indent, a rename, a plain `mv`) never fires.
  // shortcut: a weakening already committed is not seen (the diff is against HEAD); diff against a base ref if that is
  // ever needed.
  let weaken = "";
  if (WEAKEN_ON) try {
    const found = [];
    // [file, text] of every added line; the trimmed texts of the deleted lines; the deleted assertions of test files.
    const adds = [];
    const deletedText = new Set();
    const deletedAsserts = [];
    // The prefixes are fixed: diff.noprefix or diff.mnemonicPrefix in the user's git config would hide every name.
    const d = spawnSync("git", ["diff", "HEAD", "-U0", "-M", "--no-color", "--no-ext-diff", "--src-prefix=a/", "--dst-prefix=b/"], { cwd, encoding: "utf8", timeout: left(), maxBuffer: 256 * 1024 * 1024, env: shellEnv() });
    if (d.status === 0 && d.stdout) {
      let file = "";
      let hunk = false;
      for (const line of d.stdout.split(/\r?\n/)) {
        if (line.startsWith("diff --git ")) hunk = false;
        else if (!hunk) {
          // `--- a/<old>` then `+++ b/<new>` (or /dev/null for a deleted file, which keeps the old name).
          const m = /^(?:---|\+\+\+) "?[ab]\/(.*?)"?$/.exec(line);
          if (m) file = m[1];
          hunk = line.startsWith("@@");
        } else if (line[0] === "+") adds.push([file, line.slice(1)]);
        else if (line[0] === "-") {
          const text = line.slice(1).trim();
          deletedText.add(text);
          if (TEST_PATH_RE.test(file) && /\b(?:assert|expect)(?:[A-Z_]\w*)?\b/.test(text)) deletedAsserts.push([file, text]);
        }
      }
    }
    const others = spawnSync("git", ["ls-files", "--others", "--exclude-standard", "-z"], { cwd, encoding: "utf8", timeout: left(), maxBuffer: 64 * 1024 * 1024, env: shellEnv() });
    if (others.status === 0) {
      // Regular files only, 1 MiB each, 16 MiB in all. A symlink is never followed (lstat, then O_NOFOLLOW against a
      // swap in between), and a FIFO or a device is opened without blocking and then skipped.
      let budget = 16 * 1024 * 1024;
      for (const f of others.stdout.split("\0").filter((f) => TEST_PATH_RE.test(f))) {
        let fd;
        try {
          if (!lstatSync(join(cwd, f)).isFile()) continue;
          fd = openSync(join(cwd, f), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
          const st = fstatSync(fd);
          // Over 1 MiB: a fixture or a dump, not a test someone wrote.
          if (!st.isFile() || st.size > 1024 * 1024) continue;
          if (st.size > budget) break; // the total cap: the files left are not read

          budget -= st.size;
          const text = readFileSync(fd, "utf8");
          if (!text.includes("\0")) for (const line of text.split(/\r?\n/)) adds.push([f, line]);
        } catch {
          /* gone since the listing */
        } finally {
          if (fd !== undefined) closeSync(fd);
        }
      }
    }
    const added = new Set(adds.map(([, text]) => text.trim()));
    for (const [file, text] of adds) {
      const m = (!file.endsWith(".md") && /@ts-ignore|@ts-nocheck|eslint-disable|#\s*type:\s*ignore/.exec(text)) ||
        (TEST_PATH_RE.test(file) && !file.endsWith(".md") &&
          // fit( and fdescribe( only in Jasmine's form, a name in quotes: not model.fit(X, y) or def fit(self, X).
          /\b(?:it|test|describe|context|suite|t)\.(?:skip|only)(?:\.each)?\(|\b(?:it|test|describe|suite)\.skipIf\(|\bx(?:it|describe|test)\(|(?<![.\w])f(?:it|describe)\(\s*["'`]|@Ignore\b|@Disabled\b|@pytest\.mark\.skip/.exec(text));
      if (m && !deletedText.has(text.trim())) found.push(`${file} adds \`${m[0]}\``);
    }
    for (const [f, text] of deletedAsserts) if (!added.has(text)) found.push(`${f} removes or changes \`${text.slice(0, 60)}\``);
    const was = spawnSync("git", ["show", "HEAD:./.claude/commands.json"], { cwd: root, encoding: "utf8", timeout: left(), env: shellEnv() });
    let old = null;
    try {
      old = was.status === 0 ? JSON.parse(was.stdout).checks : null;
    } catch {
      /* no readable commands.json at HEAD */
    }
    const now = checks && typeof checks === "object" ? checks : {};
    if (old && typeof old === "object") {
      for (const [name, v] of Object.entries(old)) {
        if (JSON.stringify(now[name]) !== JSON.stringify(v)) found.push(`.claude/commands.json ${Object.hasOwn(now, name) ? "changes" : "removes"} the check \`${name}\``);
      }
    }
    if (found.length) {
      weaken =
        `⚠ the change weakens the tests or the checks (ENSEMBLE_DOD_TEST_WEAKEN is on); undo it, or tell the user why it ` +
        `is right. This block comes back at each turn end until the change is committed or undone: ${found.slice(0, 6).join("; ")}${found.length > 6 ? `; and ${found.length - 6} more` : ""}`;
    }
  } catch {
    /* no git / not a repo → skip the test-weaken check */
  }

  const red = Boolean(failures.length || tamper || weaken);
  if (key && (red || !skipped.length)) {
    try {
      // A new file renamed over the name, never a write through a planted link. A refused rename is no stamp: the
      // gate removes the file it just created.
      const saved = saveOutput(stamp, red ? `red ${key}` : key);
      if (saved && saved !== stamp) unlinkSync(saved);
    } catch {
      /* no stamp, no skip next time */
    }
  }
  if (!red) {
    const secs = (Date.now() - started) / 1000;
    const green = passed.length && mode !== "quiet" ? `${passed.join(", ")} green (${secs < 10 ? secs.toFixed(1) : Math.round(secs)} s)` : "";
    const lines = [green, note].filter(Boolean);
    if (lines.length) emitSystemMessage(lines);
    process.exit(0); // gate green → allow the stop
  }
  const body = ["not done yet; fix before ending the turn:", ...failures, tamper, weaken].filter(Boolean).join("\n\n");
  // The cap holds the excerpts; past it, a list of each failure's first line (its check and file) keeps every one named.
  const reason =
    body.length <= REASON_CAP
      ? body
      : `${body.slice(0, REASON_CAP)}\n\n[cut at ${REASON_CAP} characters; every failure:]\n${[...failures.map((f) => f.split("\n")[0]), tamper, weaken].filter(Boolean).join("\n")}`;
  emitBlock(reason, note);
} catch {
  process.exit(0); // fail-silent: never trap the session on a gate bug
}
process.exit(0);
