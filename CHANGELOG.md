# Changelog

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
