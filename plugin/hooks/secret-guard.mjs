#!/usr/bin/env node
// secret-guard.mjs — PreToolUse(Bash|PowerShell, ^mcp__, Read|Grep|ReadMcpResourceTool|Monitor) DENY for a call whose text
// matches a read of a SECRET VALUE (a pattern guard against the agent's own mistakes, not a security boundary).
//
// PACKS: the agent never reads a secret VALUE (a token, a CI/CD variable, a job log, a local credential)
// and asks the user instead; repository FILE content stays readable. All packs are always on, whatever the forge:
// - core: credential files, the keychain and `git credential`, a dotenv file read by a read verb, an environment dump;
// - gitlab: the `glab` and `/api/v4/` value surface and the GitLab token variables;
// - github: `gh auth token`, `gh auth status -t` and the GitHub token variables (`gh run view --log` stays allowed,
//   and the REST API never returns a secret's value);
// - gitea: the tea login file, the Gitea token variables and `tea api` on a value endpoint, and the same endpoints
//   under `/api/v1/` on any host (Forgejo and codeberg.org serve the same API; another API's path of that shape
//   denies too).
//
// Why a guard and not prose: the project-variables REST endpoint returns variable values in PLAINTEXT,
// and multi-line values defeat GitLab's masking, so one such call puts a private key in a tool output.
// Prose asking the agent not to do that has failed before.
//
// HOME: this file ships with the method. The `ensemble` plugin registers it (hooks/hooks.json) in every project
// that enables the plugin, so it is armed there; in a project without the plugin it enforces nothing unless
// that project wires it into its own `.claude/settings.json`.
//
// EDITING THIS FILE: the rules below match against the whole command string, and this source text
// contains the very tokens they look for — so writing or patching this file through a shell heredoc is
// denied by the guard itself. Use the harness's file-write tool instead, search the source with the Grep tool, and for
// a probe write the payload to a file and run `node secret-guard.mjs < payload.json`.
//
// SEARCHING FOR `glab …` TEXT (SEARCH below), for the Bash tool only: a read-only search such as
// `grep -rn 'glab api' docs/` passes when the whole command is one grep, rg or git grep, its options are short flags
// from the list in WORDS, its other words are plain paths, and it has exactly one single-quoted argument. The `glab`
// and `gh` command rules do not see the text of that argument; a token, credential-store or REST rule still denies.
// A PowerShell call, a double-quoted pattern, a `"`, newline or typographic single quote inside the pattern, a long
// option (`--pre`, `--filter`, `--textconv`), `-z`, `-O`, a pipe, `;`, `&&`, `||`, `&`, a redirection, a second line,
// and command or process substitution all deny as before.
//
// Deny-only, fail-OPEN on internal error (never blocks unrelated work); mirrors tool-contract.mjs's shape.
import { emitDeny, exitDrained, hookSetting } from "./_hook-io.mjs";

if (hookSetting(import.meta.url) === "off") await exitDrained();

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

// An MCP call (hooks.json's `^mcp__` group): the strings under the parameters that carry a command, program code
// or a locator, at any depth, arrays included (the strings of an array under a command or code key are one argv, each
// quoted so the split rebuilds it, and its words joined by blanks for the RAW rules). The commands are judged as one
// command, never with the Bash-only exceptions; the code (`code`) is a program, not a shell command, so only the rules
// that read the raw text judge it (RAW, not SPLIT); each locator by the credential-file, dotenv-path and REST rules
// (LOCATOR_RULES). Prose parameters (text, description, query, summary) are not read: a sentence that names a command
// is not a read. What a tool's NAME reads (a forge server's "get job log") belongs in permissions.deny.
const CMD_KEYS = new Set(["command", "cmd", "script"]);
// The keys a file server names its locator by (serena's `relative_path`, `filename`, `file`, …) too.
const LOC_KEYS = new Set(["path", "paths", "file_path", "filePath", "url", "uri", "endpoint", "file", "files", "filename", "filepath", "relative_path", "absolute_path"]);
const MCP = typeof payload.tool_name === "string" && payload.tool_name.startsWith("mcp__");
// A Monitor call (in the same hooks.json group) runs its `command` in the Bash tool's shell: judged as a shell
// command, without the Bash tool's SEARCH exception.
// A Read, a Grep or a ReadMcpResourceTool call (hooks.json's `Read|Grep|ReadMcpResourceTool|Monitor` group): its
// top-level locators only, trimmed, each judged as an MCP locator; a Read or Grep path is local, never a URL, so the
// REST rules skip it. Grep's glob is judged by its pieces at blanks, commas and braces, a `!` piece skipped, and each
// piece also under the path (Claude Code hands rg one --glob per blank-separated part, split again at commas unless
// the part holds a `{…}`; the split here is finer). Grep's `pattern` is never read (a search for a
// token's name is no read), a folder path is no credential read, as with a shell `grep -r`, and a resource's `server`
// is never read.
const TOOL = payload.tool_name;
const FILE_KEYS = TOOL === "Read" ? ["file_path"] : TOOL === "Grep" ? ["path"] : TOOL === "ReadMcpResourceTool" ? ["uri"] : null;
const LOCAL = TOOL === "Read" || TOOL === "Grep";
const field = (k) => (typeof payload.tool_input?.[k] === "string" ? payload.tool_input[k].trim() : "");
const globs = TOOL === "Grep" ? field("glob").split(/[\s,{}]+/).filter((g) => g && !g.startsWith("!")) : [];
const dir = TOOL === "Grep" ? field("path") : "";
const cmds = [];
const codes = [];
const locs = FILE_KEYS ? [...FILE_KEYS.map(field), ...globs, ...(dir ? globs.map((g) => `${dir}/${g}`) : [])].filter(Boolean) : [];
const sq = (x) => `'${x.replace(/'/g, "'\\''")}'`;
if (MCP) {
  const stack = [[payload.tool_input, ""]]; // a stack, not recursion: the input's depth is the caller's
  while (stack.length) {
    const [v, key] = stack.pop();
    const to = CMD_KEYS.has(key) ? cmds : key === "code" ? codes : LOC_KEYS.has(key) ? locs : null;
    if (typeof v === "string") to?.push(v);
    else if (Array.isArray(v)) {
      // A number, null, boolean or object element is left out of the argv: `["cat",1,".env"]` reads `.env`, and
      // `["env",0]` is a bare `env` (`String(0)` would make env run `0`). Every element is then also
      // judged on its own, as before: in `["echo",1,"x; cat .env"]` the argv quotes the last word, which alone reads `.env`.
      const argv = to && to !== locs ? v.filter((x) => typeof x === "string") : [];
      if (argv.length) {
        to.push(argv.map(sq).join(" "));
        codes.push(argv.join(" ")); // the RAW rules read its words as written: `gh auth token`, `env | grep token`
      }
      if (argv.length < v.length) for (const x of v) stack.push([x, key]);
    } else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) stack.push([x, k]);
  }
}
const raw = MCP ? cmds.join("\n") : FILE_KEYS ? "" : payload?.tool_input?.command;
if (FILE_KEYS ? !locs.length : MCP ? !raw && !codes.length && !locs.length : !raw || typeof raw !== "string") process.exit(0);
// A command carried onto the next line by a pipe (or `||`) is one command, and so, for the RAW rules, is one folded
// with `\` line continuations: join it before matching. split() reads a continuation itself, as a shell does (only
// after an odd run of backslashes, never in a comment), so SPLIT judges `shell`.
const pipes = (s) => s.replace(/\|\s*\n\s*/g, "| ");
const fold = (s) => pipes(s.replace(/\\\r?\n/g, " "));
const cmd = fold(raw);
const code = fold(codes.join("\n"));
const shell = pipes(raw);

// Atoms in order inside one segment, each searched from where the previous one ended. Linear, where one regex with a
// wildcard between the atoms (`a[^\n]*b[^\n]*c`) backtracked for minutes on a long repetitive command (2026-11-05).
// Taking the earliest next atom is enough: every atom but the last has one end per start, so the earliest one ends
// no later than any other and never rules out a later atom. An atom must itself be linear (no `a*b*` over one run).
const inOrder = (sep, ...atoms) => {
  const res = atoms.map((a) => new RegExp(a.source, `${a.flags}g`));
  const test = (c) =>
    c.split(sep).some((seg) => {
      let at = 0;
      return res.every((re) => {
        re.lastIndex = at;
        const m = re.exec(seg);
        if (m) at = m.index + m[0].length;
        return m !== null;
      });
    });
  return { test };
};
// The atoms stand on one line. A newline ends the command, so an atom's `\s` no longer reaches across one: the old
// single regex denied `glab auth status⏎-t`, which bash runs as two commands.
const LINE = "\n";
// A command rule's atoms also stand inside one command of a `;`, `&&` or `||` chain: `glab mr view 46 && echo
// 'no token needed'` names no token. Shortcut: a `;` inside quotes splits too, which only ever lets a call through.
const CHAIN = /\n|;|&&|\|\|/;
const WORD = /[\s'"]/; // the atoms stand inside one unquoted word (a URL)

// The `glab` command word, also glued to an option (`-Oglab`, `-nOglab`): git grep's `-O` runs its value through a
// shell. A word that only ends in `glab` (`systemthinkinglab`, `my-codinglab`) is not the command. Matched forward
// from the `-`, never by a lookbehind in front of `glab`, so a long word is scanned once.
const GLAB = /(?:\b|(?<![\w-])-\w*?)glab\b/i;

// The same for `gh`.
const GH = /(?:\b|(?<![\w-])-\w*?)gh\b/i;

// Shell words, quote-aware, for the rules that judge a command by its command word: the command split into
// segments at an unquoted newline, `;`, `&`, `|`, `(`, `)`, a group's `{` or `}` (in PowerShell any) or backtick, each
// `{ words, pipe, ins, body, into }` with quotes and escapes taken out and an output redirection with its target dropped;
// `pipe` says a `|` ends it, `ins` holds the sources of its input redirections (`< file`), `into` marks a `>(…)`. A
// `$(…)` or backtick inside double quotes is a segment of its own, as it runs; so is an unquoted `$(…)`, and the word
// around it goes on after it, without its text. A comment (an unquoted `#` that starts a word, or follows a subshell's `)`, never the `)` of a
// `$(`, `$((`, `<(` or `>(`) runs to the end of its line. An escaped newline is no character: it joins the lines. A
// heredoc's body is skipped, to its closing line or, never closed, to the end, as bash reads it, and kept as the
// segment's `body` with a here-string's word (segments() splits it again where a shell runs it); a `<<` inside `$((…))`,
// or before a digit or `(`, is a shift (shortcut: in a `((x<<y))` command `<<y` opens a heredoc, and `cat <<2` opens
// none; fix it when either shows up in use). In `$'…'` a `\` escapes the next character, a quote too. PowerShell's
// escape is the backtick, and its `\` is a path separator. One pass, so linear.
const PS = payload.tool_name === "PowerShell";
const SHIFT = /<<-?[ \t]*[\d(]/y;
function split(c) {
  const out = [];
  let cur = { words: [] }; // the segment being read
  let w = null; // the word being read, null between words
  let q = null; // the open quote
  let to = null; // what the next word is: ">" an output target (dropped), "<" an input's source, "<<<" a here-string
  const parens = []; // the kind of each open `(`: "$" a `$(`, `<(` or `>(`, "a" inside a `$((`, "(" a subshell
  let closed = "("; // the kind the last `)` closed
  const open = []; // the substitutions open inside double quotes: `"` for `$(`, "`" for a backtick, `(` for a paren in one
  const outer = []; // per unquoted `$(`: the segment, word and redirection it interrupts, and its `parens` depth
  const bodies = []; // the heredocs opened on this line, `{ d, tabs, owner }`: their closing word, `<<-`, their segment
  const cases = []; // the open case statements: the `parens` depth of each, and whether a pattern is being read
  // A segment cut at a substitution inside its last word gets `rest`, the segment that word goes on in. When
  // the word is an assignment before the command (`env FOO="$(date)" node x`, `FOO=`date` cat .env`), `rest` starts
  // with it, so its own command word is the one that runs and every rule judges it.
  const cuts = []; // the segments cut at a substitution opened inside double quotes
  let tick = null; // the segment an unquoted backtick cut, until the closing one
  const resume = (s) => {
    s.rest = cur;
    const a = s.words.at(-1) ?? "";
    const cw = /^[A-Za-z_]\w*=/.test(a) ? commandWord(s.words) : undefined;
    if (cw === null || (cw?.[0] === "env" && !cw[1].length)) w = a;
  };
  const esc = PS ? "`" : "\\";
  const cont = (k) => (c[k + 1] === "\n" ? 1 : c[k + 1] === "\r" && c[k + 2] === "\n" ? 2 : 0); // an escaped newline
  // From the newline at `at`, past every pending heredoc's body (kept on its segment): the index of its closing line's
  // newline, or the end.
  const pastBodies = (at) => {
    for (const { d, tabs, owner } of bodies) {
      let s = at + 1;
      let e = s;
      for (; s < c.length; s = e + 1) {
        const n = c.indexOf("\n", s);
        e = n < 0 ? c.length : n;
        const line = c.slice(s, e).replace(/\r$/, "");
        if ((tabs ? line.replace(/^\t+/, "") : line) === d) break;
      }
      owner.body = (owner.body ?? "") + c.slice(at + 1, s);
      at = s < c.length ? e : c.length;
      if (at >= c.length) break;
    }
    bodies.length = 0;
    return at;
  };
  const word = () => {
    if (w !== null) {
      if (to === "<<<") cur.body = `${cur.body ?? ""}${w}\n`; // input, not an argument
      else if (to !== ">") {
        cur.words.push(w);
        // `case WORD in` opens a case statement, `esac` as a command word closes it.
        if (w === "in" && cur.words.at(-3) === "case" && (cur.words.length === 3 || /^(then|do|else|elif|!)$/.test(cur.words.at(-4)))) cases.push({ depth: parens.length, pat: true });
        else if (w === "esac" && cur.words.length === 1 && cases.at(-1)?.depth === parens.length) cases.pop();
      }
      if (to === "<") (cur.ins ??= []).push(w);
      to = null;
    }
    w = null;
  };
  const seg = (pipe) => {
    word();
    if (cur.words.length) out.push(Object.assign(cur, { pipe }));
    cur = { words: [] };
    to = null;
  };
  for (let i = 0; i < c.length; i++) {
    const ch = c[i];
    if (q === "'" || q === "$'") {
      if (ch === "'") q = null;
      else w += q === "$'" && ch === "\\" ? (c[++i] ?? "") : ch;
    } else if (q === '"') {
      if (ch === '"') q = null;
      else if ((ch === "$" && c[i + 1] === "(") || (ch === "`" && !PS)) {
        if (ch === "$") {
          i++;
          parens.push("$");
        }
        open.push(ch === "$" ? '"' : "`");
        q = null;
        cuts.push(cur); // its last word goes on after the substitution: `env FOO="$(date)" node x`
        seg(false);
      } else if (ch === esc && cont(i)) i += cont(i);
      else w += ch === esc && i + 1 < c.length ? c[++i] : ch;
    } else if (ch === esc && cont(i)) i += cont(i);
    else if (ch === esc) w = (w ?? "") + (c[++i] ?? "");
    else if (ch === "'" || ch === '"') {
      q = ch;
      w ??= "";
    } else if (ch === "$" && c[i + 1] === "'" && !PS) {
      q = "$'";
      w ??= "";
      i++;
    } else if (ch === "#" && w === null && (i === 0 || /[\s;&|(]/.test(c[i - 1]) || (c[i - 1] === ")" && closed === "("))) {
      const n = c.indexOf("\n", i); // a comment: an apostrophe or `<<` in it is text
      i = (n < 0 ? c.length : n) - 1;
    } else if (ch === "<" && c[i + 1] === "<" && c[i + 2] !== "<" && !PS && parens.at(-1) !== "a" && !((SHIFT.lastIndex = i), SHIFT.test(c))) {
      // A heredoc: its closing word, with quotes and backslashes taken out.
      let j = i + 2;
      const tabs = c[j] === "-";
      if (tabs) j++;
      while (c[j] === " " || c[j] === "\t") j++;
      let d = "";
      for (; j < c.length && !/[\s;&|()<>]/.test(c[j]); j++) {
        if (c[j] === "'" || c[j] === '"') {
          const n = c.indexOf(c[j], j + 1);
          const e = n < 0 ? c.length : n;
          d += c.slice(j + 1, e);
          j = e;
        } else if (c[j] === "\\") d += c[++j] ?? "";
        else d += c[j];
      }
      word();
      bodies.push({ d, tabs, owner: cur });
      i = j - 1;
    } else if (ch === "<" || ch === ">") {
      if (w !== null && /^\d+$/.test(w)) w = null; // the descriptor of `2>`
      word();
      // An input's source stays a word and is marked (`cat < .env`, `done < .env` read it); `>(…)` and `<(…)` are
      // process substitutions, their own segments; `<&3` duplicates a descriptor.
      to = c[i + 1] === "(" ? null : ch === ">" ? ">" : c[i + 1] === "<" ? "<<<" : c[i + 1] === "&" ? null : "<";
      while (c[i + 1] === "<" || c[i + 1] === ">" || c[i + 1] === "&" || c[i + 1] === "|") i++;
    } else if (ch === " " || ch === "\t" || ch === "\r") word();
    // In bash a `{` opens a group only as a word of its own and a `}` closes one only at a word's start; elsewhere they
    // are a word's text: `${PWD}/.env`, `{a,.env}`.
    else if (!PS && (ch === "{" || ch === "}") && (w !== null || (ch === "{" && i + 1 < c.length && !/\s/.test(c[i + 1])))) w = (w ?? "") + ch;
    else if (ch === "\n" || ";&|(){}".includes(ch) || (ch === "`" && !PS)) {
      // A case pattern's `)` (and its optional opening `(`) closes no paren: in `$(case a in a) cat .env;; esac)`
      // the `cat` runs inside the substitution. `;;`, `;&` and `;;&` end an item; a pattern follows.
      const cs = cases.at(-1)?.depth === parens.length ? cases.at(-1) : null;
      if (cs?.pat && ch === ")") {
        seg(false);
        cs.pat = false;
        closed = "(";
        continue;
      }
      if (cs?.pat && ch === "(" && c[i - 1] !== "$") continue;
      if (cs && ch === ";" && (c[i + 1] === ";" || c[i + 1] === "&")) {
        i += c[i + 1] === ";" && c[i + 2] === "&" ? 2 : 1;
        seg(false);
        cs.pat = true;
        continue;
      }
      // Unquoted: `env FOO=`date` node x`; a backtick inside double quotes closes below.
      const bare = ch === "`" && open.at(-1) !== "`";
      const opens = bare && !tick ? cur : null;
      const pipe = ch === "|" && c[i + 1] !== "|";
      if ((ch === "|" || ch === "&") && c[i + 1] === ch) i++; // `||` and `&&` are not pipes
      // An unquoted `$(…)` is a piece of the word around it (`$(pwd)/.env`): the outer segment and its word wait until
      // the substitution closes.
      if (ch === "(" && c[i - 1] === "$") {
        outer.push({ depth: parens.length, cur, w, to });
        cur = { words: [] };
        w = to = null;
      } else seg(pipe);
      if (opens) tick = opens;
      else if (bare) {
        resume(tick);
        tick = null;
      }
      if (ch === "(" && c[i - 1] === ">") cur.into = true; // a `>(…)`: what a `tee` writes reaches its input
      if (ch === "\n" && bodies.length) i = pastBodies(i);
      if (ch === "(") parens.push(c[i - 1] === "$" || c[i - 1] === "<" || c[i - 1] === ">" ? "$" : (c[i - 1] === "(" && c[i - 2] === "$") || parens.at(-1) === "a" ? "a" : "(");
      else if (ch === ")") {
        closed = parens.pop() ?? "(";
        if (outer.at(-1)?.depth === parens.length) ({ cur, w, to } = outer.pop());
      }
      // Back inside the double quotes a substitution closed.
      if (ch === "(" && open.length) open.push("(");
      else if ((ch === ")" && open.length && open.at(-1) !== "`") || (ch === "`" && open.at(-1) === "`")) {
        if (open.pop() !== "(") {
          q = '"';
          w = "";
          resume(cuts.pop());
        }
      }
    } else w = (w ?? "") + ch;
  }
  seg(false);
  // A `$(` never closed: the segments it interrupted end with the command.
  while (outer.length) {
    ({ cur, w, to } = outer.pop());
    seg(false);
  }
  return out;
}
// The command, with the script of a `sh -c '…'` and a heredoc or here-string body a shell runs split again in its
// place (two levels deep at most).
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);
const isCflag = (a) => /^-[a-z]+$/i.test(a) && a.includes("c"); // linear, where `^-[a-z]*c[a-z]*$` backtracked
// A command that runs its standard input as shell commands: a shell with no -c and no script file (or with -s), or
// ssh (shortcut: also when a remote command reads the body as data; narrow it if that denies work). An interpreter's
// body (`python3 - <<'PY'`) is program code, judged by the RAW rules only, as MCP `code` is: read as shell, Python's
// `set()` is a bare `set` (8 of the 2 334 local commands holding `<<`).
// A container's exec runs its command there on this standard input: `docker exec -i c sh`, `kubectl exec -i p -- sh`
// (shortcut: the first shell-named word is the command, so a container named `sh` misreads;
// fix it if that denies work).
const EXECS = new Set(["docker", "podman", "kubectl"]);
const runsInput = (cw) => {
  if (!cw) return false;
  const [name, args] = cw;
  if (EXECS.has(name) && args.includes("exec")) {
    const k = args.findIndex((a) => SHELLS.has(nameOf(a)));
    return k >= 0 && runsInput([nameOf(args[k]), args.slice(k + 1)]);
  }
  // The value of `-o`/`+o`/`-O`/`+O`, anywhere in a flag cluster (`-euo pipefail`, `-oe pipefail`), and the file
  // `/dev/stdin` are no script file.
  // The lookahead keeps it linear: `[a-zA-Z]*[oO][a-zA-Z]*$` backtracked on a long `-ooo…o!`.
  const file = (a, k) => !/^[-+]/.test(a) && !/^[-+](?=[a-zA-Z]*[oO])[a-zA-Z]+$/.test(args[k - 1] ?? "") && a !== "/dev/stdin";
  if (SHELLS.has(name)) return !args.some(isCflag) && (!args.some(file) || args.includes("-s"));
  return name === "ssh";
};
// ssh's remote command: the words after the host, past the options before and after it (a valued letter takes the rest
// of its cluster or the next word: `-i key`, `-p22`, `-oBatchMode=yes`; options after the host: `ssh host -p 2222 cmd`, `ssh host -- cmd`),
// joined; undefined when there are none.
const SSH_VALUED = "BbcDEeFIiJLlmOoPpQRSWw";
const remote = (args) => {
  const options = (k) => {
    for (; k < args.length && args[k].startsWith("-"); k++) {
      if (args[k] === "--") return k + 1;
      const v = [...args[k].slice(1)].findIndex((l) => SSH_VALUED.includes(l));
      if (v >= 0 && v === args[k].length - 2) k++;
    }
    return k;
  };
  const k = options(options(0) + 1);
  return k < args.length ? args.slice(k).join(" ") : undefined;
};
function segments(c, depth = 0) {
  const all = split(c);
  // A body piped into `tee` reaches the input of each `>(…)` right after it.
  const teed = (j) => {
    if (commandWord(all[j]?.words ?? [])?.[0] !== "tee") return false;
    while (all[++j]?.into) if (runsInput(commandWord(all[j].words))) return true;
    return false;
  };
  return all.flatMap((s, i) => {
    if (depth >= 2) return [s];
    const cw = commandWord(s.words);
    const at = cw && SHELLS.has(cw[0]) ? cw[1].findIndex(isCflag) : -1;
    // `eval` runs its words, joined, as a command, and so does ssh the words after its host.
    const script = cw?.[0] === "eval" ? cw[1].join(" ") : cw?.[0] === "ssh" ? remote(cw[1]) : at < 0 ? undefined : cw[1].slice(at + 1).find((a) => a !== "--");
    const fed = s.body !== undefined && (runsInput(cw) || (s.pipe && (runsInput(commandWord(all[i + 1]?.words ?? [])) || teed(i + 1))));
    return [s, ...(script === undefined ? [] : segments(script, depth + 1)), ...(fed ? segments(s.body, depth + 1) : [])];
  });
}
let parsed = null;
const segs = (c) => (parsed?.c === c ? parsed.s : (parsed = { c, s: segments(c) }).s);
// A segment's command word, past assignments, keywords and wrappers (with their options and numbers: `sudo -E`,
// `timeout 5`) and past `env`'s options and assignments to the command it runs (`env FOO=1 cmd`), as `[name, args]`:
// the name lower-case and without its folder (a case-insensitive disk runs /usr/bin/env for `ENV`); `["env", []]` when
// env runs none; null for a segment of assignments alone, and for `command -v NAME`, which only looks a name up. One
// walk by index, no copy per word: a repeated `env` stays linear.
const WRAPPERS = new Set(["sudo", "doas", "nice", "time", "command", "exec", "builtin", "nohup", "xargs", "timeout", "!", "if", "then", "do", "else", "elif", "while", "until"]);
// Per wrapper, the letters of its options that take a value.
const VALUED = { sudo: "ughpCD", doas: "u", timeout: "sk", xargs: "InPL" };
// Their long names that take the next word as the value (`sudo --user x`, `timeout --signal KILL`).
const VALUED_LONG = { sudo: ["--user", "--group", "--host", "--prompt", "--close-from", "--chdir"], timeout: ["--signal", "--kill-after"], xargs: ["--max-args", "--max-procs"] };
// A group's closing brace glued to the name is no part of it: zsh runs `{ env}`.
// Nor is a group's opening brace glued to it: zsh runs `{cat .env}` and `{env}`.
const nameOf = (w) => w.replace(/^.*[/\\]/, "").replace(/^\{+/, "").replace(/\}+$/, "").toLowerCase();
function commandAt(words, i) {
  for (; i < words.length; i++) {
    if (/^[A-Za-z_]\w*=/.test(words[i])) continue;
    const w = words[i].toLowerCase();
    if (w === "command" && /^-[a-z]*v/i.test(words[i + 1] ?? "")) return -1;
    if (!WRAPPERS.has(w)) return i;
    // An option that takes a value takes the next word too, when it ends its cluster (`sudo -u www-data`, `sudo -Eu x`).
    // `-n5` and `--signal=KILL` hold their value.
    const valued = VALUED[w];
    while (i + 1 < words.length && /^(-|\d)/.test(words[i + 1])) {
      i++;
      if ((valued && /^-[a-zA-Z]+$/.test(words[i]) && valued.includes(words[i].at(-1))) || VALUED_LONG[w]?.includes(words[i])) i++;
    }
  }
  return -1;
}
function commandWord(words) {
  let i = commandAt(words, 0);
  while (i >= 0 && nameOf(words[i]) === "env") {
    let k = i + 1;
    while (k < words.length && (/^-/.test(words[k]) || /^[A-Za-z_]\w*=/.test(words[k]))) k += /^(-u|--unset)$/.test(words[k]) ? 2 : 1;
    if (k >= words.length) return ["env", []];
    i = commandAt(words, k);
  }
  return i < 0 ? null : [nameOf(words[i]), words.slice(i + 1)];
}

// An environment dump, piped or not (no names-only or grep exception): a no-argument `env`, `printenv` with
// no name (`printenv -0`), `set`, `export` (or `export -p`), `declare` or `typeset` with only `-x` / `-p`, or
// PowerShell's `env:` drive listed. `env FOO=1 cmd` runs cmd, which is judged instead.
const LISTS = new Set(["get-childitem", "gci", "dir", "ls", "get-item", "gi"]);
function dumps(seg) {
  const cw = commandWord(seg.words);
  if (!cw) return false;
  const name = cw[0];
  // A group's closing brace glued to the last argument is no part of it: zsh runs `{ export -p}`.
  const args = cw[1].map((a) => a.replace(/\}+$/, ""));
  const plain = args.filter((a) => !a.startsWith("-"));
  // A segment cut at a substitution in its last assignment (`env FOO="$(date)" node x`) runs the command word of the
  // segment that word goes on in, past a further substitution in it (`"$(a)$(b)"`), if that has one; that
  // segment is judged on its own, so a bare `env` there still dumps.
  const runs = () => {
    if (!seg.rest || !/^[A-Za-z_]\w*=/.test(seg.words.at(-1))) return false;
    let r = seg.rest;
    while (r.rest && commandWord(r.words) === null) r = r.rest;
    return commandWord(r.words) !== null;
  };
  return (
    (name === "env" && !runs()) ||
    (name === "printenv" && !plain.length) ||
    (name === "set" && !args.length) ||
    (name === "export" && args.every((a) => a === "-p")) ||
    ((name === "declare" || name === "typeset") && args.every((a) => /^-[xp]+$/.test(a))) ||
    (LISTS.has(name) && plain.length === 1 && /^env:[\\/]?\*?$/i.test(plain[0])) ||
    // npm's built-in `env` script lists the environment.
    (name === "npm" && /^run(?:-script)?$/.test(plain[0] ?? "") && plain[1] === "env")
  );
}

// A file read by a read verb (the segment's command word is one, and a word names the file) or as an input
// redirection's source, whatever the command. A template dotenv file (`.env.example`, `.sample`, `.template`, `.dist`)
// and a public key are exempt.
// PowerShell's `gc` and `type` are Get-Content; bash's `type` reads no file.
const READ = new Set(["cat", "less", "more", "head", "tail", "bat", "grep", "rg", "sed", "awk", "source", ".", "xxd", "od", "strings", "base64", "get-content", ...(PS ? ["gc", "type"] : [])]);
// In a bash word a `\` escapes (`'^\.env'` is a pattern); in PowerShell and in an MCP locator it separates folders.
const ANY_DIR = /^.*[/\\]/;
const ANY_KEY = /(?:^|[/\\])\.ssh[/\\]+id_[^/\\]*$/i;
const DIR = PS ? ANY_DIR : /^.*\//;
const KEY = PS ? ANY_KEY : /(?:^|\/)\.ssh\/+id_[^/]*$/i;
// A negated glob (`rg --glob '!**/.env*'`) leaves the file out of a search, so it names no path.
// The boundary: only a name that starts with `.env` is a dotenv file. A name that ends in `.env` (`prod.env`,
// `versions.env`) is not: measured 2026-12-01, every such read in 14 days of local sessions (35) named a file of
// version pins, none a secret.
const DOTENV = (w, dir = DIR) => {
  const b = w.replace(dir, "");
  return !w.startsWith("!") && /^\.env(?:[.*?[][^/\\]*)?$/i.test(b) && !/\.(example|sample|template|dist)$/i.test(b);
};
const SSH_KEY = (w, key = KEY) => key.test(w) && !/\.pub$/i.test(w);
// A grep or rg pattern names no file (`rg -n '.env' src` searches for the text): with no -e, -f,
// --regexp or --file, the first word that is no option and no glob's or `--include`'s value is the pattern, left out.
const operands = ([name, args]) => {
  if ((name !== "grep" && name !== "rg") || args.some((a) => /^-[a-zA-Z]*[ef]|^--(?:regexp|file)\b/.test(a))) return args;
  const k = args.findIndex((a, j) => (!a.startsWith("-") || args[j - 1] === "--") && !/^(?:-g|--i?glob|--include)$/.test(args[j - 1] ?? ""));
  return k < 0 ? args : args.filter((_, j) => j !== k);
};
const readOf = (name) => {
  // A brace expansion's pieces are named too: `{a,.env}` (the pieces, as for Grep's glob). So is a word glued to
  // a group's closing brace, which zsh runs: `{ cat .env}`.
  const named = (a) => name(a) || (/[{}]/.test(a) && a.split(/[{},]/).some((p) => name(p)));
  return {
    test: (c) =>
      segs(c).some((s) => {
        if (s.ins?.some(named)) return true;
        const cw = commandWord(s.words);
        if (cw === null) return false;
        // `git show REV:PATH` prints the file at a revision.
        if (cw[0] === "git" && cw[1].includes("show")) return cw[1].some((a) => a.includes(":") && named(a.replace(/^[^:]*:/, "")));
        return READ.has(cw[0]) && operands(cw).some(named);
      }),
  };
};

// The deny names the surface and the safe way on: per surface, unless the rule brings its own. It never says how to
// switch the guard off (the user's systemMessage does).
const SAFE = {
  gitlab: "Ask the user for what the work needs, or ask them to do that step in the GitLab UI. Never ask for a token or a secret value. (Reading repository FILE content in GitLab is still allowed — only secret VALUES are off limits.)",
  github: "Ask the user for what the work needs: `gh` uses its stored login by itself, so no command needs the token. (`gh run view --log` and `gh secret list` stay allowed — only token VALUES are off limits.)",
  gitea: "Ask the user for what the work needs, or ask them to do that step in the Gitea UI. Never ask for a token or a secret value. (Reading repository FILE content in Gitea is still allowed — only secret VALUES are off limits.)",
  local: "Ask the user for the one value the work needs.",
};
// Names only: `env | cut -d= -f1` prints a multi-line value's continuation lines. Double-quoted for Windows
// PowerShell 5.1.
const NAMES = "`node -e \"console.log(Object.keys(process.env).join('\\n'))\"`";
const ENV_SAFE = `List the names with ${NAMES}, or read one variable that holds no secret with \`printenv NAME\`.`;
// A forge rule's `what` names its forge, and a login file or a token variable is local, so no "out of <forge>".
const denyText = (what, surface, safe = SAFE[surface]) =>
  `${surface === "local" ? `never read a local credential (${what}).` : `never read ${what}.`} ${safe}`;
// A RAW rule reads the text, so it also fires on a name the command only mentions; the way on is then a tool.
const NAMED = "If the command only names it (a search pattern, a commit message, text written to a file), nothing was read: search with the Grep tool, write the text with the Write tool, or use `git commit -F <file>`.";

// Each rule: [a regex, an inOrder chain or a { test }, over the whole command; what it would have read; the surface it
// guards: gitlab, github, gitea or local; "cmd" for a `glab`, `gh` or `tea` command rule, which a SEARCH does not apply
// to the text of its pattern; its own safe way on, if any]. REST and FILES also judge an MCP or ReadMcpResourceTool
// call's locators, FILES a Read or Grep call's too.
// A Gitea endpoint path, at the spec's own positions (a scope, then the endpoint, to the end of the path), so a
// repository file path, a repository or a branch name never matches: under `/api/v1/` on any host, and after `tea api`
// in tea's relative form too (tea adds `/api/v1/` itself).
const SEG = String.raw`[^/?#\s'"();|&<>\`]+`;
const SCOPE = String.raw`(?:repos/${SEG}/${SEG}|orgs/${SEG}|user|admin)`;
const END = String.raw`/?(?=$|[?#\s'"();|&<>\`])`;
const endpoint = (path, what) => [
  [inOrder(WORD, new RegExp(String.raw`/api/v1/(?:${path})${END}`, "i")), what, "gitea"],
  // Any run of leading slashes: tea 0.16.0 serves `//repos/…` (measured; `./repos/…` answers 404). Linear: a
  // match starts only after a blank or a quote, and each such run is scanned once.
  [inOrder(CHAIN, /\btea\b/i, /\bapi\b/i, new RegExp(String.raw`(?:^|[\s'"])(?:https?://[^/\s'"]*)?/*(?:api/v1/)?(?:${path})${END}`, "i")), what, "gitea", "cmd"],
];
const REST = [
  // Direct REST calls to the value surface, whatever client is used (curl / xh / wget / http).
  [
    inOrder(
      WORD,
      /\/api\/v4\//i,
      /\b(variables|secure_files|deploy_keys|deploy_tokens|personal_access_tokens|access_tokens|impersonation_tokens|runners)\b/i,
    ),
    "a GitLab secret-value endpoint (variables / secure files / deploy keys / tokens)",
    "gitlab",
  ],
  [inOrder(WORD, /\/api\/v4\//i, /\/jobs\//i, /\/(trace|artifacts)/i), "a GitLab job log or artifact (which can echo a secret)", "gitlab"],
  // GitHub's REST API never returns a secret's value (https://docs.github.com/en/rest/actions/secrets), so there is
  // no endpoint rule, and `gh secret list` shows names only.
  // Gitea's value endpoints. Each sourced from the Gitea API spec v28.4.0,
  // https://raw.githubusercontent.com/go-gitea/gitea/v28.4.0/templates/swagger/v1-swagger.generated.json, at the
  // definition or path named. Its actions secrets return names only (#/definitions/Secret) and stay allowed.
  // #/definitions/ActionVariable: `data` is the value.
  ...endpoint(String.raw`${SCOPE}/actions/variables(?:/${SEG})?`, "a Gitea Actions variable value"),
  // #/responses/RegistrationToken: the `token` header.
  ...endpoint(String.raw`${SCOPE}/(?:actions/)?runners/registration-token`, "a Gitea runner registration token"),
  // #/definitions/AccessToken (`sha1`, from users/{username}/tokens) and #/definitions/DeployKey (`token`, from
  // repos/{owner}/{repo}/keys/tokens).
  ...endpoint(String.raw`(?:users/${SEG}/tokens(?:/${SEG})?|repos/${SEG}/${SEG}/keys/tokens)`, "a Gitea access or deploy token"),
  // #/definitions/OAuth2Application: `client_secret`.
  ...endpoint(String.raw`user/applications/oauth2(?:/${SEG})?`, "a Gitea OAuth2 client secret"),
  // #/definitions/Hook: `authorization_header`.
  // At most two segments past `hooks` (`hooks/{id}/tests`, `hooks/git/{id}`): an open `*` scanned to the end of the
  // word from every `/api/v1/`, quadratic on a repeated path.
  ...endpoint(String.raw`${SCOPE}/hooks(?:/${SEG}){0,2}`, "a Gitea webhook's authorization header"),
  // #/paths/~1repos~1{owner}~1{repo}~1actions~1jobs~1{job_id}~1logs and …~1actions~1runs~1{run}~1logs.
  ...endpoint(String.raw`repos/${SEG}/${SEG}/actions/(?:jobs|runs)/${SEG}/logs`, "a Gitea Actions log (which can echo a secret)"),
  // #/paths/~1repos~1{owner}~1{repo}~1actions~1artifacts~1{artifact_id}~1zip.
  ...endpoint(String.raw`repos/${SEG}/${SEG}/actions/artifacts/${SEG}/zip`, "a Gitea Actions artifact (which can echo a secret)"),
];
// Credential files, named anywhere in the command.
const FILES = [
  [/glab-c/i, "the local `glab` credential store (it holds the GitLab token)", "gitlab"], // glab-cli, also as a glob
  [/\bgh[/\\]+(?:hosts|h[\w-]*[*?[])/i, "the `gh` login file (it holds the GitHub token)", "github"],
  [/\btea[/\\]+(?:conf|c[\w-]*[*?[])/i, "the `tea` login file (it holds the Gitea token)", "gitea"],
  [/\.git-credentials\b/i, "git's credential store", "local"],
  [/(?<![\w-])[._]netrc\b/i, "a .netrc file", "local"],
  [/\.aws[/\\]+(?:credentials|c[\w-]*[*?[])/i, "the AWS credentials file", "local"],
  [/\.docker[/\\]+config\.json\b/i, "the Docker credentials file", "local"],
  [/\.pypirc\b/i, "a .pypirc file", "local"],
  [/\.npmrc\b/i, "an .npmrc file", "local"],
];
const KEY_SAFE = "Use it by name (`ssh -i`, `ssh-add`) without printing it; the public key is the `.pub` file.";
const DOTENV_SAFE = "Read `.env.example` for the names it holds, or ask the user for the one value the work needs.";
// RAW reads the raw text; SPLIT judges the command by its shell words, and runs after every RAW rule (every rule
// an earlier version had is a RAW one), so a slow or failing split can only ever cost one of its own denies.
const RAW = [
  // `glab` subcommands that print secret values (variable/secret get|list|export, token, job log).
  [inOrder(CHAIN, GLAB, /\b(variable|variables|secret|secrets|token|tokens)\b/i), "a GitLab CI/CD variable, secret or token value", "gitlab", "cmd"],
  [inOrder(CHAIN, GLAB, /\bci\b/i, /\b(trace|artifact|artifacts)\b/i), "a GitLab job log or artifact (which can echo a secret)", "gitlab", "cmd"],
  // An escaped blank (`glab\ api`) still separates the words inside an option's value.
  [new RegExp(String.raw`${GLAB.source}[\s\\]+api\b`, "i"), "the GitLab REST API (its value endpoints return secrets in plaintext)", "gitlab", "cmd"],
  [inOrder(CHAIN, GLAB, /\bauth\b/i, /\bstatus\b/i, /\s-t\b|\s--show-token\b/i), "the GitLab token (`glab auth status -t` prints it)", "gitlab", "cmd"],
  [/\b(GITLAB_TOKEN|GITLAB_PRIVATE_TOKEN|GLAB_TOKEN|GL_TOKEN|CI_JOB_TOKEN)\b/, "a GitLab token from the environment", "gitlab"],
  [inOrder(CHAIN, GH, /\bauth[\s\\]+token\b/i), "the GitHub token (`gh auth token` prints it)", "github", "cmd"],
  [inOrder(CHAIN, GH, /\bauth\b/i, /\bstatus\b/i, /\s-t\b|\s--show-token\b/i), "the GitHub token (`gh auth status -t` prints it)", "github", "cmd"],
  [/\b(GH_TOKEN|GITHUB_TOKEN)\b/, "a GitHub token from the environment", "github"],
  // Gitea, always on: the names are its own.
  [/\b(GITEA_TOKEN|GITEA_SERVER_TOKEN)\b/, "a Gitea token from the environment", "gitea"],
  ...REST,
  ...FILES,
  // core: the keychain and git's credential helpers.
  [inOrder(CHAIN, /\bgit\b/i, /\bcredential\b/i, /\b(fill|get)\b/i), "a stored git credential", "local"],
  [inOrder(CHAIN, /\bgit-credential-\w+\b/i, /\bget\b/i), "a stored git credential", "local"],
  [inOrder(CHAIN, /\bsecurity\s+find-(internet|generic)-password\b/i, /\s-(?=[a-zA-Z]*[wg])[a-zA-Z]+\b/i), "a keychain password", "local"],
  [/\bsecurity\s+dump-keychain\b/i, "the keychain's contents", "local"],
  // core: the environment.
  // A hyphen glued on the right makes the word part of a name (`dev-env-p1.md`, `env-local.mjs`), never a command;
  // on the left it can still run (`${X:-env}`), so the left side keeps `\b`. A pipe follows the word itself, past
  // no letter (`${X:-env} |`, `process.env)' |`, `env 2>&1 |`), so `set -e; ls | grep secret` and `env FOO=1 cmd |
  // grep token` match nothing; the grep may stand further down the pipe (`echo env | sh | grep token`).
  // `[^|a-z_]*` stops at a letter, so a run of `env)env)…` is scanned once. Program code's `.env` (`process.env, null,
  // 2)' | grep`) reaches the pipe past letters too, to the next such `.env`, so a run of `x.env,…` is scanned
  // once; `.env.x` names one variable or a file, never the environment, except Deno's `.env.toObject()`. Ruby's
  // `ENV.` (`ENV.to_h`, `ENV.each { |k, v| …`), upper-case only, reaches the pipe the same way, to the next `ENV.`;
  // a bare `ENV` stays a word (`grep ENV Dockerfile | grep token`).
  [inOrder(LINE, /\b(?:(?<=\.)env(?:\.toObject)?(?![\w.-])(?=(?:[^|.]|\.(?!env(?:\.toObject)?(?![\w.-])))*\|)|(?-i:ENV(?=\.)(?=(?:[^|E]|\BE|\bE(?!NV\.))*\|))|(?:env|printenv|set|export)(?![\w-])(?=[^|a-z_]*\|))/i, /\|\s*grep\b/i, /(token|secret|passw)/i), "a token from the environment", "local", , `List the names with ${NAMES}; a token's value stays with the user.`],
];
const SPLIT = [
  // A private ssh key is named without being printed (`ssh -i`, `ssh-add`, `chmod`), so only a read verb denies.
  [readOf(SSH_KEY), "a private ssh key", "local", , KEY_SAFE],
  [readOf(DOTENV), "a .env file", "local", , DOTENV_SAFE],
  [{ test: (c) => segs(c).some(dumps) }, "the whole environment", "local", , ENV_SAFE],
];
// An MCP or ReadMcpResourceTool locator: a REST endpoint, a credential file, or the path of a dotenv file or a
// private ssh key. A Read or Grep one by the same rules but REST (PATH_RULES).
const LOCATOR_RULES = [
  ...REST,
  ...FILES,
  [{ test: (l) => SSH_KEY(l, ANY_KEY) }, "a private ssh key", "local", , KEY_SAFE],
  [{ test: (l) => DOTENV(l, ANY_DIR) }, "a .env file", "local", , DOTENV_SAFE],
];
const PATH_RULES = LOCATOR_RULES.slice(REST.length);

// SEARCH below is for the Bash tool only: Windows PowerShell 5.1 splits a native argument at a `"` inside '…', and
// PowerShell ends a '…' string at a typographic single quote (U+2018 to U+201B). Its quoted word holds neither, nor a
// newline, in case of another shell, and does not start with `-`: quotes do not stop an option. It is matched on
// `raw`, what the shell runs (a folded `\⏎` glues words there).
const BASH = payload.tool_name === "Bash";
const SQ = "'(?!-)[^'\"\\u2018-\\u201b\\r\\n]*'"; // a plain string: `\\u` reaches the regex as `\u`

// The search for `glab …` text (see the header). Every short flag listed runs nothing in rg, BSD grep, ugrep or
// git grep; a word holding `$`, a backtick, `<`, `>`, `|`, `;`, `&`, `"`, `\`, a glob or a newline breaks the shape.
const WORDS = String.raw`(?:[ \t]+(?:-[nrRilLcvwoEFHhsSxIqN]+|(?!-)[\w./~-]+))*`;
const SEARCH = new RegExp(String.raw`^[ \t]*(?:grep|rg|git[ \t]+grep)${WORDS}[ \t]+${SQ}${WORDS}[ \t]*$`);
const text = BASH && SEARCH.test(raw) ? cmd.replace(/'[^']*'/, "''") : cmd;

try {
  const hit = (rules, s, t = s) => (s ? rules.find(([re, , , kind]) => re.test(kind === "cmd" ? t : s)) : undefined);
  // Every RAW rule, on the command, the code and each locator, before the split of the command.
  const said = hit(RAW, cmd, text) ?? hit(RAW, code);
  const rule = said ?? locs.reduce((found, l) => found ?? hit(LOCAL ? PATH_RULES : LOCATOR_RULES, l), undefined) ?? hit(SPLIT, shell);
  if (rule) {
    const [, what, surface, , safe] = rule;
    emitDeny(`${denyText(what, surface, safe)}${said ? ` ${NAMED}` : ""}`);
  }
} catch {
  process.exit(0);
}
process.exit(0);
