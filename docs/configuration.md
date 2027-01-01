# Configuration

The [README](../README.md#configure) covers `.claude/commands.json`, the ensemble files and the hook switches. This
page holds the details.

## Hooks in detail

| Hook | When | Does | On by default | Variable |
|---|---|---|---|---|
| `dod-gate` | turn end; it also notes HEAD, the findings already there and the untracked test files at the turn's first message and at sub-agent start | Re-runs the project's `checks`. On a failure the turn stays open once, and the output goes back to Claude. A pass shows one line. The test-weaken check also blocks a change that skips tests, removes or changes assertions, or weakens `checks` since the turn or the sub-agent started. It also blocks a lint or type suppression in a non-`.md` file (see [the test-weaken check](#the-test-weaken-check)). | yes | `ENSEMBLE_DOD_GATE` |
| `model-guard` | before a sub-agent call | Flags a call that names no model alias, or a dated model id. | warns | `ENSEMBLE_MODEL_GUARD` |
| `secret-guard` | before a shell, MCP, Read, Grep or MCP resource-read call | Denies a read of a secret value. Examples are a GitLab, GitHub or Gitea token, a CI/CD variable or job log, a credential file and the keychain. It also covers a `.env` file, a private ssh key and the whole environment. | yes | `ENSEMBLE_SECRET_GUARD` |
| `command-check` | before a shell command | Denies a command you marked as discouraged, and names the one to use. In the `all` mode it also reminds Claude to review after a push of a `feature/` or `fix/` branch, or after it creates or merges a pull or merge request. | yes, the reminder only with `all` | `ENSEMBLE_COMMAND_CHECK` |
| `format-on-edit` | after an edit | Runs your `format` command on the edited file. | yes | `ENSEMBLE_FORMAT_ON_EDIT` |
| `refs-check` | after an edit | After an edit to a `CLAUDE*.md`, `AGENTS.md` or `.claude/rules/` file, names the references in the new text that no longer resolve. After a Write, it checks the whole file. | in the `full` profile | `ENSEMBLE_REFS_CHECK` |
| `subagent-brief` | sub-agent start | Gives every sub-agent but a fork the hot core by profile and the method folder. A fork holds its parent's copy. It tells the sub-agent which topic files and path-scoped rules it does not have. It tells every sub-agent, a fork too, that approvals and tracker updates stay with the dispatcher. With `playbook-hints` on, it also gives the three playbooks to read first. | yes | `ENSEMBLE_SUBAGENT_BRIEF` |
| `method-sync-check` | session start | Gives the hot core by profile and names the method folder. It says when a CLAUDE file imports the hot core too (a second copy). It also says when the plugin copy is damaged, an ensemble file cannot be read, a guard is off or Node.js is older than 24. Once after an update, it gives the update notice (see [Update and uninstall](../README.md#update-and-uninstall)). | yes | `ENSEMBLE_METHOD_SYNC_CHECK` |
| `memory-lint` | session start | Checks memory links and frontmatter, flags an index over its byte budget, and counts possible personal data. It prints only findings. | in the `full` profile | `ENSEMBLE_MEMORY_LINT` |
| `memory-capture` | session start, before compaction | Brings back notes from `SESSION_CHECKPOINT.md`. Asks the compaction summary to keep decisions, ticket ids, open steps and unsaved facts. | yes | `ENSEMBLE_MEMORY_CAPTURE` |
| `bmad-skill-residue` | session start | Where BMad is visible (`_bmad/` or a `bmad-*` skill), gives Claude the BMad delegation rules (when to ask, which persona). It does not do this on resume or with the profile `off`. It reports a red BMad drift check. | yes | `ENSEMBLE_BMAD_SKILL_RESIDUE` |
| `playbook-hints` | at session start, before a file, shell or sub-agent call, and at sub-agent start and stop | At session start, lists three playbooks. Claude reads them before a prototype, a module design or a bug fix. It also names the project's behavior specs. Before a call, asks Claude to read the playbook for what the call shows. Examples are a dependency, a GitHub write, parallel agents, user-facing text, UI code or a spec's files. Parallel agents means a second agent while another runs, a workflow or a new worktree. It asks once per playbook and agent, and once per capability for a spec. It asks again after a compaction or a `/clear`. It stops the first GitHub write or install command of a session once, so Claude reads the playbook first. At a sub-agent's start and stop, it notes that the agent runs, and shows nothing. | yes, off with the profile `off` | `ENSEMBLE_PLAYBOOK_HINTS` |

## Placeholders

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
- `{out}`: the BMad output folder

## Which setting wins

`hooks` takes the values of the hook variables, by hook name. For each key the first that sets it wins: the variable,
`.local.json`, the project's file, `~/.claude/ensemble.json`, the default.

A guard (`secret-guard`, `command-check`, `model-guard`) is the exception. The project's files can only tighten it.
Below the variable, the strictest of the files wins (`off`, then `on` or `warn`, then `deny` or `all`). The default
stands in when `~/.claude/ensemble.json` does not set it. So a project's file can turn the review reminder on with
`"command-check": "all"`, and only a variable turns it back off.

`command-check` replaces two hooks, `tool-contract` and `code-review-reminder`. Their switches still work in this
release. The next release removes them. `ENSEMBLE_TOOL_CONTRACT=off` turns the contract off, and
`ENSEMBLE_CODE_REVIEW_REMINDER=on` turns the reminder on. Together they give the reminder without the contract, which
no `command-check` mode gives. A variable beats every file, and `ENSEMBLE_COMMAND_CHECK` beats the old variables. In
one file, the `command-check` key beats the old key. A project's file never turns off a part that your variable or
`~/.claude/ensemble.json` turned on.

A file that is not valid JSON, not an object or over 64 KB is skipped. `method-sync-check` names it at session start.
A key or value that a hook does not know is skipped too. The setup writes `tracker`. No hook reads it yet.

## Memory thresholds

Memory thresholds: `MEMORY_INDEX_MAX_BYTES` (24000), `MEMORY_INDEX_MAX_LINE` (200), `MEMORY_MIN_DESC_WORDS` (6).

`ENSEMBLE_MEMORY_LINT_DATE_WORDS` is a comma list of extra relative-date words or phrases. It matches them as whole
words in any case (`=word` keeps its case).

## The test-weaken check

`ENSEMBLE_DOD_TEST_WEAKEN`: the test-weaken check of `dod-gate`. It blocks a change that weakens the tests or the
checks. It is on by default in the `full` and `light` profiles and off in `off`. `on` or `off` wins in every profile.
Below it, the old switches `ENSEMBLE_DOD_TEST_SHRINK=on` and `DOD_TEST_SHRINK=1` turn the check on. They used to turn
on a test-shrink check, which is gone. A test file that only gets shorter, with no assertion line deleted, now passes.

The check also blocks a change that turns an ensemble switch off or weaker in `.claude/ensemble.json`,
`.claude/ensemble.local.json`, `.claude/settings.json` or `.claude/settings.local.json`. The block names the file and the
key, never the value. A settings file that can no longer be read (not valid JSON, or over 1 MiB) blocks by its name. At
the base record the gate keeps the switch modes of these files, and no other value, as the hooks read them: through a
link, and whether git tracks, ignores or flags the file. At the turn end it compares them with the files, so an ignored
file is seen. A change that switches `dod-gate` or this check off still blocks. A switch in your environment or in
`~/.claude/ensemble.json` stays silent. With no usable base record (a repository with no commit yet, a turn end in
another worktree than the message's, a record removed or cut), the files that git sees as changed against HEAD, or
untracked, are compared with HEAD's version, and an ignored file is not seen. A branch checkout, a stash or a rebase
inside the turn that lowers a switch blocks. One acknowledgement clears it.

The check reads the lines that `git diff <base>` adds and deletes. The base is the HEAD commit at the first message of
the turn, or at a sub-agent's start. A message you send while Claude works keeps that base. So a commit inside the
turn is still checked. A `git pull` or a merge inside the turn counts too, so other people's changes can block.

The base lasts until a turn ends without a block. After a blocked turn, the next turn measures from the older base. So
a pull between those turns brings other people's changes in, and one acknowledgement clears them. An interrupted turn
(Esc) also keeps the base. A turn that ends on an API error clears it only when the check finds nothing.

A finding that was already there when the base was recorded does not block. At the base record the gate scans the
tree and keeps the codes of its findings, and no line text. It does this only when it makes the record. A blocked
turn, an Esc, an API error or a message you send while Claude works does not renew it. So your uncommitted work and
your untracked test files pass when the turn does not change them. Before the scan, the first record of a turn or a
sub-agent also lists each untracked test file by a short id of its name, size, modification time and change time
(ctime). At the turn end the gate reads the listed files that did not change last, only to see moved lines. They raise
no finding, and the 16 MiB limit among them does not cut the scan. A listed file past that limit keeps no codes, so if
the turn changes it, all of its findings block. Any edit changes the ctime, so it counts as a change, even when the
size and the modification time are put back. A change of the file's metadata alone, such as `chmod`, counts too. A sub-agent's record is made at its start. So a
change that the main session made before then passes at the sub-agent's stop, but it still blocks at the main
session's turn end. The gate counts each code. So one more finding with the same code, an identical marker in the
same place in a test, still blocks. One limit: if the turn removes a finding and adds an identical one elsewhere in
the same file, the count does not change, so the swap passes.

The gate keeps no codes, and every finding blocks, in the cases below. When a record exists but holds no codes, with
`dod-gate` and the test-weaken check on, the block says that the state at the turn's start was not recorded.
- The record scan fails or reaches 6 seconds. An untracked test file on the record's list still passes while it is
  unchanged.
- The record is made later in the turn, after a message in another worktree or after the repository's first commit,
  when that commit is made in the turn.
- The last turn end's scan failed or reached a limit, or another Stop hook blocked after this gate's clean stop. Then
  the next record keeps no codes, until a turn ends after a clean scan. In a repository with no commit, or after an
  interrupted turn followed by a turn in another worktree, that can last until you acknowledge the findings.
- The record is cut, or the turn ends in another worktree that has no record.

A `!` command can start a turn without a prompt. If the turn before it left no base record and no turn marker, the
gate measures from HEAD. It cannot tell old findings from new ones, so every finding blocks. The block says that the
state at the turn's start was not recorded. With `dod-gate` and the test-weaken check on, it blocks once in each such
turn. The gate keeps the codes of the findings in that block. Your next prompt in the same worktree records the codes
of those that are still there, and these findings count as already there. A weakening that Claude made in that turn
before the block does too, and one that Claude also committed before that block's check does not block at all. A test
or check weakened after the block still blocks, unless that is committed before your next prompt. Your own weakening
before that prompt blocks too. An ensemble switch lowered before that prompt does not block. In a repository with no
commit, the findings block until you acknowledge or commit them. When the next prompt comes from another worktree, the
findings of both worktrees can block until you acknowledge them. After an Esc or a block in a turn that began with a
prompt, the older record or marker is still there. Then a turn that a `!` command starts blocks like any other.

A weakening that nobody acknowledged and that is still uncommitted counts as already there when a new base record is
made. That happens in a new session and after a turn that ends without a block. It also happens when the record in the
temp folder and the turn marker are both gone. One exception: after a block in a turn without a prompt, the record
that your next prompt makes in the same session and worktree holds only the findings of that block. The record belongs
to one session id and one worktree. Whether `/clear`, a resume or a compaction gives the session a new id was not
measured, and the Claude Code docs do not say.

A plain `git commit --amend` is seen, and so is `git reset --soft` with a new commit. Otherwise, if the base is not an
ancestor of HEAD in the worktree, the check uses HEAD. So a rebase, a squash, an amend of the first commit and an amend
followed by another commit hide the turn's commits. So does an amend when another branch still holds the old commit.
A switch from a detached commit that is on no branch to a sibling commit looks like an amend, so it is measured from
the old commit and can block. One acknowledgement clears it.
It counts the lines of new untracked test files as added. It reads regular files only, 1 MiB each and 16 MiB in all,
the changed and new ones first.
It does not read a new untracked file outside the test paths. It blocks on:
- a new skip or focus marker in a test file, not in `.md` files. The markers are `it.skip(`, `describe.only(`,
  `it.skip.each(`, `test.skipIf(`, `t.skip(`, `xit(`, `xdescribe(`, `fit("`, `fdescribe("`, `@Ignore`, `@Disabled`,
  `@pytest.mark.skip`, Go's `t.Skip(`, `t.Skipf(` and `t.SkipNow()`, Rust's `#[ignore]`, and C#'s `[Ignore]`,
  `[Fact(Skip=` and `[Theory(Skip=`.
- a new `@ts-ignore`, `@ts-nocheck`, `eslint-disable` or `# type: ignore` in any file except `.md`
- an assertion line removed or changed in a test file and not added back elsewhere. The assertion lines are
  `assert…`, `expect…` (Swift's `#expect(` too), `Assert.`, Go's `t.Error(`, `t.Errorf(`, `t.Fatal(`, `t.Fatalf(`,
  `t.Fail()` and `t.FailNow()`, testify's `require.Equal(` and the other `require.` calls with a capital letter, and
  Swift's `XCTAssert…(`, `XCTFail(` and `#require(`. JavaScript's `require(` and `require.resolve(` are no assertions.
- a test file moved out of the test paths. That is a rename to a path that is no test file, or to the old name with a
  suffix such as `.bak` or `.disabled`. A move between test folders passes, and so does a new extension, such as
  `a.test.js` to `a.test.ts`. A plain `mv` that git has not staged shows as a deleted file, so its assertions block.
- a `checks` entry in `.claude/commands.json` removed or changed compared with the base

Test files are `*.test.*`, `*.spec.*`, `*_test.*` (Go's `_test.go` too), C#'s `*Tests.cs` and `*Test.cs`, Swift's
`*Tests.swift` and `*Test.swift`, and files in a `test/`, `tests/` or `__tests__/` folder. A class that is no test but
whose file name ends in `Test.cs` or `Test.swift`, such as `SpeedTest.cs`, counts too. A Rust unit test inside `src/`
is not in a test file, so its `#[ignore]` passes.

These rules can block ordinary work, and one acknowledgement clears each case:
- An edited assertion line counts as changed, a new `t.Errorf` message too.
- A deleted test blocks once for each assertion line in it, a whole deleted Go or Swift test file included.
- A helper moved out of a test folder blocks, for example `tests/helpers.js` to `src/helpers.js`.
- A move into a folder that the test paths do not name, such as `spec/`, blocks.
- A rename from `foo_test.py` to `test_foo.py` outside a test folder blocks.

A moved or re-indented line is not flagged, and neither is a file renamed inside the test paths, unless with a suffix
such as `.bak`. A new marker or suppression line is also not flagged
when the same line was deleted anywhere in the change. So moving a skip line goes through. Moving an annotation such as
`@Disabled` to another test goes through too.

Each finding has a short code. The block lists the findings and one command that records all of their codes:
`git -C "<worktree>" config --local --add ensemble.weakenAck "<codes>"`. The command carries `-C "<worktree>"` only
when each character of the path is a letter, a digit or a combining mark of any script, a space, or one of
`._-/:~+@,=`, and `\` on Windows. bash, zsh, Git Bash and PowerShell read none of these as code inside double
quotes. Any other character, such as `$`, a backtick, `"` or a typographic quote, leaves out the `-C`, and the
block names the path apart from the command. The codes go into the repository's own `.git/config`. If the change is
right, Claude tells you why and runs the command, and the same findings then pass. If the permission mode denies the
command to Claude, you run it with a leading `!`. A very long list of codes can
also be given in parts, one command for each part. A new weakening still blocks. The
block says: "Until then it blocks again at each turn end, committed or not." In a turn without a
prompt and without an older record or marker, the block says instead that the findings pass once your next prompt in
this worktree records them.

A marker's code also names the test it marks. For an attribute such as `#[ignore]` or `@Disabled`, that is the
declaration below it. For an in-body skip such as Go's `t.Skip(`, it is the lines that enclose the skip by
indentation, up to the left margin. That is the test's declaration, with any block, `describe` or class around it. A
line with no letter or digit, such as `{`, does not count. So an acknowledged marker does not cover the same marker on
another test. A rename of that test blocks again. Two markers with the same lines around them share a code, and so do
two skips at the left margin. A deleted assertion's code names its test the same way, from the base's version of the
file. So `t.Fatal(err)` acknowledged in one test still blocks when it goes from another test. The enclosing lines stop
at the first line at the left margin that holds a letter or digit, even inside the test. Visual Studio puts a C# `#if`
at the margin, and a raw string or template line can sit there too. Then one acknowledgement can also pass the same
change in another test. Mixed tabs and spaces can also pick the wrong lines, because the gate counts characters, not
columns. The same line deleted twice in one test shares a code. A file over 1 MiB gives no context. A `checks` code
holds the new value, so a later change of that check blocks again.

## Model guard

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
