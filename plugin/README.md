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
Claude Code's non-blocking hook error and does nothing.

## What it runs

Thirteen hooks run on Claude Code events. None calls the network.

- Reads:
  - `~/.claude/CLAUDE.md`.
  - `CLAUDE.md`, `.claude/CLAUDE.md` and `CLAUDE.local.md` in the project folder and the folders above it. Where Claude Code reads `AGENTS.md` or `.claude/AGENTS.md` instead, it reads those.
  - The ensemble files: `~/.claude/ensemble.json`, `.claude/ensemble.json` and `.claude/ensemble.local.json`.
  - This plugin's `method/` and `MANIFEST.json`.
  - The memory folder, `.claude/commands.json` and `.claude/rules/`.
  - The agents folders: `.claude/agents/`, `~/.claude/agents/` and the installed plugins' `agents/`.
  - The names in `.claude/skills/` and `~/.claude/skills/`, and whether `_bmad/` exists.
  - For `model-guard`, the tail of the session transcript.
  - For `dod-gate`, the size and time of the untracked files. With `ENSEMBLE_DOD_TEST_WEAKEN=on`, it also reads the text of untracked regular test files, up to 1 MiB each and 16 MiB in all.
  - For `refs-check`, after an edit to a rules file, that file and whether each path it cites exists.
  - For `playbook-hints`, the names of the `specs/<name>/spec.md` files at the project root and one folder down. It also reads up to 8 KiB of each file's frontmatter for its `paths:` list.
- Writes: the hooks write in the system temp folder only.
  - `dod-gate` writes one stamp per working tree. It holds the hash of the state its checks last passed on.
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
  - With `ENSEMBLE_DOD_TEST_SHRINK=on`, `git diff`.
  - With `ENSEMBLE_DOD_TEST_WEAKEN=on`, `git diff`, `git ls-files --others` and `git show HEAD:.claude/commands.json`.
  - `command -v <tool>` through `sh` (`where` on Windows) for `tool-contract`.
  - On Windows, `where bash` to find Git Bash. Also `cmd.exe` from `System32` for a `.cmd` launcher with no arguments, when there is no Git Bash or no sh launcher beside it.

With `ENSEMBLE_DOD_TEST_WEAKEN=on`, `dod-gate` reads the added and deleted lines. It looks for new skips, removed or changed assertions, and lint or type suppressions in non-`.md` files. It also compares `checks` with HEAD. A new untracked file outside the test paths is not read.
A new marker line is not flagged when the same line was deleted anywhere in the change. So moving a skip line goes through. Moving an annotation such as `@Disabled` to another test goes through too.

Trust. These files come from the project folder.
- `.claude/commands.json` and `scripts/bmad-drift.mjs` (at session start, where BMad is visible) are repository code the plugin runs.
- A cloned repository's own `.claude/ensemble.json` (and a committed `.claude/ensemble.local.json`) can set the switches and the profile. It can only tighten a guard (`secret-guard`, `tool-contract`, `model-guard`).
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
`deny`). The default stands in when `~/.claude/ensemble.json` does not set it. So only the variable loosens a guard
below what a project's file sets.

A hook that is off reads its input, prints nothing and exits. Every hook message starts with `ensemble <hook>:`.
A deny or block comes with a line for you alone. Claude does not see it. It names the switch where the setting is held
now. At session start, `method-sync-check` names each guard that is off and what switched it off.

| Variable | Default |
|---|---|
| `ENSEMBLE_CODE_REVIEW_REMINDER` | off (set `on` to enable) |
| `ENSEMBLE_MODEL_GUARD` | `warn`. `deny` blocks. `off` is silent. |
| `ENSEMBLE_DOD_GATE` | on. `quiet` keeps the gate and drops its line after a green run. |
| `ENSEMBLE_SECRET_GUARD`, `ENSEMBLE_TOOL_CONTRACT`, `ENSEMBLE_MEMORY_CAPTURE`, `ENSEMBLE_METHOD_SYNC_CHECK`, `ENSEMBLE_BMAD_SKILL_RESIDUE`, `ENSEMBLE_FORMAT_ON_EDIT`, `ENSEMBLE_SUBAGENT_BRIEF` | on |
| `ENSEMBLE_MEMORY_LINT`, `ENSEMBLE_REFS_CHECK` | The profile's default: on in `full`, off in `light` and `off`. `on` or `off` wins in every profile. |
| `ENSEMBLE_PLAYBOOK_HINTS` | The profile's default: on in `light` and `full`, off in `off`. `on` or `off` wins in every profile. It also decides whether `subagent-brief` gives sub-agents the playbook list. |
| `ENSEMBLE_PROFILE` | `light`. `full` gives the whole hot core. `off` gives none. |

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

`secret-guard` and `tool-contract` deny tool calls by pattern. They guard against the agent's own mistakes.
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

A search of a local folder is a local read, not a forge read. `grep -r token ~/.config` passes and can print a token
line. The Grep tool on a folder can do the same, because its `pattern` is never judged. A Grep can also print a dotenv
file that `.gitignore` does not exclude.

To keep dotenv files out of Grep results, add a deny rule to `~/.claude/settings.json`. Claude Code filters the Grep
tool's results by it. Do not use `Read(**/.env.*)`, because it also hides `.env.example`.

```json
"permissions": { "deny": ["Read(**/.env)", "Read(**/.env.local)"] }
```

## Licence

MIT, see `LICENSE`.
