# Bug diagnosis — portable playbook

> The **method** behind the `CLAUDE.core.md` gate *"Diagnose before fixing — reach an evidence-graded
> root cause (with `file:line`) before changing code."* A read-only agent can run rungs 2, 3, 8 and 9; a loop that
> needs a test or a harness goes to a general-purpose agent. Project-agnostic; the concrete repro command (test runner, curl, headless browser) is the project's to name.

## The feedback loop IS the skill

**No hypothesis until you have a loop.** Before theorising about cause, build a command that is **tight,
red-capable, deterministic, fast, and agent-runnable** — it drives the actual bug path and asserts the
user's *exact* symptom — and **run it once and read the output**. Everything after is mechanical; a
diagnosis without a red-capable loop is pattern-matching a fix onto a symptom (the gate forbids it).

## Constructing the loop (cheapest rung that reproduces)

1. A **failing unit/integration test** that asserts the symptom.
2. A **one-shot CLI/`curl`** against the running system.
3. A **snapshot diff** (capture good vs bad output, diff them).
4. A **headless-browser** script for a UI symptom.
5. **Replay a captured trace** (record the real failing request, re-run it).
6. A **throwaway harness** that calls the suspect path directly.
7. A **fuzz loop** when the trigger input is unknown.
8. **Bisection** (`git bisect` / binary-search a config) to localise *when/where*.
9. A **differential** run (working peer vs broken one, same input).
10. **Human-in-the-loop** as the LAST resort — the human performs steps, captures `KEY=VALUE` output back
    to the agent. Use only when nothing above can be automated.

For a **non-deterministic** bug the goal is **raising the reproduction rate** (tighten timing/seed/load
until it fails most runs), not a one-shot clean repro.

## Then, in order

- **Minimise the repro.** Cut one element at a time until everything left is load-bearing — a smaller
  repro localises the cause and becomes the regression test.
- **Hypotheses before instrumentation.** Write **3–5 ranked, falsifiable** hypotheses *before* testing any
  — each in the form *"if X is the cause, then changing Y makes the symptom disappear."* Test the
  cheapest-to-falsify first.
- **Instrument one variable at a time** with **uniquely-tagged** debug logs (`[DEBUG-a4f2] …`) so teardown
  is a single `grep`. Don't shotgun prints across the file.
- **Fix behind a regression test — if a seam exists.** Write the failing regression test *before* the fix
  and treat it as read-only (the spec-as-tests discipline, core §Definition of Ready). **If no correct
  seam exists to test at, that absence is itself a finding** — hand it to the `codebase-design` playbook;
  don't bolt the test onto the wrong layer.

## Done

Root cause stated with **evidence grade** (confirmed / likely / speculative) + `file:line`; the
red-capable loop now passes; the regression test is committed and, with the fix undone in the working tree only (an
edit, never a commit), went red once, then green again with the fix restored; with no seam, the missing-seam finding
is logged instead; all `[DEBUG-…]` lines removed.

## Anti-patterns

- Theorising before a loop reproduces the symptom — the defining failure this playbook prevents.
- Changing several variables at once → you learn nothing from the result.
- "Fixed it" without the loop going from red to green (verify by outcome, core §Verification discipline).
- Bolting a regression test onto a convenient-but-wrong seam instead of surfacing the missing seam.

## Attribution

Inspired by the **skills** repository by Matt Pocock (`github.com/mattpocock/skills`, MIT License). The check that
the regression test goes red without the fix is inspired by **superpowers** by Jesse Vincent
(`github.com/obra/superpowers`, MIT License).
