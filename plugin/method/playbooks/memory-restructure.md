# Memory restructure — portable playbook

> How to lean and reorganize a file-based memory store on any project. Project-agnostic;
> substitute the placeholders. The companion rules live in `CLAUDE.core.md` → **Memory** and
> **Context hygiene**; this is the *operational how-to* for a cleanup pass.

## Placeholders
- `{rules-file}` — the always-loaded project rules (e.g. `CLAUDE.md`), also injected every session.
- `{memory-dir}` — the directory holding the index + topic/log files.
- `{backup-dir}` — one machine-wide folder outside every repo and the recall path, for pre-edit backups.

---

## I. The cost model (the whole basis)

Only the **always-loaded files are hot**: the memory index (`MEMORY.md`) and `{rules-file}` are paid (full
size) **every session/turn**. Every other `*.md` is **cold** — read on demand when relevant, so its
size costs nothing per session. `[[wikilinks]]` and index pointers do **not** cascade-load; a link is
navigation, not auto-expansion.

⇒ **The only recurring per-session lever is the hot tier.** A large cold archive (even tens of KB)
costs ~nothing. Optimize the index; tolerate large cold files when their content is durable.

> **Empirical support (ETH Zurich):** LLM-generated context files *hurt* performance ~3% and add
> ~20% token cost compared to no context file. Human-curated minimal context files *help* ~+4%. Keep
> the hot tier lean and human-curated; retrieve detail just-in-time from cold files. (Source:
> infoq.com/news/2026/03/agents-context-file-value-review/.)

## II. Three tiers

- **Hot** (every session): the memory index (lean: one-line entries + a `[[link]]`) + `{rules-file}`. Do **not** duplicate the rules-file inside the index.
- **Cold topics** (on-demand, durable): reusable knowledge — patterns, gotchas, lessons, reference. Size is fine.
- **Archive** (rarely read): completed-work status chronicle. Move it here out of the hot/topic tiers.

## III. The recurring bloat patterns (what to look for)

1. **Status chronicle in the index/topics** — PR numbers, test counts, "DONE/landed", board moves. Zero dev utility on cold-read → move to a log/archive, leave a one-line pointer.
2. **Hot tier duplicating the rules-file** — the index mirroring the rules. Redundant per-session cost → collapse to one-line pointers ("rule N — see {rules-file}").
3. **Redundant small "rule-mirror" files** — topic files restating a rule that's already canonical in the {rules-file} / flow docs → retire to the archive (§VI; save any unique nugget first), repoint backlinks.
4. **Stale facts that contradict reality** — the **most dangerous** (they actively mislead): a tool marked "recommended" the project no longer uses, a version/host/count that's since changed, a "no live X" note after X shipped. Fix/remove these **first**.
5. **Platform/era remnants** — paths and workarounds from a machine/OS/toolchain the project left behind. Dead paths can misdirect a future session → strip.
6. **Stale "blocker" references** — docs/memory keep citing X as pending/blocked long after X shipped
   (a resolved domain, a gone-live dependency, a superseded go-live gate). These are in the same drift
   family as stale facts (pattern 4) but specifically dangerous because they make real work look blocked.
   When a dependency resolves, grep its name and correct every "still pending" mention; treat any
   "X is a blocker" claim as suspect until re-verified against reality. See `CLAUDE.core.md §Identifier
   & naming durability`.
7. **User-reserved content** — billing, console checklists, business/launch policy. Costs cold-read tokens the agent can't act on → absorb into a runbook doc, or fence with the private marker so it's out of the recall path while preserved for the human.
8. **Provenance/changelog accreted INSIDE the {rules-file}** — dated parentheticals (`(decided <date>)`, "supersedes the old rule …"), incident write-ups, and superseded-rule descriptions piling up inline. Durable but **not needed every session**, and they bury the live directive in its own history → relocate the *why/when* to the **decision log** (`CLAUDE.core.md §Decision log`) behind a one-line pointer; keep the rule **imperative present-tense**. Sibling rule/flow docs that **restate** the canonical {rules-file} are the same waste one level out → point, don't restate (pattern 2 applied to the rules-file's neighbours).

## IV. The method (do it safely)

1. **Back up first, OUTSIDE the recall path.** Copy `{memory-dir}/*.md` to a sibling dir that is **not** the memory dir (so it's never auto-loaded, recalled, or linted) + a `DO-NOT-LOAD` marker, in the place §VI.14 names (outside git: it still holds the values being cut). Now every purge is reversible.
2. **Read before purging.** Verify "deprecated" against the actual file — a suspected-stale file is often current (or already-corrected). Don't purge from memory-of-memory.
3. **Categorize each file:** durable-keep / deprecated / token-heavy / user-reserved / reorganize, and rate "needed for the agent's work" vs "human-only / historical".
4. **Distinguish the kinds:** *deprecated* (wrong now → fix first) · *early-remnant* (old but accurate status → archive) · *durable* (keep regardless of size) · *user-reserved* (move out of recall path).
5. **Move, don't delete, durable status.** Archive completed-work; **extract durable nuggets into a topic file BEFORE resetting a log** (a reset is the one step with real loss risk). Archive *completed* eras only — **not work that's still actively referenced** (e.g. a pending go-live blocker); keep the current era in the hot log.
6. **Repoint backlinks when retiring a file.** Grep the whole operator layer (`{memory-dir}` + rules + flow docs) for the slug; repoint each `[[link]]`/pointer to the canonical location (usually the {rules-file}) in the same pass — then run the linter to confirm no dangling links.
7. **Prioritize by leverage:** hot-tier slim (recurring, paid every session) → big cold status files → redundant small files → surgical stale-fact fixes → user-reserved absorption.
8. **Source-of-truth principle** — see `CLAUDE.core.md §Single status source of truth` (normative home). Operationally: the live file/tracker is truth, not the narrative; surface the truth via tooling (e.g. a session-start hook), keep memory as a pointer.
9. **A rule change includes fixing stale memory in place** (`CLAUDE.core.md`): after editing a rule, grep the memory layer for entries asserting the OLD behaviour and fix them in place; a file is removed only under the project's deletion rule.
10. **Lint after.** A `memory-lint` pass (broken `[[links]]`/md-links + frontmatter + aliases + orphans + index size/line-length + thin descriptions + a PII backstop) catches dangling links from retired or moved files and flags the index when it outgrows its budget. Run it on a cadence, not only reactively.
11. **Symlink gotcha.** If `{memory-dir}` is symlinked from another repo (e.g. a planning repo), the editor may **refuse to write through the symlink** — resolve the real path first (`realpath`/`readlink`) and edit the actual file, not the link. (Reading through the symlink is fine; only writes fail. NARROW it first: many editors refuse only when the **final path component is itself a symlink** — a leaf written *through* a directory-symlink is usually fine, so check before a blanket realpath dance.) For a single leaf **file** that supports import directives — e.g. `CLAUDE.md` — an **`@import` stub** sidesteps this class entirely (a real file in the planning repo that imports the other one, so there is no link to write through).
12. **De-provenance the {rules-file} (pattern 8).** Grep it for date-tags and provenance — `grep -nE '\((decided|added|rule set|hardened|demoted) ?20[0-9]{2}-'` plus `supersedes` and incident parentheticals. For each: move the *why/when* to the decision log as a dated ADR-lite entry (**decision · why · supersedes**), and leave the **imperative rule + a short pointer** in the {rules-file}. Then de-duplicate any sibling routing/flow doc against the {rules-file} — replace each restatement with a pointer to the canonical rule. **Re-read once end-to-end before finishing: every gate / HARD marker must survive — only history moved, never a directive.**

## V. Replication checklist (apply to a new project)

1. Identify the always-loaded files (the memory index + `{rules-file}`) — the only recurring cost.
2. Back up `{memory-dir}` outside the recall path.
3. Run a per-file assessment (one pass per file): durable / deprecated / token-heavy / user-reserved.
4. Apply the prioritized plan: slim the index (don't mirror the rules-file) → archive status chronicles → retire redundant rule-mirror files to the archive (repoint backlinks) → fix stale/contradictory facts → strip platform remnants → absorb user-reserved into a runbook → **de-provenance the {rules-file}** (dates/supersedes/incidents → decision log) + dedupe sibling flow docs against it.
5. Run `memory-lint`; fix any dangling links; confirm the index is under budget.

> **Tooling note:** `memory-lint.mjs`, shipped with this layer (run it from the project root:
> `node <plugin>/scripts/memory-lint.mjs`), already does links + frontmatter + aliases + orphans +
> **index size/line-length** + thin descriptions + a PII backstop; a cross-project index script of your own (ensemble ships none)
> generates a read-only, greppable cross-project recall catalog (the file-native answer to "did I solve this in
> another project?").
> Together they are the enforcement arm of this playbook.

## VI. Standard conventions (the same answer in every project)

Audits in different projects drifted on the same questions, so these are fixed. Follow them; do not re-decide them
per project.

1. **Procedure.** One read-only audit agent measures the corpus and proposes; the user decides in one decision round;
   only then is memory edited. The agent lists every move or removal; the user runs the commands.
2. **One archive for everything that leaves memory:** whole retired files and chronicle chunks cut from live topics
   go to `{output-dir}/archive/memory-retired-<YYYY-MM-DD>/`, unless the project's rules name another archive. It is
   outside the recall path and
   version-controlled. A cut chunk goes verbatim into a new file there whose first line names its source; the live
   file keeps the current state and a one-line pointer. Not inside `{memory-dir}` (recalled and linted), not in an
   ignored folder (versioned nowhere).
3. **Before a move**, rewrite the inbound `[[links]]` to plain path text; then the user's `mv -n`; then `memory-lint`.
4. **Hook buffers are not memory.** `SESSION_CHECKPOINT.md` is the capture-hook's buffer: never archive or remove it;
   the linter exempts it on purpose.
5. **Harness frontmatter** (keys such as `originSessionId`, `modified`, `node_type` that a harness or tool adds on
   its own) may be re-stamped on the next edit when removed. Leave them; they cost only cold-tier bytes.
6. **Index.** An entry whose rule already lives in an always-loaded file (the global rules, the hot core,
   `{rules-file}`) moves into one rule-pointer hub with a single index line; a rule that lives only in this project
   keeps its own line. Closed work leaves the index for the history hub.
7. **Descriptions** stay under about 250 characters and carry no state that ages (next steps, counts, progress dates).
8. **References** name a section or `Class#member`, never a line number.
9. **Restated rules:** a memory that repeats a rules file keeps only the local addition and a pointer.
10. **Hubs** are `metadata.type: reference`.
11. **Why / How to apply** go into files that are touched anyway; no separate backfill pass.
12. **Values:** no secret, password (an upstream default too), or home or work address in memory; name where the
    value lives instead, because memory may be mirrored into git.
13. **Owner commands and open to-dos** found in memory move to the project's status store (`{tracker}` or its to-do
    file).
14. **The pre-edit backup** is a full copy of `{memory-dir}` taken before the first edit, in one machine-wide place:
    `{backup-dir}/memory-backup-<YYYY-MM-DD>/<repo-folder>/` (mode 700, plus a `DO-NOT-LOAD` marker file). It is not
    version-controlled, because it still holds the values rule 12 removes; the archive of rule 2 is the versioned
    record. It is outside every repo, the recall path and any mirror. The user removes it once the edits are verified.
