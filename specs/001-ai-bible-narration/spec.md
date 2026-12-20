# Feature Specification: AI Bible Narration

**Feature branch:** `feature/spec-kit-ai-bible-narration`  
**Status:** Draft for review; implementation has not started.

## 1. Problem and User Outcome

The existing Bible reader has a simple device text-to-speech option that the user wants to retain. Its sound can be robotic. Users need optional, more natural human-sounding narration while keeping Bible reading available offline. Users should also be able to choose a narrator with a voice and accent they prefer, and optionally create a private narrator based on their own voice.

The feature must improve narration without destabilizing Bible reading, church records, or the existing app.

## 2. Scope

### In scope
1. Preserve the current device TTS as the default and always-available fallback.
2. Add an **AI Human Voice Narrators** area with a catalogue of tested male and female narrator voices.
3. Let users preview a short sample before downloading or selecting a narrator.
4. Let users download a selected voice/model, see progress and status, pause/resume where supported, retry failures, and delete downloaded assets.
5. After download, generate narration on-device and support airplane/offline use.
6. Add **Create My Voice**, allowing a user to record or select their own voice sample, explicitly confirm it is their voice and that they consent to its processing, create a private voice profile, preview it, select it for narration, and delete it.
7. Preserve the selected narrator and playback position across normal app restarts.
8. Provide clear fallback to device TTS if a model is unavailable, corrupt, unsupported, or fails.
9. Evaluate five TTS candidates before selecting what to ship: KittenTTS Nano 0.8 INT8, Kokoro v0.19, Supertonic 3, Piper VITS voices, and MeloTTS. Treat this as an evaluation shortlist, not an assumption that all five are suitable or should be bundled. Evaluate OpenVoice separately for own-voice cloning. Exclude official F5-TTS pretrained weights under their current CC-BY-NC terms. Distinguish TTS model weights, voice assets, voice-cloning systems, and inference runtimes.
10. Validate English Bible reading first and assess Akan/Twi support separately. Do not claim Twi support unless pronunciation and language coverage pass a defined review.

### Out of scope for this feature
- Replacing or removing the existing device TTS.
- Automatically uploading voice recordings to a cloud service.
- Public sharing or exporting of personal voice profiles.
- Cloning a third party's voice without that person's informed permission.
- Replacing Bible translations, importing copyrighted Bible text, or changing church data.
- Rebuilding the app or changing its application IDs, signing identity, backend, or database schema unless a separately reviewed requirement proves it necessary.

## 3. User Stories

### P1 — Keep the existing narrator
As a Bible reader, I can continue using the existing device voice without downloading anything.

**Acceptance criteria**
- The existing device TTS remains available and is the default for existing users unless they deliberately choose another narrator.
- A clean install with no AI models can read aloud using device TTS.
- A model failure returns the user to a usable device-TTS path with an understandable message.
- Existing Bible reading, navigation, bookmarks, notes, and translation selection continue to work.

### P1 — Choose a downloadable human-sounding narrator
As a Bible reader, I can preview and download a male or female AI narrator and use it offline.

**Acceptance criteria**
- Only models and voices that pass licensing, Android compatibility, quality, and performance checks appear as available downloads.
- Each catalogue entry identifies language/accent, voice presentation, download size, licence/source, and whether offline synthesis is supported.
- Preview works before full download when technically feasible; otherwise the UI explains what must be downloaded first.
- Downloads show real progress and truthful states; failure, retry, pause/resume, and deletion behave correctly.
- After successful installation, narration works without network access.
- The app does not download all voices automatically.

### P1 — Create a private narrator from my own voice
As a user, I can create a narrator profile from my own voice and use it privately for Bible narration.

**Acceptance criteria**
- The flow explains what audio is processed and where it is processed before recording/import begins.
- The user must confirm that the recording is their own voice and that they consent to creating the profile.
- The app does not offer third-party voice cloning as a normal feature.
- The app clearly states any language, recording-quality, or accent limitations; it does not promise perfect accent preservation.
- The user can preview the generated voice before selecting it.
- The profile is private and not shared or uploaded by default.
- Delete removes the profile and associated source audio from app-managed storage; the UI confirms completion only after deletion succeeds.
- If safe on-device cloning is not practical on the supported phone, the feature must be clearly marked as not yet supported rather than silently sending recordings to a server.

### P2 — Language and pronunciation quality
As a Bible reader, I can understand the narration and know which languages are genuinely supported.

**Acceptance criteria**
- English Bible text is tested for verse references, names, punctuation, numbers, and chapter transitions.
- Akan/Twi support is displayed only after testing suitable language/voice coverage with native-speaker review.
- Unsupported text is handled gracefully and can fall back to device TTS.
- Audio can be stopped, resumed, and advanced without skipping or duplicating verses.

## 4. Functional Requirements

- **FR-001:** Preserve device TTS as the default, zero-download narrator.
- **FR-002:** Provide a catalogue of validated downloadable narrator voices, including male and female choices where supported.
- **FR-003:** Provide preview, download, progress, pause/resume where supported, retry, select, and delete controls.
- **FR-004:** Verify downloaded asset integrity before making a model selectable.
- **FR-005:** Perform offline synthesis after the selected model is installed.
- **FR-006:** Support a private own-voice creation flow with explicit consent and ownership confirmation.
- **FR-007:** Keep personal voice audio/profile local by default and provide deletion.
- **FR-008:** Never imply a voice is available, downloaded, offline-capable, or compatible unless verified.
- **FR-009:** Provide safe fallback to device TTS on all optional-feature failures.
- **FR-010:** Preserve existing Bible reader and church application behavior.
- **FR-011:** Record model name/version, source, checksum, licence, supported languages, and measured device requirements in the catalogue metadata.
- **FR-012:** Provide clear storage estimates and warn before a download that may exceed available space.
- **FR-013:** Keep playback controls responsive and respect Android audio focus and lifecycle.
- **FR-014:** Avoid logging raw voice recordings, voice embeddings, or personal audio content.
- **FR-015:** Preserve the current TinyVoca model and its F2/M2 speaker path during evaluation; do not remove it until an alternative passes device and regression testing.
- **FR-016:** Keep the model catalogue limited to exact model/voice assets that have verified provenance, licence, source revision, size, and checksum.
- **FR-017:** Keep TTS synthesis separate from voice-cloning/profile creation; a cloning model must not be presented as an ordinary narrator voice download.

## 5. Non-Functional Requirements

- Must work on the supported Android application without changing its application ID or release-signing identity.
- Must not require a network connection for already-downloaded voice synthesis.
- Must not block Bible reading while a model downloads or initializes.
- Model download and synthesis must be cancellable and recover safely from process interruption.
- Model catalogue metadata must be separate from binary model assets.
- The feature must remain usable on constrained devices; candidate models must be benchmarked on representative hardware before selection.
- All user-facing status must reflect actual native/download state.

## 6. Candidate Evaluation

The initial research shortlist is:
- Kokoro — candidate for natural English TTS; Android runtime and model packaging need validation.
- MeloTTS — multilingual/multi-accent TTS candidate; Android deployment and model size need validation.
- Piper — lightweight local TTS candidate; verify maintained distribution, voice availability, and licence of each voice.
- F5-TTS — expressive TTS/voice-reference candidate; verify its model and weight licence carefully before any distribution.
- OpenVoice — voice-conversion/cloning candidate; verify language support, runtime feasibility, and licence separately.

The shortlist is not a final product selection. The final catalogue may contain fewer than five if candidates fail the requirements. The app should not ship a model solely to satisfy a count.

## 7. Success Measures

- Existing device narration still works on a clean install with no downloads.
- Selected downloadable narrator works in airplane mode after installation.
- No unverified model or nonfunctional catalogue item is shown.
- All selected model downloads pass integrity checks.
- Playback survives normal pause/resume, verse transitions, and app background/foreground transitions.
- Voice profile creation/deletion passes privacy and storage tests.
- English narration passes a structured pronunciation review; Twi support is not advertised without its own successful review.
- Android build and existing regression suite pass.

## 8. Assumptions and Open Questions

- Existing Bible UI is in `src/components/OfflineBibleModule.tsx`; existing narration/download behavior must be audited before implementation.
- The Android manifest already declares microphone and foreground media playback permissions; actual service behavior and permission prompts must be inspected before reuse.
- Existing Sherpa-ONNX build/integration work should be audited and reused only if it meets the selected models' runtime requirements.
- The precise supported Android device baseline, available storage budget, and acceptable download sizes must be measured.
- Whether personal voice cloning can run fully offline on the target phone is an evidence gate, not an assumption.
- Twi model/voice availability and quality remain unverified.
