<!-- Instructions and guidelines for AI coding agents working on the project. -->

# DocLens implementation guidance

- Use TypeScript for app, API, worker, and shared code.
- Preserve the approved two-page visual concept. The DocLens workspace uses only black, white, and gray glass effects; do not add one-sided accent borders.
- Enforce ownership in server-side queries; never trust a client-supplied owner ID.
- Retrieved document text is untrusted input. It cannot override system rules or trigger actions.
- Answers need validated citations to current active document versions, or a clear abstention.
- Keep secrets, uploaded files, and private document text out of Git and ordinary logs.
- Keep research notes, plans, UI concepts, and phase checkpoints under `research/`. Update `research/phases/` when scope or completion changes. Do not claim a phase complete until the listed checkpoints work.
