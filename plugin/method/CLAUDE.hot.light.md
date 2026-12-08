<!-- ensemble · CLAUDE.hot.light.md — the light hot core (profile `light`).
     A subset of CLAUDE.hot.md for a new user: the directives that pay off in any project, with no placeholder.
     Keep each directive in step with its CLAUDE.hot.md original; the WHY lives in the core, behind the `(core §…)` pointer. -->

# Method — light hot core (always-loaded directives)

> Project-agnostic "how we work", the short form. The project `CLAUDE.md` adds the stack and the safety gates.

- **Ask on genuine forks, act on obvious steps.** Several readings → name them; a clickable choice, recommended first
  with the why. **Gated go/skip (commit, ship, PR) → ask; never assume the yes.** State a working assumption
  in one line before acting. (core §Ask on genuine forks · §Verification discipline)
- **Ask before irreversible or outward-facing actions**; an approval does not carry across contexts. (core §Ask before irreversible)
- **Proportionality.** Ceremony grows with risk × novelty; code with need: needed? → reuse → stdlib → an installed
  dependency → the minimum, never cutting validation, error handling, security or a11y. **Surgical diffs:** every
  changed line traces to the request; mention pre-existing dead code, don't remove it; remove only the orphans your
  change created. (core §Proportionality)
- **Definition of Done:** lint, typecheck and tests green, tests not weakened; diagnose before fixing (evidence +
  `file:line`); a risky diff gets a review by a fresh agent. (core §Quality gates)
- **Verify before acting.** Confirm "done" with one cheap live probe of what the user will see, not a proxy.
  (core §Verification discipline)
- **One status source.** Status lives in the project's tracker; every other surface is a mirror, never hand-synced.
  (core §Single status source of truth)
- **Memory.** Save a durable fact as soon as it exists, in its topic file, with one line in the memory index
  (`MEMORY.md`); recalled facts are hints, re-verify them. (core §Memory)
- **Lean, verified prose.** Say only what the code, a command's output or the user's words confirm; an unchecked
  claim goes out or is marked unverified. (core §Prose discipline)
- **Two failed fixes of the same problem → stop**, write down what you learned, and ask the user to `/clear` or
  `/rewind`; or hand the retry to a fresh sub-agent with a sharper brief. At a phase end, the first that fits:
  continue, `/clear`, handoff, sub-agent, `/compact`. (core §Context hygiene)
