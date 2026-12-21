# Feature Specification: Secretary Note Offline Conflict Recovery

## Problem
Repeated offline saves to the same Secretary Note can create multiple queue records. When the server has a newer version, the server correctly rejects stale edits, but the client repeatedly retries the same conflict and its workspace merge can hide the server copy behind the queued local payload.

## Requirements
- Never discard the user's offline note content when a server version conflict occurs.
- Coalesce multiple queued upserts for the same church and Secretary Note into one queue item. Keep the newest note payload and the earliest baseVersion so concurrency detection remains correct.
- Preserve the conflicted status when another offline edit is made to that note. Do not automatically retry a known version conflict.
- Continue to retry unrelated transient sync errors according to existing behavior.
- When a note conflict is returned, load and display the server copy separately from the queued offline copy.
- Provide explicit actions: keep the phone copy, keep the server copy, or combine the two text contents.
- Rebase a user-approved phone/combine resolution against the currently loaded server version, then retry synchronization.
- Before accepting the server copy, archive the offline payload locally. Never silently delete either version.
- Keep church isolation, role authorization, existing database schema, note history, and all other sync entities unchanged.
- Do not clear app data, require reinstall, or change the permanent Android signing identity.

## Acceptance Criteria
- Three or more queued updates for one note compact to one durable queue entry; latest content and earliest baseVersion are retained.
- A conflict remains blocked from automatic retry, including after another local edit.
- The server copy remains visible while the offline copy remains in the queue.
- Each of the three resolution actions updates the queue/cache safely; keep-phone and combine use the latest server version as baseVersion.
- Choosing server archives the offline payload before removing the conflicted queue entry.
- Tests cover compaction, earliest baseVersion retention, conflict hold, and existing sync security/regressions.
- Android release build uses the existing permanent key and keeps applicationId and ABI support unchanged.

## Out of Scope
- Replacing the sync protocol, changing the database schema, automatic last-write-wins, destructive queue clearing, or broad offline architecture refactoring.
