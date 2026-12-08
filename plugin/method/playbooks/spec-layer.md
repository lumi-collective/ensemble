# Spec layer — delta-specs (portable playbook)

> A **compounding behavior-spec** layer that sits beside memory (facts/lessons) and the decision log
> (the *why*). Memory says what you learned; the decision log says why you chose; the **spec says what
> each capability DOES** — and unlike a one-shot PRD it *compounds* instead of going stale. Plain
> markdown + git, no new dependency. Use it on the **full Proportionality path** (genuine features /
> novel work) — a trivium skips it.

## Layout

```
specs/
  <capability>/spec.md        # the durable, current behavior spec for a capability (source of truth)
changes/
  <YYYY-MM-DD>-<slug>/
    proposal.md               # why + scope of this change
    delta.md                  # ADDED / MODIFIED / REMOVED requirements for this change
```

`specs/` sits at the project root, or in the project's output folder (`{output-dir}`) when the specs are working
files rather than tracked code docs. Both places are valid; pick one per project and keep `changes/` beside it.
The `playbook-hints` hook looks for `specs/` at the project root and in each folder directly below it, except dot folders and `node_modules`, and no deeper.

## Which files belong to a capability: `paths:`

A `spec.md` may open with a frontmatter `paths:` list: the files whose behavior the spec describes, as globs relative
to the project root, in the form Claude Code's path-scoped rules use, within the shape below.

```yaml
---
paths:
  - src/billing/**
  - lib/pay.ts
---
```

The field is optional. With it, the plugin's `playbook-hints` hook names the capability when a session reads or edits
one of those files, so the spec is reconciled while the change is fresh. Without it, the hook only lists the
capability names at session start. The list may be indented or not, and a trailing `# comment` is dropped.

The hook matches only globs of this shape, and skips any other, so a glob from a cloned repository cannot stall it:
- only letters, digits and `. _ / * ? -`: no braces (`{ts,tsx}`), classes (`[ab]`) or extglobs;
- relative to the root: no leading `/` and no `..` segment;
- at most two single `*` in one segment, and `**` only as a whole segment, at most twice in a glob;
- at most 200 characters and 20 segments.

Wildcards need Node 24.8 or later; below it, only literal paths and folder prefixes match.

## The unit of change = a delta

Each non-trivial change gets a `changes/<dated-slug>/` folder with a **delta**: the requirements it
**ADDS / MODIFIES / REMOVES**, each stated as testable behavior:

- **RFC-2119 wording** — "the system SHALL …" (or EARS: "WHEN `<trigger>` the system SHALL `<response>`").
  Where BMad is installed, its spec lint checks that wording in a `spec.md`, frontmatter included:
  `uv run --script <bmod-method skill>/scripts/spec_lint.py specs/<capability>/spec.md` (`uv` brings its PyYAML).
- **Given/When/Then scenarios** — these double as acceptance criteria (Definition of Ready) and as test
  seeds (tests-as-spec).

On completion the delta **merges into `specs/<capability>/spec.md`** (the durable source of truth) and
the `changes/` folder is archived (kept, date-prefixed) — so the spec is always current and the history
is preserved. This is the core's §Quality gates step "Reconcile the spec at done", made concrete.

## Why not just memory / ADR / a PRD

- **Memory** = facts, lessons, project state (volatile, recall-oriented). **ADR** = the *why* of a
  decision. **Spec** = the *what* of a capability, kept current. They don't substitute.
- A **PRD** is written once and rots; the delta→merge lifecycle keeps the spec true to the code, which
  is exactly what a future agent needs to not re-derive (or silently break) a behavior.
- A **BMad spec** (PRD, epic, story) describes one initiative; this spec describes what a capability does
  now, across initiatives. A story's acceptance criteria become the delta's scenarios.

## Discipline

- Brownfield-first: you don't need specs for everything at once — a capability gets a `spec.md` the first
  time a change touches it; grow the library opportunistically.
- The spec is the durable record; **code stays the artifact** (this is not spec-as-source / regeneration:
  regenerating code from a spec is not deterministic). The spec describes,
  it doesn't generate.
- Keep specs out of the always-loaded tier — they're cold, on-demand detail (core §Rule layering & context economy).

## Attribution

Inspired by OpenSpec (`github.com/Fission-AI/OpenSpec`, MIT License): the delta and its merge into the spec.
