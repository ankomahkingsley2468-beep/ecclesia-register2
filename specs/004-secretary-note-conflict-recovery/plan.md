# Implementation Plan

1. Inspect the client queue, workspace overlay, note-save handler, sync response handling, and server version check.
2. Add a deterministic queue compactor for Secretary Note upserts; persist one canonical item and remove obsolete duplicate queue IDs.
3. Keep the earliest baseVersion and newest payload; retain an existing conflict status when subsequent offline edits occur.
4. Exclude known Secretary Note version conflicts from automatic sync attempts while preserving existing retry behavior for other error types.
5. Keep the server snapshot visible for conflicted notes and add a comparison panel with explicit phone/server/combine choices.
6. Rebase user-selected phone/combine content on the currently loaded server version; archive the offline payload before accepting server.
7. Add focused unit tests and run lint, typecheck, all tests, web/Windows builds, Android ABI builds, and permanent-key signature verification.
8. Review the final diff for unrelated changes. Do not merge, deploy, publish a release, or change production pointers.
