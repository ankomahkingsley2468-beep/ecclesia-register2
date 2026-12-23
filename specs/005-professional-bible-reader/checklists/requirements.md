# Requirements Checklist

- [x] Existing Bible module extended in place; no application rebuild from scratch.
- [x] Android application ID and permanent signing configuration preserved.
- [x] Narrator settings consolidated in Bible Settings.
- [x] One-tap Listen control retained on the reading screen.
- [x] Kokoro and TinyVoca voice previews implemented through their actual synthesis engines.
- [x] Kokoro native playback hardened for cancellation, audio-track initialization, low memory, and native errors.
- [x] Device TTS and foreground media-session bridge failures guarded.
- [x] 12 solid colour themes, custom gradients, wallpaper styles, opacity, font size and text colour implemented.
- [x] 20 distinct font files bundled locally with SIL OFL 1.1 notices.
- [x] Theme and narrator preferences persisted locally.
- [x] Secondary search and bookmark tools collapsed to reduce reader clutter.
- [ ] All five Kokoro voices physically listened to and confirmed distinct on Android hardware.
- [ ] Device TTS and TinyVoca voices physically tested on Android hardware.
- [ ] Full Android playback lifecycle (pause/resume/stop, chapter switch, background/foreground, offline restart) physically tested.
- [ ] Final Android debug/release builds, ABI and permanent-signature checks complete.
