# UI and design work — ask for the cheap path, validate on the real platform, look before shipping

> Read before designing or changing any UI: a page, an app screen, a dashboard, a theme. Why: a mockup the real
> theme cannot render passes every functional check, and a costly custom design is easy to start without asking
> about the cheap ready-made option.

- **Ask first.** Before designing, ask which the operator wants:
  - a ready-made option: a community theme, a template, or an existing component library;
  - or a custom design.

  Give the rough cost: agents × model, and tokens to an order of magnitude. Never start a multi-agent design run
  without an explicit yes.
- **Mockups must be renderable.** Before building, check the mockup against the real platform:
  - the installed theme's variants and light/dark modes;
  - its real backgrounds, assets and tokens;
  - the real component types;
  - the real layout engine (grid, breakpoints).

  Put the real tokens into the design brief. A mockup that the platform cannot render is a promise, not a design.
- **Look before you ship.** Functional checks are not enough.
  - Before release, screenshot every view on the real theme, in light and dark mode, at the operator's real viewports:
    desktop (in each layout state, such as a sidebar open and collapsed) and phone.
  - Where screenshots are off-limits (sensitive data), measure the layout in the DOM instead.
  - Say plainly what you could not see.
- **Bound the loop.** An iterative build or polish run gets a stop condition that is the visual check (the screenshots
  match the approved mockup at the operator's viewports, light and dark) and a turn cap ("or stop after 15 turns"), so a
  run that does not converge stops instead of burning tokens — for example Claude Code's built-in `/goal`, with the
  turn cap in its condition.
- **One systematic pass.** When the operator reports visual defects one by one, stop patching each in turn. Review all
  views once and fix them together.
- **Pixels are not structure.** A byte-identical screenshot proves the pixels, not the structure or accessibility
  (heading levels, roles).
- **Cross-check the browser tool's network log.** A tool can misreport a streamed response's status; cross-check
  `performance.getEntriesByType('resource')` `responseStatus`.
