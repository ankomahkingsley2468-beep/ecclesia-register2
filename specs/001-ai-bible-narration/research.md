# AI Narrator Model Research

**Research status:** Initial shortlist only; not a final ranking or approval to package any model.

## Candidate shortlist

| Candidate | Intended role | Initial evidence | Key unresolved checks |
|---|---|---|---|
| Kokoro | Natural-sounding TTS candidate | Project presents compact TTS models and multiple voices | Official weight licence, Android ARM64 runtime, model size/RAM, preview, English pronunciation |
| MeloTTS | Multilingual/multi-accent TTS candidate | Official project documents English variants and CPU real-time inference; repository code is MIT | Mobile packaging, weight/voice asset terms, memory and latency on Android, Twi coverage |
| Piper | Lightweight local TTS candidate | Established local neural TTS ecosystem | Current maintained distribution, exact voice licences, Android runtime integration, voice quality |
| F5-TTS | Expressive TTS / reference-voice research candidate | Official project describes expressive speech and voice-reference workflows | Model/weight licence restrictions, Android feasibility, memory, local-only voice profile workflow |
| OpenVoice | Voice cloning / tone-colour transfer research candidate | Official project focuses on instant voice cloning and voice-style control | Android feasibility, language coverage, separate asset licences, consent/privacy design |

## Source links for due diligence

- Spec Kit adoption in an existing project: https://github.github.com/spec-kit/how-to/existing-projects.html
- Kokoro: https://github.com/hexgrad/kokoro
- MeloTTS: https://github.com/myshell-ai/MeloTTS
- Piper: https://github.com/rhasspy/piper
- F5-TTS: https://github.com/SWivid/F5-TTS
- OpenVoice: https://github.com/myshell-ai/OpenVoice

## Evaluation rules

1. Verify the exact upstream repository, release, model card, model-weight licence, and voice asset licence. A code repository's licence does not automatically license its model weights or voices.
2. Test inference on the target Android architecture; desktop inference is not sufficient evidence.
3. Use the same short, public-domain KJV passage set for comparable audio samples.
4. Record model size, installed size, cold start, real-time factor, peak memory, and device temperature/battery observations.
5. Evaluate pronunciation and naturalness with human listening review; do not infer quality from benchmark numbers alone.
6. Test offline operation after download and confirm no audio or text is sent to a remote service.
7. Keep voice cloning separate from ordinary TTS. Do not ship a clone workflow unless the target device can run it safely and privately, with explicit own-voice consent and deletion.
8. Reject any candidate that fails distribution licensing, provenance, Android performance, or privacy requirements. The final number of shipped models may be fewer than five.

## Current conclusion

No final model has been selected. Kokoro and MeloTTS are initial TTS candidates; Piper is a lightweight fallback candidate; F5-TTS and OpenVoice require particular scrutiny for licence and mobile feasibility. The next decision must be based on official model/weight terms and actual target-device measurements.
