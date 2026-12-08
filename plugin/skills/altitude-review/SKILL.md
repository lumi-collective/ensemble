---
name: altitude-review
description: Review a diff, a path or the whole repo for over-engineering against the code-altitude ladder. It hands back a ranked DELETE-LIST of superfluous code, abstraction and dependencies, with file:line and the rung each one violates. It only proposes and never edits. It never flags the never-cut invariants (validation, error handling, security, a11y). Use after a diff is done, before a ship decision, or when a module feels heavier than its job.
---

# /ensemble:altitude-review — hunt over-engineering, hand back a delete-list

Review a change against the **code-altitude ladder** below and return a ranked
**delete-list**: the code, abstraction, and dependencies a laziness-first senior would never have written.
**PROPOSAL-ONLY** — it surfaces cuts with `file:line` + the rung each violates; the human decides and deletes.
It never edits. It hunts **code** over-engineering, not method drift.

> **Why a skill, not just the mindset:** the ladder shapes code *as you write it*. This is the *after-the-fact* pass — a fresh read of what actually landed, scored against
> the ladder — for when a diff is done, before a ship decision, or when a module feels heavier than its job.
> Cheap to run, easy to ignore a rung you disagree with.

Inspired by **ponytail** (`github.com/DietrichGebert/ponytail`, MIT), the source of the ladder that the
`code-altitude` playbook credits too.

## Scope — pick one (default = the pending change)

- **Default — the pending diff:** `git diff HEAD` + staged + untracked (what you're about to ship).
- **A path:** `<file|dir>` — review just that surface.
- **The repo (audit):** the whole tree — a periodic force-thorough sweep (larger → route to a sub-agent).

## The rubric — the ladder, applied backwards

For each meaningful ADDITION in scope, name the rung it skipped. The numbered list below is the ladder, read
backwards — stop at the first rung that holds, and cite rungs by these numbers.

1. **Needed at all?** (YAGNI) — a feature / param / branch / config no present requirement uses → **cut**.
2. **Already in the codebase?** — a re-implemented util / component / pattern that already exists → **reuse, delete the copy**.
3. **Stdlib / runtime does it?** — a hand-rolled thing the standard library or platform already provides → **replace**.
4. **Native platform feature?** — a lib / abstraction where a built-in fits (`<input type="date">`, CSS, `fetch`) → **drop the dep**.
5. **An installed dep does it?** — a NEW dependency for what the lockfile already covers → **use the existing one**.
6. **A one-liner wrapped?** — a helper / config / indirection around a single line → **inline it**.
7. **Speculative generality?** — "might need it later" params / layers / options / an interface with one impl → **collapse to the concrete case**.

## Never-cut invariants — NOT over-engineering, never on the delete-list

Never cut, whatever the rung: **validation** of boundary/external input · **error handling**
(fail clearly, don't swallow) · **security** (authz / tenant-scope / no secrets in code+logs / injection-safe) ·
**accessibility** (semantic HTML / ARIA / keyboard) for user-facing UI. A minimal solution that drops one of
these is broken, not lazy. Leave them — and if a proposed cut would nick one, **flag it and stop**, don't propose it.

## Output — the delete-list

Rank **most-superfluous-first**. Per finding: `file:line` · the rung violated · **what to cut** · the leaner
replacement (one line) · a rough saving (lines / a dep). End with the headline (`~N lines / M deps removable`)
and the **2–3 highest-value cuts**. If nothing is over-built, **say so plainly** — a clean diff is the good
outcome, not a failed review. Domain correctness is out of scope (this checks *superfluity*, not whether the
logic is right — that's `/code-review` + a domain expert).

## Proportionality (core §Proportionality · §Model/effort)

Scale to the scope: a small diff is a direct read; a **large diff or a repo audit routes the bulk read to a
cheap-model sub-agent** (`Explore` / `general-purpose`) with this rubric pasted in, then you rank + present.
**Never silently cap** — if you sampled or bounded the audit, say what you left out. Offer the cuts; the human
gates each (nothing is deleted from this skill).
