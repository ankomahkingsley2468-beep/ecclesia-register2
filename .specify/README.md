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

Do not skip compatibility, privacy, licensing, signing, or test gates for convenience.

## Mandatory change-scope discipline

- Before implementation, restate internally the exact user-authorized change and inspect the current implementation.
- Make only the minimum changes necessary to complete that request. Do not make opportunistic refactors, redesigns, cleanup, dependency upgrades, or unrelated fixes.
- Preserve every existing feature, screen, record, workflow, identifier, and configuration unless the user explicitly authorizes a change.
- Review the final diff file-by-file. Revert every unrelated modification before committing.
- If an adjacent issue is discovered, document it separately; do not silently expand scope.

## Permanent Android signing — mandatory for every APK update

- Ecclesia Register has an existing user-established permanent release keystore. Treat it as a fixed project asset and preserve its signing identity.
- Always use the existing GitHub Actions secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` for distributable Android update APKs.
- Never generate or substitute a keystore, never sign an update with the Android debug key, and never change the application ID or signing configuration to bypass an install conflict.
- An APK intended to update the user's installed app must be a `release` build signed by that permanent key. Debug APKs may be used only for explicitly labelled internal diagnostics and must not be handed over as the update APK.
- Fail closed if the existing key/secrets are missing or invalid. Do not fall back to debug signing.
- Verify the built APK using `apksigner verify --print-certs`; compare the SHA-256 signer fingerprint with the established permanent release certificate / trusted previous release before calling it upgrade-compatible.
- For “App not installed” / “Package conflicts” errors, diagnose signer fingerprint, package ID, version code, and APK variant first. Never recommend uninstalling the user's existing app or deleting its data as the routine fix.
- Keep key material and passwords out of Git, artifacts, and logs; clean temporary decoded files in CI.

## Language and selective Rust adoption policy

- Preserve the existing React + TypeScript frontend, Node.js/TypeScript backend, Kotlin Android layer, and SQLite/Turso database. Rust is an additional option, not a replacement or rewrite mandate.
- Add Rust only for a narrowly scoped native component after profiling identifies a meaningful CPU, memory, latency, or energy bottleneck and reproducible benchmarks show a material improvement over the existing implementation.
- Candidate areas to evaluate (not automatic commitments): CPU-intensive audio/DSP processing; compression, hashing, encryption or other heavy data transforms; expensive report aggregation; and high-volume synchronization diff/merge computation.
- Do not move UI, navigation, authentication, authorization, business rules, API orchestration, ordinary CRUD, Android lifecycle/permissions/notifications/downloads/printing/WebView integration, database schema/migrations, or ordinary SQL into Rust. Keep these in their existing TypeScript/React, Node.js/TypeScript, Kotlin, and database layers.
- Expose Rust through a small documented stable FFI boundary: Android NDK/JNI (or suitable established bindings), compatible Windows native library integration, or Node-API for a proven backend need. Do not add Rust/WASM to the browser/WebView by default.
- Preserve every shipped platform and ABI, including Android arm64-v8a, armeabi-v7a and x86_64 where supported. Provide compatible native builds or a tested fallback; never silently drop a target.
- Rust must not take ownership of user data, change persisted formats, bypass security checks, or change app/package/signing identities. Keep dependencies minimal, pinned and license-audited; review unsafe code and FFI resource/error/lifecycle handling.
- Require before/after benchmarks, unit and integration tests, cross-target build checks, regression tests, fallback tests, and measurement of package size, startup, memory, battery and thermal impact. If improvement is not material, do not introduce Rust.
- Keep Rust adoption incremental, feature-scoped, reversible, and subject to the same user approval, minimal-change, Spec Kit, branch, permanent-key signing, and no-merge/no-deploy rules. No broad rewrite without explicit approval.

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
