# Spec Kit Workflow — Ecclesia Register

This repository adopts GitHub Spec Kit for ongoing feature development.

## Existing-project baseline

The Spec Kit artifacts and the AI Bible Narration feature specification are committed on the feature branch before any CLI bootstrap. This is the reviewable baseline required when adopting Spec Kit in an existing application.

## Standard production workflow

For each bounded feature, follow the full quality-gated workflow:

1. `/speckit-constitution` — establish/update project guardrails (constitution is already present).
2. `/speckit-specify` — define user outcomes and acceptance criteria.
3. `/speckit-clarify` — resolve ambiguities.
4. `/speckit-plan` — design against the actual repository architecture.
5. `/speckit-checklist` — create requirements-quality checks.
6. `/speckit-tasks` — create dependency-ordered implementation tasks.
7. `/speckit-analyze` — check consistency before implementation.
8. `/speckit-implement` — implement approved tasks and update task status.
9. `/speckit-converge` — identify remaining gaps; repeat implement/converge until complete.

Do not skip compatibility, privacy, licensing, or test gates for convenience.

## CLI bootstrap for a local clone

The connected GitHub file-editing session can commit and verify Spec Kit artifacts, but it cannot execute a shell command inside the user's local repository. Therefore the official Specify CLI bootstrap has **not** been run from this session.

On a local clone, after confirming the branch is checked out and the baseline is committed:

```powershell
uv tool install specify-cli
specify version
specify init --here --force --integration none
specify check
```

Use `--integration none` for agent-neutral scaffolding. If the coding agent is known and supported, select its official integration key instead. The official existing-project guide warns that `--force` can replace files at managed paths; review the generated diff and preserve this repository's constitution and feature artifacts.

Official instructions:
- https://github.github.com/spec-kit/installation.html
- https://github.github.com/spec-kit/how-to/existing-projects.html
- https://github.github.com/spec-kit/quickstart

## Ecclesia-specific guardrails

- Extend the existing application; never rebuild it from scratch.
- Preserve church data, existing features, offline behavior, Android application ID, Windows identity, and permanent release-signing compatibility.
- Keep model binaries, user voice recordings, voice embeddings, and credentials out of Git.
- Audit code, model weights, and voice datasets separately.
- Prefer local/offline processing for personal voice profiles; no automatic cloud upload.
- Work on feature branches. Do not merge to `main`, deploy production, publish a public release, or distribute a signed release APK without explicit user approval.
- Report automated test results separately from physical-device validation.

## Current feature

See `specs/001-ai-bible-narration/` for the AI Bible Narration specification, clarification record, technical plan, candidate research, requirements checklist, and ordered task list.
