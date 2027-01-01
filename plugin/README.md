# ensemble (plugin)

The hooks, scripts and four skills of the ensemble method. The always-loaded directives live in `method/`.
`method-sync-check` gives them by profile at each session start. `subagent-brief` gives them to each sub-agent.
The repository README has more.

## Install

```bash
claude plugin marketplace add lumi-collective/ensemble
claude plugin install ensemble@ensemble
```

Use Claude Code from the stable channel or newer. The hooks need Node.js 24 or later on PATH, which
Claude Code's native installer does not bring. On Windows `node` must be a real `node.exe`, not a `.cmd` shim.
Homebrew's Node starts slower, so prefer the official build or a version manager. Without Node each hook shows
Claude Code's non-blocking hook error and does nothing. If the hooks run on a Node.js older than 24,
`method-sync-check` says so at session start. It can say so only when the hook starts at all.
`/ensemble:setup check` reports the Node.js and Claude Code versions, and on Windows Git Bash or `ENSEMBLE_SHELL`.

After an update, the first session gives the update notice once, a headless one too. You see one line with the
versions and the path of this plugin's `CHANGELOG.md`. Claude tells you in a few lines what in the new version's
section changes your work. A fresh install gets it too, because releases before 0.7.0 kept no
record of the notice. The profile `off` turns the notice off and records nothing.

## What it runs

Twelve hooks run on Claude Code events. None calls the network.

- Reads:
  - `~/.claude/CLAUDE.md`.
  - `CLAUDE.md`, `.claude/CLAUDE.md` and `CLAUDE.local.md` in the project folder and the folders above it. Where Claude Code reads `AGENTS.md` or `.claude/AGENTS.md` instead, it reads those.
  - The ensemble files: `~/.claude/ensemble.json`, `.claude/ensemble.json` and `.claude/ensemble.local.json`.
  - This plugin's `method/`, `MANIFEST.json` and `CHANGELOG.md`.
  - For `method-sync-check`, its stamp file in the plugin's data folder (see Writes).
  - The memory folder, `.claude/commands.json` and `.claude/rules/`.
  - The agents folders: `.claude/agents/`, `~/.claude/agents/` and the installed plugins' `agents/`.
  - The names in `.claude/skills/` and `~/.claude/skills/`, and whether `_bmad/` exists.
  - For `model-guard`, the tail of the session transcript.
  - For `dod-gate`, the size and time of the untracked files. With the test-weaken check on, it also reads the text of untracked regular test files, up to 1 MiB each and 16 MiB in all. It reads a changed regular file of up to 1 MiB when the file gains a new marker, one file at a time. When a test file loses an assertion line, it reads the base's version of that file, up to 1 MiB. It reads these at a turn end and when it makes a base record. At a turn end it reads last the untracked test files that the turn did not change. It reads them only to see moved lines, and they raise no finding. It reads the project's `.claude/settings.json` and `.claude/settings.local.json` for their ensemble switches, and keeps their modes for the turn in the temp folder.
  - For `refs-check`, after an edit to a rules file, that file and whether each path it cites exists.
  - For `playbook-hints`, the names of the `specs/<name>/spec.md` files at the project root and one folder down. It also reads up to 8 KiB of each file's frontmatter for its `paths:` list.
- Writes: the hooks write in the system temp folder, except for one file in the plugin's data folder.
  - `method-sync-check` writes one file, `update-notice-version`, in `~/.claude/plugins/data/<id>/`. It holds the last version the update notice was given for. Claude Code keeps that folder across updates and deletes it when you uninstall the plugin from the last place it is installed.
  - `dod-gate` writes one stamp per working tree. It holds the hash of the state its checks last passed on.
  - With the test-weaken check on, `dod-gate` writes one base record per session and working tree, and one per sub-agent. It holds the HEAD commit at the turn's first message or at the sub-agent's start, the switch modes, and the codes of the findings already there then, with no line text. A first record also holds a short id of each untracked test file, made from its name, size, modification time and change time. A stop that finds nothing removes it.
  - With the test-weaken check on, `dod-gate` writes one turn marker per session at the turn's first message. It holds the word `turn`. A turn end whose scan is whole and finds nothing removes it.
  - When a turn without a prompt blocks on a weakened test, `dod-gate` writes one trace per session. It holds the words `no prompt` and the codes of the findings, with no line text. Your next prompt removes it. The next turn end removes it too, unless an Esc or an API error ended that turn.
  - When you or Claude acknowledge a test-weaken finding, the command the block shows adds `ensemble.weakenAck` lines to the repository's `.git/config`. Remove them with `git config --local --unset-all ensemble.weakenAck`.
  - `dod-gate` also writes the whole output of a failed check, one file per check and working tree. Only you can read it. It is emptied when the check passes, and the last run wins. It holds whatever the check printed, secrets included.
  - On Windows without a POSIX shell, `dod-gate` and `format-on-edit` write up to two empty once-per-session stamps.
  - On every system, `playbook-hints` writes empty stamps. It writes one per hint, agent and hint generation. It writes one per compaction or `/clear`, and one per first-command stop.
  - In one folder per session, `playbook-hints` writes one stamp per running sub-agent and removes it at the stop. It also writes one per sub-agent call and removes the oldest at each sub-agent start.
  - `/ensemble:setup` writes only after your yes. It writes one ensemble file, `.claude/rules/ensemble.md` and `.claude/commands.json`.
  - `/ensemble:wrap` writes the project's memory, its local tracker file and copies into its output folder, after it shows the list. It changes a rule file or an always-loaded file only after your yes.
- Runs:
  - The project's `.claude/commands.json` commands. `dod-gate` runs the `checks` when a turn ends. `format-on-edit` runs the `format` command after an edit.
  - At session start, where BMad is visible, `bmad-skill-residue` runs the project's `scripts/bmad-drift.mjs` if it has one. Otherwise it runs this plugin's.
  - `git rev-parse`.
  - With the test-weaken check on, `git rev-parse HEAD` at a message you send or a sub-agent start, when there is no base record yet. With `dod-gate` and the check on, it then runs the scan's calls against that commit, and starts none after 6 seconds: `git diff`, `git ls-files --others --full-name`, `git show <base>:.claude/commands.json`, and `git rev-parse --show-toplevel` and `git cat-file blob <base>:<file>` as at a turn end. At a turn end, an API error's included but not one inside a sub-agent, it runs `git merge-base --is-ancestor`, `git rev-parse <base>^ HEAD^`, `git for-each-ref --contains <base>`, `git diff`, `git ls-files --others --full-name`, `git config --get-all ensemble.weakenAck` and `git show <base>:.claude/commands.json`. For a new marker in a tracked file or an untracked test file it also runs `git rev-parse --show-toplevel`. For each test file that loses an assertion line it runs `git cat-file blob <base>:<file>`. With `dod-gate` or the check off through a project file, it runs only the calls that find the base and `git config --get-all ensemble.weakenAck`. With no usable base record, in both cases, it also runs `git diff --name-only --relative --no-renames HEAD`, `git ls-files --others --exclude-standard` and `git show HEAD:./<file>` for the four switch files.
  - `command -v <tool>` through `sh` (`where` on Windows) for `command-check`.
  - On Windows, `where bash` to find Git Bash. Also `cmd.exe` from `System32` for a `.cmd` launcher with no arguments, when there is no Git Bash or no sh launcher beside it.

The test-weaken check of `dod-gate` is on by default in the `full` and `light` profiles. It reads the added and deleted lines since the base. It looks for new skips, removed or changed assertions, and lint or type suppressions in non-`.md` files. It also compares `checks` with the base, and it blocks a test file moved out of the test paths or renamed with a suffix such as `.bak`. A new untracked file outside the test paths is not read.
It also blocks a change that turns an ensemble switch off or weaker in `.claude/ensemble.json`, `.claude/ensemble.local.json`, `.claude/settings.json` or `.claude/settings.local.json`. The switches are the `hooks` keys, `profile`, the `ENSEMBLE_*` variables and `CLAUDE_PLUGIN_OPTION_PROFILE` under `env`, `disableAllHooks` and the plugin's `enabledPlugins` entry. The block names the file and the key, never the value. A settings file that can no longer be read (not valid JSON, or over 1 MiB) blocks too, by its name only.
At the base record the gate keeps the switch modes of these files, and no other value, as the hooks read them: through a link, and whether git tracks, ignores or flags the file. At the turn end it compares them with the files. So an ignored `.claude/settings.local.json` or `.claude/ensemble.local.json` is seen. If such a change switches `dod-gate` or the test-weaken check off, it still blocks. A switch in your environment or in `~/.claude/ensemble.json` stays silent. With no usable base record, the files that git sees as changed against HEAD, or untracked, are compared with HEAD's version. That happens in a repository with no commit yet, at a turn end in another worktree than the message's, and when the record in the temp folder was removed or cut. An ignored file is not seen then.
It reads Go, Rust, C# and Swift tests too. Go's `t.Error*`, `t.Fatal*` and `t.Fail*`, testify's `require.` calls, and Swift's `XCTAssert…`, `XCTFail` and `#require` count as assertions. A class that is no test but whose file name ends in `Test.cs` or `Test.swift` counts too. A Rust unit test inside `src/` is not in a test file, so its `#[ignore]` passes.
Some ordinary work blocks too. An edited assertion line counts as changed. A deleted test blocks once for each assertion line in it. A helper moved out of a test folder blocks. A move into a folder that the test paths do not name, such as `spec/`, blocks. So does a rename from `foo_test.py` to `test_foo.py` outside a test folder. A branch checkout, a stash or a rebase inside the turn that lowers an ensemble switch blocks. One acknowledgement clears each case.
The base is HEAD at the turn's first message, or at a sub-agent's start. A message you send while Claude works keeps it. So a commit inside the turn is still checked. A `git pull` or a merge inside the turn counts too.
The base lasts until a turn ends without a block. After a blocked turn, the next turn measures from the older base, so a pull in between brings other people's changes in. One acknowledgement clears them. An interrupted turn (Esc) also keeps the base. A turn that ends on an API error clears it only when the check finds nothing.
A plain `git commit --amend` is seen, and so is `git reset --soft` with a new commit. Otherwise, if the base is not an ancestor of HEAD, the check uses HEAD. So a rebase, a squash, an amend of the first commit and an amend followed by another commit hide the turn's commits. So does an amend when another branch still holds the old commit. A switch from a detached commit on no branch to a sibling commit looks like an amend and can block.
A new marker line is not flagged when the same line was deleted anywhere in the change. So moving a skip line goes through. Moving an annotation such as `@Disabled` to another test goes through too.
Each finding has a code. If the change is right, Claude tells you why and runs the one command the block shows. If the permission mode denies it to Claude, you run it with a leading `!`. The command records the codes in the repository's `.git/config`, and the same findings then pass. Until then, the block says, "it blocks again at each turn end, committed or not." A turn that a `!` command started can differ. If the turn before it left no base record and no turn marker, the gate blocks once. The findings pass once your next prompt in the same worktree records them. A test or check weakened after that block still blocks, unless that is committed before that prompt.
The command carries `-C "<worktree>"` only when the path holds nothing but letters, digits, combining marks, spaces and `._-/:~+@,=` (and `\` on Windows). Otherwise the block names the path apart from the command.
A marker's code also names the test it marks, so it does not cover the same marker on another test. For an in-body skip that is the lines that enclose it by indentation, up to the left margin. A deleted assertion's code names its test the same way, so `t.Fatal(err)` acknowledged in one test still blocks in another. A rename of that test blocks again. Those enclosing lines stop at the first line at the left margin that holds a letter or digit, even inside the test. Visual Studio puts a C# `#if` at the margin, and a raw string or template line can sit there too. Then one acknowledgement can also pass the same change in another test. Mixed tabs and spaces can also pick the wrong lines, because the gate counts characters, not columns. Two markers with the same lines around them share a code, and so does the same line deleted twice in one test. A later change of an acknowledged `checks` entry blocks again.

Trust. These files come from the project folder.
- `.claude/commands.json` and `scripts/bmad-drift.mjs` (at session start, where BMad is visible) are repository code the plugin runs.
- A cloned repository's own `.claude/ensemble.json` (and a committed `.claude/ensemble.local.json`) can set the switches and the profile. It can only tighten a guard (`secret-guard`, `command-check`, `model-guard`). So it can turn the code-review reminder on with `"command-check": "all"`.
- A clone's `.claude/settings.json` can still set the `ENSEMBLE_*` variables, guards included. It can also add hooks of its own.
- A committed `.claude/settings.local.json` can switch the plugin off (`enabledPlugins`).

Treat a cloned `.claude/` as code you run.

`playbook-hints` puts a clone's spec names into Claude's context. A name must have at most 40 letters, digits, `.`, `_` or `-`.
At session start, at most 10 names show. A file hint names the spec that covers the file, from the first 20 specs.
The hook drops a `paths:` glob that is absolute or climbs out of the project with `..`. It also drops a glob with any shape but the one the `spec-layer` playbook states. So a clone's glob cannot stall a call.

## Switch a hook off

Each hook reads `ENSEMBLE_<HOOK>`: its file name in capitals, `-` written `_`. Set `off` (or `0`, `false`) in the
`env` object of `~/.claude/settings.json` (every project) or `.claude/settings.local.json` (one project). You can also
set it under `hooks` in an ensemble file, by the hook's file name. The variable wins, then `.claude/ensemble.local.json`,
then `.claude/ensemble.json`, then `~/.claude/ensemble.json`.

A guard is the exception. Below the variable, the strictest of the three files wins (`off`, then `on` or `warn`, then
`deny` or `all`). The default stands in when `~/.claude/ensemble.json` does not set it. So only the variable loosens a guard
below what a project's file sets.

If you switch a hook off in a project file, an ignored one included, the test-weaken check blocks once at the turn end. Acknowledge it with the command the block shows.

A hook that is off reads its input, prints nothing and exits. Every hook message starts with `ensemble <hook>:`.
A deny or block comes with a line for you alone. Claude does not see it. It names a switch that turns the hook off.
At session start, `method-sync-check` names each guard that is off and what switched it off.

| Variable | Default |
|---|---|
| `ENSEMBLE_COMMAND_CHECK` | `on`: the tooling contract only. `all` adds the code-review reminder. `off` is silent. |
| `ENSEMBLE_MODEL_GUARD` | `warn`. `deny` blocks. `off` is silent. |
| `ENSEMBLE_DOD_GATE` | on. `quiet` keeps the gate and drops its line after a green run. |
| `ENSEMBLE_DOD_TEST_WEAKEN` | The profile's default: on in `full` and `light`, off in `off`. `on` or `off` wins in every profile. The old `ENSEMBLE_DOD_TEST_SHRINK=on` and `DOD_TEST_SHRINK=1` turn it on, below this variable. |
| `ENSEMBLE_SECRET_GUARD`, `ENSEMBLE_MEMORY_CAPTURE`, `ENSEMBLE_METHOD_SYNC_CHECK`, `ENSEMBLE_BMAD_SKILL_RESIDUE`, `ENSEMBLE_FORMAT_ON_EDIT`, `ENSEMBLE_SUBAGENT_BRIEF` | on |
| `ENSEMBLE_MEMORY_LINT`, `ENSEMBLE_REFS_CHECK` | The profile's default: on in `full`, off in `light` and `off`. `on` or `off` wins in every profile. |
| `ENSEMBLE_PLAYBOOK_HINTS` | The profile's default: on in `light` and `full`, off in `off`. `on` or `off` wins in every profile. It also decides whether `subagent-brief` gives sub-agents the playbook list. |
| `ENSEMBLE_PROFILE` | `light`. `full` gives the whole hot core. `off` gives none. |

`command-check` replaces two hooks, `tool-contract` and `code-review-reminder`. Their switches still work in this
release. `ENSEMBLE_TOOL_CONTRACT=off` turns the contract off. `ENSEMBLE_CODE_REVIEW_REMINDER=on` turns the reminder
on. The `hooks` keys of the same names work the same way. A variable beats every file, and `ENSEMBLE_COMMAND_CHECK`
beats the old variables. In one file, the `command-check` key beats the old key. A project's file never turns off a
part that your variable or `~/.claude/ensemble.json` turned on. The next release removes these old names.

`ENSEMBLE_PROFILE` is also the `profile` key in an ensemble file. It is also the `profile` option in `/config`, which is user-level only. That option ranks below the project's files and above `~/.claude/ensemble.json`.

```json
{ "env": { "ENSEMBLE_DOD_GATE": "off" } }
```

```json
{ "version": 1, "profile": "full", "hooks": { "dod-gate": "off" } }
```

`ENSEMBLE_MODEL_GUARD_APPROVAL` is a comma list of model aliases that need your approval (default: none). To drop the
whole plugin for a project, disable it in `enabledPlugins`. `ENSEMBLE_MEMORY_LINT_DATE_WORDS` is a comma list of extra
relative-date words or phrases for `memory-lint`, matched as whole words in any case (`=word` keeps its case).

## What the guard is not

`secret-guard` and `command-check` deny tool calls by pattern. They guard against the agent's own mistakes.
They are not a security boundary, and a determined or obfuscated command gets past them. Keep real secrets out of
reach with permissions and credentials, not with this plugin.

A token name, a credential file or a value endpoint denies anywhere in a command, a search pattern included.
A value endpoint is a GitLab `/api/v4/` path for variables, secure files, deploy keys, tokens, runners, or job logs and artifacts.
Gitea's `/api/v1/` value paths count on any host.

One shape passes that names `glab`, `gh auth` or `tea api` without running it, in the Bash tool only.
It is a single `grep`, `rg` or `git grep` with exactly one single-quoted argument.
Beside it, only plain paths and short flags from a fixed list are allowed, as in `grep -rn 'glab api' docs/`.
Anything more still denies, for example:
- a PowerShell call
- a double quote, a line break or a typographic quote in the pattern
- a long option such as rg's `--pre`
- a pipe, a redirection or a second command

A search of a known credential folder denies. The folders are `.ssh`, `.aws`, `.config/gh`, `.config/glab-cli` and
`.config/tea`, and `.docker` in a home folder. The rule covers the Grep tool's `path`, `grep -r`, `grep -d recurse`,
`rg`, `ag` and `ack`. It also covers a glob that reaches one of these folders from a parent folder, such as the Grep
tool's `glob: ".ssh/*"` with `path: "~"`. A read command whose wildcard can reach a private key denies too, as in
`cat ~/.ssh/*`. `cat ~/.ssh/*.pub` and `ls ~/.ssh/*` still pass.
A search of any other local folder is a local read, not a forge read. A parent folder still passes, so
`grep -r token ~/.config` can print a token line. The Grep tool's `pattern` is never judged. The folder rule does not
judge a search pattern given with `-e`, but the file rules still do, so a `-e` value that names a dotenv file or a
private key denies. A Grep can also print a dotenv file that `.gitignore` does not exclude.

To keep dotenv files out of Grep results, add a deny rule to `~/.claude/settings.json`. Claude Code filters the Grep
tool's results by it. `/ensemble:setup` shows these lines, and you add them yourself. It never writes a settings
file. Do not use `Read(**/.env.*)`, because it also hides `.env.example`.

```json
"Read(**/.env)",
"Read(**/.env.local)"
```

If the file has a `permissions` key, add them to its `deny` list. If it has none, put them
in a new `"permissions": { "deny": [...] }` key.

## Licence

MIT, see `LICENSE`.
