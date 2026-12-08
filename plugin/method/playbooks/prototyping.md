# Prototyping — portable playbook

> A **prototype is throwaway code that answers ONE question.** The durable output is the *answer*, not the
> code — capture it, then delete the prototype. Lives in a marked throwaway folder the project names, off
> the wired path. Project-agnostic; the concrete runner (a TUI lib, a route + dev server) is the
> project's to name.

## Branch on the question FIRST — it decides the artifact

- **"Does this logic / state model feel right?"** → a tiny **interactive terminal app** that drives a
  state machine *by hand*. Isolate the **pure logic behind a portable interface** (a reducer / state
  machine / pure functions); the TUI is a disposable shell. Validated logic then **lifts into real code**
  unchanged — the shell is thrown away.
- **"What should this look / feel like?"** → several **structurally different UI variants** on one route.
  Variants must differ in **layout / hierarchy / affordance** — not just colour. Default to **3**, cap at
  **5**. Judge them **against the real app** (render inside the actually-populated page), never in a
  vacuum.

## Cross-cutting discipline (both branches)

- **Marked throwaway from day one** — it lives in that folder, never imported by the wired flow.
- **One command to run; no persistence** — state in memory, reset on restart.
- **Surface full state after every action** so the answer is observable (print the state on top, the
  available inputs at the bottom).
- **Capture the answer before deleting.** The decision goes where durable decisions go (a commit body / an
  ADR-lite entry / a memory topic — core §Decision log) — optionally with the one prototype snippet that
  encodes the decision more precisely than prose (a state machine / schema / type shape). Then **delete
  the prototype** (or leave it in the throwaway folder, never promote it).

## Reusable rig: the variant switcher

For UI variants on a web route: drive the variant from a **`?variant=` URL param** + a **floating
switcher** (left/right arrows cycle) — URL-backed so a variant is shareable and survives reload, and
**gated out of production builds**. One route, N structurally-distinct renders, judged side-by-side
against real data.

## Anti-patterns

- A prototype that quietly becomes production code — it was never built to the DoD; promote the *answer*,
  rewrite the code on the wired path.
- "Variants" that differ only in styling — they answer nothing structural.
- Judging a UI prototype against placeholder data instead of the real, populated page.
- No captured answer — then the prototype was pure cost; the answer is the only deliverable.

## Attribution

Inspired by the **skills** repository by Matt Pocock (`github.com/mattpocock/skills`, MIT License).
