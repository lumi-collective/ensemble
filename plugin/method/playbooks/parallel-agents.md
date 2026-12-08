# Parallel-agent routing — portable playbook

> When to fan out work across multiple agents vs. do it in a single agent / inline.
> Project-agnostic. The concrete mechanism (a workflow orchestrator, a sub-agent tool,
> a background task) is harness-specific — the project `CLAUDE.md` names the tool; this
> playbook is the *decision*, not the API.

The core principle (`CLAUDE.core.md`): *spin up agents in parallel where multiple
perspectives help.* That's the **what**; below is the **when**, so fan-out is used on
purpose — not reflexively (it multiplies token cost) and not avoided when it would
genuinely raise quality or cut wall-clock.

## Fan out when one of these holds

1. **Breadth / decomposition.** The task splits into many *independent* sub-tasks — read
   N areas, review across N dimensions, search M different ways, transform K sites. Run
   them concurrently; you keep the conclusions, not the intermediate dumps.
2. **Independent perspectives / adversarial verification.** A claim, finding, or risky
   design needs *independent* skeptics, or distinct **lenses** (correctness / security /
   does-it-reproduce) rather than one confirmation pass. Diversity of angle catches what a
   single pass misses (Verification discipline, `CLAUDE.core.md`).
3. **Diverse approaches to a wide problem.** The solution space is wide → generate a few
   *independent* attempts from different angles, judge them, synthesize from the winner.
   Beats one-attempt-iterated when you don't yet know the right shape.
4. **Scale beyond one context.** A migration / audit / sweep is too large to hold in one
   context → pipeline over the work-list, each item through its stages.

## Stay single-agent / inline when

- It's a **single-fact lookup** and you already know the file / symbol / value — just do it.
- The work is **tightly sequential** (each step needs the previous result) — fan-out buys
  nothing, and a barrier between stages wastes the fast branches' idle time.
- The change is a **trivium** — inline is faster than orchestration overhead.
- You'd fan out only to *look* thorough — fan-out you can't act on is cost without signal.

## How to fan out well

- **Scout first, then fan out.** Discover the work-list inline (list the files, scope the
  diff, find the channels) *before* orchestrating — you need the shape before the
  orchestration step, not before the task.
- **Pipeline by default; barrier only when stage N needs *all* of stage N-1** (a dedup /
  merge across the whole set, an early-exit on the total, a cross-item comparison).
  Otherwise let each item flow through its stages independently.
- **Brief the delta into each agent.** Spawned agents inherit the memory index and every
  always-loaded rule, but no memory topic body and no path-scoped rule (`CLAUDE.core.md` → Memory,
  measured 2026-09-08 and -11) — so give each the task + acceptance criteria, today's `file:line`
  anchors and any access constraint, and NAME the rule or topic file rather than quoting it. A brief that re-pastes the house dilutes the task inside the ceremony.
- **Reports come back as text.** Ask a review or workflow agent for its report as its final message; the main
  session writes the deliverable file.
- **Scale the fleet to risk × value** (core §Proportionality): a couple of finders + a single
  verify pass for a quick check; a larger pool + multi-lens adversarial verification +
  synthesis for a thorough audit. Token cost is real — match it to what's at stake.
- **No silent caps.** If you bound coverage (top-N, sampling, no retry), say so — a silent
  truncation reads later as "covered everything" when it didn't.

## Named pattern: bulk migration pipeline

**When a task decomposes into many uniform items** (retitling N work items, translating N strings,
applying a transformation to K files), treat it as a pipeline — not a manual loop:

1. **Scout first** — collect the full work-list inline (counts, ids, current state) before
   spawning anything. Knowing the shape prevents over/under-scoping the fleet.
2. **Fan out: one agent per item** — each agent gets the item + the transformation rule + the
   acceptance criteria; agents run concurrently (§How to fan out well). Each is cheap (use the
   lowest-capable model — see core §Proportionality / `CLAUDE.core.md` §Model/effort); the orchestrator is where judgment lives.
3. **Sample-then-approve checkpoint** — before committing the full batch, run the pipeline on a
   representative sample (5 items is usually enough to surface systematic errors cheaply), show the
   results to the human, get a go-ahead, then proceed. A 5-item checkpoint de-risks 100-item batches
   at a fraction of the cost of a full dry-run.
4. **Verify the result set, not just individual items** — once the batch lands, run a cheap
   aggregated verification pass over the whole set:
   - Counts unchanged? (no items silently dropped or duplicated)
   - No leftover artifacts from the old state? (e.g. stale prefixes, old labels)
   - No unintended additive effects? (e.g. an "add label" step accumulating duplicate labels)
   
   This pass catches defects that per-item agents miss — it found a real defect in practice
   (an additive `--add-label` left 3 items with two conflicting labels after a 182-item retitle).
5. **Fix in the same pass** — when the verification pass finds a defect, correct it before
   reporting done; don't defer a known bad state.

> Model routing for this pattern: see `CLAUDE.core.md` §Model/effort (Model/effort ∝ task complexity) —
> bulk-execution legs are the "mechanical/bulk" case; the orchestrator is the "judgment/synthesis" case.

## Named pattern: design-it-twice (parallel design variants)

**When a design's solution space is wide** (a module interface, a data model, an API shape) — don't
iterate one design. Spawn **3+ agents in parallel, each under a different constraint** —
minimise-the-interface / maximise-flexibility / optimise-the-common-caller / ports-&-adapters — each
returning a sketch + its trade-offs. Then **judge them on depth, locality, and seam placement** (the
`codebase-design` playbook vocabulary), synthesize from the winner, and graft the best ideas from the
runners-up. Beats one-attempt-iterated when you don't yet know the right shape (fan-out reason 3). The
agents *design*, they don't edit — read-only; the synthesis becomes the spec.

## Orchestrating fan-out that EDITS (isolation, gates, coordination)

The patterns above fan out mostly READ work. When parallel agents **edit** the same tree, generation
isn't the bottleneck — **verification and merge** are, and a silent overwrite is the failure mode. Add
these controls (scale them by Proportionality):

- **Is it fan-out-shaped? (pre-flight).** Parallelize only when subtasks are *independent* (no shared
  file or ordering dependency), genuinely exceed one context, and are *cheaply verifiable*. Coding has
  fewer parallelizable parts than research and returns flatten past ~3–4 agents (unverified) — otherwise stay
  single-agent or sequence. Default fleet: trivium→1, medium→2–3, cap ~5.
- **Plan-approval before dispatch.** Decompose → show the task graph + per-agent **file ownership** +
  boundaries → approve, *before* spawning. A bad plan is far cheaper to fix than bad code; vague/
  undelegated plans cause duplicated and gapped work. This is the Definition of Ready for the parallel case.
- **One file, one owner + small diffs.** No two concurrent agents edit the same file; partition by
  file/module. Keep each parallel diff small — merge-conflict rate climbs sharply with diff size (unverified). When
  overlap is unavoidable, sequence those items or route them through a single integrator.
- **Worktree isolation (git-native).** Run each editing agent in its own git worktree (an
  `isolation: worktree` subagent, or one worktree per agent under `.claude/worktrees/`) so parallel
  edits can't silently overwrite each other; commit a `.worktreeinclude` for the env/secret files each
  worktree needs and gitignore the worktrees dir. For an agent that runs a dev server, inject a
  per-worktree `$PORT` (+ setup/teardown) so they don't collide.
- **Deterministic, token-free coordination.** Coordinate via a **file-based task ledger**
  (pending→in_progress→completed, claimed under a file lock) + deterministic scheduling — NOT an LLM
  "lead" burning tokens to babysit workers (agent-mediated coordination costs multiples, unverified, of an
  independent setup). A small `tasks.json` + a lock helper, no daemon.
- **Integrator / Janitor pre-merge gate.** Converge parallel output through ONE funnel: a single
  integrator merges each worktree/branch one at a time, runs the DoD gate (the Stop gate's checks) per
  branch, and resolves/serialises conflicts *before* anything reaches trunk. This is the gated-pre-push
  posture applied to fan-out — verification is the sequential fraction worth doing carefully.

## Routing levers (single-agent, but worth naming)

- **Plan-mode → accept clears context → implement.** For a multi-file / unfamiliar change, plan first;
  accepting the plan starts implementation on a CLEAN window holding just the plan (a context-management
  lever, not only an approval step). Skip plan mode for a one-sentence diff (Proportionality).
- **`/goal` for unattended finish.** Set the stop condition to the project DoD (all gates green) and let
  the cheap per-turn evaluator drive iteration — but PAIR it with the deterministic Stop DoD gate (the
  evaluator is a transcript judge, weaker than a script that re-runs the checks). Reserve for the lean,
  low-risk exploratory path.

## Native agent files (`.claude/agents/`)

**Read the session's actual agent list before routing to a name.** Which native subagents the harness
ships varies by harness version and by what is installed — a named agent is NOT a given, and naming one
that is absent produces a silent no-route rather than an error. As of 2026-08-14 the reliably-present
built-ins are **`Explore`** (read-only fan-out search), **`general-purpose`**, and **`Plan`**; use those
for change-surface mapping and evidence-graded root-cause unless the list shows better. The method ships no
agents: for review use an independent reviewer agent where the operator has one,
otherwise a fresh general agent with the review brief; there is no `investigator` agent. Whatever exists, use it as-is — **don't re-ship a same-named duplicate** (it only name-collides).
If BMad is installed, its review skills give a deeper, layered pass: `bmad-code-review`, and `bmad-review` —
which in current BMad subsumes the separate `bmad-review-*` / `bmad-editorial-review-*` skills as
**lenses** (adversarial · edge-case · verification-gap · structure · prose). On an older install those
names are still separate skills; check what the project has rather than assuming either shape.
Add only **project-specific** agents in `.claude/agents/`,
scoping each agent's `tools` to its role — read-only for analyst / PM / architect / reviewer,
only the dev role gets Edit/Write; keep their `description` trigger-rich so routing actually picks them.

## Rule block (paste into the project rules file, adapt the tool name)

```
- **Parallel-agent routing.** Fan work out to parallel agents when it decomposes into
  independent sub-tasks, needs independent/multi-lens verification, explores a wide
  solution space, or is too large for one context; stay single-agent for a known lookup,
  tightly-sequential work, or a trivium. Scout the work-list inline first; pipeline by
  default (barrier only when a stage needs all prior results); give each agent task + AC +
  the rule's name + `file:line` + access constraints (they inherit the index and always-loaded rules, not topic bodies — name, don't quote); scale the
  fleet to risk × value and never silently cap coverage. (Concrete tool: {orchestrator}.)
```
