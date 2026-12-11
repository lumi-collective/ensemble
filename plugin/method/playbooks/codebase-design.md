# Codebase design — portable playbook

> A shared **vocabulary** + two heuristics for designing **deep modules** (lots of behaviour behind a
> small interface). Backs the architect role in `CLAUDE.core.md` §BMad-first ("Agents by role", which points
> here for the design vocabulary and the deletion/seam heuristics). Project-agnostic; the stack is irrelevant to everything here.

## Vocabulary (use these words, ban the fuzzy synonyms)

- **module** — a unit with an interface + a hidden implementation. (not "component / service")
- **interface** — what a caller must learn to use it. (not "API / boundary")
- **implementation** — the hidden behaviour behind the interface.
- **depth** — **leverage at the interface**: how much behaviour a caller exercises per unit of interface
  learned. (NOT lines-of-implementation — that rewards padding.)
- **seam** — a point where behaviour can vary (an injected dependency, a strategy).
- **adapter** — a concrete thing plugged into a seam.
- **locality** — related change stays in one place.

A deep module hides a lot behind a little; a **shallow** module's interface costs about as much to learn
as reading its implementation (a pass-through, a one-caller helper extracted only "for testability").

## Two heuristics that do the work

- **Deletion test.** Delete the module in your head. Does the complexity **vanish** (it was a pass-through
  — inline it) or **reappear, duplicated across N callers** (it earns its keep)? Apply it to every
  proposed extraction *and* every existing shallow module.
- **One adapter = hypothetical seam; two = real seam.** Don't introduce indirection until *something
  actually varies*. A seam with a single adapter is speculative generality — collapse it. A second real
  adapter is the signal the seam is load-bearing.

## Testability (a property of depth, not a reason to add shallow seams)

- **Accept dependencies, don't create them**; **return results, don't cause side effects**; keep the
  surface small. A module shaped this way is testable *through its interface* without new seams.
- **Map each dependency to a testing strategy** instead of mocking everything:
  in-process pure → call it directly; local-substitutable (clock, fs) → a thin fake; remote-but-owned →
  ports & adapters; true-external → mock at that one boundary only (never mock your own collaborators).
- If a bug "hides in how a pure function is *called*", the missing thing is a **seam at the call site**,
  not more unit tests on the function — this is the hand-off point from the `diagnosis` playbook.

## When the space is wide

Don't iterate one design — **design it twice** (or thrice): spawn parallel agents, each under a different
constraint (minimise-interface / maximise-flexibility / optimise-the-common-caller / ports-&-adapters),
then compare on depth, locality, and seam placement. See the **DESIGN-IT-TWICE** pattern in the
`parallel-agents` playbook.

## Record only load-bearing decisions

Every design decision's why goes in its commit body (core §Decision log). It also gets an ADR in the project's
decision folder or memory topic only when **all three** hold: it's **hard to reverse**, **surprising without
context**, and the result of a **real trade-off**.

## Anti-patterns

- Extracting a one-caller helper "for testability" then mocking it everywhere — a shallow module that
  fails the deletion test and couples tests to implementation shape.
- A seam with one adapter, added "in case we need it" — speculative generality.
- Measuring depth by implementation size — padding scores well, leverage doesn't.
- A new write path that bypasses the shared writer without taking over its side effects (log, cache, event), not
  just the insert.

## Attribution

Inspired by the **skills** repository by Matt Pocock (`github.com/mattpocock/skills`, MIT License).
