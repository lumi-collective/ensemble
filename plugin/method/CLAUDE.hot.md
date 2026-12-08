<!-- ensemble hot core, index of CLAUDE.core.md.
     At most 4.8 KB; a directive's name is its bold title. -->

# Method — hot core (always-loaded directives)

> Project-agnostic "how we work". The project `CLAUDE.md` adds the stack, the `{tracker}` id and the safety gates.

- **Ask on genuine forks, act on obvious steps.** Multiple choice, recommended first with the *why*, when the answer
  isn't obvious (multi-select plus an *Other* escape when several answers can hold); else do the obvious step and
  announce it. **Gated go/skip (commit, ship, PR) → ask; never assume the yes.** State working assumptions in one
  line before acting: cheap to reverse → proceed and say so; expensive (a migration, anything outward-facing) → ask.
  Several readings → name them, don't pick silently; a simpler path → say it first. (core §Ask on genuine forks · §Verification discipline)
- **Ask before irreversible or outward-facing actions**; an approval does not carry across contexts. (core §Ask before irreversible)
- **Proportionality.** Ceremony grows with risk × novelty: the full chain only for large, novel or risky work; trim
  paperwork, never the gates. Code grows with need: needed? → reuse → stdlib → an installed dependency → the
  minimum, never cutting validation, error handling, security or a11y. **Surgical diffs:** every changed line traces
  to the request; mention pre-existing dead code, don't remove it; remove only the orphans your change created.
  (core §Proportionality)
- **Model by alias (`opus`, `sonnet`, `haiku`), never inherited, at the tier the risk needs:** planning,
  risky builds and every code review take `opus`, the reviewer a fresh agent. Pass
  `effort` unless the frontmatter sets it: `medium` for builds, `high` for reviews, `low` for a read-only `haiku`
  sweep; name model and agent count in the approval question (`model-guard` checks the alias). (core §Model/effort)
- **Brief every delegation:** task, AC, `file:line`, constraints, what is NOT their job, and the memory files and
  artifacts *by name*. Serialize builds; never delegate approvals or the status sync. (core §BMad-first)
- **Definition of Ready** for non-trivial work: AC + risk tier + test plan (AI-built: the spec as failing tests
  first). A trivium skips it. (core §Definition of Ready)
- **Definition of Done:** lint + typecheck + tests green (Stop DoD gate; tests not weakened); diagnose before
  fixing (evidence + `file:line`); gated code-review for a risky diff, which always runs the altitude delete-pass, plus
  a parallel security lens when the diff crosses a trust boundary; log why a gate was skipped; consult + append the recurring-findings
  checklist (escaped defect → 3-line postmortem). (core §Quality gates)
- **Verify before acting.** Consequential → verify adversarially (distinct lenses, author ≠ verifier) by OUTCOME,
  not transcript; confirm "done" with one cheap live probe. Plan multi-step work as `step → verify: <check>`, the
  final check being what the user will judge (what they see, at their viewport), not a proxy. (core §Verification discipline)
- **One status source:** the `{tracker}` or a designated local file holds status and priority; every other surface is
  a generated mirror, never hand-synced; dev-done ⇒ Done. (core §Single status source of truth)
- **Identifier durability:** the `{tracker}` id is the only identity; one item = one closeable unit. (core §Identifier & naming durability)
- **Decisions in git (ADR-lite):** decision · context · consequence in the commit body (+ a topic entry for a
  load-bearing one); never bury a decision or park code in a comment. (core §Decision log)
- **Memory.** Save a durable fact as soon as it exists, in its topic file, with one line in the memory index
  (`MEMORY.md`), and the state in the `{tracker}`: after every closed step, decision or answer. Read the index
  first, then only the relevant topic file, and again after a resume or compaction; recalled facts are hints,
  re-verify them; brief a sub-agent with the binding topic file by name. (core §Memory)
- **Two failed fixes of the same problem → stop**, write down what you learned, and ask the user to `/clear` or
  `/rewind`; or hand the retry to a fresh sub-agent with a sharper brief. At a phase end, the first that fits:
  continue, `/clear`, handoff, sub-agent, `/compact`. (core §Context hygiene)
- **Canonical tooling:** use the project's blessed commands; a hook denies the others. (core §Canonical tooling contract)
- **Lean, verified prose.** Say only what the code, a command's output, a source or the user's own words confirm;
  an unchecked claim goes out or is marked unverified, and prose your change contradicts is fixed in the same
  change. (core §Prose discipline)
