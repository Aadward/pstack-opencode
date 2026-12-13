# Agent rules

Read `CONTRIBUTING.md` first. It is the source of truth for branches, PRs, and done.

- Start from an issue. If none exists, create one with `scripts/new-issue`.
- Never commit to `main`. Branch as `<type>/<issue>-<slug>`.
- One issue, one branch, one PR. Keep the diff near 400 lines; split when larger.
- The PR body must contain `Closes #<issue>`, the acceptance commands, and the evidence path.
- Run the repository's fast gate before pushing. Let CI run the full gate.
- Do not mock the repository's own API, database, or auth in acceptance tests.
- Do not widen an assertion to make a gate green.
- Update the issue with the CI run and evidence before merging.
