# Requirements Quality Checklist

## User experience
- [x] Existing device TTS is preserved as a no-download fallback.
- [x] User can distinguish default device voice from optional AI narration.
- [x] Catalogue does not promise unsupported languages or unavailable voices.
- [ ] Preview behavior is defined and backed by a working audio sample or local model.
- [ ] Download progress, retry, pause/resume, and delete reflect real state.

## Offline and reliability
- [x] Current model installer uses app-private storage and checksum verification.
- [ ] New model assets have exact pinned size, checksum, and source revision.
- [ ] Offline playback after installation is proven on physical Android hardware.
- [ ] Low-storage, corrupt-download, interruption, and process-restart cases pass.

## Privacy and consent
- [x] Personal voice feature is restricted to own-voice consent.
- [x] No automatic remote upload is permitted.
- [ ] On-device voice-profile generation is proven feasible.
- [ ] Profile deletion removes app-managed samples and derived profile data.

## Compatibility and delivery
- [x] Existing application ID and Android baseline are documented.
- [x] Existing TinyVoca/device TTS paths are documented for regression protection.
- [ ] New adapter and catalogue tests pass.
- [ ] Existing full test suite, type checks, and Android build pass after implementation.
- [ ] Physical-device playback and audio lifecycle checks pass.
- [x] No main merge, deployment, or public release is included in this work.
