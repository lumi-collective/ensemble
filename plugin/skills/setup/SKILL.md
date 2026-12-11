---
name: setup
description: Set up the ensemble method in this project. It asks where ensemble works (every project or this one) and which profile. It asks the placeholder values the profile needs. It proposes the commands.json checks, the format command and the package-manager discourage entries, based on what the project already has. It shows the permissions.deny lines that keep dotenv files out of Read and Grep, and the user adds them. It writes each file only after the user's yes. It ends with what is on and why the rest is not. Run it again to change the answers. `/ensemble:setup check` only reports what is on. It writes and asks nothing.
disable-model-invocation: true
---

# /ensemble:setup: wire the ensemble method into this project

Run from the project root. **Show every change before making it, and make it only after the user's yes.** Keep
whatever the user already has: add to a file, never rewrite or drop a line, key or value they did not ask to change.
Install nothing, commit nothing, delete nothing, and turn no hook on or off. When you cannot ask (no AskUserQuestion,
for example in a headless run), print what you would write and write nothing.

**`/ensemble:setup check`** (the argument is `check`): run step 1, then report as step 7 does, and nothing else.
Write nothing and ask nothing: no AskUserQuestion.
In the report, list the files that exist instead of what was written, and leave out the line about a new session.
Report each item from the files as they are now: with no `.claude/commands.json`, `format-on-edit` and
`command-check` have nothing to run, `dod-gate` runs only its test-weaken check, and the report says so. What setup
would propose from step 1 goes in one closing line at most.

## 1. Look around, read only

- `git rev-parse --show-toplevel`. Not a git repository: say once that the hooks work without git, but `dod-gate`
  then re-runs every check at each turn end (skipping an unchanged tree needs git), and suggest `git init`. Then go
  on.
- Read what exists: `CLAUDE.md`, `.claude/CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `~/.claude/CLAUDE.md`,
  `.claude/commands.json`, `.claude/rules/`, and the three ensemble files: `~/.claude/ensemble.json`,
  `.claude/ensemble.json`, `.claude/ensemble.local.json`. For a hot-core import line, also read the same CLAUDE
  files in the folders above the project, and the files they import.
- The profile saved in `/config`, that key only (the file can hold secrets under `env`, so never print it whole).
  Run (Node.js is there, the hooks need it):
  `node -e "const f=require('os').homedir()+'/.claude/settings.json';let t,s;try{t=require('fs').readFileSync(f,'utf8')}catch(e){console.log((e.code==='ENOENT'?'no file: ':'cannot read: ')+f);process.exit(e.code==='ENOENT'?0:1)}try{s=JSON.parse(t.trimStart())}catch{console.log('not valid JSON: '+f);process.exit(1)}console.log(s?.pluginConfigs?.['ensemble@ensemble']?.options?.profile ?? '')"`;
  and whether `ENSEMBLE_PROFILE` is set (`printenv ENSEMBLE_PROFILE`).
- The `permissions.deny` key of `~/.claude/settings.json` and of the project's `.claude/settings.json`, that key
  only, for the same reason. For each of the two files, run
  `node -e "const f=process.argv[1];let t,s;try{t=require('fs').readFileSync(f,'utf8')}catch(e){console.log((e.code==='ENOENT'?'no file: ':'cannot read: ')+f);process.exit(e.code==='ENOENT'?0:1)}try{s=JSON.parse(t.trimStart())}catch{console.log('not valid JSON: '+f);process.exit(1)}console.log(JSON.stringify(s?.permissions?.deny ?? []))" FILE`,
  with `FILE` the absolute path.
- These readers print only a file's name when they cannot use it, never a line of it: `no file: FILE` (it holds no
  line), `cannot read: FILE`, or `not valid JSON: FILE`. Do not read the file any other way.
- `claude plugin list`: where `ensemble` is installed now (user, project or local scope).
- **The runtime.** Each problem names its fix:
  - `node --version`. Not found, or below 24: an error. The hooks need Node.js 24 or later on PATH; the fix is in
    the README's Install section. From 24.0 to 24.7: one line, that wildcards in a spec's `paths:` do not match, only
    literal paths and folder prefixes (24.8 fixes it).
  - `claude --version`. Below 2.1.271, the minimum in the plugin manifest: an error, with the fix `claude update`.
  - On Windows only: whether `ENSEMBLE_SHELL` is set (`printenv ENSEMBLE_SHELL`) or Git Bash is installed
    (`CLAUDE_CODE_GIT_BASH_PATH`, else `where.exe bash`). Neither: checks written as shell code are skipped; the fix
    is Git for Windows, or `ENSEMBLE_SHELL` naming a POSIX sh (the README's Configure section).
  - Say this one line as a possibility, not a finding: an app started from the Dock or a launcher (the desktop app,
    an IDE) can get a narrower PATH than the terminal, so a `node` the terminal finds can be missing there, and every
    hook then shows `Executable not found in $PATH`. To check, compare `command -v node` in a session of that app
    with the same command in a terminal.
- **Checks** the project already has. Propose only these, never a tool the project does not use:
  - `package.json` scripts: `test`, `lint`, `typecheck`;
  - `Makefile` targets: `test`, `lint`, `check`;
  - `pyproject.toml`: pytest, `ruff check`, mypy;
  - `Cargo.toml`: `cargo test`, `cargo clippy`;
  - `go.mod`: `go test ./...`, `go vet ./...`;
  - the commands an existing `AGENTS.md` names for testing and linting.
- **A formatter** that takes one file name, since `format-on-edit` appends the edited file's name, and that the
  project already depends on (prettier in `devDependencies`, else `npx` would download it at every edit): prettier
  (`npx prettier --write`), black, `ruff format`, `gofmt -w`, `rustfmt`. Never a whole-tree command such as
  `npm run format`, `make fmt` or `cargo fmt`: with a file name appended it reformats the whole tree or fails.
- **Lockfiles** in the project root, for the package manager the project uses:

  | Lockfile | Use | Discourage |
  | --- | --- | --- |
  | `pnpm-lock.yaml` | `pnpm` | `npm`, `yarn`, `bun` |
  | `yarn.lock` | `yarn` | `npm`, `pnpm`, `bun` |
  | `bun.lock` or `bun.lockb` | `bun` | `npm`, `pnpm`, `yarn` |
  | `uv.lock` | `uv` | `pip`, `pip3` (use `uv pip`), `poetry` |
  | `poetry.lock` | `poetry` | `pip`, `pip3`, `uv` |
  | `package-lock.json` (only in a mixed repository) | `npm` | `pnpm`, `yarn`, `bun` |

  The JavaScript and the Python rows are separate: a repository with one lockfile of each takes both sets. Two
  lockfiles of one language make a mixed repository; `package-lock.json` alone proposes nothing.

## 2. Where, and which profile

Ask both in one AskUserQuestion call:

- **Where ensemble works:**
  - every project (user scope; one project turns it off with `"ensemble@ensemble": false` under
    `enabledPlugins` in its `.claude/settings.local.json`);
  - this project, only for me (local scope);
  - this project, for everyone who clones it (project scope: the tracked `.claude/settings.json` names the plugin).

  When the plugin is not installed at that scope yet, print the command and let the user run it:
  `claude plugin install ensemble@ensemble --scope user` (or `local`, `project`).
- **The profile**, the always-loaded directives the hooks give each session and each sub-agent:
  `light` (nine short directives, no placeholder; recommended for a first install), `full` (the whole hot core,
  with the six placeholders the core names) or `off` (none). The plugin's `profile` option in `/config` sets it for
  every project too; a project's ensemble file wins over it, and it wins over `~/.claude/ensemble.json`. It also sets
  the default of the `memory-lint` and `refs-check` hooks (on only in `full`) and of `playbook-hints` (on in `light`
  and `full`, off with `off`). When step 1 found a hot-core import
  line (step 5 lists where), say so with this question: `off` keeps that line as the user's own copy, and `light`
  or `full` needs it removed.

The answers go in one ensemble file, the one that matches the first answer: `~/.claude/ensemble.json` (every
project), `.claude/ensemble.local.json` (only me) or `.claude/ensemble.json` (everyone). For
`.claude/ensemble.local.json`, check `git check-ignore -q .claude/ensemble.local.json`; when it is not ignored,
offer the line `.claude/ensemble.local.json` for `.gitignore`. With the profile, the file takes the tracker when
step 3 has one (no hook reads the tracker yet). With `full`:

```json
{ "version": 1, "profile": "full", "tracker": "GitHub Issues of me/my-app" }
```

When step 1 found a profile saved in `/config` and the answer is every project, the option wins over
`~/.claude/ensemble.json`: write no `profile` there, and tell the user to change the plugin's `profile` option in
`/config` instead. When `ENSEMBLE_PROFILE` is set, say that it wins over every file and the option.

An existing file keeps its other keys (such as `hooks`); change only `profile` and `tracker`, and add
`"version": 1` when it has none.

## 3. The placeholder values

`light` names no placeholder: skip this step, ask nothing. For `full`, ask the six the core names. First collect the values
already set: a line such as `` `{code-repo}` = me/my-app `` in `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md` or a file in
`.claude/rules/`. Ask only for the ones the profile names that have no value, plus the ones the user wants to change.
Ask with AskUserQuestion, at most four questions per call, the detected value first and marked (Recommended):

| Placeholder | What it is | Default |
| --- | --- | --- |
| `{tracker}` | the tracker whose id is a work item's identity | the forge's issues, else `none: <path of a status file>` |
| `{code-repo}` | the app repository | the origin remote |
| `{output-dir}` | where reports, plans and inventories go | `_bmad-output/` when BMad is installed; else ask, proposing a folder no docs site publishes, such as `notes/` |
| `{artifacts}` | claude.ai artifacts: `offer`, `ask` or `request-only` | `request-only` |
| `{language-policy}` | which language chat, docs and memory use | one language for all three |
| `{visual-tool}` | where visual work goes | none |

For `full`, the last three go in one question: keep the defaults, or name the ones to change.

Write the new values to `.claude/rules/ensemble.md`. Claude Code loads every file in `.claude/rules/` at session
start, so the values reach every session. A value already set elsewhere stays where it is: do not copy it here.
When the file exists, change only the lines the user changed and keep every other line. Show the file, or the
change, and write on a yes:

```markdown
# ensemble values

Written by /ensemble:setup; run it again to change them.

- `{tracker}` = GitHub Issues of me/my-app
- `{code-repo}` = me/my-app
```

## 4. `.claude/commands.json`

- `checks`: the fast checks from step 1, through the project's own entry point (`["npm", "run", "lint"]`,
  `["make", "test"]`; with a lockfile, its manager: `["pnpm", "run", "lint"]`), never a copy of what the script runs
  today, which can change. Each runs when a turn ends, with a 180-second limit, so leave out a long end-to-end suite.
- `format`: the formatter from step 1, or none when unsure.
- `discourage`: from the lockfile table in step 1, one entry per discouraged tool, `{ "tool": "npm", "use": "pnpm" }`
  (`"use": "uv pip"` for `pip` and `pip3` under `uv.lock`). `command-check` compares `tool` with the command's first
  word only, so `npx`, `python -m pip` or `pnpm exec npm` pass, and it denies only when the first word of `use` is
  installed. Add only the entries whose `tool` the list does not have yet. In a mixed repository show the entries for
  each lockfile and ask which manager the project uses, or none; when you cannot ask, print both sets and add none.
- Write a new command as a list (`["npm", "test"]`). A list starts its program without a shell. On Windows a `.cmd`
  launcher such as `npm` or `npx` with arguments still runs through Git Bash, and is skipped without it; a check
  written as `["node", "scripts/check.mjs"]` runs everywhere.
- For an existing file, add only new keys and new `discourage` entries: never rewrite, reorder or remove the user's
  commands, and leave a string command a string. Show the change and ask: write it, change it, or skip it.

```json
{ "checks": { "lint": ["npm", "run", "lint"], "test": ["npm", "test"] }, "format": ["npx", "prettier", "--write"] }
```

## 5. `AGENTS.md`

Claude Code reads `AGENTS.md` only while the project has no `CLAUDE.md`, `.claude/CLAUDE.md` or
`CLAUDE.local.md`. So in a project that has an `AGENTS.md` and none of those, never create one of them: the setup
writes only `.claude/rules/` and the ensemble files, which do not count. When the project has both and `CLAUDE.md` does
not import `AGENTS.md`, say in one line that Claude Code reads `CLAUDE.md` only, and leave it.

The hot core needs no import line: the hooks give it by the profile, to the session and to every sub-agent. An
`@…/CLAUDE.hot.md` or `@…/CLAUDE.hot.light.md` line, in `~/.claude/CLAUDE.md`, in a `CLAUDE.md`,
`.claude/CLAUDE.md`, `CLAUDE.local.md` (or the `AGENTS.md` Claude Code reads instead) of the project or a folder
above it, or in a file one of these imports, loads a second copy unless the profile is `off`. When you find one,
name the file and the line, and ask:
- remove the line (recommended: one copy everywhere, Explore and Plan sub-agents included); tell the user to delete
  it;
- keep it as the user's own copy, with the profile `off`: the hooks then give no hot core and, where BMad is
  visible, no BMad delegation rules; Explore and Plan sub-agents get no core; and `memory-lint`, `refs-check` and
  `playbook-hints` stay off unless a `hooks` key turns them on. Where the profile comes from `/config` or `ENSEMBLE_PROFILE`, say
  where to set `off`.

## 6. The `permissions.deny` lines

Claude Code keeps a file that `permissions.deny` names out of the Read and Grep tools' results. So a dotenv file
stays out of a search that `secret-guard` lets through, such as a Grep of the project.

The setup never writes a settings file. It shows the lines, and the user adds them.

- Show the lines that neither settings file holds yet: `Read(**/.env)` and `Read(**/.env.local)`. Show
  `Read(**/*.pem)` and `Read(**/*.key)` only when the user asks for more, because a certificate is often read on
  purpose.
- Never show `Read(**/.env.*)`. It also hides `.env.example`, which shows the names a project needs.
- Say where the lines go: the `deny` list under `permissions` in `~/.claude/settings.json` (every project) or in the
  project's `.claude/settings.json` (everyone who clones it). Show them as items to add to that list, never a
  settings file:

```json
"Read(**/.env)",
"Read(**/.env.local)"
```

- Say it in plain words: if the file already has a `permissions` key, add the items to its `deny` list (or add a
  `deny` list to it). Do not paste a second `permissions` key: only one of the two would count, and nothing would
  say so. Only a file with no `permissions` key gets a new one: `"permissions": { "deny": [...] }`.
- If step 1 printed `not valid JSON` or `cannot read` for a settings file, name the file and say so.

## 7. Report

End with a short list:
- each file: written, left as it was, or skipped; and any install command the user still has to run;
- the runtime from step 1: the Node.js and Claude Code versions, and on Windows the POSIX shell, each problem with
  its fix;
- what is on, and why the rest is not:
  - the hot core: from the hooks by the profile, or none (`off`), and any import line of it, named as a second copy
    when the profile is not `off`; for the profile, where it comes from, the first that sets it: `ENSEMBLE_PROFILE`,
    `.claude/ensemble.local.json`, `.claude/ensemble.json`, the `/config` option, `~/.claude/ensemble.json`, else the
    default `light`;
  - `dod-gate`: the number of checks, or none; and its test-weaken check, on or off, and what sets it:
    `ENSEMBLE_DOD_TEST_WEAKEN`, else the old `ENSEMBLE_DOD_TEST_SHRINK=on` or `DOD_TEST_SHRINK=1`, else the profile
    (on in `light` and `full`, off in `off`);
  - `format-on-edit`: the `format` command, or none;
  - `command-check`: `discourage` entries, or none;
  - the `permissions.deny` lines: which of `Read(**/.env)` and `Read(**/.env.local)` each settings file holds, as
    step 1 read them;
  - every hook switched off by an `ENSEMBLE_<HOOK>` variable or a `hooks` key in an ensemble file, with where; a
    project's file can only tighten a guard (`secret-guard`, `command-check`, `model-guard`), so name a
    looser value there (an `off`, or a `warn` under a stricter `deny`) as ignored;
  - an old `tool-contract` or `code-review-reminder` key or variable: these still work in this release (a variable
    beats every file, and in one file the `command-check` key beats the old key), and the next release drops them;
    name each with its `command-check` value;
  - the code-review reminder starts off: `"hooks": { "command-check": "all" }` turns it on; `memory-lint` and
    `refs-check` start on only in the `full` profile, `playbook-hints` in `light` and `full`, and the same key with
    `on` or `off` overrides the profile;
- not in `check`: that the profile, a removed import line and the rules file take effect in a new session, not in
  this one.
