# Implementation Plan

1. Trace and verify the current logo save path, token source, backend authorization/session behavior, and Android WebView bridge. Keep authentication intact; provide explicit reauthentication handling for a truly expired server session.
2. Add Android document bridge support for saving generated PDF/DOCX blobs to a user-visible Downloads destination and for native printing through PrintManager. Retain standard browser download/print fallback.
3. Correct Secretary Workspace handlers so each action invokes the correct exporter and reports asynchronous errors without losing note content.
4. Add focused tests for export MIME/extension/content and note-print HTML escaping/formatting; run existing full web tests, typecheck, lint, and Android compilation.
5. Build release APK using the existing permanent key only; verify package ID, version, signature and certificate fingerprint. Do not merge/deploy.

## Scope guard
Do not modify database schema, user roles, unrelated settings, other exports, or unrelated Android bridges. If server-side session state is genuinely expired, require normal reauthentication; never extend/recreate a session without valid credentials.
