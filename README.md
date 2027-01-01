<img src="media/icon.png" alt="" width="72">

# ensemble

**Rules Claude Code reads first, and hooks that hold it to them.**

9 always-loaded directives (15 directives in the full profile) · 12 playbooks · 12 hooks · 4 skills · Node.js, no dependencies, no network calls of its own.

At every session start, and to every sub-agent, the plugin gives Claude the hot core. By default it gives the light
form, 9 of the 15 directives in about 2k characters. With the `full` profile it gives all of it, about 4.6k.
The core holds the reasoning behind each directive. It loads on demand, and so do the 12 how-tos (diagnosis, memory,
prototyping, UI design, ...). Each directive ends with a `(core §...)` pointer that says what to load.
The hooks and four skills work while the plugin is enabled.
- `/ensemble:setup` wires a project in.
- `/ensemble:altitude-review` makes a delete pass over a diff.
- `/ensemble:wrap` saves the facts, open work and lessons of a session before it ends.
- You type `/ensemble:huh` when Claude's last message did not make sense.

A pointer names a section by the first words of its title: `hot §<name>` for a directive, `core §<name>` for the core.

## Quick start

You need Claude Code from the stable channel or newer, and [Node.js](https://nodejs.org) 24 or later on PATH.

```bash
claude plugin marketplace add lumi-collective/ensemble
claude plugin install ensemble@ensemble
```

Then start a session in your project and run `/ensemble:setup`. It proposes the settings and writes them only after
your yes.

After that, you work as usual. The hooks step in when it matters:
- If Claude tries to read your `.env` file, `secret-guard` denies it.
- If your checks fail at the end of a turn, `dod-gate` keeps the turn open and gives Claude the output.
- If Claude skips a test to get a green run, `dod-gate` blocks the turn and names the change.

`/ensemble:setup check` shows what is on in a project.

## Install

Use Claude Code from the stable channel or newer. The plugin needs v2.1.271 or later, and its manifest says so
(`engines`). Claude Code checks that only from v2.1.323, so an older version gives no warning. The hooks need
[Node.js](https://nodejs.org) 24 or later on PATH. Claude Code's native installer does not bring it.
On Windows `node` must be a real `node.exe`, not a `.cmd` shim. Homebrew's Node starts slower, so prefer the official
build or a version manager. Wildcards in a behavior spec's `paths:` need Node 24.8 or later. Below it, only literal
paths and folder prefixes match.

Without Node, each hook shows Claude Code's non-blocking hook error (`Executable not found in $PATH`) and does nothing.
The guards fail open, so nothing is checked or blocked. If the hooks run on a Node.js older than 24,
`method-sync-check` says so at session start. It can say so only when the hook starts at all.

Install it with the two commands in [Quick start](#quick-start). The plugin is on once installed. It is on in every project with `--scope user`, and in one project with `--scope local`.
Nothing else is needed. From the next session start, it gives the light hot core.

Then run `/ensemble:setup` in the project.
- It asks where ensemble works and which profile.
- It asks the placeholder values the `full` profile names (see [Placeholders](docs/configuration.md#placeholders)). The `light` profile names none.
- It proposes a `.claude/commands.json` from the commands the project already has. It adds `discourage` entries for the package managers that the lockfile rules out.
- It shows each change and makes it only after your yes.

`/ensemble:setup check` only reports what is on and why the rest is not. It writes nothing and asks nothing. It also
checks the runtime: the Node.js and Claude Code versions, and on Windows Git Bash or `ENSEMBLE_SHELL`. Each problem
comes with its fix. It also says that an app started from the Dock or a launcher can miss a `node` that the terminal
finds, and how to check that.

The plugin gives the hot core to the session and to every sub-agent, so no `CLAUDE.md` needs an import line for it.
An `@…/CLAUDE.hot.md` line loads a second copy. When the line sits directly in a CLAUDE file, `method-sync-check` names
that file at session start. Delete the line.

To keep your own copy instead (a pinned or edited one), keep your import line and set the profile to `off`.
The plugin then gives no hot core. It gives no BMad rules either, where BMad is visible. Explore and Plan sub-agents
skip the `CLAUDE.md` files, so they get none either. An import from outside the project loads only after Claude Code's
one-time approval.

To check the install, run the hook tests. They feed every hook synthetic input and end with `All 10 hook(s) conform`.
`memory-lint` and `refs-check` are scripts outside `hooks/`. In Windows PowerShell 5.1, write `$HOME` for `~`.
Then start a session in the project. `method-sync-check` gives the hot core and names the method folder, or says what
is wrong.

```bash
node ~/.claude/plugins/marketplaces/ensemble/tests/test-hooks.mjs
```

## Hooks

In the default `light` profile, 10 of the 12 hooks are on. Three of them act only once `.claude/commands.json` names
something to run. `dod-gate` needs its `checks`, `format-on-edit` its `format`, and `command-check` its `discourage`
entries. The test-weaken check of `dod-gate` runs without `checks`. `/ensemble:setup` proposes them from the project. `bmad-skill-residue` acts only where BMad is visible.

The `full` profile adds `memory-lint` and `refs-check`. The code-review reminder of `command-check` starts off.
`/ensemble:setup check` shows what is on in a project and why the rest is not.

Two Claude Code features overlap with ensemble hooks.
- A `permissions.deny` rule in your settings also blocks a command. It does not name the command to use instead (`command-check`). It does not tell Claude to ask you (`secret-guard`).
- `/code-review` reviews a diff when you ask. The reminder of `command-check` only reminds, after a push or a pull request.

| Hook | Does | On by default | Variable |
|---|---|---|---|
| `dod-gate` | Re-runs your checks at turn end, and blocks weakened tests. | yes | `ENSEMBLE_DOD_GATE` |
| `secret-guard` | Denies a read of a secret value, such as a token or a `.env` file. | yes | `ENSEMBLE_SECRET_GUARD` |
| `command-check` | Denies a command you marked as discouraged. In the `all` mode it also reminds Claude to review. | yes, the reminder only with `all` | `ENSEMBLE_COMMAND_CHECK` |
| `model-guard` | Flags a sub-agent call that names no model alias. | warns | `ENSEMBLE_MODEL_GUARD` |
| `format-on-edit` | Runs your formatter on each edited file. | yes | `ENSEMBLE_FORMAT_ON_EDIT` |
| `method-sync-check` | Gives the hot core at session start, and says what is wrong with the setup. | yes | `ENSEMBLE_METHOD_SYNC_CHECK` |
| `subagent-brief` | Gives every sub-agent the same rules. | yes | `ENSEMBLE_SUBAGENT_BRIEF` |
| `playbook-hints` | Asks Claude to read the right playbook before the work it covers. | yes, off with the profile `off` | `ENSEMBLE_PLAYBOOK_HINTS` |
| `memory-capture` | Keeps decisions and open steps through a compaction. | yes | `ENSEMBLE_MEMORY_CAPTURE` |
| `bmad-skill-residue` | Where BMad is installed, gives Claude the BMad delegation rules. | yes | `ENSEMBLE_BMAD_SKILL_RESIDUE` |
| `memory-lint` | Checks the memory files at session start. | in the `full` profile | `ENSEMBLE_MEMORY_LINT` |
| `refs-check` | Finds references in your rules files that no longer resolve. | in the `full` profile | `ENSEMBLE_REFS_CHECK` |

[Hooks in detail](docs/configuration.md#hooks-in-detail) says when each hook runs and what it does.

### What ensemble adds to the built-in protections

Claude Code already guards a lot. In [auto mode](https://code.claude.com/docs/en/permission-modes.md), a classifier
blocks a force push, `git reset --hard` and printing a live token. It allows reading `.env`. Auto mode is where
interactive terminal and VS Code sessions start from v2.1.283.

The [sandbox](https://code.claude.com/docs/en/sandboxing.md) is off by default, and it wraps shell commands only.
From v2.1.341, a sandboxed command cannot read some saved logins by default, such as private ssh keys and AWS
credentials. That list leaves out the GitHub CLI, npm and Docker credentials, environment variables and the keychain.
A [`permissions.deny`](https://code.claude.com/docs/en/permissions.md) rule such as `Read(./.env)` blocks the path
you name. An `Agent(model:opus)` rule never matches a call that names no model.

ensemble adds:

- `secret-guard` denies reads of GitLab, GitHub and Gitea tokens, CI/CD variables, `.env` files and keys. It checks
  shell, MCP, Read and Grep calls, and you write no list.
- `dod-gate` re-runs the project's checks at every turn end.
- `subagent-brief` gives every sub-agent the same rules.
- `model-guard` flags a sub-agent call that names no model alias.

To catch a secret before it is committed, run [gitleaks](https://github.com/gitleaks/gitleaks) as a git pre-commit
hook.

To be asked before an irreversible command, add `ask` rules to your settings. A Bash rule matches the command as
Claude writes it. It does not match every other form of it.

```json
{ "permissions": { "ask": [
  "Bash(git branch -D *)",
  "Bash(npm publish *)",
  "Bash(git push --force *)"
] } }
```

## Configure

`dod-gate`, `format-on-edit` and the contract part of `command-check` read `.claude/commands.json`. Without it,
`format-on-edit` and the contract part do nothing, and `dod-gate` runs only its test-weaken check. The code-review
reminder of `command-check` (the `all` mode) does not need the file.

```json
{ "checks": { "lint": "npm run lint", "test": ["npm", "test"] },
  "format": "npx prettier --write",
  "discourage": [{ "tool": "jest", "use": "npm test" }] }
```

`checks` run at turn end, each with a 180-second limit. A failure keeps the turn open once and never loops. `format`
runs on each edited file. An empty `format` turns the hook off. `discourage` lists commands to deny, each with the one
to use.

A command is a list (`["npm", "test"]`) or a string. A list starts its program with no shell. A string of plain words
also starts its program with no shell. Plain words are letters, digits and `_ . / : @ + , -`.

Any other string is shell code. So is a plain-word string whose first word cannot start (`exit 0`, `:`). Shell code runs
in `sh`. On Windows it runs in Git Bash (`CLAUDE_CODE_GIT_BASH_PATH`, else a standard install) or in the POSIX shell
that `ENSEMBLE_SHELL` names. It never runs in `cmd.exe`. On Windows with neither, such a check is skipped, and each hook
says so once per session. Put logic in a Node script: `["node", "scripts/check.mjs"]`.

The hot core, core and playbooks use placeholders such as `{tracker}`. `/ensemble:setup` asks their values and
writes them to `.claude/rules/ensemble.md`. [Placeholders](docs/configuration.md#placeholders) lists them all.

The ensemble files. `~/.claude/ensemble.json` (every project), the project's `.claude/ensemble.json` (everyone who
clones it) and `.claude/ensemble.local.json` (only you, so keep it out of git) take one shape:

```json
{ "version": 1, "profile": "full", "tracker": "GitHub Issues of me/app",
  "hooks": { "model-guard": "deny", "command-check": "all" } }
```

`profile` is `light` (the default), `full` or `off` (no hot core from the hook). You can also pick it in `/config`
(the plugin's `profile` option), for every project. Claude Code reads plugin options from user (or managed) settings
only. The first that sets it wins: `ENSEMBLE_PROFILE`, `.local.json`, the project's file, the `/config` option,
`~/.claude/ensemble.json`, `light`.

The profile is also the default of `memory-lint` and `refs-check`. They are on in `full` and off in `light` and `off`.
A `hooks` key or a variable still wins. With your own copy of the full hot core (the profile `off`), turn them on with
`"hooks": { "memory-lint": "on", "refs-check": "on" }`.

`playbook-hints` is on in `light` and `full` and off with `off`. The same switch gives or holds back its playbook list
to sub-agents. The guards' defaults never depend on the profile.

`hooks` takes the values of the hook variables, by hook name. A variable beats every file. A project's files can
only tighten a guard. [Which setting wins](docs/configuration.md#which-setting-wins) has the full order.

Hook switches. Set a hook's variable (the Variable column) to `on` or `off` (or `1`/`0`, `true`/`false`, any case).
Put it in the `env` object of `~/.claude/settings.json` (every project) or `.claude/settings.local.json` (one
project), merged with its other keys. You can also set it under `hooks` in an ensemble file. Unset, empty or unknown means the default.
A hook that is off exits without output.

Every hook message starts with `ensemble <hook>:`. A deny or block comes with a line for you alone. Claude does not see
it. It names a switch that turns the hook off: a variable, the project's file or `~/.claude/ensemble.json`.
At session start, one line names each guard that is off and what switched it off.

`ENSEMBLE_DOD_GATE=quiet` keeps the gate and drops its line after a green run.

[Configuration](docs/configuration.md) covers the test-weaken check, the model guard's approval list and the memory
thresholds.

## What runs on your machine

- Reads:
  - `~/.claude/CLAUDE.md`.
  - `CLAUDE.md`, `.claude/CLAUDE.md` and `CLAUDE.local.md` in the project folder and the folders above it. Where Claude Code reads `AGENTS.md` or `.claude/AGENTS.md` instead, it reads those.
  - The three ensemble files and the plugin's own `method/`, `MANIFEST.json` and `CHANGELOG.md`.
  - For `method-sync-check`, its stamp file in the plugin's data folder (see Writes).
  - `.claude/commands.json`, `.claude/rules/` and the memory folder.
  - The agents folders: `.claude/agents/`, `~/.claude/agents/` and the installed plugins' `agents/`.
  - The names in `.claude/skills/` and `~/.claude/skills/`, and whether `_bmad/` exists.
  - For `model-guard`, the tail of the session transcript.
  - For `dod-gate`, the size and time of the untracked files. With the test-weaken check on, it also reads the text of untracked regular test files, up to 1 MiB each and 16 MiB in all. It reads a changed regular file of up to 1 MiB when the file gains a new marker, one file at a time. When a test file loses an assertion line, it reads the base's version of that file, up to 1 MiB. It reads these at a turn end and when it makes a base record. At a turn end it reads last the untracked test files that the turn did not change. It reads them only to see moved lines, and they raise no finding. It reads the project's `.claude/settings.json` and `.claude/settings.local.json` for their ensemble switches, and keeps their modes for the turn in the temp folder.
  - For `refs-check`, after an edit to a rules file, that file and whether each path it cites exists. `~/` paths are included.
  - For `playbook-hints`, the names of the `specs/<name>/spec.md` files at the project root and one folder down. It also reads up to 8 KiB of each `spec.md`, for its `paths:` list.
- Writes: the hooks write in the system temp folder, except for one file in the plugin's data folder.
  - `method-sync-check` writes one file, `update-notice-version`, in the plugin's data folder
    (`~/.claude/plugins/data/<id>/`). It holds the last version the update notice was given for. Claude Code keeps
    that folder across updates and deletes it when you uninstall the plugin from the last place it is installed.
  - `dod-gate` writes one stamp per working tree (`ensemble-dod-green-<id>`). It holds the hash of the state its checks last passed on, so an unchanged tree skips them.
  - With the test-weaken check on, `dod-gate` writes a base record (`ensemble-dod-base-<id>`), one per session and working tree and one per sub-agent. It holds the HEAD commit at the turn's first message or at the sub-agent's start, the switch modes, and the codes of the findings already there then, with no line text. A first record also holds a short id of each untracked test file, made from its name, size, modification time and change time. A stop that finds nothing removes it.
  - With the test-weaken check on, `dod-gate` writes one turn marker per session (`ensemble-dod-turn-<id>`) at the turn's first message. It holds the word `turn`. A turn end whose scan is whole and finds nothing removes it.
  - When a turn without a prompt blocks on a weakened test, `dod-gate` writes one trace per session (`ensemble-dod-noprompt-<id>`). It holds the words `no prompt` and the codes of the findings, with no line text. Your next prompt removes it. The next turn end removes it too, unless an Esc or an API error ended that turn.
  - When you or Claude acknowledge a test-weaken finding, the command the block shows adds `ensemble.weakenAck` lines to the repository's `.git/config`. Remove them with `git config --local --unset-all ensemble.weakenAck`.
  - `dod-gate` writes the whole output of a failed check (`ensemble-dod-out-<id>-<check id>.log`). It writes one file per check and working tree. Only you can read it, and the block names it. It is emptied when the check passes, and the last run wins. It holds whatever the check printed, secrets included.
  - On Windows without a POSIX shell, `dod-gate` and `format-on-edit` write up to two empty once-per-session stamps (`ensemble-noshell-checks-<session>`, `ensemble-noshell-format-<session>`).
  - On every system, `playbook-hints` writes empty stamps. It writes one per hint, agent and hint generation. It writes one per compaction or `/clear`, and one per first-command stop. The names start with `ensemble-playbook-hints-`.
  - In a folder per session (`ensemble-playbook-hints-agents-<session>/`), `playbook-hints` writes a `run-` stamp per running sub-agent and removes it at the stop. It also writes a `launch-` stamp per sub-agent call and removes the oldest at each sub-agent start.
  - The skills you run yourself write files too. `/ensemble:setup` writes one ensemble file, `.claude/rules/ensemble.md` and `.claude/commands.json`, only after your yes.
  - `/ensemble:wrap` writes the project's memory, its local tracker file and copies into its output folder, after it shows the list. It changes a rule file or an always-loaded file only after your yes. Claude can also start it when you ask to save the session.
- Runs:
  - The project's `checks` and `format` from `.claude/commands.json`.
  - At session start, where BMad is visible, the project's own `scripts/bmad-drift.mjs` if it has one. Otherwise it runs the plugin's.
  - `git rev-parse` (the root).
  - At a turn end with `checks` or the test-weaken check, `git rev-parse` (the worktree).
  - With `checks`, `git rev-parse HEAD`, `git diff HEAD` and `git ls-files --others` (the skip). With the test-weaken check on, also `git config --get-all ensemble.weakenAck`.
  - With the test-weaken check on, `git rev-parse` (the worktree) at each message you send and at each sub-agent start. With no base record yet, also `git rev-parse HEAD`. With `dod-gate` and the check on, it then runs the scan's calls against that commit, and starts none after 6 seconds: `git diff`, `git ls-files --others --full-name`, `git show <base>:.claude/commands.json`, and `git rev-parse --show-toplevel` and `git cat-file blob <base>:<file>` as at a turn end.
  - With the test-weaken check on, at a turn end (an API error's included, but not one inside a sub-agent), `git merge-base --is-ancestor`, `git rev-parse <base>^ HEAD^` and `git for-each-ref --contains <base>` when the base is no ancestor, one more `git diff`, `git ls-files --others --full-name`, `git config --get-all ensemble.weakenAck` and `git show <base>:.claude/commands.json`. For a new marker in a tracked file or an untracked test file, also `git rev-parse --show-toplevel`. For each test file that loses an assertion line, `git cat-file blob <base>:<file>`. With `dod-gate` or the check off through a project file, only the calls that find the base and `git config --get-all ensemble.weakenAck`. With no usable base record, in both cases, also `git diff --name-only --relative --no-renames HEAD`, `git ls-files --others --exclude-standard` and `git show HEAD:./<file>` for the four switch files.
  - `command -v <tool>` through `sh` (`where` on Windows) for the `discourage` tools.
  - On Windows, `where bash`. Also `cmd.exe` from `System32` for a `.cmd` launcher with no arguments, when there is no Git Bash or no sh launcher beside it.
- Trust: all of this comes from the project folder.
  - `.claude/commands.json` and `scripts/bmad-drift.mjs` (at session start, where BMad is visible) are repository code the plugin runs.
  - A clone's `.claude/ensemble.json` (and a committed `.claude/ensemble.local.json`) can set the switches and the profile. It can only tighten a guard.
  - A clone's `.claude/settings.json` can still set the `ENSEMBLE_*` variables, guards included. It can also add hooks of its own.
  - A committed `.claude/settings.local.json` can switch the plugin off (`enabledPlugins`).
  - Treat a cloned `.claude/` as code you run.
- Network: no hook opens a connection, and there is no telemetry. The manifest declares no hosts (`network.hosts` is empty). The commands that the hooks start can reach the network. These are the project's `checks`, `format` and `bmad-drift.mjs`. `memory-lint.mjs --stale` runs `<tool> --help` for claude, gh, rg, jq, scc, vale and brew.

## Platforms and limits

macOS, terminal: tested, used daily. Linux and Windows: the hook tests pass in CI. The desktop app and the VS Code
extension are untested. claude.ai web and mobile are not supported.

The plugin needs Claude Code from the stable channel or newer (v2.1.271 at the least) on your own computer. CI
validates the manifest with both stable and latest. It needs Node.js 24 or later. CI tests 24 and 26.

git is optional. Without it, the worktree and test-weaken checks are skipped.

On Windows the shell rules under [Configure](#configure) apply. An `npm`, `npx` or `pnpm` `.cmd` launcher with
arguments runs only through Git Bash, so a file name never reaches `cmd.exe`. The shell-command hooks match both the
Bash and the PowerShell tool.

- Hooks enforce what a script can check (test results, tool calls, file contents). The rest is instruction the model
  can miss. A hook that errors never blocks. The step goes through, and a crash shows as a non-blocking hook error.
- `dod-gate` runs its checks within 9 minutes, each for at most 3. A check that runs over is cut. The checks left after
  the budget are named as not run, so the turn stays open instead of ending unchecked. The hook skips the checks when
  nothing tracked or untracked changed since their last pass. A change to a gitignored file they read does not count.
- The guard covers GitLab, GitHub and Gitea tokens, CI/CD variables and job logs, and the git credential stores. It
  covers credential files (`.netrc`, `.npmrc`, `.pypirc`, the AWS and Docker ones) and the macOS keychain. It also
  covers `.env` files, private ssh keys and a dump of the environment. It checks shell and MCP calls, and the path that a Read, Grep or
  `ReadMcpResourceTool` call names. It matches text and is not a security boundary. The details are in
  [plugin/README.md](plugin/README.md).
  - A token name, a credential file or a value endpoint denies anywhere in a command. A value endpoint is a GitLab `/api/v4/`
    path for variables, secure files, deploy keys, tokens, runners, or job logs and artifacts. Gitea's `/api/v1/` value paths count
    on any host.
  - A search that only names `glab`, `gh auth` or `tea api` passes in the Bash tool:
    `grep -rn 'glab api' docs/`.
  - A search of a known credential folder denies: `.ssh`, `.aws`, `.config/gh`, `.config/glab-cli`, `.config/tea`, and
    `.docker` in a home folder. The search can be the Grep tool, `grep -r`, `grep -d recurse`, `rg`, `ag` or `ack`,
    or a glob that reaches the folder from a parent folder. A search of a parent folder passes, as in
    `grep -r token ~/.config`. It can print a token line or a dotenv file that `.gitignore` does not exclude. The Grep
    tool's `pattern` is never judged.
  - `cat ~/.ssh/*` denies, because the wildcard can reach a private key. `cat ~/.ssh/*.pub` passes.
  - To keep dotenv files out of Grep results, deny `Read(**/.env)` and `Read(**/.env.local)` in
    `permissions`. `/ensemble:setup` shows these lines, and you add them. It never writes a settings file. The example
    is in [plugin/README.md](plugin/README.md).
- ensemble works with Claude Code only. The memory hooks expect its per-project memory folder (`MEMORY.md` and topic
  files). The skills follow the Agent Skills format, and the hot core is plain Markdown.

## Update and uninstall

```bash
claude plugin marketplace update ensemble
claude plugin update ensemble@ensemble
claude plugin uninstall ensemble@ensemble
```

The hooks and the hot core they give run from the installed plugin. Run both update commands above, in this
order. Auto-update does both. It is off by default for a marketplace like this one. To turn it on, run `/plugin`, open
**Marketplaces**, select `ensemble` and choose **Enable auto-update**.

After an update, the first session gives the update notice once. A headless session (`claude -p`) counts too. You see
one line with the versions and the path of the plugin's `CHANGELOG.md`. Claude gets the new version's
section of it and tells you in a few lines what changes your work, the breaking changes first. A
fresh install also gives the notice once, because releases before 0.7.0 kept no record of the notice. The profile `off` turns the notice off and records nothing, so the next session in another profile gives
it. A resumed or forked session does not give it. If the plugin's data folder cannot be written, no notice shows, so
it never repeats at every start.

Uninstalling removes the hooks and their hot core. Your own copy through an import line (the profile `off`) is not the
plugin's. An import of the marketplace clone moves with `marketplace update`. After uninstalling, delete the line too,
or it keeps loading.

Uninstalling leaves what `/ensemble:setup` wrote. That is the ensemble file (`~/.claude/ensemble.json`,
`.claude/ensemble.json` or `.claude/ensemble.local.json`), `.claude/rules/ensemble.md`, `.claude/commands.json` and the
`.gitignore` line if you accepted it. Without the plugin, no hook reads them. Claude Code still loads
`.claude/rules/ensemble.md` into each session. Delete them to leave no trace, or keep them to come back.

`plugin uninstall` also removes the plugin's options (`pluginConfigs` in `~/.claude/settings.json`), so note a profile
you set in `/config` first. To restore, install again (see Install) and set that profile again. The kept files work as
before, and `/ensemble:setup check` shows what is on.

## Related plugins and contributing

These plugins are optional and independent of `ensemble`. Each comes from its own marketplace.
- `signoff` is a local page to sign off a batch of decisions (`claude plugin marketplace add lumi-collective/signoff`).
- `uptick` shows updates for Claude Code plugins, skills and Homebrew packages (`claude plugin marketplace add lumi-collective/uptick`).

Issues are welcome through the forms. Say which hook, setting and OS. Pull requests: [CONTRIBUTING.md](CONTRIBUTING.md).
Security reports: [SECURITY.md](SECURITY.md). Release notes: [CHANGELOG.md](CHANGELOG.md). License: [MIT](LICENSE).
