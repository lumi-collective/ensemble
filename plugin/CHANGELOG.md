# Changelog

## 0.7.4

This release fixes a `dod-gate` block that came back in every turn, and it gives binding rules a home outside memory.

If you update from 0.6.x, read the 0.7.0 section too. It has breaking changes.

`dod-gate`:

- A `!` command can start a turn without a prompt. The gate then blocked on old test weakenings, and it blocked again in every later turn.
- Now it blocks once in such a turn. The block says that the state at the turn's start was not recorded. Your next prompt in the same worktree records these findings, and they count as already there. A test or check weakened after that block still blocks, unless that is committed before that prompt.
- After an Esc or a block in a turn that began with a prompt, a turn that a `!` command starts blocks like any other.
- In a repository with no commit, the findings still block until you acknowledge or commit them. When the next prompt comes from another worktree, they can block until you acknowledge them.
- One limit: a weakening that Claude makes in such a turn before the block also blocks only once. If Claude also commits it before the turn's end is checked, it does not block at all.

Memory and rules:

- Claude Code 2.1.348 reads `MEMORY.md` as background, not as instructions that bind. The core now says that a binding rule goes into `CLAUDE.md` or `.claude/rules/`.
- When you state a rule for later sessions, `/ensemble:wrap` can now propose it for a rule file after one session. It quotes your words and writes only after your yes. Other lessons still need two sessions.

## 0.7.3

This release moves the method text to BMad 7.3. That covers the core, the BMad routing playbook and the BMad text that a hook gives at session start. The hooks otherwise work as in 0.7.2.

If you update from 0.6.x, read the 0.7.0 section too. It has breaking changes.

BMad 7.3:

- The session-start BMad text and the core now name `bmad-agent-dev` (Amelia) for builds. Before, they named `bmad-build`, which BMad 7.3 deprecates.
- Amelia still commits locally after the checks pass. A project turns this off with `[workflow] commit = "none"` in `_bmad/custom/bmad-agent-dev.toml`.
- Amelia's ORCHESTRATE also makes a branch and worktrees, merges them and removes the worktrees. The routing playbook offers it only when the user names it, because the commit exception does not cover these steps.
- The routing playbook recommends `review_model = "opus"` for `bmad-agent-dev` and `bmad-code-review`. Without it, a BMad review runs on the model of the agent that starts it.
- The routing playbook uses the 7.3 names: `bmad-distill` for notes from a source, Amelia's TEST for e2e tests, and the review levels `low`, `medium` and `high`.
- The routing playbook lists `bmad-ingest` and `bmad-qa-generate-e2e-tests` as retired, and `bmad-build` and `bmad-build-auto` as deprecated.
- The Unattended section of the routing playbook describes `bmad-agent-dev auto`. A build now writes its result to a `*-result.md` file.
- The core and the routing playbook now say that `bmad-project-context` edits `AGENTS.md` directly.
- The routing playbook now says that the retrospective writes no ADR.
- The routing playbook names Nadia, the persona of the founder module, and no longer names a party-mode room that BMad does not ship.

Tests:

- A new test row checks that the BMad text names `bmad-agent-dev`, `commit = "none"` and `review_model`, and no longer names `bmad-build`.

## 0.7.2

This release corrects the method text and the hook tests, and documents one `dod-gate` limit. The hooks work as in 0.7.1.

If you update from 0.6.x, read the 0.7.0 section too. It has breaking changes.

Method text:

- A memory that names code cites the file and a section or `Class#member`, never a line number. The memory-restructure playbook already said so.
- The `memory-capture` hook also speaks at session start when `SESSION_CHECKPOINT.md` holds notes. The core named only compaction.
- The memory-restructure playbook retires a redundant memory file to the archive. Before, it said to delete the file.
- The code-altitude playbook points its dependency gate to core §Ask before irreversible.
- The parallel-agents playbook runs `bmad-review` only when the user asks for a review.

Done gate:

- The plugin README and the configuration doc name a known limit. A line at the left margin with a letter or digit ends a test's context early, for example a C# `#if`.

Fixed:

- `test-hooks.mjs --only <hook>` now runs to the end. Before, it stopped on the rows of another hook. A row that needs a second hook can still show red.
- A new test row holds the eleven option letters of the `playbook-hints` wrapper table that no row held before.

## 0.7.1

This release fixes a `dod-gate` block on findings that were there before the turn, in a work tree with many untracked test files.

If you update from 0.6.x, read the 0.7.0 section too. It has breaking changes.

Fixed:

- At the turn's start the gate now lists the untracked test files by name, size and times. At the turn end a listed file that did not change raises no finding. Any edit counts as a change.
- Before, a large tree of untracked test files cut the scan at the turn's start, so the gate knew none of the earlier findings. A turn that changed nothing could then block on all of them.
- A skip that the turn adds to an untracked test file, new or old, still blocks.
- When the record made at the turn's start holds no codes of the findings already there, the block now says so. Some of the findings can then come from before the turn.
- A long block no longer cuts or repeats the acknowledgement command. Only the check output is shortened.
- The block and the docs now say what to do when the permission mode denies the command to Claude: you run it with a leading `!`.

## 0.7.0

This release makes `dod-gate` stop weakened tests by default. It also closes more ways to read a secret by accident,
merges two hooks into one and tells you what changed after an update.

Breaking:

- `dod-gate` now checks for weakened tests by default, in the `full` and `light` profiles. A turn can end with a new block. The block names a change that skips a test, removes or changes an assertion, adds a lint or type suppression, or weakens a `checks` entry.
- If the change is right, Claude tells you why and runs the one command the block shows. The command records the finding in the repository's `.git/config`, and the same change then passes. To forget all of them, run `git config --local --unset-all ensemble.weakenAck`.
- The check also blocks a change that turns an ensemble switch off or weaker in the project's `.claude/` files. It blocks when you make that change yourself too, until the same command records it.
- To turn the check off, set `ENSEMBLE_DOD_TEST_WEAKEN=off` or use the profile `off`.
- The old test-shrink check is gone. Its switches, `ENSEMBLE_DOD_TEST_SHRINK=on` and `DOD_TEST_SHRINK=1`, now turn the new check on. A test file that only gets shorter no longer blocks.

The test-weaken check:

- It measures from the commit the turn started from, so a weakening that Claude commits inside the turn is seen too. A `git pull` or a merge inside the turn also counts.
- A finding that was already there when the turn or the sub-agent started does not block, so your uncommitted work passes. A sub-agent is not blocked by the main session's earlier change.
- It reads Go, Rust, C# and Swift tests too. A test file moved out of the test folders also blocks.
- Some ordinary work blocks, such as an edited assertion message or a deleted test. One command clears each case. [Configuration](https://github.com/lumi-collective/ensemble/blob/main/docs/configuration.md#the-test-weaken-check) lists the rules and their limits.

Hooks:

- One new hook, `command-check`, replaces `tool-contract` and `code-review-reminder`. Set it with `ENSEMBLE_COMMAND_CHECK`: `on` (the default) enforces the tooling contract, `all` adds the code-review reminder, `off` turns both off.
- Deprecated: `ENSEMBLE_TOOL_CONTRACT`, `ENSEMBLE_CODE_REVIEW_REMINDER` and the `hooks` keys of the same names. They still work in this release, and the next release removes them. No new mode gives the reminder without the contract.
- Between a project's two ensemble files, the stricter one now wins for the reminder too. So a local file that turned the reminder off no longer beats a shared file that turns it on. `ENSEMBLE_COMMAND_CHECK=on` still turns it off.
- `playbook-hints` now also stops the first install or GitHub write run through `sudo`, `env`, `nice`, `nohup`, `timeout` or `xargs`, or after `!` or `then`.
- The `dependency-versions` and `github-usage` hints now also ask Claude to check a change it has just made.
- If `ENSEMBLE_MODEL_GUARD_APPROVAL` lists `opus` or `sonnet`, `model-guard` no longer offers that alias as another choice.
- A hook no longer garbles a non-ASCII character in its input.

Secrets:

- `secret-guard` now denies a search of a known credential folder, such as `.ssh`, `.aws` or `.config/gh`. A search of a parent folder such as `~/.config` still passes.
- It now denies `diff`, `sort` or `find … -exec cat` on a dotenv file, such as `diff .env .env.example`.
- It now denies an environment dump or a dotenv read through `docker exec` or `kubectl exec`, such as `docker exec app env`.
- It now denies `cat ~/.ssh/*` and `cat ~/.aws/{credentials,config}`. `cat ~/.ssh/*.pub` still passes.
- It closes more shell forms, such as `sudo -uapp printenv`, `xargs -0I x cat .env`, a heredoc piped through `tee` into a shell, and an MCP call's `args` list.
- `/ensemble:setup` now shows `permissions.deny` lines for your dotenv files, and you add them. It never writes a settings file.

Updates and runtime:

- After an update, the first session shows one line with the new version, and from the next update the old one too. Claude tells you what changes your work. A fresh install of 0.7.0 shows it once too.
- For this, the plugin now keeps one small file in its data folder, `~/.claude/plugins/data/<id>/`, and ships its `CHANGELOG.md`.
- If the hooks run on a Node.js older than 24, you now hear it at session start. `/ensemble:setup check` also checks the Node.js and Claude Code versions.

README:

- It now opens with a quick start. The details of the hooks and settings moved to [docs/configuration.md](https://github.com/lumi-collective/ensemble/blob/main/docs/configuration.md).

Method text:

- The core has a new section, `## Delegation`, with the rules for briefing a sub-agent. They sat under `## BMad-first` before. If your own rules cite `core §BMad-first` for briefing, point them to `core §Delegation`.
- The core has a short glossary of the method's own words.
- The core now names the steps that need your yes: a commit, a push, opening or merging a PR, and a release. One exception: a BMad build can make its own local commit, but it still asks before a push.
- A new session, a sub-agent or another object needs a new approval. A compaction does not.
- If a review proposes a fix that loosens a new safety check, Claude no longer applies it by itself. It tells you what the looser check will let through, and you decide.
- Claude writes the why of every code decision in the commit body. A decision that is hard to reverse also goes in a decision folder or a memory topic.
- Claude reads only the part of the core that a pointer names, not the whole file.
- In a BMad build, an unclear review finding no longer stops the whole batch. The build sets it aside and names it.
- Claude writes the verification record only in the commit that closes a piece of work.
- The `diagnosis` playbook can end when no place exists for a regression test. Claude logs that as a finding.
- The `parallel-agents`, `github-usage` and `ui-design` playbooks now follow the current Claude Code docs. The `{orchestrator}` placeholder is gone.
- Every sub-agent is now told that tracker and status updates stay with the session that started it.

## 0.6.7

This is the first public release of ensemble. The versions before it were private pre-releases, and this repository
starts with a fresh history. The [README](https://github.com/lumi-collective/ensemble#readme) says what the plugin
does and how to install it.

The plugin manifest says that the plugin needs Claude Code v2.1.271 or later. Claude Code checks this from v2.1.323.
The manifest also says that the plugin reaches no network host. Your own `checks` commands can still reach the
network.

Method text:

- The hot core and the operating principles of the core are bullet lists. Each item has a name, the first words of its title.
- A pointer names a section by that name, such as `hot §Memory` or `core §Prose discipline`. A number no longer points to a directive.
- In the `full` profile, `refs-check` reports a pointer that does not resolve, such as an old pointer by number. It does so after an edit to a rules file. A run of `memory-lint --stale` by hand lists such pointers in memory. Your own rules and memory keep them until you change them.

Skills and playbooks:

- Two new skills ship with the plugin. `/ensemble:wrap` saves a session before it ends. It writes facts and decisions to memory, open work to the tracker and temp-only files to the output folder. It changes a rule file only after your yes.
- `/ensemble:huh` is for a message you did not understand. Claude says it again in plain words. Only you can start it.
- A new playbook, `spec-layer`, describes behavior specs that stay current: one `specs/<capability>/spec.md` per capability, changed through dated deltas. The `specs/` folder can sit at the project root or in your output folder. The `playbook-hints` hook looks for it at most one folder below the project root.
- A spec can list the files it covers in a `paths:` frontmatter field, as globs relative to the project root. The playbook states the glob shape the hook accepts. Wildcards need Node 24.8 or later. Below it, only literal paths and folder prefixes match.

Playbook hints:

- A new hook, `playbook-hints`, asks Claude to read a playbook when it needs it:
  - At session start, it lists three playbooks to read first: before a prototype, before a module design, and before the first fix of a bug. It also names the project's behavior specs.
  - Before a call, it asks Claude to read the playbook for what the call shows, before the change. Examples are a dependency file, a GitHub write, a second agent while another one runs, a README or a UI file.
  - Each hint shows once per playbook, once per agent, and again after a compaction or a `/clear`. A spec hint shows once for each capability.
  - The first GitHub write or install command of a session is stopped once, with the playbook named. Claude reads it and runs the command again, and from then on the command goes through. A `gh api graphql` call counts as a write when it sends a mutation inline with `-f` or `-F query=...`. A call with `--input` always counts as a write.
  - It also runs when a sub-agent starts and stops, to know which agents are running. It shows nothing there.
- Sub-agents get the same short playbook list from `subagent-brief`, except a fork.
- `playbook-hints` is on in the `light` and `full` profiles and off with the profile `off`. `ENSEMBLE_PLAYBOOK_HINTS=off` turns it off, and the sub-agent list with it.
- A spec name from a cloned repository reaches Claude only when it has at most 40 letters, digits, `.`, `_` or `-`. At session start at most 10 names show. A file hint names the spec that covers the file, from the first 20 specs.
- A `paths:` glob is ignored when it is absolute, climbs out with `..`, or has another shape than the playbook states. So a glob cannot slow down a call.

Done gate:

- The done gate has a new check that is off by default. `ENSEMBLE_DOD_TEST_WEAKEN=on` turns it on.
- With the check on, a turn end is blocked when the change does one of these things:
  - adds a skip or focus marker to a test, such as `it.skip(` or `@Disabled`
  - adds a type or lint suppression outside Markdown files, such as `@ts-ignore` or `eslint-disable`
  - removes or changes an assertion in a test file
  - removes or changes an entry under `checks` in `.claude/commands.json`
- With the check on, the hook also reads untracked test files. It reads regular files only, up to 1 MiB each and 16 MiB in all.
- A marker line is not flagged when the same line was deleted elsewhere in the change. So moving a skip line, or moving an annotation such as `@Disabled` to another test, goes through.

`/ensemble:huh` is inspired by `wait-what` in `github.com/mattpocock/skills` (MIT License), in our own words.
