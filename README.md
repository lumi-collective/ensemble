<img src="media/icon.png" alt="" width="72">

# ensemble

**Rules Claude Code reads first, and hooks that hold it to them.**

9 always-loaded directives (15 directives in the full profile) · 12 playbooks · 13 hooks · 4 skills · Node.js, no dependencies, no network calls of its own.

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

## Install

Use Claude Code from the stable channel or newer. The plugin needs v2.1.271 or later, and its manifest says so
(`engines`). Claude Code checks that only from v2.1.323, so an older version gives no warning. The hooks need
[Node.js](https://nodejs.org) 24 or later on PATH. Claude Code's native installer does not bring it.
On Windows `node` must be a real `node.exe`, not a `.cmd` shim. Homebrew's Node starts slower, so prefer the official
build or a version manager. Wildcards in a behavior spec's `paths:` need Node 24.8 or later. Below it, only literal
paths and folder prefixes match.

Without Node, each hook shows Claude Code's non-blocking hook error (`Executable not found in $PATH`) and does nothing.
The guards fail open, so nothing is checked or blocked.

```bash
claude plugin marketplace add lumi-collective/ensemble
claude plugin install ensemble@ensemble
```

The plugin is on once installed. It is on in every project with `--scope user`, and in one project with `--scope local`.
Nothing else is needed. From the next session start, it gives the light hot core.

Then run `/ensemble:setup` in the project.
- It asks where ensemble works and which profile.
- It asks the placeholder values the `full` profile names (see Configure). The `light` profile names none.
- It proposes a `.claude/commands.json` from the commands the project already has. It adds `discourage` entries for the package managers that the lockfile rules out.
- It shows each change and makes it only after your yes.

`/ensemble:setup check` only reports what is on and why the rest is not. It writes nothing and asks nothing.

The plugin gives the hot core to the session and to every sub-agent, so no `CLAUDE.md` needs an import line for it.
An `@…/CLAUDE.hot.md` line loads a second copy. When the line sits directly in a CLAUDE file, `method-sync-check` names
that file at session start. Delete the line.

To keep your own copy instead (a pinned or edited one), keep your import line and set the profile to `off`.
The plugin then gives no hot core. It gives no BMad rules either, where BMad is visible. Explore and Plan sub-agents
skip the `CLAUDE.md` files, so they get none either. An import from outside the project loads only after Claude Code's
one-time approval.

To check the install, run the hook tests. They feed every hook synthetic input and end with `All 11 hook(s) conform`.
`memory-lint` and `refs-check` are scripts outside `hooks/`. In Windows PowerShell 5.1, write `$HOME` for `~`.
Then start a session in the project. `method-sync-check` gives the hot core and names the method folder, or says what
is wrong.

```bash
node ~/.claude/plugins/marketplaces/ensemble/tests/test-hooks.mjs
```

## Hooks

In the default `light` profile, 10 of the 13 hooks are on. Three of them act only once `.claude/commands.json` names
something to run. `dod-gate` needs its `checks`, `format-on-edit` its `format`, and `tool-contract` its `discourage`
entries. `/ensemble:setup` proposes them from the project. `bmad-skill-residue` acts only where BMad is visible.

The `full` profile adds `memory-lint` and `refs-check`. `code-review-reminder` starts off.
`/ensemble:setup check` shows what is on in a project and why the rest is not.

Two Claude Code features overlap with ensemble hooks.
- A `permissions.deny` rule in your settings also blocks a command. It does not name the command to use instead (`tool-contract`). It does not tell Claude to ask you (`secret-guard`).
- `/code-review` reviews a diff when you ask. `code-review-reminder` only reminds before a push or a pull request.

| Hook | When | Does | On by default | Variable |
|---|---|---|---|---|
| `dod-gate` | turn end | Re-runs the project's `checks`. On a failure the turn stays open once, and the output goes back to Claude. A pass shows one line. Two opt-in checks can also block a change (see the switches). One blocks a shrunk test file. The other blocks a diff that skips tests, removes or changes assertions, or weakens `checks` against HEAD. The other also blocks a lint or type suppression in a non-`.md` file. | yes | `ENSEMBLE_DOD_GATE` |
| `model-guard` | before a sub-agent call | Flags a call that names no model alias, or a dated model id. | warns | `ENSEMBLE_MODEL_GUARD` |
| `secret-guard` | before a shell, MCP, Read, Grep or MCP resource-read call | Denies a read of a secret value. Examples are a GitLab, GitHub or Gitea token, a CI/CD variable or job log, a credential file and the keychain. It also covers a `.env` file, a private ssh key and the whole environment. | yes | `ENSEMBLE_SECRET_GUARD` |
| `tool-contract` | before a shell command | Denies a command you marked as discouraged, and names the one to use. | yes | `ENSEMBLE_TOOL_CONTRACT` |
| `code-review-reminder` | before a shell command | Before a push of a `feature/` or `fix/` branch or a merge request, reminds Claude to review. | no | `ENSEMBLE_CODE_REVIEW_REMINDER` |
| `format-on-edit` | after an edit | Runs your `format` command on the edited file. | yes | `ENSEMBLE_FORMAT_ON_EDIT` |
| `refs-check` | after an edit | After an edit to a `CLAUDE*.md`, `AGENTS.md` or `.claude/rules/` file, names the references in the new text that no longer resolve. After a Write, it checks the whole file. | in the `full` profile | `ENSEMBLE_REFS_CHECK` |
| `subagent-brief` | sub-agent start | Gives every sub-agent but a fork the hot core by profile and the method folder. A fork holds its parent's copy. It tells the sub-agent which topic files and path-scoped rules it does not have. With `playbook-hints` on, it also gives the three playbooks to read first. | yes | `ENSEMBLE_SUBAGENT_BRIEF` |
| `method-sync-check` | session start | Gives the hot core by profile and names the method folder. It says when a CLAUDE file imports the hot core too (a second copy). It also says when the plugin copy is damaged, an ensemble file cannot be read or a guard is off. | yes | `ENSEMBLE_METHOD_SYNC_CHECK` |
| `memory-lint` | session start | Checks memory links and frontmatter, flags an index over its byte budget, and counts possible personal data. It prints only findings. | in the `full` profile | `ENSEMBLE_MEMORY_LINT` |
| `memory-capture` | session start, before compaction | Brings back notes from `SESSION_CHECKPOINT.md`. Asks the compaction summary to keep decisions, ticket ids, open steps and unsaved facts. | yes | `ENSEMBLE_MEMORY_CAPTURE` |
| `bmad-skill-residue` | session start | Where BMad is visible (`_bmad/` or a `bmad-*` skill), gives Claude the BMad delegation rules (when to ask, which persona). It does not do this on resume or with the profile `off`. It reports a red BMad drift check. | yes | `ENSEMBLE_BMAD_SKILL_RESIDUE` |
| `playbook-hints` | at session start, before a file, shell or sub-agent call, and at sub-agent start and stop | At session start, lists three playbooks. Claude reads them before a prototype, a module design or a bug fix. It also names the project's behavior specs. Before a call, asks Claude to read the playbook for what the call shows. Examples are a dependency, a GitHub write, parallel agents, user-facing text, UI code or a spec's files. Parallel agents means a second agent while another runs, a workflow or a new worktree. It asks once per playbook and agent, and once per capability for a spec. It asks again after a compaction or a `/clear`. It stops the first GitHub write or install command of a session once, so Claude reads the playbook first. At a sub-agent's start and stop, it notes that the agent runs, and shows nothing. | yes, off with the profile `off` | `ENSEMBLE_PLAYBOOK_HINTS` |

### What ensemble adds to the built-in protections

Claude Code already guards a lot. In [auto mode](https://code.claude.com/docs/en/permission-modes.md), a classifier
blocks a force push, `git reset --hard` and printing a live token. It allows reading `.env`. Auto mode is where
interactive terminal and VS Code sessions start from v2.1.283.

The [sandbox](https://code.claude.com/docs/en/sandboxing.md) is off by default. It wraps shell commands only, and it
has no built-in credential deny list. A [`permissions.deny`](https://code.claude.com/docs/en/permissions.md) rule such
as `Read(./.env)` blocks the path you name. An `Agent(model:opus)` rule never matches a call that names no model.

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

`dod-gate`, `tool-contract` and `format-on-edit` read `.claude/commands.json`. Without it they do nothing.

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

In a file in `.claude/rules/` or in `CLAUDE.md`, define the placeholders of the hot core, core and playbooks
(`` `{code-repo}` = me/my-app ``). `/ensemble:setup` writes `.claude/rules/ensemble.md`. The light profile names no
placeholders. Claude asks an unbound one once, before the first output, and records it in the project's rules.
- `{code-repo}`: the app repository
- `{tracker}`: the issue tracker whose id is the only identity of a work item, or `none: <path of the status file>`
- `{language-policy}`: the language of chat, docs and memory
- `{output-dir}`: where reports go
- `{visual-tool}`: where visual work goes
- `{artifacts}`: `offer`, `ask` or `request-only` for claude.ai artifacts
- `{rules-file}`: the always-loaded rules
- `{memory-dir}`: the memory folder
- `{backup-dir}`: a backup folder outside every repo
- `{orchestrator}`: the parallel-agent tool
- `{out}`: the BMad output folder

The ensemble files. `~/.claude/ensemble.json` (every project), the project's `.claude/ensemble.json` (everyone who
clones it) and `.claude/ensemble.local.json` (only you, so keep it out of git) take one shape:

```json
{ "version": 1, "profile": "full", "tracker": "GitHub Issues of me/app",
  "hooks": { "model-guard": "deny", "code-review-reminder": "on" } }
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

`hooks` takes the values of the hook variables, by hook name. For each key the first that sets it wins: the variable,
`.local.json`, the project's file, `~/.claude/ensemble.json`, the default.

A guard (`secret-guard`, `tool-contract`, `model-guard`) is the exception. The project's files can only tighten it.
Below the variable, the strictest of the files wins (`off`, then `on` or `warn`, then `deny`). The default stands in
when `~/.claude/ensemble.json` does not set it.

A file that is not valid JSON, not an object or over 64 KB is skipped. `method-sync-check` names it at session start.
A key or value that a hook does not know is skipped too. The setup writes `tracker`. No hook reads it yet.

Hook switches. Set a hook's variable (the Variable column) to `on` or `off` (or `1`/`0`, `true`/`false`, any case).
Put it in the `env` object of `~/.claude/settings.json` (every project) or `.claude/settings.local.json` (one
project), merged with its other keys. You can also set it under `hooks` in an ensemble file. Unset, empty or unknown means the default.
A hook that is off exits without output.

Every hook message starts with `ensemble <hook>:`. A deny or block comes with a line for you alone. Claude does not see
it. It names the switch where the setting is held now: the variable, the project's file or `~/.claude/ensemble.json`.
At session start, one line names each guard that is off and what switched it off.

`ENSEMBLE_DOD_GATE=quiet` keeps the gate and drops its line after a green run.

Memory thresholds: `MEMORY_INDEX_MAX_BYTES` (24000), `MEMORY_INDEX_MAX_LINE` (200), `MEMORY_MIN_DESC_WORDS` (6).

`ENSEMBLE_MEMORY_LINT_DATE_WORDS` is a comma list of extra relative-date words or phrases. It matches them as whole
words in any case (`=word` keeps its case).

`ENSEMBLE_DOD_TEST_SHRINK=on` (opt-in): `dod-gate` also blocks a shrunk test file.

`ENSEMBLE_DOD_TEST_WEAKEN=on` (opt-in): `dod-gate` also blocks a change that weakens the tests or the checks. It reads
the lines that `git diff HEAD` adds and deletes. It counts the lines of new untracked test files as added. It reads
regular files only, 1 MiB each and 16 MiB in all. It does not read a new untracked file outside the test paths. It
blocks on:
- a new skip or focus marker in a test file, not in `.md` files. The markers are `it.skip(`, `describe.only(`,
  `it.skip.each(`, `test.skipIf(`, `t.skip(`, `xit(`, `xdescribe(`, `fit("`, `fdescribe("`, `@Ignore`, `@Disabled` and
  `@pytest.mark.skip`.
- a new `@ts-ignore`, `@ts-nocheck`, `eslint-disable` or `# type: ignore` in any file except `.md`
- an assertion line (`assert…`, `expect…`) removed or changed in a test file and not added back elsewhere
- a `checks` entry in `.claude/commands.json` removed or changed compared with HEAD

A moved or re-indented line and a renamed file are not flagged. A new marker or suppression line is also not flagged
when the same line was deleted anywhere in the change. So moving a skip line goes through. Moving an annotation such as
`@Disabled` to another test goes through too. The block comes back at each turn end until the change is committed or
undone. A change you already committed is not checked.

`ENSEMBLE_MODEL_GUARD`: `deny` blocks the call. `warn` (the default) sends the same text to the model and lets the call
go. `off` is silent.

`ENSEMBLE_MODEL_GUARD_APPROVAL` is a comma list of model aliases that need your approval (default: none). A listed
alias passes only with `[<alias>-approved]` in the call's description or prompt, and with your latest decision
approving it. Your latest decision is the last message you typed or the last AskUserQuestion answer, whichever is
later.
- A typed message approves when it names the alias.
- An answer approves only when it chose, in a single-select question, the question's only option label carrying `[<alias>-approved]`. The transcript must also record it with `permissionDecision.source: "user_temporary"`.
- Any other answer withdraws an earlier yes. A declined dialog is one such answer.

The `user_temporary` mark is not proof of a click in the terminal. Claude Code also gives it to an allow from an SDK host or a
`--permission-prompt-tool` (unverified). Sub-agent results, other sessions' messages, hook output and compact summaries
do not count. This is best effort. It reads Claude Code's undocumented transcript format. A transcript without the
marks that current versions write approves nothing. The marks are `origin` on a typed message and `permissionDecision`
on an answer.

## What runs on your machine

- Reads:
  - `~/.claude/CLAUDE.md`.
  - `CLAUDE.md`, `.claude/CLAUDE.md` and `CLAUDE.local.md` in the project folder and the folders above it. Where Claude Code reads `AGENTS.md` or `.claude/AGENTS.md` instead, it reads those.
  - The three ensemble files and the plugin's own `method/` and `MANIFEST.json`.
  - `.claude/commands.json`, `.claude/rules/` and the memory folder.
  - The agents folders: `.claude/agents/`, `~/.claude/agents/` and the installed plugins' `agents/`.
  - The names in `.claude/skills/` and `~/.claude/skills/`, and whether `_bmad/` exists.
  - For `model-guard`, the tail of the session transcript.
  - For `dod-gate`, the size and time of the untracked files. With `ENSEMBLE_DOD_TEST_WEAKEN`, it also reads the text of untracked regular test files, up to 1 MiB each and 16 MiB in all.
  - For `refs-check`, after an edit to a rules file, that file and whether each path it cites exists. `~/` paths are included.
  - For `playbook-hints`, the names of the `specs/<name>/spec.md` files at the project root and one folder down. It also reads up to 8 KiB of each `spec.md`, for its `paths:` list.
- Writes: the hooks write in the system temp folder only.
  - `dod-gate` writes one stamp per working tree (`ensemble-dod-green-<id>`). It holds the hash of the state its checks last passed on, so an unchanged tree skips them.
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
  - At a turn end with `checks` or the shrink or weaken check, `git rev-parse` (the worktree).
  - With `checks`, `git rev-parse HEAD`, `git diff HEAD` and `git ls-files --others` (the skip).
  - With `ENSEMBLE_DOD_TEST_SHRINK`, one more `git diff`.
  - With `ENSEMBLE_DOD_TEST_WEAKEN`, one more `git diff`, `git ls-files --others` and `git show HEAD:.claude/commands.json`.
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

git is optional. Without it, the worktree and test-shrink checks are skipped.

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
  - A search of a local folder is a local read. `grep -r token ~/.config` passes. The Grep tool on a folder passes too.
    Both can print a token line or a dotenv file that `.gitignore` does not exclude.
  - To keep dotenv files out of Grep results, deny `Read(**/.env)` and `Read(**/.env.local)` in
    `permissions`. The example is in [plugin/README.md](plugin/README.md).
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
