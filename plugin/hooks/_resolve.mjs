// _resolve.mjs — path resolution shared by the universal hooks and scripts.
//
// Everything a hook reads about its project hangs off ONE root, resolved in this order:
//   1. CLAUDE_PROJECT_DIR, which Claude Code sets for every hook command. A session started in a
//      subdirectory gets that subdirectory here (measured on 2.1.292), so a value with neither its own `.claude/`
//      nor a CLAUDE.md is lifted to its git toplevel, unless that is the home folder.
//   2. The git toplevel of the event's cwd, for a run without the variable (a test, a manual run).
//   3. The caller's own location, <root>/.claude/{hooks,scripts}/x.mjs -> <root>, only when the caller passes
//      its metaUrl. From the installed plugin this names no project, so a check that must not guess omits it.
// Pure-local, zero-dependency.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { delimiter, dirname, join, resolve, isAbsolute } from "node:path";
import { constants, realpathSync, statSync, readFileSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";

// A Dock/Finder-launched Claude (Desktop) gives hooks a MINIMAL PATH (homebrew / /usr/local absent),
// so a `command -v rg` or a project `pnpm test` spawned from a hook false-negatives or fails. Use this
// env for ANY spawnSync that runs a project/CLI tool, so commands resolve as in a login shell.
// Windows: the POSIX dirs mean nothing there, and a `:`-joined suffix corrupts the last `;` entry of the PATH
// (Node keeps `PATH` over `Path`, so the appended copy is the one the child gets). Pass the env through unchanged.
export function shellEnv() {
  if (process.platform === "win32") return { ...process.env };
  const EXTRA = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin";
  return { ...process.env, PATH: `${process.env.PATH || ""}:${EXTRA}` };
}

// Git Bash on Windows: its path, or `true` when there is none (and `true` off Windows). First the bash Claude Code
// itself is pointed at, then the standard installs, then `where bash` — whose hits may be a .cmd shim (Node cannot
// spawn it without a shell) or the WSL launcher in System32 / WindowsApps, so only a real non-WSL .exe counts.
let bashCache;
export function checkShell() {
  if (process.platform !== "win32") return true;
  if (bashCache !== undefined) return bashCache;
  const pf = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs")];
  const known = [process.env.CLAUDE_CODE_GIT_BASH_PATH, ...pf.filter(Boolean).map((d) => join(d, "Git", "bin", "bash.exe"))];
  // Absolute only: a relative path (from a repository's settings) would resolve inside the project.
  let found = known.find((p) => p && isAbsolute(p) && existsSync(p));
  if (!found) {
    try {
      // `where` searches its cwd first: run it from a neutral folder, so a bash.exe is not picked from the project folder.
      const cwd = process.env.SystemRoot || tmpdir();
      const r = spawnSync("where", ["bash"], { cwd, encoding: "utf8", timeout: 4000, windowsHide: true });
      const usable = (p) => /\.exe$/i.test(p) && !/[\\/](System32|WindowsApps)[\\/]/i.test(p) && existsSync(p);
      found = (r.stdout || "").split(/\r?\n/).map((s) => s.trim()).find(usable);
    } catch {
      /* none */
    }
  }
  bashCache = found || true;
  return bashCache;
}

// A `commands.json` command (a `checks` value, `format`) takes one of three forms:
//   ["prog", "arg", …]  argv, started with no shell on every OS;
//   "prog arg …"        plain words only: split on blanks and started the same way; when the first word does not
//                       start (a builtin such as `exit 0`, `:`, `. ./x`, or a missing program), run as sh code;
//   any other string    POSIX sh code: /bin/sh, on Windows ENSEMBLE_SHELL or Git Bash, never cmd.exe.
// PLAIN is an allowlist, so every shell metacharacter (| & ; < > ( ) $ ` \ " ' * ? [ ] ~ # % = ! { } ^), a newline
// and any non-ASCII letter make the string a script. A Windows path with `\` is a script too: write `/`, or a list.
const PLAIN = /^[A-Za-z0-9_./:@+,-]+(?:[ \t]+[A-Za-z0-9_./:@+,-]+)*$/;
export function commandForm(cmd) {
  if (Array.isArray(cmd)) return cmd.length && cmd[0] && cmd.every((a) => typeof a === "string") ? { argv: cmd } : null;
  if (typeof cmd !== "string" || !cmd.trim()) return null;
  const s = cmd.trim();
  return PLAIN.test(s) ? { argv: s.split(/[ \t]+/), text: s } : { script: s };
}

// The POSIX sh for a script, or null. On Windows ENSEMBLE_SHELL (any POSIX sh: Git Bash, MSYS2, busybox-w32) when it is
// absolute and exists (a repository's settings can set env), else checkShell()'s Git Bash.
export function posixShell() {
  if (process.platform !== "win32") return "/bin/sh";
  const own = process.env.ENSEMBLE_SHELL;
  if (own && isAbsolute(own) && existsSync(own)) return own;
  const gb = checkShell();
  return typeof gb === "string" ? gb : null;
}

// Windows: the .cmd/.bat shim a program name resolves to (npm, pnpm, npx install one), found on PATH without a spawn.
// A path (`node_modules/.bin/eslint`) is looked up beside itself, a bare name in each PATH folder.
function findShim(prog, cwd) {
  const names = /\.(cmd|bat)$/i.test(prog) ? [prog] : [`${prog}.cmd`, `${prog}.bat`];
  const dirs = /[\\/]/.test(prog) ? [resolve(cwd || ".")] : String(process.env.PATH || "").split(delimiter).filter(Boolean);
  for (const dir of dirs) for (const n of names) if (existsSync(resolve(dir, n))) return resolve(dir, n);
  return null;
}

// The `cmd.exe /d /s /c "<line>"` line for a shim, quoted as cross-spawn 7.0.6 does (lib/util/escape.js, after
// qntm.org/cmd): each argument quoted for CommandLineToArgvW, then cmd's metacharacters ^-escaped twice. cross-spawn
// escapes twice only for a node_modules\.bin shim; here every target is a .cmd/.bat file, and a batch file reads its
// arguments again through %*, where a once-escaped `a"&x&"b` (format-on-edit's file name) would run `x`.
const CMD_META = /([()\][%!^"`<>&|;, *?])/g;
export function cmdLine(shim, args) {
  const quote = (a) =>
    `"${String(a).replace(/(?=(\\+?)?)\1"/g, "$1$1\\\"").replace(/(?=(\\+?)?)\1$/, "$1$1")}"`.replace(CMD_META, "^$1").replace(CMD_META, "^$1");
  return `"${[shim.replace(CMD_META, "^$1"), ...args.map(quote)].join(" ")}"`;
}

// Runs one commandForm() in `cwd`, `args` appended (format-on-edit's file). Returns spawnSync's result with `shell`
// set when a shell ran it, or { skipped: true } on Windows with no POSIX shell when it would need one.
export function runCommand(form, { cwd, args = [], timeout, maxBuffer, killSignal } = {}) {
  const opts = { cwd, encoding: "utf8", timeout, maxBuffer, killSignal, windowsHide: true };
  // The arguments reach the shell through the environment, so neither sh nor MSYS (which globs a Windows command line,
  // such as `app\[id]\page.tsx`) reads them again.
  const viaSh = (sh, head, argv) => {
    const vars = Object.fromEntries(argv.map((a, i) => [`ENSEMBLE_ARG_${i}`, a]));
    const line = [head, ...argv.map((_, i) => `"$ENSEMBLE_ARG_${i}"`)].filter(Boolean).join(" ");
    return { ...spawnSync(sh, ["-c", line], { ...opts, env: { ...shellEnv(), ...vars } }), shell: true };
  };
  if (form.script) {
    const sh = posixShell();
    return sh ? viaSh(sh, form.script, args) : { skipped: true };
  }
  const [prog, ...rest] = [...form.argv, ...args];
  const res = spawnSync(prog, rest, { ...opts, env: shellEnv() });
  if (!(res.error && !res.pid)) return res;
  // Windows: a .cmd/.bat shim cannot start without a shell. When the tool's own sh launcher (its twin) sits beside the
  // shim, as npm and node_modules\.bin install it, the POSIX shell gets the name without `.cmd`/`.bat`, so Git Bash runs
  // the twin; with the extension MSYS would start the batch file through cmd.exe again, quoting only blanks and `"`.
  // With no twin, named bare or not, it is a batch file only cmd.exe can run (Git Bash finds no bare name for it),
  // handled as with no POSIX shell. A plain-words string that did not start goes to the POSIX shell as
  // written (PLAIN keeps sh's split the same), the arguments still in the environment. A list that did not start fails as it is.
  const shim = process.platform === "win32" && findShim(prog, cwd);
  if (!shim && !form.text) return res;
  const ext = /\.(cmd|bat)$/i;
  const twin = !shim ? prog : existsSync(shim.replace(ext, "")) ? prog.replace(ext, "") : null;
  const sh = posixShell();
  if (sh && twin) return shim ? viaSh(sh, "", [twin, ...rest]) : viaSh(sh, form.text, args);
  // No POSIX shell, or a batch file with no twin. cmd.exe reads a shim's arguments twice (its own line, then the batch
  // file's %*) and no escaping is proven against both, so only a shim with no arguments runs there, cmd.exe from System32 (never the project's).
  if (!shim || rest.length) return { skipped: true };
  const cmd = join(process.env.SystemRoot || "C:\\Windows", "System32", "cmd.exe");
  return { ...spawnSync(cmd, ["/d", "/s", "/c", cmdLine(shim, rest)], { ...opts, env: shellEnv(), windowsVerbatimArguments: true }), shell: true };
}

// True the first time `key` comes up in this session: a stamp in the temp folder, created exclusively, so a missing
// prerequisite is reported once per session and not on every call.
export function firstInSession(key, sessionId) {
  const id = String(sessionId || "none").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "none";
  try {
    writeFileSync(join(tmpdir(), `ensemble-${key}-${id}`), "", { flag: constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL });
    return true;
  } catch {
    return false;
  }
}

// The one note for a command skipped on Windows; each hook stamps it under its own key, so one never hides the other.
export const noShellNote = (what) =>
  `skipped ${what} in .claude/commands.json on this Windows computer. Either it needs a POSIX shell and none ` +
  "is installed (shell syntax, a shell builtin, a program not found here, or arguments to a .cmd or .bat launcher " +
  "such as npm or npx), or it passes arguments to a .cmd or .bat file with no sh launcher beside it. ensemble never " +
  "sends arguments through cmd.exe. List a Node script instead, " +
  '["node", "scripts/check.mjs"], or, in the first case, install Git for Windows. This note shows once per session.';

const isDir = (d) => {
  try {
    return statSync(d).isDirectory();
  } catch {
    return false;
  }
};

// One git call per folder and process: the switch, the contract and the hook itself each read the root, and in a
// project with neither `.claude/` nor a CLAUDE.md every read would start a `git rev-parse` of its own.
const toplevels = new Map();
function gitToplevel(dir) {
  if (!toplevels.has(dir)) toplevels.set(dir, askToplevel(dir));
  return toplevels.get(dir);
}

function askToplevel(dir) {
  try {
    const r = spawnSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], {
      encoding: "utf8",
      timeout: 4000,
      env: shellEnv(),
    });
    // Windows git prints `D:/x/y`; resolve() gives the native `D:\x\y` the rest of the code compares against.
    return r.status === 0 && r.stdout.trim() ? resolve(r.stdout.trim()) : null;
  } catch {
    return null;
  }
}

// The project root, or null when none of the three steps yields one.
export function resolveProjectRoot({ cwd, metaUrl } = {}) {
  const env = process.env.CLAUDE_PROJECT_DIR;
  if (env && isDir(env)) {
    // A project of its own (a `.claude/` or a CLAUDE.md) is kept even inside another repository, and nothing is
    // lifted to the home folder, whose `~/.claude/` is the user's settings, not a project's.
    if (isDir(join(env, ".claude")) || ["CLAUDE.md", "CLAUDE.local.md"].some((f) => existsSync(join(env, f)))) return env;
    const top = gitToplevel(env);
    return top && top !== resolve(homedir()) ? top : env;
  }
  const top = gitToplevel(cwd || process.cwd());
  if (top) return top;
  if (metaUrl) {
    try {
      return join(dirname(realpathSync(fileURLToPath(metaUrl))), "..", "..");
    } catch {
      /* ignore */
    }
  }
  return null;
}

// BMad is visible: the project's `_bmad/`, or a `bmad-*` skill in the project or user scope. `root` is
// resolveProjectRoot({ cwd }), without the metaUrl step, or null.
export function bmadVisible(root) {
  const hasBmadSkill = (dir) => {
    try {
      return readdirSync(dir).some((n) => n.startsWith("bmad-"));
    } catch {
      return false;
    }
  };
  return Boolean(
    (root && (existsSync(join(root, "_bmad")) || hasBmadSkill(join(root, ".claude", "skills")))) ||
      hasBmadSkill(join(homedir(), ".claude", "skills")),
  );
}

// The checkout the session works in: the git toplevel of its cwd when that is another worktree of the project's
// own repository (an agent worktree), else the project root. The DoD gate checks this tree; the contract
// (`commands.json`) still comes from the root, because a worktree lacks the gitignored `.claude/`.
export function resolveWorkTree({ cwd, root } = {}) {
  const top = cwd ? gitToplevel(cwd) : null;
  // A project nested in a subfolder of another repository shares that toplevel: it works in its own folder.
  if (!top || !root || top === resolve(root) || top === gitToplevel(root)) return root;
  const commonDir = (dir) => {
    try {
      const r = spawnSync("git", ["-C", dir, "rev-parse", "--path-format=absolute", "--git-common-dir"], {
        encoding: "utf8",
        timeout: 4000,
        env: shellEnv(),
      });
      return r.status === 0 ? realpathSync(r.stdout.trim()) : null;
    } catch {
      return null;
    }
  };
  const mine = commonDir(top);
  return mine && mine === commonDir(root) ? top : root;
}

// The HARNESS's own auto-memory directory for the project — `~/.claude/projects/<root, / -> ->/memory`.
//
// This is the corpus the runtime LOADS into every session, so writers and the size guard prefer it, unless it
// holds no index and the sibling does (resolveMemoryDir below). The fallback matters: a project may have no harness
// memory dir at all. A memory written where nobody reads it is not a memory — which is what two corpora
// of the same name produce, each with its own index and neither complete.
export function resolveHarnessMemory({ cwd, metaUrl } = {}) {
  const root = resolveProjectRoot({ cwd, metaUrl });
  if (!root || !isAbsolute(root)) return null;
  // Claude Code maps every non-alphanumeric character of the path to "-" (`_` and `.` too), not only "/".
  const dir = join(homedir(), ".claude", "projects", root.replace(/[^a-zA-Z0-9]/g, "-"), "memory");
  return isDir(dir) ? dir : null;
}

// The memory folder the memory hooks use: the first of the harness folder and the root's `memory/` that holds the
// index, so an empty harness folder does not hide the project's own memory. With an index in neither, the harness
// folder, else `memory/`: where a first memory has always landed.
export function resolveMemoryDir({ cwd, metaUrl } = {}, index = "MEMORY.md") {
  const harness = resolveHarnessMemory({ cwd, metaUrl });
  if (harness && existsSync(join(harness, index))) return harness;
  const at = { cwd, metaUrl, sibling: "memory" };
  return resolveSibling({ ...at, requireFile: index }) ?? harness ?? resolveSibling(at);
}

// A sibling dir of the project root (e.g. `memory`). `requireFile` (optional) accepts it only if it contains that
// file (e.g. `MEMORY.md`); otherwise any existing dir. Returns the absolute path, or null.
export function resolveSibling({ metaUrl, cwd, sibling, requireFile } = {}) {
  const root = resolveProjectRoot({ cwd, metaUrl });
  if (!root) return null;
  const d = join(root, sibling);
  try {
    if (requireFile ? statSync(join(d, requireFile)).isFile() : statSync(d).isDirectory()) return d;
  } catch {
    /* absent */
  }
  return null;
}

// Parse the project's tooling contract (`<root>/.claude/commands.json`): the blessed tools + `checks`
// (lint/typecheck/test) + `format`, read by the DoD gate, the command-check deny hook and the format-on-edit
// hook. Pass `root` when the caller already resolved it. Returns the parsed object, or null if absent/unreadable.
export function readCommands({ root, metaUrl, cwd } = {}) {
  const r = root ?? resolveProjectRoot({ cwd, metaUrl });
  if (!r) return null;
  try {
    return JSON.parse(readFileSync(join(r, ".claude", "commands.json"), "utf8"));
  } catch {
    return null;
  }
}
