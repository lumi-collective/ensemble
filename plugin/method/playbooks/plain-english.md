# Plain English for user-facing text

Use this for English text a user reads. That covers READMEs, plugin READMEs, SKILL descriptions, CHANGELOG,
SECURITY, interface text, release notes and posts. It does not apply to code, identifiers, commands, paths, quoted error text
or commit messages. Commit messages keep the decision, context and consequence form of the core.

- Keep an instruction to 20 words and a description to 25. A list item is a sentence and counts the same.
- Put the condition before the command: "If the build fails, read the log."
- Use simple tenses and the active voice, name who acts, and write out contractions.
- Use only can, will and must as modal verbs.
- Pick one word for each concept and keep it through the whole document.
- Leave out semicolons and em-dashes. Split the thought into two sentences, or join it with "because" or "but".
- Cut filler such as robust, seamless, crucial, leverage and "in order to".
- Cut the "not just X, it is Y" pattern and decorative triplets.
- Use no bold lead-ins and no bold for emphasis. Use a vertical list only for three or more parallel items.
- Explain a concept in a few words where it first appears. Do not explain product names.

Before you finish, count the words in the three longest sentences. Then search for `'`, `has been`, `should`, `may`,
`;`, `—` and `, making`.

Keep this list short. More rules dilute the few that matter, and a linter counts rule hits, not readability.

## Attribution

Inspired by the SimpleEnglish project by AminBlg (`github.com/AminBlg/SimpleEnglish`, MIT License). The wording is
our own, and nothing comes from the ASD-STE100 dictionary.
