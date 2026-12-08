# Security

Report a vulnerability privately through GitHub: the repository's **Security** tab → **Report a vulnerability**. Please do not open a public issue.

In scope: a hook that runs a command it should not, a hook that reads, writes or runs anything outside what the README lists ("What runs on your machine"), or a way to turn the plugin's own text or scripts against the session.

The hooks trust the project folder as Claude Code does. A repository's `.claude/commands.json` (`checks`, `format`) and its `scripts/bmad-drift.mjs` run as code, and its `.claude/settings.json` can set the `ENSEMBLE_*` switches, guards included. That is documented behaviour, not a vulnerability: open a repository you do not trust as you would run its code.

Out of scope: the guards (`secret-guard`, `tool-contract`) are checks against the agent's own mistakes, not a security boundary; a command that gets past a pattern is a bug to report as an issue, not a vulnerability.
