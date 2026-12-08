# Code altitude — the lazy-senior-dev ladder (portable playbook)

> Proportionality (core §Proportionality) applied to **solution size**, not process. The method already scales
> *ceremony* to risk; this scales the **amount of code** to the need. *"The best code is the code you
> never wrote."* Reach for it whenever you're about to add code, a component, or a dependency.

## The ladder — stop at the first rung that works

Before writing the thing, climb down this ladder and **stop at the first rung that applies**:

1. **Does it need to exist at all?** (YAGNI) — the cheapest code is none. Is this solving a real,
   present need, or a speculative one? Delete the requirement before writing the solution.
2. **Already in the codebase?** Reuse it — a function, component, util, pattern that's already here.
3. **Standard library does it?** Use the stdlib / platform runtime before reaching outward.
4. **Native platform feature?** Use the built-in (`<input type="date">` over a date-picker lib;
   CSS over a layout framework; `fetch` over an HTTP client) — fewer deps, less surface.
5. **An already-installed dependency does it?** Use what's in the lockfile before adding a new one.
6. **One line?** Write the one line. Don't wrap a one-liner in an abstraction, a config, a helper.
7. **Otherwise** — write the **minimum that works**, no speculative generality, no premature
   abstraction (no "we might need it later" parameters, layers, or options).

## Lazy, not negligent

Laziness is about **superfluous code and dependencies**, never about correctness. These are **never
the thing you cut**, at every rung:

- **Validation** of external/boundary input.
- **Error handling** (fail clearly, don't swallow).
- **Security** (authz/tenant-scope, no secrets in code/logs, injection-safe).
- **Accessibility** (semantic HTML, ARIA, keyboard) for user-facing UI.

A minimal solution that drops one of these isn't lazy — it's broken. The DoD gates (core §Quality
gates) still apply.

## How it composes with the rest of the method

- **The dependency gate** (project `CLAUDE.md` "Ask before acting") is rung 4–5 made explicit:
  adding/upgrading a dependency needs sign-off — the ladder is the *first question* before you even
  ask. Most "should we add lib X?" dissolve at rung 3–4.
- **Proportionality (core §Proportionality)** is the sibling axis: that one scales *ceremony*, this one scales
  *code*. A trivium is low on both; a large/novel/risky unit may be high-ceremony yet still wants the
  lowest code altitude that satisfies the spec.
- **Prototyping playbook** answers "what should this be?" with throwaway code; this answers "now build
  the real thing" with the least durable code.

## Attribution

The ladder + the "lazy, not negligent" framing are distilled from **ponytail**
(`github.com/DietrichGebert/ponytail`, MIT) — adopted here as a **principle**, deliberately *not* as a
vendored plugin (rung 1/5 applied to the method itself: the method already owns proportionality + the
dependency gate, and a one-page playbook beats taking on an external, multi-agent dependency).
