# Ecclesia Register Constitution

## 1. Preserve the Existing Product
- Extend the existing Ecclesia Register application; do not rebuild or replace it.
- Preserve church records, offline-first behavior, established role permissions, existing user workflows, and supported web, Android, and Windows targets.
- Preserve Android application ID `org.ecclesiaregister.app`, Windows identity `org.ecclesiaregister.desktop`, permanent release-signing compatibility, and existing CI secret names.
- Do not introduce destructive database migrations or silently discard user data.
- **Make the smallest change that satisfies the user's explicitly requested scope.** Do not redesign, refactor, remove, rename, or alter unrelated features, screens, data, configuration, dependencies, or workflows. Before editing, identify the exact files and behavior in scope; after editing, review the diff and revert unrelated changes.

## 2. Permanent Android Signing Identity — Non-Negotiable
- Ecclesia Register already has a user-established **permanent Android release keystore/key**. It is the only authorized signing identity for distributable Android update APKs.
- Preserve and reuse the existing permanent key and its GitHub Actions secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. Never generate, substitute, rotate, replace, or silently fall back to a new keystore, debug key, or upload key.
- Never change `applicationId = org.ecclesiaregister.app`, package identity, or signing configuration as a workaround for an installation/signature conflict.
- Any APK intended to update an existing Ecclesia Register installation **must be built as a release APK signed with the existing permanent key**. A debug-signed APK is not an acceptable update build and must never be presented as the user's installable upgrade.
- If the permanent key or any required secret is unavailable, inaccessible, invalid, or cannot be verified, stop the release build and report the exact blocker. Do not generate a replacement key or deliver a debug APK as a substitute.
- Before distributing an update, verify the APK signature with `apksigner verify --print-certs` and compare its signer certificate SHA-256 fingerprint with the known permanent release certificate / a trusted prior release. A successful compile alone is not proof of signing compatibility.
- If Android reports “App not installed” or “Package conflicts with an existing package”, first investigate package ID, signing-certificate mismatch, version code, and APK variant. Do not tell the user to uninstall the existing app, clear app data, or sacrifice records as the default workaround.
- Keep keystore files, passwords, aliases, and private signing material out of Git and logs. Decode secrets only in the temporary CI workspace and clean them up even after failure.

## 3. Offline-First and Resilient
- Core Bible reading and the existing device text-to-speech option must continue to work without downloading an AI model.
- Optional narrator models must be downloadable, resumable where practical, integrity-checked, removable, and usable offline after installation.
- Network failures, unavailable models, low storage, and unsupported devices must produce clear recovery messages and safe fallback behavior.
- Offline mutation queues must coalesce repeated updates to the same entity without losing the newest payload or original concurrency base version. A known version conflict must stop automatic retries, preserve both local and server copies, and require an explicit, reviewable resolution; never silently apply last-write-wins or discard queued user edits.

## 4. Privacy, Consent, and User Control
- Personal voice creation is strictly for the user's own voice, with an explicit ownership/consent confirmation.
- Do not provide a feature for cloning another person without their informed permission.
- Prefer on-device recording, processing, and storage. Any unavoidable remote processing must be clearly disclosed and separately consented to before audio leaves the device.
- Voice recordings and derived voice profiles are private, never public by default, and must have a clear delete action that removes associated local files and metadata.
- Do not use personal voice data for model training or analytics.

## 5. Licensing and Supply-Chain Safety
- Verify the code, model-weight, and voice-data licences separately before packaging or offering downloads.
- Do not bundle or recommend assets whose terms prohibit the app's intended distribution or use.
- Download only from trusted official project or model-hosting sources; verify file size, checksum/signature where available, and reject corrupt downloads.
- Never commit model binaries, private recordings, credentials, or signing material to the repository.

## 6. Maintainable Architecture
- Reuse existing Bible, Android, audio, and model-download services where suitable.
- Keep narration engine adapters separate from the Bible reader UI and from model catalogue metadata.
- Avoid adding large runtime dependencies until device compatibility, package size, and maintenance cost are justified.
- Preserve stable APIs and isolate platform-specific behavior behind explicit interfaces.

## 7. Performance Engineering and Selective Rust Use
- Keep the current React + TypeScript application, Node.js/TypeScript services, Kotlin Android integration, and SQLite/Turso data architecture as the default architecture. **Do not rewrite or replace these languages or frameworks with Rust.**
- Rust is an approved additional language for narrowly scoped, performance-critical native components only when profiling demonstrates a material CPU, memory, latency, or energy bottleneck that cannot be adequately addressed within the existing implementation.
- Before introducing Rust, record a reproducible baseline and benchmark the proposed workload on representative supported devices/targets. Define measurable acceptance thresholds and compare the Rust implementation against the existing implementation. If the expected improvement is not material, do not add Rust.
- Appropriate candidate workloads, subject to measurement, include CPU-intensive audio/DSP or audio decoding/transforms; large-scale data transformation, compression, hashing, or encryption; computationally expensive report aggregation; and high-volume synchronization diff/merge computation. These are candidates, not authorization to rewrite existing features or move business rules wholesale.
- Keep UI, navigation, forms, accessibility, application workflows, authentication/session handling, authorization, business rules, API orchestration, and ordinary CRUD in React/TypeScript or the existing Node.js/TypeScript services. Keep Android lifecycle, permissions, notifications, downloads, printing, WebView bridges, and platform APIs in Kotlin. Keep database schema, migrations, and ordinary SQL queries in the existing database layer.
- Integrate Rust behind a small, versioned, documented interface. On Android use the Android NDK with a stable JNI/FFI boundary (or an established safe binding such as UniFFI where suitable); on Windows use a compatible native library boundary. For Node.js use a maintained Node-API binding only when a backend workload is proven to need it. Do not introduce Rust/WASM into the WebView or browser path by default.
- Preserve support for all existing targets and ABIs. A Rust component must provide compatible builds for every affected supported target (including Android arm64-v8a, armeabi-v7a, and x86_64 where that target is shipped) or retain a tested fallback. Never silently drop an ABI or platform.
- Rust components must not own or migrate the user's database, change data formats, bypass existing authentication/authorization, or alter signing/package identities. Preserve existing APIs and persisted data formats unless a separately approved specification explicitly requires a compatible migration.
- Keep Rust dependencies minimal and audited; pin toolchain and crate versions, review licenses and supply-chain risks, prohibit unsafe code unless specifically justified and reviewed, and define clear error propagation, cancellation, memory ownership, thread/lifecycle, and resource-release behavior across FFI.
- Add unit, integration, cross-target build, regression, and benchmark tests. Test fallback behavior when the native library is unavailable or fails. Measure binary/package-size impact, startup time, memory, battery/thermal impact, and performance on representative hardware.
- Rust adoption must be incremental, feature-scoped, reversible, and governed by the same Spec Kit approval, minimal-diff, branch, test, and release-signing rules as every other change. Never start a broad language migration without explicit user approval.

## 8. Quality and Accessibility
- Test requirements, not merely whether a screen renders.
- Test offline playback, interruption/restart, audio focus, Android lifecycle, model download failure, low-storage behavior, and fallback to device TTS.
- Measure model size, startup time, generation speed, memory use, battery impact, and intelligibility on representative Android hardware.
- Provide clear labels, progress, preview controls, and accessible playback controls; never show fake or nonfunctional options.

## 9. Quality-Gated Delivery and Release Controls
- Run the repository's existing tests, type checks, and relevant Android build checks; add focused tests for new behavior.
- Fix failures and rerun affected checks before reporting completion.
- Work on feature branches. Do not merge to `main`, deploy production, publish a public release, or distribute a signed release APK without explicit user approval.
- Report what was actually tested and distinguish automated checks from physical-device validation.
- Never equate a successful debug build with a verified, permanently signed release/update APK.

## 10. Live Secretary Dictation — Streaming-First Requirement
- Secretary voice dictation must display useful partial words while the user is still speaking. Do not treat “transcribe after stop”, delayed batch transcription, or a multi-second audio recording followed by inference as live dictation.
- Before changing a speech engine, trace and document the complete capture-to-screen latency path: microphone capture, audio framing/resampling, voice activity detection/endpointing, inference queue, native bridge callbacks, transcript reconciliation, and React rendering.
- Whisper.cpp is a batch/segment transcription engine, not a true token-streaming recognizer. Do not claim that lowering a polling/chunk threshold alone makes Whisper streaming or guarantees near-real-time results.
- Prefer a genuinely streaming on-device recognizer for the Android live-dictation path when it meets the supported language, offline, licensing, ABI, memory, and device-performance requirements. Evaluate streaming engines (for example Vosk or Sherpa-ONNX streaming ASR) against the existing Whisper path before selection; do not assume a model supports Ghanaian English or Akan without evidence and testing.
- Keep the existing Whisper offline path as a selectable/fallback or final-accuracy path where appropriate. Preserve current microphone permission handling, pause/resume/stop, recording retention, and final transcript integrity.
- Stream partial hypotheses to the UI at short, practical intervals (target approximately 100–300 ms update cadence where engine/model/device performance permits), revise interim words as recognition improves, and mark stable/final text clearly. Do not repeatedly re-transcribe the entire growing recording.
- Preload/warm the selected model where practical, use bounded audio buffers and a single controlled inference pipeline, avoid blocking the UI thread, and handle backpressure, silence, interruptions, low-memory devices, and cancellation safely.
- Language selection must be explicit and accurate. Map en-GH to a tested English model/configuration; treat Akan/Twi as a separate language-support requirement. Do not silently map unsupported Akan speech to English or claim support based only on automatic language detection.
- Benchmark on representative physical Android devices using speech-to-first-visible-text latency, partial update cadence, final transcript latency, word error rate on consented Ghanaian English/Akan test samples, CPU, memory, battery, and thermal behavior. Define acceptance thresholds before implementation and report device measurements separately from CI.
- Keep speech engine adapters behind a stable interface. Rust may be considered only for a measured native DSP/preprocessing bottleneck; do not rewrite the ASR model/runtime in Rust merely because Rust is faster in general.

## 11. Canonical Website, Role-Aware Open, and Always-Latest Distribution Links
- Every shared link must have a clear purpose and label. Provide distinct choices for **Website** (browse the current web app/site), **Open Ecclesia / Sign in** (the current web entry point for authentication and role-aware workspace access), and **Download Android app** (directly downloads the latest verified APK). Do not label a website URL as an APK download.
- The role-aware open link must use the existing secure authentication service. After sign-in, the server must resolve the account's actual registered church membership and assigned roles/permissions and route the user to the correct authorized interface (for example Pastor/Admin, Secretary, Department Officer, or Member). Never let a user choose or self-assign a privileged role from the URL or client.
- Support email/password sign-in only if it is compatible with the app's established account model and secure backend. Preserve existing member sign-in and account recovery flows; do not invent credentials or weaken authentication to force a new login method.
- All public share URLs must be stable, version-independent canonical routes (for example /open and /download/android). Old links must resolve at request time to the current website entry point or current latest verified APK, not a version-specific historical asset.
- The latest Android download endpoint must resolve a server-controlled latest-release pointer/manifest and redirect directly to the current verified APK asset. It must not show an intermediate landing page, expose an unverified build, or silently fall back to an old APK.
- Each approved Android/Windows release publication must update the release manifest/latest pointer atomically only after build, permanent-key signature, package/version, checksum, and artifact checks pass. Preserve older immutable release assets for audit/rollback, but never use them as the default target of a canonical latest link.
- QR codes, administrator share controls, invitation/distribution screens, and public download pages must use the correct canonical URL for their stated purpose. Existing previously shared canonical URLs must continue to work after future releases.
- Do not publish, deploy, or move the production latest pointer without the user's explicit release/deployment approval. Test redirects and old-link behavior in a staging/test environment first.
- Test old-link resolution after simulated version upgrades (for example a link shared for 1.4 must resolve to the current approved 1.5 release), website freshness, role-based routing, unauthorized access denial, direct APK download headers/redirects, and missing/invalid latest-release metadata.

