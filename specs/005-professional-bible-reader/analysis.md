# Analysis: Professional Bible Reader

## Observed defects and root-cause risks
- The Android Kokoro path initializes a large offline TTS model on first playback and streams float PCM through an AudioTrack. It previously used two inference threads and lacked a heap headroom check, a track-initialization check, and broad protection around native/audio errors. A low-memory/native playback failure could escape the intended UI fallback and terminate the process.
- The Kokoro and neural model download cards were always rendered as large blocks in the Bible page. Voice controls and playback speed were split between these cards and the reading toolbar.
- Device TextToSpeech calls and the foreground media-session start/update/stop bridge did not consistently catch platform exceptions.
- TinyVoca already passes a distinct model speaker index for F2 vs M2; its full voice synthesis audit is now enabled for this feature branch.
- The five Kokoro UI voice IDs map to five distinct native speaker IDs in `BibleKokoroModelCatalog.kt`. The app's physical playback must still be tested to confirm audible distinction on supported Android hardware.

## Implemented approach
1. Serialize Kokoro inference/audio operations, reduce inference threads to one, check available heap headroom before loading, validate AudioTrack initialization, cancel stale requests, release audio resources safely, and convert low-memory/native failures into readable errors rather than unhandled crashes.
2. Guard device TTS and media-session bridge calls so unsupported Android audio/service conditions do not escape native bridges.
3. Move narrator engine/voice/speed/download/preview controls into a compact Bible Settings panel. Keep the one-tap Listen control on the reading page.
4. Add actual synthesis previews for the five Kokoro speaker IDs and both TinyVoca voices.
5. Bundle 20 distinct font files from Google Fonts under SIL OFL 1.1 with licence/source notices, and load them locally through Vite so reading remains offline.
6. Add 12 solid themes, six local Christian/nature-inspired wallpaper treatments, adjustable gradients, custom colour, 0–100% opacity, font size and scripture text colour. Preferences are stored locally.
7. Collapse secondary search/bookmark panels and compact the reading controls.

## Validation boundaries
- CI web/typecheck/build/tests and the TinyVoca two-voice synthesis audit are required automated gates.
- Android debug and permanently signed release builds must pass for all shipped ABIs.
- CI cannot prove physical Android playback, human-perceived Kokoro voice distinction, audio-focus behavior, or the visual appearance on the user's exact phone. Those must be recorded as manual-device checks, not claimed from CI.
