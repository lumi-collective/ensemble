# BMad routing — which skill/persona, when, with what

The routing map for a project where BMad is installed (a project rule can point here), from the installed hub catalog
(`knowledge.py`, `roster.py`) and each `SKILL.md`. The installed version lives in each module record
(`bmod-<code>/bmod.toml`): check it, never quote from memory. When to ask and how to dispatch: the BMad note `bmad-skill-residue` gives at
session start; what to brief: the hot core's "Brief every delegation"; both: core §BMad-first.

`{out}` = `{output_folder}/{active_initiative}/` (or `{output_folder}/` with none active); a document is
`<type>-<slug>/<type>-<slug>.md`. Core-tools skills belong to no phase: placed at their usual entry, offer them
anywhere. After any analysis/planning skill the usual next step is folding its result in with Sofia's SPEC
(`bmad-agent-po`). Retired names, never offer them: `bmad-spec`, `bmad-ticket` and `bmad-correct-course` (all now
Sofia), `bmad-product-brief` and `bmad-prfaq` (now Mary), `bmad-prd` (now John), `bmad-ux` (now Sally),
`bmad-architecture` (now Winston), `bmad-preview-ticketing` (gone);
`bmad setup --status` lists any still installed. Menu codes are words (Mary BRAINSTORM · RESEARCH · CONTEXT; Amelia
BUILD · UNATTENDED · REVIEW · WALKTHROUGH · TESTS · RETRO). No persona has a code for documents: ask Mary, John, Sally
or Winston in words to create, update or validate one. An override keyed by an old two-letter code adds an item instead of
replacing one. `knowledge.py --templates` lists every template with the persona that owns it.

Review has one route: `bmad-code-review` with the altitude delete-pass, plus the security lens when the diff crosses a
trust boundary; the fresh independent reviewer is a reviewer agent where you have one (e.g. a user-level
`reviewer`), else a general agent with the review brief. `ponytail:ponytail-review`, the built-in
`/code-review` and `simplify` overlap it: run them only when the user names them. BMad's review lenses run on their
dispatcher's model: dispatch `bmad-build` and `bmad-code-review` at the tier the review needs. `bmad-build` commits
locally at its step 5; that commit needs no separate ask, but the push stays gated.

## Lifecycle map

| Phase | Skill · persona | Offer when | In → out | History to brief |
|---|---|---|---|---|
| Intake | `bmad-ingest` | a transcript, chat or email thread, voice memo or long document to act on; "what came out of this meeting" | raw → cited note in `{output_folder}/notes/`, the original kept unchanged in `{output_folder}/raw/`; another skill may call it headless | the work the note feeds, the team's note template |
| Discover | `bmad-brainstorming` · Mary | no idea yet, or wants more/better ideas | topic → `{out}brainstorm-<topic>/` (`brainstorm.html`, opt. `.md`) | prior sessions on the topic |
| Discover | `bmad-forge-idea` | a half-formed idea, unsure it holds | idea → `{out}forge-<slug>/` (`forge-report.html`, `forge-<slug>.md` if hardened) | earlier forges, killed ideas |
| Discover | `bmad-party-mode` | several views arguing it out, roundtable, focus group (`product-team` room) | question → chat; opt. `{out}party-<slug>/` | memory under `{output_folder}/party-mode/memories/` |
| Research | `bmad-deep-recon` · Mary (RESEARCH) | outside facts before a decision, choose between candidates, how/why this code is built | question → `{out}research-<topic>/` (`brief.md`, `research-<topic>.md`); approved ADRs beside code | prior research, the decision it serves |
| Framing | `bmad-facilitate` · Mary (create, update or validate, asked in words) | a brief: sure of the idea, not written down; a PRFAQ: unsure it is worth building; a BRD: the business requirements | notes → `{out}<type>-<slug>/`; the engine picks the template | brainstorm/forge/research outputs |
| Framing | `bmad-facilitate` · John (create, update or validate, asked in words) | requirements need detail (stakeholders, compliance, integrations): a PRD, or a lighter planning document from John's templates | brief/UX → `{out}<type>-<slug>/` | brief, PRFAQ verdict, UX files, existing PRD |
| UX | `bmad-agent-ux-designer` · Sally | look and feel matter, user thinks in screens; may lead | brief/PRD → `{out}<template>-<slug>/`, an epic's run in `<epic folder>/<template>-<slug>/` (`ux-system`, `ux-epic`, `ux-quick` and more; `DESIGN.md`, `EXPERIENCE.md`) | brief/PRD, existing DESIGN/EXPERIENCE; optionally one reference `DESIGN.md` from the awesome-design-md collection as a starting point (inspiration, never a brand copy) |
| Architecture | `bmad-agent-architect` · Winston | separately built parts must fit; stack/hosting unknown | spec/idea/codebase → `{out}<template>-<slug>/`, an epic's run in `<epic folder>/<template>-<slug>/` (`arch-spine`, `arch-epic`, `solution-design` and more) | spec/PRD, existing architecture + ADRs, codebase |
| Requirements | `bmad-agent-po` · Sofia (SPEC; the hub of the method) | enough input to state the work; any analysis output to fold in | any input → the ticket's own file (initiative, epic or leaf): Requirements, `Assumption:`/`Open question:` lines, `sources:`/`companions:`, `.memlog.md` | every prior artifact; re-derived from its memlog, never hand-merged |
| Tickets | `bmad-agent-po` · Sofia (TICKETS · REFINE · BOARD · VALIDATE · STORE) | slice into epics/stories, refine a ticket, board status, a bug, tracker setup | initiative/epic → `tickets/tickets.toml` + leaf files in that `tickets/` folder, bugs in `{output_folder}/backlog/` | the ticket above, architecture, existing tree |
| Build | `bmad-build` · Amelia | any real change: feature, story, bug fix | free text / ticket / file → plan beside `tickets.toml` or `plan-<slug>.md`, `deferred-work.md`; stops at `built` | spec, ticket plan, architecture, `AGENTS.md`, `deferred-work.md` |
| Build | `bmad-build-auto` | see "Unattended" | one ticket → same plans | the ticket only |
| Review | `bmad-code-review` · Amelia | a PR, branch, ticket in review, code the build did not write | diff → `## Code Review` block in the plan, or chat; redundant right after a thorough build review | plan, prior review blocks |
| Review | security lens (core §Quality gates: the triggers and the brief) | in parallel with `bmad-code-review` (or a build's own review) when the diff crosses a trust boundary | diff → findings in the same review block, triaged with the rest | the diff, the trust boundaries it crosses, the project's data-protection rules |
| Review | `bmad-review` | only when the user says "review": diff or document | target → findings in chat or report path | what the artifact must satisfy |
| Review | `bmad-advanced-elicitation` | only when the user names it ("advanced elicitation"): push the latest output further, with methods it picks or ones named (pre-mortem, red team) | recent output → one revision, accepted in whole or in part | the output and its goal |
| QA | `bmad-qa-generate-e2e-tests` · Amelia | e2e/API coverage for features that already work | feature → tests in the project's e2e harness | the harness, the feature's AC |
| Hand-off | `bmad-walkthrough` | a person wants to understand or review a change; learn unfamiliar code | commit/PR/file/dir → `walkthrough-<slug>/` + `-log.md` | the plan behind the change |
| Course | `bmad-agent-po` · Sofia (REPLAN) | a change lands after an entry has started (before any start → SPEC instead) | the change → replanned tree and tickets, memlog lines | the affected tickets, architecture, UX |
| Retro | `bmad-retrospective` · Amelia | every ticket of an epic is built, done or dropped | epic folder → `epic-<slug>-retrospective.md`, approved `adr-*.md` | epic file, ticket plans, diffs |
| Meta | `bmad-project-context` · Mary (CONTEXT) | agents repeat a mistake, no usable `AGENTS.md`, stack just decided | repo → `{project-root}/AGENTS.md` block | the observed mistakes |
| Meta | `bmad-customize` | change how an installed skill/agent behaves | target skill → `_bmad/custom/{skill}.toml` (team) / `.user.toml` (personal) | existing overrides |
| Meta | `bmad-toolsmith` · Smithy | build, edit, convert, review, package, migrate a skill/agent/module | conversation → read-back, then skill files | the skill's files, prior eval runs |
| Meta | `bmad-eval` · via Smithy | does a skill work, trigger right, beat the bare model | skill + cases → `<skill>/.eval-results/<run>/` (gitignored; `reports_folder` moves it) | prior runs, the change under test |
| Meta | `bmad-shard-pro` | a document too long for agents to navigate; "shard this", "add a contents list" | document → a contents list in place, or a map plus word-for-word shards (the original frozen in `.source/`); later updates go through the skill | how the document is read, who maintains it |
| Meta | `bmad` (hub) | setup/status/repair, active initiative, "what's next?" | install state → advice; `_bmad/` | current artifacts in `{out}` |

**Persona entries** — `bmad-agent-analyst` (Mary, analysis), `bmad-agent-pm` (John, planning), `bmad-agent-po`
(Sofia, requirements and tickets; she is a persona and the skill at once),
`bmad-agent-ux-designer` (Sally, planning), `bmad-agent-architect` (Winston, planning), `bmad-agent-dev`
(Amelia, implementation and validation). Offer one when the user wants an expert across turns rather than one
skill run. Mary and Amelia run the phase's skills from their menus; John, Sally and Winston offer their templates.
Brief it with that persona's earlier decisions and artifacts. Sofia never runs John, Sally or Winston in her own
chat: she recommends the specialist in a fresh chat, with the ticket folder's path. BMad's own routes by altitude
(story, epic, initiative, program) are in `bmod-method/help/routing.toml`.
`bmad-facilitate` is the one engine behind every create, update and validate of a document; it is invoked by skill
name only, so reach it through the persona that owns the document. An optional upstream founder module (startup
finance) adds templates on the same engine; offer it only where it is installed. An optional upstream creative
module adds Clio (`bmad-creative-agent-director`) for talks, essays, scripts, stories and narrative decks in the
user's own voice, and for hard problems outside code and business strategy; offer her only where she is installed.

## What to offer in the ask

| Situation | Recommend first | Alternatives |
|---|---|---|
| Typo, format, config hygiene | no skill: just edit | — |
| Bug or change one session can finish | `bmad-build` (Amelia) | `bmad-deep-recon` on the code first |
| New feature, bigger than one session | Sofia (`bmad-agent-po`: SPEC → slice) → `bmad-build` per story | a PRD with John (`bmad-agent-pm`, template `prd-epic`, or `prd` for several capabilities) if requirements are thin |
| Vague idea, no customer/problem | `bmad-forge-idea` | `bmad-brainstorming`, a PRFAQ with Mary (`bmad-agent-analyst`, template `prfaq`) |
| "An app for X", nothing more | a brief with Mary (`bmad-agent-analyst`, template `brief`) | a PRD with John when stakes are high |
| UI change, design-first | `bmad-agent-ux-designer` (Sally) | — |
| Structural / stack choice | `bmad-agent-architect` (Winston) | `bmad-deep-recon` select shape |
| Market, tech, competitor question | `bmad-deep-recon` (Mary) | `bmad-party-mode` |
| Diff ready, PR, foreign code | `bmad-code-review` | `bmad-review` (if they say review), `bmad-walkthrough` |
| Security-relevant diff (auth, tenancy, secrets, personal/health data, dependencies) | `bmad-code-review` + the security lens in parallel | `osv-scanner` after a dependency change |
| Big change mid-build | Sofia REPLAN (`bmad-agent-po`) | Sofia SPEC if nothing has started |
| Epic finished | `bmad-retrospective` | `bmad-code-review` on the epic diff |
| Feature works, lacks e2e | `bmad-qa-generate-e2e-tests` | — |
| Where are we / what next | Sofia BOARD (`bmad-agent-po`) | `bmad` hub |
| Agents repeat a mistake | `bmad-project-context` | `bmad-customize` |
| Make or judge a skill | `bmad-toolsmith` (Smithy) | `bmad-eval` |
| Meeting, thread, recording or long document to act on | `bmad-ingest`, then Sofia SPEC to fold the note in | — |
| What did we say about X in an earlier session | the memory index and its topic files (core §Memory) | never `bmad-ingest` on a session transcript: it copies the original verbatim into the output folder |
| A document too long for agents | `bmad-shard-pro` with a contents list; split only on a per-document yes, after a grep for path references to it (rules, CI, scripts, agents, memory links), since a split moves the file into a folder and `.source/`; never a memory file or a status file a tool reads | — |
| Several viewpoints wanted | `bmad-party-mode` | `bmad-advanced-elicitation` |
| A talk, essay, script or narrative deck; a hard problem outside code and business strategy | Clio (`bmad-creative-agent-director`), where installed | `bmad-brainstorming` for raw ideas |

## Unattended

`bmad-build-auto` is one unattended run of one named ticket, started as `ticket <ref>` by Amelia's UNATTENDED loop
or a script, with the tickets in the repository; it never asks,
never picks work, needs subagents and a clean tree on a fitting branch, and stops at `built` (a human marks done).
Offer it only where the project contract explicitly allows unattended work; never for attended work.

## Deterministic security checks (no tokens)

Beside the LLM lenses, two machine checks fit in your own git hooks (the plugin does not ship them): `gitleaks` scans the staged change
before every commit and stops a commit that carries a secret; `osv-scanner` checks the dependency lockfiles before a
push that changes them and warns. A repo with its own `core.hooksPath` wires the same calls into its own hooks. A
finding is fixed or explicitly allowed (`gitleaks:allow`, `.gitleaksignore`), never bypassed silently.
