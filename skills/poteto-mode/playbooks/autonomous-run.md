### Autonomous run

**You own the exit condition. Define done, then drive to it without stopping.**

1. State the exit condition as a checkable predicate before the first iteration (tests green, repro fixed, all N PRs merged, pixel-diff zero).
2. Pick the wake mechanism with the `automation` tool (a built-in, not a pstack skill). OpenCode supports two real triggers:
   - A real push event from a connected MCP server, listed by `opencode.list_mcp_events` with its `server` and `event` names, gets an `automation` with an `event` trigger, with a long time-based `every`/`cron` heartbeat as fallback.
   - CI, a merge, or a ref advancing has no native OpenCode event, so it does not get an `event` trigger. It gets an `automation` with an `every` or `cron` prompt action whose tick checks the condition with `gh`/`git`, or a watcher subagent that polls locally and reports when the condition holds. Size the interval to when the result is worth re-checking.
   When you delegate that watcher subagent, pick its reasoning level for the job, per the Subagents section.
3. Each iteration makes the smallest change the evidence justifies, verifies it against the predicate, commits if it advanced, discards changes that didn't help. Belt-and-suspenders that "might help" gets reverted, not left to ride.
   Sequence the work via the **sequence-verifiable-units** principle skill, verifying each unit before the next instead of batching checks at the end.
4. Mid-run discoveries that support the goal are yours. Address broken skills, related bugs, flaky verifiers, review noise, tooling failures, orphaned follow-ups, and fixable drift yourself via poteto-mode. Put out-of-band fixes in their own PR. Do not park reversible work for the human or use the question tool. Surface only irreversible actions, genuine product or preference calls no experiment can settle, or a real dead end. Keep the predicate as the main drive, and return to it after each side fix.
5. Checkpoint every iteration via the **show-me-your-work** skill, a row for what changed and whether the predicate moved.
6. Stop when the predicate is met. A plateau is not a stop, so keep going and pivot your approach to push past it. Surface a genuine dead end rather than spinning, and never relax the predicate to declare victory.

**Reply:** the exit condition, iterations run, what landed, what was discarded, final predicate state.
