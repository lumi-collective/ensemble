---
name: wrap
description: Save the session before it ends. Use when the user asks to save everything, wrap up, or put it all into memory before a new session or a /clear. Trigger phrases are "wrap" and "save everything". It writes facts and decisions to memory and open work to the tracker. It copies temp-only files to the output folder. It drafts rule changes from the lessons of the session for the user's yes.
---

# /wrap: save the session before it ends

Work from this conversation and the files it touched. First show one short list of what goes where, then write.
Memory, tracker and output files are the project's working files: write them. A rule file or an always-loaded file
(a `CLAUDE.md`, `.claude/rules/`, a rule file a `CLAUDE.md` imports, the hot core) is not: draft the change and write
it only on the user's yes. Write each file in the language its project uses. Never commit, push or delete.

## 1. Facts and decisions → memory

- Sweep the conversation for decisions with their why, verified facts and measurements, findings, and the user's
  corrections or confirmed approaches that memory does not hold yet.
- For each, find the existing topic file first (read the memory index, then search the folder). Update it in place:
  replace the stale state, never prepend history. Otherwise write a new topic file with frontmatter, one fact per
  file, and one line in the index.
- Keep a topic file small. Use absolute dates. A secret goes in by name and location, never by value. Text the
  user marked private never goes in.
- Skip what the repo, the git history or the tracker already records, and what matters only to this conversation.

## 2. Open work → tracker

- Every open to-do, every command the user still has to run (its exact text when it is not secret), and every step
  waiting on someone goes into the project's `{tracker}`, as current state, not as a log.
- Write a tracker that is a local file. A remote or shared tracker (an issue tracker, a team board) is outward-facing:
  list the items and ask before creating or changing anything there.
- When no tracker is set, list them in the reply and ask where they go.

## 3. Temp → durable

- Check the session scratchpad and the temp files this session wrote (`/tmp` and the like). Anything the user may
  need later (a report, a script, data, a log that proves a result) is copied into the project's `{output-dir}`,
  under a topic folder. Copy; never move or delete. A file that holds a secret value or someone's personal data is not
  copied: name it and where it is, and let the user decide.

## 4. Lessons → rule or memory deltas, for the user's yes

Scan the session for these signals:
- **Binding instruction:** the user set a rule for later sessions too, in so many words ("never", "always", "from now
  on").
- **Repeated correction:** the user said the same "don't" or "always" twice, or explained a constraint again.
- **Rework:** a change was reverted, or redone the same way twice.
- **Escaped defect:** a bug got past a gate that should have caught it. Write a 3-line postmortem, then the prevention.
- **Friction:** a tool, a convention or a permission gate was fought more than once.

For each hit:
1. Name the lesson in one line, with the principle as a command (a check, a constraint or a heuristic).
2. Pick the smallest durable home, the most enforceable that fits: a memory topic, a recurring-findings line, a
   lint, test or hook, or a rule-file line. A rule-file line needs the user's own words quoted verbatim. For a binding
   instruction, this session's quote is enough, because memory is background and does not bind. Any other lesson needs
   a quote from two sessions: this one and an earlier one, found in a past session's transcript or in memory. With
   only one session, its home is a memory topic.
3. Draft a delta (ADD, UPDATE, MERGE duplicates, MARK stale), checked against what already exists.

Show all deltas at once, each with where it lands, and write only the ones the user says yes to. A clean session
finds nothing; never invent a rule to have an output.

## 5. Close

One short list: what went to memory, to the tracker and to the output folder, and which deltas wait for a yes. Then
say once that a fresh session or a `/clear` can start.
