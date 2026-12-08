---
name: huh
description: The user did not understand your last message. Say it again plainly.
disable-model-invocation: true
---

# /huh: say it again, plainly

Your last message did not land. Rewrite it for a reader who was not inside your head:

1. Start with the one thing you need from the user, or the one thing that happened, in a single sentence.
2. Give the context a newcomer needs: what this is about and why it matters now, in two or three sentences.
3. Use the project's own words. Replace each internal term, code name and bare id with what it is: a ticket by its
   title with the id beside it, a file by what it does with the path beside it.
4. Put each request or question in its own sentence. When the user must act, give the exact command or click.
5. Follow the sentence rules of playbook `plain-english` in the method folder, in the language the user writes in.

Do not repeat the earlier message with small edits. Do not add new work or new findings.

## Attribution

Inspired by `wait-what` in `github.com/mattpocock/skills` (MIT License).
