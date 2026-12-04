# Agent NULL branch handoff

This folder contains the standalone TypeScript Worker version developed separately
for the guard challenge. The existing team app at the repository root is preserved.
This branch does not switch its guard implementation or deploy another site.

## Before integration

- Compare server/src/guard with the team's existing server/src/guard.
- Reuse the team's shared complete() adapter, Worker routes, Store, and bindings.
- The team currently returns a verdict object (label, confidence, reasons, doubt);
  this module returns a verdict string plus separate evidence and reasoning fields.
  Adapt that boundary when integrating.
- Preserve the team's setGuardMood hooks and current guard animation.
- Scope the standalone styles to the drawer and use the team's Tailwind v4 setup.
- The standalone panel uses Lucide and Framer Motion. Follow TEAM.md's dependency
  approval rule before adding these to the shared app.
- Keep the team's existing museum, terminal and other challenge routes intact.

The active source here is web/ and server/. Python, old frontend copies, installed
dependencies, generated builds, and credentials are deliberately excluded.
Configure server/.dev.vars locally; the example contains no key.
See docs/INTEGRATION.md and docs/TEST_RESULTS.md for implementation and check details.
